const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync, execFileSync} = require('node:child_process');
const {runtimeFixture} = require('./fixtures/runtime-sdk.cjs');
const {checkoutPaths} = require('../../meta-common/paths-transient.cjs');
const repo = path.resolve(__dirname, '../..');
const productionScript = 'est-core/build_scripts/build.sh';
const testScript = 'meta-test/est-core/build.sh';

function fixture(t) {
    const root = checkoutPaths().temporaryDirectory('est-core', 'compiler-');
    t.after(() => fs.rmSync(root, {recursive: true, force: true}));
    const checkout = path.join(root, 'shared checkout');
    for (const file of [productionScript, testScript, 'meta-common/paths-build.sh', 'meta-common/gstreamer-plugins.txt', 'meta-common/gstreamer-libraries.txt', 'est-core/build_scripts/runtime-unpack.sh']) {
        const copy = path.join(checkout, file);
        fs.mkdirSync(path.dirname(copy), {recursive: true});
        fs.copyFileSync(path.join(repo, file), copy);
    }
    fs.chmodSync(checkout, 0o775);
    fs.mkdirSync(path.join(checkout, 'meta-test/est-core/fixtures'));
    for (const target of ['linux','win']) {
        const fixture = runtimeFixture(root, target);
        const directory = path.join(checkout, 'est-gui/build', target);
        fs.mkdirSync(directory, {recursive: true});
        execFileSync('zip', ['-qr', path.join(directory, 'gst-lib.zip'), 'gst-lib'], {cwd: fixture.directory});
    }
    fs.mkdirSync(path.join(root, 'sdk/include/gstreamer-1.0'), {recursive: true});
    const bin = path.join(root, 'bin');
    fs.mkdirSync(bin);
    const compiler = path.join(bin, 'compiler');
    fs.writeFileSync(compiler, `#!${process.execPath}
const args = process.argv.slice(2);
const {TMPDIR, TMP, TEMP, XDG_CACHE_HOME} = process.env;
require('node:fs').writeFileSync(args.at(-1), JSON.stringify({args, scratch: [TMPDIR, TMP, TEMP, XDG_CACHE_HOME]}));
`, {mode: 0o700});
    fs.writeFileSync(path.join(bin, 'pkg-config'), '#!/usr/bin/env bash\nif [[ "$1" == --modversion ]]; then echo 1.28.9; fi\n', {mode: 0o700});
    const env = {...process.env, TARGET_OS: 'linux', SDK: path.join(root, 'sdk'), CC: compiler, PATH: `${bin}:${process.env.PATH}`};
    delete env.EST_CORE_OUTPUT;
    const run = (script, extra = {}) => spawnSync('bash', [path.join(checkout, script)], {cwd: '/', env: {...env, ...extra}, encoding: 'utf8'});
    return {root, checkout, build: path.join(checkout, 'est-core/build'), run};
}
for (const target of ['linux', 'win']) {
    test(`${target} core, peer and compiler scratch live under the checkout's est-core/build`, t => {
        const f = fixture(t);
        const result = f.run(testScript, {TARGET_OS: target});
        assert.equal(result.status, 0, result.stderr);
        const suffix = target === 'win' ? '.exe' : '';
        const platform = target === 'win' ? 'windows' : 'linux';
        const src = path.join(f.checkout, 'est-core/src');
        for (const name of ['est-core', 'webrtc-peer']) {
            const binary = path.join(f.build, target, name + suffix);
            const startArgs = JSON.parse(fs.readFileSync(binary, 'utf8')).args;
            assert.ok(startArgs.includes(path.join(src, `platform/${platform}-start.c`)), `${name}: missing ${platform} entry point`);
            assert.equal(startArgs.includes('-static'), target === 'linux');
            const loader = target === 'linux' ? path.join(f.build, target, 'gst-lib/est-runtime-loader') : binary;
            const loaderArgs = JSON.parse(fs.readFileSync(loader, 'utf8')).args;
            assert.ok(loaderArgs.includes(path.join(src, 'launcher.c')), `${name}: missing shared launcher`);
            assert.ok(loaderArgs.includes(path.join(src, `platform/${platform}-loader.c`)), `${name}: missing ${platform} loader`);
            assert.ok(!loaderArgs.includes('-static'));
            const module = path.join(f.build, target, 'gst-lib', name + (target === 'win' ? '.dll' : '.so'));
            const {args, scratch} = JSON.parse(fs.readFileSync(module, 'utf8'));
            for (const dir of scratch) assert.ok(dir.startsWith(f.build + '/'), dir);
            if (name === 'webrtc-peer') {
                for (const src of ['webrtc-peer.c', 'peer-support.c']) assert.ok(args.includes(path.join(f.checkout, 'meta-test/est-core/fixtures', src)));
            }
        }
    });
}
test('the production build compiles only the application', t => {
    const f = fixture(t);
    const result = f.run(productionScript, {EST_BUILD_TEST_PEER: '1'});
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(path.join(f.build, 'linux')).sort(), ['est-core', 'gst-lib']);
});
test('an explicit output with spaces puts its peer alongside it; escapes are refused', t => {
    const f = fixture(t);
    const directory = path.join(f.build, 'space here');
    const result = f.run(testScript, {EST_CORE_OUTPUT: path.join(directory, 'custom-core')});
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(fs.readdirSync(directory).sort(), ['custom-core', 'gst-lib', 'webrtc-peer']);
    const escaped = f.run(testScript, {EST_CORE_OUTPUT: `${f.build}/../escaped`});
    assert.notEqual(escaped.status, 0);
    assert.equal(fs.existsSync(path.join(f.build, '../escaped')), false);
});
test('a second stable-output build refuses the existing checkout build lock', t => {
    const f = fixture(t);
    fs.mkdirSync(path.join(f.build, 'locks/linux.lock'), {recursive: true});
    const result = f.run(testScript);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /lock/i);
    assert.equal(fs.existsSync(path.join(f.build, 'linux/est-core')), false);
});
test('a failed compile leaves the previous development runtime with its executable', t => {
    const f = fixture(t);
    const good = f.run(productionScript);
    assert.equal(good.status, 0, good.stderr);
    const member = 'gst-lib/x86_64-linux-gnu/lib/libgstreamer-1.0.so.0';
    const input = path.join(f.root, 'archive-linux');
    fs.writeFileSync(path.join(input, member), 'replacement engine');
    execFileSync('zip', ['-q', path.join(f.checkout, 'est-gui/build/linux/gst-lib.zip'), member], {cwd: input});
    assert.notEqual(f.run(productionScript, {CC: '/bin/false'}).status, 0);
    assert.equal(fs.readFileSync(path.join(f.build, 'linux', member), 'utf8'), 'library');
});
for (const link of ['', 'runs', 'locks', 'linux', 'linux/est-core', 'linux/webrtc-peer']) {
    test(`the core build refuses a symlink at build/${link}`, t => {
        const f = fixture(t);
        const outside = path.join(f.root, 'outside');
        fs.mkdirSync(outside);
        const pointsTo = link.includes('/') ? path.join(outside, 'binary') : outside;
        const location = path.join(f.build, link);
        fs.mkdirSync(path.dirname(location), {recursive: true});
        fs.symlinkSync(pointsTo, location);
        const result = f.run(testScript);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, /symlink/i);
        assert.deepEqual(fs.readdirSync(outside), []);
    });
}
test('rebuilding an output with another hard link does not change the other file', t => {
    const f = fixture(t);
    const outside = path.join(f.root, 'keep');
    fs.writeFileSync(outside, 'original');
    fs.mkdirSync(path.join(f.build, 'linux'), {recursive: true});
    fs.linkSync(outside, path.join(f.build, 'linux/est-core'));
    const result = f.run(productionScript);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(outside, 'utf8'), 'original');
    assert.notEqual(fs.readFileSync(path.join(f.build, 'linux/est-core'), 'utf8'), 'original');
});
test('custom test homes create private intermediate directories inside the managed namespace',t=>{
    const f=fixture(t),root=path.join(f.root,'override','nested'),old=process.env.EST_TEST_TMP;
    process.env.EST_TEST_TMP=root;
    try {
        const home=require('./fixtures.cjs').temporaryHome(t);
        assert.ok(home.startsWith(root+path.sep));assert.equal(fs.statSync(path.dirname(root)).mode & 0o777,0o700);
    } finally {if(old===undefined)delete process.env.EST_TEST_TMP;else process.env.EST_TEST_TMP=old;}
});
