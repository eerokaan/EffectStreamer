const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {corePath, temporaryHome} = require('./fixtures.cjs');
const {createTransientPaths} = require('../../meta-common/paths-transient.cjs');

test('a standalone core cannot start with a missing bundled engine even when an alternate runtime is available', t => {
    const root = temporaryHome(t);
    const executable = path.join(root, 'est-core');
    fs.copyFileSync(corePath(), executable);
    fs.mkdirSync(path.join(root, 'gst-lib'));
    fs.copyFileSync(path.join(path.dirname(corePath()), 'gst-lib/est-runtime-loader'), path.join(root, 'gst-lib/est-runtime-loader'));
    const libs = path.join(path.dirname(corePath()), 'gst-lib/x86_64-linux-gnu/lib');
    const result = spawnSync(executable, ['--help'], {
        cwd: '/', encoding: 'utf8', env: {...process.env, LD_LIBRARY_PATH: libs}
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /libgstreamer-1\.0\.so\.0/);
});

test('standalone discovery ignores an inherited scanner, alternate plugins and stale registry entries', t => {
    const root = temporaryHome(t);
    const source = path.join(path.dirname(corePath()), 'gst-lib');
    const sourceLib = path.join(source, 'x86_64-linux-gnu/lib');
    const executable = path.join(root, 'est-core');
    const lib = path.join(root, 'gst-lib/x86_64-linux-gnu/lib');
    const plugins = path.join(lib, 'gstreamer-1.0');
    fs.mkdirSync(plugins, {recursive: true});
    fs.copyFileSync(corePath(), executable);
    fs.symlinkSync(path.join(source, 'est-core.so'), path.join(root, 'gst-lib/est-core.so'));
    fs.copyFileSync(path.join(source, 'est-runtime-loader'), path.join(root, 'gst-lib/est-runtime-loader'));
    for (const file of fs.readdirSync(sourceLib)) {
        if (/\.so(?:\.\d+)*$/.test(file)) fs.symlinkSync(path.join(sourceLib, file), path.join(lib, file));
    }
    for (const file of fs.readdirSync(path.join(sourceLib, 'gstreamer-1.0'))) {
        if (file.endsWith('.so')) fs.symlinkSync(path.join(sourceLib, 'gstreamer-1.0', file), path.join(plugins, file));
    }

    const alternate = path.join(root, 'alternate');
    fs.mkdirSync(alternate);
    fs.copyFileSync(path.join(plugins, 'libestnetsim.so'), path.join(alternate, 'libestnetsim.so'));
    const marker = path.join(root, 'scanner-ran');
    const scanner = path.join(root, 'unexpected-scanner');
    fs.writeFileSync(scanner, '#!/bin/sh\ntouch "$SCANNER_MARKER"\nexit 1\n', {mode: 0o700});
    const paths = createTransientPaths({anchor: root});
    t.after(() => fs.rmSync(paths.base, {recursive: true, force: true}));
    const registry = path.join(paths.directory('est-core', 'cache', 'gstreamer'), 'bundled-registry-linux.bin');
    const env = {...process.env, LD_LIBRARY_PATH: sourceLib,
        GST_PLUGIN_PATH_1_0: alternate, GST_PLUGIN_SYSTEM_PATH_1_0: '',
        GST_REGISTRY_1_0: registry};
    const inspect = path.join(source, 'x86_64-linux-gnu/bin/gst-inspect-1.0');
    const seed = spawnSync(inspect, ['estnetsim'], {env, cwd: '/', encoding: 'utf8'});
    assert.equal(seed.status, 0, seed.stderr);
    assert.ok(seed.stdout.includes(path.join(alternate, 'libestnetsim.so')));
    const stale = fs.readFileSync(registry);

    const run = () => spawnSync(executable, ['--mode','sender','--api','none','--device-type','stdio',
        '--recording','none','--peer-ip','127.0.0.1','--packetloss-type','bursty','--packetloss-ratio','0.1'], {
        cwd: '/', input: '', encoding: 'utf8', timeout: 10000,
        env: {...env, GST_PLUGIN_SCANNER_1_0: scanner, SCANNER_MARKER: marker,
            LD_PRELOAD: '/not-a-bundled-library.so', GST_REGISTRY_DISABLE: 'no',
            GST_REGISTRY_UPDATE: 'no', GST_PLUGIN_SYSTEM_PATH_1_0: alternate}
    });
    const valid = run();
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stderr, /EST_CORE_READY sender/);
    assert.doesNotMatch(valid.stderr, /not-a-bundled-library/);
    fs.unlinkSync(path.join(plugins, 'libestnetsim.so'));
    fs.writeFileSync(registry, stale);
    const missingPlugin = run();
    assert.notEqual(missingPlugin.status, 0);
    assert.match(missingPlugin.stderr, /estnetsim/);
    fs.unlinkSync(path.join(lib, 'libgstrtp-1.0.so.0'));
    const missingLibrary = run();
    assert.notEqual(missingLibrary.status, 0);
    assert.match(missingLibrary.stderr, /libgstrtp-1\.0\.so\.0/);
    fs.writeFileSync(path.join(lib, 'libgstrtp-1.0.so.0'), 'invalid shared object');
    const invalidLibrary = run();
    assert.notEqual(invalidLibrary.status, 0);
    assert.match(invalidLibrary.stderr, /libgstrtp-1\.0\.so\.0/);
    assert.equal(fs.existsSync(marker), false);
});
