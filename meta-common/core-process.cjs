const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');
const { StringDecoder } = require('node:string_decoder');
const { randomUUID } = require('node:crypto');
const { coreEnvironment } = require('./core-environment.cjs');

const MAX_LINE_BYTES = 1024 * 1024;
const STDERR_TAIL_LENGTH = 32 * 1024;

async function startCore({ executable, args = [], env = process.env, timeoutMs = 10000 }) {
    const child = spawn(executable, args, {
        env: coreEnvironment({ executable, env }),
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    const events = new EventEmitter();
    const pending = new Map();
    const decoder = new StringDecoder('utf8');

    let buffer = '';
    let stderrTail = '';
    let ready = false;
    let closed = false;
    let stopping = false;
    let stopPromise;

    let resolveReady, rejectReady, resolveExit;
    const readiness = new Promise((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
    });
    const exited = new Promise(resolve => { resolveExit = resolve; });
    const readinessTimer = setTimeout(() => {
        fail(new Error('Timed out waiting for core readiness'));
    }, timeoutMs);

    function rejectPendingRequests(error) {
        for (const request of pending.values()) {
            clearTimeout(request.timer);
            request.reject(error);
        }
        pending.clear();
    }

    function fail(error) {
        rejectReady(error);
        rejectPendingRequests(error);
        events.emit('media-failed', error);
        if (!closed) child.kill('SIGKILL');
    }

    function handleLine(text) {
        let message;
        try {
            message = JSON.parse(text);
        } catch {
            throw new Error('Invalid core NDJSON JSON');
        }
        if (!message || message.version !== 1) throw new Error('Invalid core NDJSON version');

        if (message.type === 'event' && typeof message.event === 'string') {
            if (message.event === 'control-ready' && !ready) {
                ready = true;
                clearTimeout(readinessTimer);
                resolveReady();
            }
            events.emit(message.event, message.payload);
            return;
        }

        if (message.type !== 'response' || typeof message.ok !== 'boolean') {
            throw new Error('Invalid core NDJSON message');
        }
        const request = pending.get(message.id);
        if (!request) {
            if (message.id === null && !message.ok) events.emit('protocol-error', message.error);
            return;
        }
        clearTimeout(request.timer);
        pending.delete(message.id);

        if (message.ok) {
            request.resolve(message.payload);
        } else {
            request.reject(new Error(message.error?.message || 'Core request failed'));
        }
    }

    child.stdout.on('data', chunk => {
        try {
            buffer += decoder.write(chunk);
            let newline;
            while ((newline = buffer.indexOf('\n')) !== -1) {
                const line = buffer.slice(0, newline);
                if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new Error('Core NDJSON line limit exceeded');
                buffer = buffer.slice(newline + 1);
                handleLine(line);
            }
            if (Buffer.byteLength(buffer) > MAX_LINE_BYTES) throw new Error('Core NDJSON line limit exceeded');
        } catch (error) {
            fail(error);
        }
    });
    child.stderr.on('data', chunk => {
        const text = chunk.toString();
        stderrTail = (stderrTail + text).slice(-STDERR_TAIL_LENGTH);
        events.emit('log', text);
    });
    child.stdin.on('error', error => {
        if (!stopping) fail(error);
    });
    child.stdout.on('error', fail);
    child.stderr.on('error', fail);
    child.once('error', fail);
    child.once('close', (code, signal) => {
        closed = true;
        clearTimeout(readinessTimer);
        const when = ready ? 'unexpectedly' : 'before readiness';
        const error = new Error(`Core exited ${when} (${code ?? signal}): ${stderrTail}`);
        rejectReady(error);
        rejectPendingRequests(error);
        resolveExit({ code, signal });
        if (ready && !stopping) events.emit('exit', { code, signal });
    });

    async function stopCore(stopTimeoutMs) {
        if (!closed) {
            // The shutdown reply is advisory; wait for the process itself to exit.
            void handle.request('shutdown', {}).catch(() => {});
            let stopTimer;
            const timeout = new Promise(resolve => {
                stopTimer = setTimeout(() => resolve(true), stopTimeoutMs);
            });
            const timedOut = await Promise.race([exited.then(() => false), timeout]);
            clearTimeout(stopTimer);
            if (timedOut) {
                child.kill('SIGKILL');
                await exited;
                throw new Error('Core graceful stop timed out: ' + stderrTail);
            }
        }

        const result = await exited;
        if (result.code !== 0) throw new Error('Core stopped unsuccessfully: ' + stderrTail);
        return result;
    }

    const handle = {
        child,
        exited,
        on(event, listener) {
            events.on(event, listener);
            return () => events.off(event, listener);
        },
        request(command, payload = {}) {
            if (closed || child.stdin.writableEnded) return Promise.reject(new Error('Core is closed'));
            const id = randomUUID();
            return new Promise((resolve, reject) => {
                const timer = setTimeout(() => {
                    pending.delete(id);
                    reject(new Error('Timed out waiting for ' + command));
                }, timeoutMs);
                pending.set(id, { resolve, reject, timer });
                const message = { version: 1, type: 'request', id, command, payload };
                child.stdin.write(JSON.stringify(message) + '\n');
            });
        },
        stop({ timeoutMs: stopTimeoutMs = 5000 } = {}) {
            if (!stopPromise) {
                stopping = true;
                stopPromise = stopCore(stopTimeoutMs);
            }
            return stopPromise;
        },
    };

    try {
        await readiness;
        return handle;
    } catch (error) {
        await exited;
        throw error;
    }
}

module.exports = { startCore };
