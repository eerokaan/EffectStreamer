const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {coreEnvironment} = require('../../meta-common/core-environment.cjs');

for (const platform of ['linux', 'win32']) {
    test(`${platform} core environment restricts discovery even when the bundle is missing`, () => {
        const executable = path.resolve('absent/est-core');
        const windows = platform === 'win32';
        const runtime = path.join(path.dirname(executable), 'gst-lib', windows ? 'x86_64-windows' : 'x86_64-linux-gnu');
        const env = {
            PATH: '/host/bin', LD_LIBRARY_PATH: '/host/lib', GST_PLUGIN_PATH_1_0: '/host/plugins',
            GST_PLUGIN_SYSTEM_PATH_1_0: '/host/system', GST_PLUGIN_SCANNER_1_0: '/host/scanner',
            GST_REGISTRY_DISABLE: 'no', GST_REGISTRY_1_0: '/host/registry'
        };
        const result = coreEnvironment({executable, platform, env});
        for (const suffix of ['', '_1_0']) {
            assert.equal(result['GST_PLUGIN_PATH' + suffix], path.join(runtime, 'lib/gstreamer-1.0'));
            assert.equal(result['GST_PLUGIN_SYSTEM_PATH' + suffix], '');
            assert.equal(result['GST_PLUGIN_SCANNER' + suffix], undefined);
        }
        assert.equal(result.GST_REGISTRY_DISABLE, 'yes');
        assert.notEqual(result.GST_REGISTRY_1_0, env.GST_REGISTRY_1_0);
        assert.equal(result.GST_REGISTRY_1_0, result.GST_REGISTRY);
        if (windows) assert.ok(result.PATH.startsWith(path.join(runtime, 'bin') + ';'));
        else assert.equal(result.LD_LIBRARY_PATH, path.join(runtime, 'lib'));
        assert.equal(env.GST_REGISTRY_DISABLE, 'no');
    });
}
