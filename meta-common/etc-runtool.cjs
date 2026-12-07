const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');
const { checkoutPaths } = require('./paths-transient.cjs');

function runTool(component, executable, args, { cwd, env = process.env } = {}) {
    const paths = checkoutPaths();
    const options = { cwd, env: paths.environment(component, env) };
    if (executable === 'eslint') {
        const manifest = require.resolve('eslint/package.json', { paths: [cwd || process.cwd()] });
        const cli = path.join(path.dirname(manifest), 'bin/eslint.js');
        const cache = paths.path(component, 'cache', 'eslint');
        return spawnTool(process.execPath, [cli, '--cache-location', cache, ...args], options);
    }
    return spawnTool(executable, args, options);
}

function spawnTool(executable, args, { cwd, env }) {
    return new Promise((resolve, reject) => {
        let child;
        const command = executable === 'node' ? process.execPath : executable;
        const previousMask = process.umask(0o077);

        try {
            child = spawn(command, args, { cwd, env, stdio: 'inherit' });
        } finally {
            process.umask(previousMask);
        }

        const forwardInterrupt = () => child.kill('SIGINT');
        const forwardTerminate = () => child.kill('SIGTERM');
        process.on('SIGINT', forwardInterrupt);
        process.on('SIGTERM', forwardTerminate);

        function removeSignalHandlers() {
            process.off('SIGINT', forwardInterrupt);
            process.off('SIGTERM', forwardTerminate);
        }

        child.once('error', error => {
            removeSignalHandlers();
            reject(error);
        });
        child.once('close', (code, signal) => {
            removeSignalHandlers();
            resolve(code ?? 128 + (os.constants.signals[signal] || 1));
        });
    });
}

if (require.main === module) {
    const [component, executable, ...args] = process.argv.slice(2);
    if (!component || !executable) {
        console.error('Usage: etc-runtool.cjs COMPONENT EXECUTABLE ARGS...');
        process.exitCode = 1;
    } else {
        runTool(component, executable, args)
            .then(code => { process.exitCode = code; })
            .catch(error => {
                console.error(error.message);
                process.exitCode = 1;
            });
    }
}

module.exports = { runTool, spawnTool };
