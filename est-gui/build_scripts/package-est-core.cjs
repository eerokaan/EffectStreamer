const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { once } = require('node:events');
const { promisify } = require('node:util');

const run = promisify(execFile);
const bundleScript = path.resolve(__dirname, '../../est-core/build_scripts/bundle.sh');

async function copyPrebuiltResources(sourceDirectory, destination, target) {
    let directory;
    try {
        if (process.platform === 'linux') {
            // Resolve aliases even while the runtime directory is being replaced
            // Use the parent lock from the checkout that supplied the runtime
            const {stdout} = await run('realpath', ['-mz', '--', sourceDirectory]);
            const source = stdout.slice(0, -1);
            const lockDirectory = source.endsWith('/est-gui/build/runtime') ? path.dirname(source) : source;
            directory = await fs.open(lockDirectory, 'r');
            // Keep the shared lock until the directory descriptor closes
            const lock = spawn('flock', ['--shared', '3'], { stdio: ['ignore', 'ignore', 'inherit', directory.fd] });
            const [status] = await once(lock, 'exit');
            if (status !== 0) throw new Error('Could not lock bundle: ' + sourceDirectory);
        }
        const files = await fs.readdir(sourceDirectory);
        if (files.includes('.bundle-pending')) throw new Error('Unfinished bundle: rerun bundle.sh');
        if (files.includes('.bundle-files')) {
            // Copy only listed files from older bundles that shared a directory
            const manifestPath = path.join(sourceDirectory, '.bundle-files');
            await run('rsync', ['-a', '--from0', '--files-from=' + manifestPath,
                '--', path.resolve(sourceDirectory) + '/', destination + '/']);
        } else {
            await verifyRuntimeFiles(sourceDirectory, target);
            await fs.cp(path.resolve(sourceDirectory), destination, { recursive: true, dereference: true });
        }
    } finally {
        await directory?.close();
    }
}

async function verifyRuntimeFiles(resourceDirectory, target) {
    const windows = target === 'win';
    const coreExecutable = windows ? 'est-core.exe' : 'est-core';
    const targetTriple = windows ? 'x86_64-windows' : 'x86_64-linux-gnu';
    const netsimPlugin = windows ? 'libestnetsim.dll' : 'libestnetsim.so';
    const pluginDirectory = path.join(resourceDirectory, 'gst-lib', targetTriple, 'lib/gstreamer-1.0');

    await fs.access(path.join(resourceDirectory, coreExecutable));
    await fs.access(path.join(pluginDirectory, netsimPlugin));
}

module.exports = async function afterPack(context) {
    const target = context.electronPlatformName === 'win32' ? 'win' : context.electronPlatformName;
    if (!['linux', 'win'].includes(target)) {
        throw new Error('Native packaging supports Linux and Windows only');
    }

    const prebuiltDirectory = process.env.EST_GUI_CORE_RESOURCES;
    const destination = path.join(context.appOutDir, 'resources', 'est-core');
    await fs.mkdir(path.dirname(destination), { recursive: true });
    try {
        await fs.mkdir(destination, { mode: 0o700 });
    } catch (error) {
        if (error.code === 'EEXIST') {
            throw new Error('Refusing to overwrite existing resources: ' + destination);
        }
        throw error;
    }

    try {
        if (prebuiltDirectory) {
            await copyPrebuiltResources(prebuiltDirectory, destination, target);
            await verifyRuntimeFiles(destination, target);
            return;
        }

        await run('bash', [bundleScript, destination], {
            env: { ...process.env, TARGET_OS: target }
        });
    } catch (error) {
        try {
            await fs.rmdir(destination);
        } catch {
            error.message += '; incomplete resources may remain at ' + destination;
        }
        throw error;
    }
};
