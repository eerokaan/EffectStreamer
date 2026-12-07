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
const script = 'est-core/build_scripts/bundle.sh';

test('rerunning the runtime bundle recreates the output directory, including across targets', async t => {
    const root = checkoutPaths().temporaryDirectory('est-core', 'bundle-');
    t.after(() => fs.rm(root, {recursive: true, force: true}));
    const linux = runtimeFixture(root);
    const {checkout} = runtimeCheckout(root, linux, [script]);
    const buildRoot = path.join(checkout, 'est-gui', 'build');
    const destination = path.join(buildRoot, 'runtime');
    const bundle = ({target, sdk, netsimPlugin}, env = {}) => run('bash', [path.join(checkout, script)], {
        cwd: root,
        env: {...process.env, TARGET_OS: target, SDK: sdk, EST_NETSIM_PLUGIN: netsimPlugin, ...env}
    });
    const runtime = 'gst-lib/x86_64-linux-gnu/lib';
    const license = path.join(linux.sdk, 'share/licenses/example');
    await fs.mkdir(license, {recursive: true});
    await fs.writeFile(path.join(license, 'COPYING'), 'old license');
    await fs.chmod(license, 0o555);
    await fs.symlink('libruntime.so.0', path.join(linux.sdk, 'lib/x86_64-linux-gnu/libruntime.so'));
    await bundle(linux);
    await fs.chmod(license, 0o755);
    await fs.writeFile(path.join(buildRoot, 'icon.png'), 'keep');
    const originalDirectory = await fs.open(destination);
    t.after(() => originalDirectory.close());
    assert.ok((await fs.lstat(path.join(destination, runtime, 'libruntime.so'))).isFile());
    await fs.writeFile(path.join(destination, '.notes'), 'keep');
    await fs.writeFile(path.join(destination, runtime, 'extra.so'), 'also keep');
    await fs.unlink(path.join(linux.sdk, 'lib/x86_64-linux-gnu/libruntime.so'));
    await fs.unlink(path.join(license, 'COPYING'));
    await fs.rmdir(license);
    await fs.writeFile(license, 'new license');
    await fs.writeFile(path.join(checkout, 'est-core', 'build', 'linux', 'est-core'), 'rebuilt');
    await bundle(linux);
    assert.notEqual((await fs.stat(destination)).ino, (await originalDirectory.stat()).ino);
    assert.deepEqual((await fs.readdir(destination)).sort(), ['build-inputs.json', 'est-core', 'gst-lib']);
    await assert.rejects(fs.stat(path.join(destination, runtime, 'extra.so')), {code: 'ENOENT'});
    assert.equal(await fs.readFile(path.join(buildRoot, 'icon.png'), 'utf8'), 'keep');
    assert.equal(await fs.readFile(path.join(destination, 'est-core'), 'utf8'), 'rebuilt');
    assert.equal(await fs.readFile(path.join(destination, 'gst-lib/x86_64-linux-gnu/licenses/example'), 'utf8'), 'new license');
    await assert.rejects(fs.stat(path.join(destination, runtime, 'libruntime.so')), {code: 'ENOENT'});

    await assert.rejects(bundle({...linux, netsimPlugin: path.join(root, 'missing')}));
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
    assert.equal(await fs.readFile(path.join(destination, 'gst-lib/x86_64-windows/bin/runtime.dll'), 'utf8'), 'library');
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(destination, 'build-inputs.json'))), {
        target: 'win',
        coreSha256: createHash('sha256').update('source-built-core').digest('hex'),
        netsimSha256: createHash('sha256').update('netsim').digest('hex')
    });
    await bundle(linux);
    await assert.rejects(fs.stat(path.join(destination, 'gst-lib/x86_64-windows')), {code: 'ENOENT'});

    // An explicit packaging destination must never be recursively cleared.
    await assert.rejects(run('bash', [path.join(checkout, script), buildRoot], {
        env: {...process.env, TARGET_OS: 'linux', SDK: linux.sdk, EST_NETSIM_PLUGIN: linux.netsimPlugin}
    }));
    assert.equal(await fs.readFile(path.join(buildRoot, 'icon.png'), 'utf8'), 'keep');

    await fs.rename(destination, path.join(root, 'saved-runtime'));
    await fs.symlink(path.join(root, 'saved-runtime'), destination, 'dir');
    await assert.rejects(bundle(linux));
    assert.ok((await fs.lstat(destination)).isSymbolicLink());
    assert.equal(await fs.readFile(path.join(root, 'saved-runtime', 'est-core'), 'utf8'), 'rebuilt');
});
