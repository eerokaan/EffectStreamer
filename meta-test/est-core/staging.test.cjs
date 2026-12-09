const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createHash} = require('node:crypto');
const {checkoutPaths} = require('../../meta-common/paths-transient.cjs');
const {runtimeFixture, runtimeCheckout} = require('./fixtures/runtime-sdk.cjs');

const run = promisify(execFile);
const script = 'est-core/build_scripts/runtime-bundle.sh';

test('rerunning the runtime bundle recreates the output directory, including across targets', async t => {
    const root = checkoutPaths().temporaryDirectory('est-core', 'bundle-');
    t.after(() => fs.rm(root, {recursive: true, force: true}));
    const linux = runtimeFixture(root);
    const {checkout, archive} = runtimeCheckout(root, linux, [script]);
    const buildRoot = path.join(checkout, 'est-gui', 'build');
    const destination = path.join(buildRoot, 'runtime');
    const bundle = ({target}, env = {}) => run('bash', [path.join(checkout, script)], {
        cwd: root,
        env: {...process.env, TARGET_OS: target, SDK: '', EST_NETSIM_PLUGIN: '', ...env}
    });
    const runtime = 'gst-lib/x86_64-linux-gnu/lib';
    await bundle(linux);
    await fs.writeFile(path.join(buildRoot, 'icon.png'), 'keep');
    const originalDirectory = await fs.open(destination);
    t.after(() => originalDirectory.close());
    assert.equal(await fs.readFile(path.join(destination, runtime, 'libgstreamer-1.0.so.0'), 'utf8'), 'library');
    await fs.writeFile(path.join(destination, '.notes'), 'keep');
    await fs.writeFile(path.join(destination, runtime, 'extra.so'), 'also keep');
    await fs.writeFile(path.join(checkout, 'est-core', 'build', 'linux', 'est-core'), 'rebuilt');
    await bundle(linux);
    assert.notEqual((await fs.stat(destination)).ino, (await originalDirectory.stat()).ino);
    assert.deepEqual((await fs.readdir(destination)).sort(), ['build-inputs.json', 'est-core', 'gst-lib']);
    await assert.rejects(fs.stat(path.join(destination, runtime, 'extra.so')), {code: 'ENOENT'});
    assert.equal(await fs.readFile(path.join(buildRoot, 'icon.png'), 'utf8'), 'keep');
    assert.equal(await fs.readFile(path.join(destination, 'est-core'), 'utf8'), 'rebuilt');
    await fs.rename(archive, archive + '.good');
    await fs.writeFile(archive, 'truncated');
    await assert.rejects(bundle(linux));
    await fs.rename(archive + '.good', archive);
    await fs.copyFile(archive, archive + '.good');
    await run('zip', ['-qd', archive, runtime + '/libgstrtp-1.0.so.0']);
    await assert.rejects(bundle(linux), /libgstrtp-1\.0\.so\.0/);
    await fs.rename(archive + '.good', archive);
    assert.equal(await fs.readFile(path.join(destination, 'est-core'), 'utf8'), 'rebuilt');
    const bin = path.join(root, 'failing-publish');
    await fs.mkdir(bin);
    await fs.writeFile(path.join(bin, 'mv'), `#!/bin/sh
for destination do :; done
if [ "$destination" = "$FAIL_DESTINATION" ] && mkdir "$0.failed" 2>/dev/null; then exit 1; fi
exec /usr/bin/mv "$@"
`, {mode: 0o700});
    const beforeFailure = await fs.stat(destination);
    await assert.rejects(bundle(linux, {PATH: `${bin}:${process.env.PATH}`, FAIL_DESTINATION: destination}));
    assert.equal((await fs.stat(destination)).ino, beforeFailure.ino);
    assert.equal(await fs.readFile(path.join(destination, 'est-core'), 'utf8'), 'rebuilt');
    const win = runtimeFixture(root, 'win');
    runtimeCheckout(root, win, []);
    await bundle(win);
    await assert.rejects(fs.stat(path.join(destination, 'est-core')), {code: 'ENOENT'});
    await assert.rejects(fs.stat(path.join(destination, runtime, 'gstreamer-1.0/libestnetsim.so')), {code: 'ENOENT'});
    assert.equal(await fs.readFile(path.join(destination, 'gst-lib/x86_64-windows/bin/libgstreamer-1.0-0.dll'), 'utf8'), 'library');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(destination, 'build-inputs.json'))), {
        target: 'win',
        coreSha256: createHash('sha256').update('source-built-core').digest('hex'),
        coreModuleSha256: createHash('sha256').update('application').digest('hex'),
        netsimSha256: createHash('sha256').update('netsim').digest('hex')
    });
    await bundle(linux);
    await assert.rejects(fs.stat(path.join(destination, 'gst-lib/x86_64-windows')), {code: 'ENOENT'});

    // An explicit packaging destination must never be recursively cleared.
    await assert.rejects(run('bash', [path.join(checkout, script), buildRoot], {
        env: {...process.env, TARGET_OS: 'linux'}
    }));
    assert.equal(await fs.readFile(path.join(buildRoot, 'icon.png'), 'utf8'), 'keep');

    await fs.rename(destination, path.join(root, 'saved-runtime'));
    await fs.symlink(path.join(root, 'saved-runtime'), destination, 'dir');
    await assert.rejects(bundle(linux));
    assert.ok((await fs.lstat(destination)).isSymbolicLink());
    assert.equal(await fs.readFile(path.join(root, 'saved-runtime', 'est-core'), 'utf8'), 'rebuilt');
});
