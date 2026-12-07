const fs = require('node:fs');
const path = require('node:path');
const { createTransientPaths } = require('./paths-transient.cjs');

function coreEnvironment({ executable, env = process.env, platform = process.platform }) {
    const executableDirectory = path.dirname(path.resolve(executable));
    const paths = createTransientPaths({ anchor: executableDirectory });
    const coreEnv = paths.environment('est-core', env);
    const cacheDirectory = paths.directory('est-core', 'cache', 'gstreamer');
    coreEnv.GST_REGISTRY = path.join(cacheDirectory, `registry-${platform}.bin`);
    coreEnv.GST_REGISTRY_1_0 = coreEnv.GST_REGISTRY;

    const isWindows = platform === 'win32';
    const architecture = isWindows ? 'x86_64-windows' : 'x86_64-linux-gnu';
    const bundle = path.join(executableDirectory, 'gst-lib', architecture);
    const libraries = path.join(bundle, 'lib');
    const plugins = path.join(libraries, 'gstreamer-1.0');
    if (!fs.existsSync(plugins)) return coreEnv;

    coreEnv.GST_PLUGIN_PATH = plugins;
    coreEnv.GST_PLUGIN_SYSTEM_PATH = plugins;
    if (platform === 'linux') coreEnv.LD_LIBRARY_PATH = libraries;
    if (isWindows) coreEnv.PATH = path.join(bundle, 'bin') + ';' + (env.PATH || '');

    const scannerName = isWindows ? 'gst-plugin-scanner.exe' : 'gst-plugin-scanner';
    const scanner = path.join(bundle, 'libexec', 'gstreamer-1.0', scannerName);
    delete coreEnv.GST_PLUGIN_SCANNER;
    if (fs.existsSync(scanner)) coreEnv.GST_PLUGIN_SCANNER = scanner;

    return coreEnv;
}

module.exports = { coreEnvironment };
