const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {startCore} = require('../../meta-common/core-process.cjs');
const {corePath, allocatePorts, temporaryHome, startProcess, feedRtp, waitForReady} = require('./fixtures.cjs');

// /proc/<pid>/net/udp covers the network namespace, so filter by the child's open sockets.
function receiverAddresses(pid, ports) {
    const root = `/proc/${pid}`;
    const sockets = new Set(fs.readdirSync(`${root}/fd`).map(fd => {
        try { return fs.readlinkSync(`${root}/fd/${fd}`); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
    }));
    const addresses = new Map();
    for (const row of fs.readFileSync(`${root}/net/udp`, 'utf8').trim().split('\n').slice(1)) {
        const fields = row.trim().split(/\s+/);
        if (!sockets.has(`socket:[${fields[9]}]`)) continue;
        const [ip, port] = fields[1].split(':');
        addresses.set(parseInt(port, 16), ip);
    }
    return ports.map(port => addresses.get(port));
}

for (const [backend, recording, peerAddress] of [
    ['stdio', 'wav', '00000000'], ['alsa', 'wav', '00000000'], ['webrtc', 'none', '0100007F']
]) {
    test(`${backend} receiver binds its RTP inputs to the intended interfaces`, {skip: process.platform !== 'linux', timeout: 15000}, async t => {
        const ports = await allocatePorts(t), home = temporaryHome(t);
        const args = ['--mode','receiver','--device-type',backend,'--recording',recording,
            '--listen-port',String(ports[0]),'--echo-port',String(ports[1]),'--record-port',String(ports[2])];
        let pid;
        if (backend === 'stdio') {
            const core = startProcess(t, [...args,'--api','none'], {home});
            feedRtp(t, ports); await waitForReady(core, 'receiver');
            pid = core.child.pid;
        } else {
            if (backend === 'alsa') args.push('--device-id','null');
            const core = await startCore({executable:corePath(), args:[...args,'--api','ndjson'], env:{...process.env, HOME:home}});
            t.after(() => core.stop()); pid = core.child.pid;
        }
        assert.deepEqual(receiverAddresses(pid, ports), [peerAddress, '0100007F', recording === 'wav' ? '0100007F' : undefined]);
    });
}
