const path = require('node:path');
const { createTransientPaths } = require('./paths-transient.cjs');

function coreEnvironment({ executable, env = process.env, platform = process.platform }) {
    const executableDirectory = path.dirname(path.resolve(executable));
    const paths = createTransientPaths({ anchor: executableDirectory });
    const coreEnv = paths.environment('est-core', env);
    const cacheDirectory = paths.directory('est-core', 'cache', 'gstreamer');
    coreEnv.GST_REGISTRY = path.join(cacheDirectory, `bundled-registry-${platform}.bin`);
    coreEnv.GST_REGISTRY_1_0 = coreEnv.GST_REGISTRY;

    const isWindows = platform === 'win32';
    const architecture = isWindows ? 'x86_64-windows' : 'x86_64-linux-gnu';
    const bundle = path.join(executableDirectory, 'gst-lib', architecture);
    const libraries = path.join(bundle, 'lib');
    const plugins = path.join(libraries, 'gstreamer-1.0');

    for (const suffix of ['', '_1_0']) {
        coreEnv['GST_PLUGIN_PATH' + suffix] = plugins;
        coreEnv['GST_PLUGIN_SYSTEM_PATH' + suffix] = '';
        delete coreEnv['GST_PLUGIN_SCANNER' + suffix];
    }

    coreEnv.GST_REGISTRY_DISABLE = 'yes';

    if (platform === 'linux') {
        coreEnv.LD_LIBRARY_PATH = libraries;
        delete coreEnv.LD_PRELOAD;
        delete coreEnv.LD_AUDIT;
    }
    if (isWindows) coreEnv.PATH = path.join(bundle, 'bin') + ';' + (env.PATH || '');

    return coreEnv;
}

module.exports = { coreEnvironment };
