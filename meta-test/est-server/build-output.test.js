const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {checkoutPaths} = require('../../meta-common/transient-paths.cjs');

function fixture(t) {
    const checkout = checkoutPaths().temporaryDirectory('est-server', 'build-');
    t.after(() => fs.rmSync(checkout, {recursive: true, force: true}));
    fs.chmodSync(checkout, 0o775);
    const script = path.join(checkout, 'est-server/build_scripts/build.sh');
    for (const file of ['est-server/build_scripts/build.sh', 'meta-common/build-paths.sh']) {
        const copy = path.join(checkout, file);
        fs.mkdirSync(path.dirname(copy), {recursive: true});
        fs.copyFileSync(path.resolve(__dirname, '../..', file), copy);
    }
    return {checkout, script};
}

for (const target of ['linux', 'win']) {
    test(`${target} server build publishes only its executable without core or SDK inputs`, t => {
        const {checkout, script} = fixture(t);
        const buildRoot = path.join(checkout, 'est-server/build');
        const ncc = path.join(checkout, 'est-server/node_modules/@vercel/ncc/dist/ncc/cli.js');
        fs.mkdirSync(path.dirname(ncc), {recursive: true});
        fs.writeFileSync(ncc, `
const fs = require('node:fs');
const assert = require('node:assert/strict');
// ncc searches parent configs up to its working directory and refreshes a
// best-effort V8 cache beside its own entry point on exit.
assert.notEqual(process.cwd(), '/', 'ncc needs a project working directory');
const out = process.argv[process.argv.indexOf('-o') + 1];
assert.ok(out.startsWith(${JSON.stringify(buildRoot + '/')}));
fs.mkdirSync(out, {recursive: true});
fs.writeFileSync(out + '/index.js', 'bundle');
try { fs.writeFileSync(__filename + '.cache', 'compiled'); } catch {}
`);

        const bin = path.join(checkout, 'bin');
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, 'node'), `#!${process.execPath}
const fs = require('node:fs');
const assert = require('node:assert/strict');
const [command, ...args] = process.argv.slice(2);
function withinBuild(file) { assert.ok(file.startsWith(${JSON.stringify(buildRoot + '/')}), file); }
for (const name of ['TMPDIR', 'TMP', 'TEMP', 'XDG_CACHE_HOME', 'NODE_COMPILE_CACHE']) withinBuild(process.env[name]);
if (command === '--experimental-sea-config') {
    withinBuild(args[0]);
    const config = JSON.parse(fs.readFileSync(args[0]));
    withinBuild(config.main);
    withinBuild(config.output);
    fs.writeFileSync(config.output, 'test SEA blob');
} else if (command.includes('/postject/')) {
    withinBuild(args[0]);
    withinBuild(args[2]);
    if (process.env.FAIL_INJECTION) process.exit(7);
    fs.appendFileSync(args[0], fs.readFileSync(args[2]));
    if (process.env.PUBLISH_FIRST) fs.writeFileSync(process.env.PUBLISH_FIRST, 'another build');
} else {
    const result = require('node:child_process').spawnSync(process.execPath, [command, ...args], {stdio: 'inherit'});
    process.exit(result.status ?? 1);
}
`, {mode: 0o555});
        fs.writeFileSync(path.join(bin, 'curl'), `#!${process.execPath}
const args = process.argv.slice(2);
require('node:fs').writeFileSync(args[args.indexOf('-o') + 1], 'windows-node');
`, {mode: 0o700});

        const dist = path.join(checkout, 'est-server/dist');
        fs.mkdirSync(dist);
        const name = target === 'linux' ? 'est-server' : 'est-server.exe';
        const other = target === 'linux' ? 'est-server.exe' : 'est-server';
        fs.writeFileSync(path.join(dist, other), 'other release');
        fs.writeFileSync(path.join(dist, 'est-config.json'), 'original config');
        const env = {...process.env, PATH: `${bin}:${process.env.PATH}`, TARGET_OS: target, NODE_VERSION: '22.22.3'};
        delete env.SDK;
        delete env.EST_NETSIM_PLUGIN;
        const build = (extra = {}) => spawnSync('bash', [script], {cwd: '/', env: {...env, ...extra}, encoding: 'utf8'});

        const failed = build({FAIL_INJECTION: '1'});
        assert.equal(failed.status, 7, failed.stderr);
        assert.deepEqual(fs.readdirSync(dist).sort(), [other, 'est-config.json'].sort());
        const result = build();
        assert.equal(result.status, 0, result.stderr);
        assert.equal(fs.existsSync(ncc + '.cache'), false, 'installed tooling must not receive build caches');
        assert.deepEqual(fs.readdirSync(dist).sort(), ['est-config.json', 'est-server', 'est-server.exe']);
        const executable = path.join(dist, name);
        assert.ok(fs.readFileSync(executable, 'utf8').endsWith('test SEA blob'));
        if (target === 'linux') fs.accessSync(executable, fs.constants.X_OK);

        fs.unlinkSync(executable);
        const race = build({PUBLISH_FIRST: executable});
        assert.notEqual(race.status, 0);
        assert.equal(fs.readFileSync(executable, 'utf8'), 'another build');

        fs.writeFileSync(executable, 'existing release');
        const again = build();
        assert.notEqual(again.status, 0);
        assert.match(again.stderr, /overwrite|exist/i);
        assert.equal(fs.readFileSync(executable, 'utf8'), 'existing release');
        assert.equal(fs.readFileSync(path.join(dist, other), 'utf8'), 'other release');
        assert.equal(fs.readFileSync(path.join(dist, 'est-config.json'), 'utf8'), 'original config');
    });
}
test('a symlinked server build root is rejected before creating intermediates', t => {
    const {checkout, script} = fixture(t);
    const outside = path.join(checkout, 'outside');
    fs.mkdirSync(outside);
    fs.symlinkSync(outside, path.join(checkout, 'est-server/build'));
    const result = spawnSync('bash', [script], {cwd: '/', env: {...process.env, TARGET_OS: 'linux'}, encoding: 'utf8'});
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /symlink/i);
    assert.deepEqual(fs.readdirSync(outside), []);
});
