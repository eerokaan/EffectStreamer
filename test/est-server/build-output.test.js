const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {checkoutPaths, createTransientPaths} = require('../../common/transient-paths.cjs');

for (const target of ['linux', 'win']) {
    test(`${target} server build publishes only its executable without core or SDK inputs`, t => {
        const checkout = checkoutPaths().temporaryDirectory('est-server', 'build-');
        const paths = createTransientPaths({anchor: checkout});
        t.after(() => {
            fs.rmSync(checkout, {recursive: true, force: true});
            fs.rmSync(paths.base, {recursive: true, force: true});
        });
        const script = 'est-server/build_scripts/build.sh';
        for (const file of [script, 'common/transient-paths.sh']) {
            const copy = path.join(checkout, file);
            fs.mkdirSync(path.dirname(copy), {recursive: true});
            fs.copyFileSync(path.resolve(__dirname, '../..', file), copy);
        }

        const bin = path.join(checkout, 'bin');
        fs.mkdirSync(bin);
        fs.writeFileSync(path.join(bin, 'node'), `#!${process.execPath}
const fs = require('node:fs');
const [command, ...args] = process.argv.slice(2);
if (!process.env.TMPDIR.startsWith(${JSON.stringify(paths.base + '/est-server/runs/')})) process.exit(2);
if (command.includes('/@vercel/ncc/')) {
    const out = args[args.indexOf('-o') + 1];
    fs.mkdirSync(out, {recursive: true});
    fs.writeFileSync(out + '/index.js', 'bundle');
} else if (command === '--experimental-sea-config') {
    const config = JSON.parse(fs.readFileSync(args[0]));
    fs.writeFileSync(config.output, 'test SEA blob');
} else if (command.includes('/postject/')) {
    if (process.env.FAIL_INJECTION) process.exit(7);
    fs.appendFileSync(args[0], fs.readFileSync(args[2]));
} else {
    const result = require('node:child_process').spawnSync(process.execPath, [command, ...args], {stdio: 'inherit'});
    process.exit(result.status ?? 1);
}
`, {mode: 0o700});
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
        const build = (extra = {}) => spawnSync('bash', [script], {cwd: checkout, env: {...env, ...extra}, encoding: 'utf8'});

        const failed = build({FAIL_INJECTION: '1'});
        assert.equal(failed.status, 7, failed.stderr);
        assert.deepEqual(fs.readdirSync(dist).sort(), [other, 'est-config.json'].sort());
        const result = build();
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(fs.readdirSync(dist).sort(), ['est-config.json', 'est-server', 'est-server.exe']);
        const executable = path.join(dist, name);
        assert.ok(fs.readFileSync(executable, 'utf8').endsWith('test SEA blob'));
        if (target === 'linux') fs.accessSync(executable, fs.constants.X_OK);

        fs.writeFileSync(executable, 'existing release');
        const again = build();
        assert.notEqual(again.status, 0);
        assert.match(again.stderr, /overwrite|exist/i);
        assert.equal(fs.readFileSync(executable, 'utf8'), 'existing release');
        assert.equal(fs.readFileSync(path.join(dist, other), 'utf8'), 'other release');
        assert.equal(fs.readFileSync(path.join(dist, 'est-config.json'), 'utf8'), 'original config');
    });
}
