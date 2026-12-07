const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const { buildDirectory, temporaryDirectory, acquireBuildLock } = require('./io-filestructure.cjs');
const { writeFileDirectSync } = require('../../meta-common/etc-directwrite.cjs');
const { spawnTool: spawnProcess } = require('../../meta-common/etc-runtool.cjs');
const { releasePath, checkRelease, publishRelease } = require('./io-release.cjs');

const projectDirectory = path.resolve(__dirname, '..');

const commandOptions = {
    'web-build': {
        flags: ['--watch', '--sourcemap', '--emptyOutDir', '--help', '-h'],
        withValue: ['--mode', '--logLevel']
    },
    'electron-build': {
        flags: ['--watch', '--sourcemap', '--help', '-h'],
        withValue: ['--mode', '--logLevel']
    },
    'electron-dev': {
        flags: ['--rendererOnly', '--help', '-h'],
        withValue: ['--mode', '--logLevel', '--host', '--port']
    },
    'electron-preview': {
        flags: ['--skipBuild', '--help', '-h'],
        withValue: ['--mode', '--logLevel']
    },
    package: { flags: ['--dir', '--help', '-h'], withValue: [] },
    lint: { flags: ['--quiet', '--no-fix', '--help', '-h'], withValue: ['--max-warnings'] }
};

function validateArguments(command, args) {
    const options = commandOptions[command];
    // Skip the package target when checking forwarded options
    const firstOption = command === 'package' ? 1 : 0;
    for (let index = firstOption; index < args.length; index++) {
        const argument = args[index];
        if (command === 'lint' && !argument.startsWith('-')) {
            continue;
        }
        if (options?.flags.includes(argument)) {
            continue;
        }

        const equalsIndex = argument.indexOf('=');
        const option = equalsIndex === -1 ? argument : argument.slice(0, equalsIndex);
        if (!options?.withValue.includes(option)) {
            throw new Error(`Unsupported ${command} argument: ${argument}; output/configuration overrides are managed by EffectStreamer`);
        }

        // Accept option values after a space or an equals sign
        const value = equalsIndex === -1 ? args[++index] : argument.slice(equalsIndex + 1);
        if (!value || value.startsWith('-')) {
            throw new Error(`Unsupported ${command} argument value: ${argument}`);
        }
    }
}

function toolPath(packageName) {
    const manifestPath = require.resolve(`${packageName}/package.json`);
    const { bin } = require(manifestPath);
    const executable = typeof bin === 'string' ? bin : bin[packageName];
    return path.resolve(path.dirname(manifestPath), executable);
}

function writeJson(filePath, contents) {
    writeFileDirectSync(filePath, JSON.stringify(contents, null, 2) + '\n');
}

function prepareApplication() {
    const appDirectory = buildDirectory('app');
    const appModules = path.join(appDirectory, 'node_modules');
    const projectModules = path.join(projectDirectory, 'node_modules');

    try {
        const isLink = fs.lstatSync(appModules).isSymbolicLink();
        if (!isLink || fs.realpathSync(appModules) !== fs.realpathSync(projectModules)) {
            throw new Error('Unexpected temporary application dependencies: ' + appModules);
        }
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
        if (process.platform === 'win32') {
            fs.symlinkSync(projectModules, appModules, 'junction');
        } else {
            fs.symlinkSync(path.relative(appDirectory, projectModules), appModules, 'dir');
        }
    }

    writeJson(path.join(appDirectory, 'package.json'), {
        ...require('../package.json'),
        main: 'out/main/index.js'
    });
    return appDirectory;
}

function writeElectronViteConfig(configDirectory) {
    const configPath = path.join(configDirectory, 'electron.config.cjs');
    const sourceUrl = pathToFileURL(path.join(projectDirectory, 'electron.vite.config.mjs')).href;
    // Load the project ES module from the temporary CommonJS config
    writeFileDirectSync(configPath, `module.exports = async function (env) {
    const { default: config } = await import(${JSON.stringify(sourceUrl)});
    return typeof config === 'function' ? config(env) : config;
};
`);
    return configPath;
}

async function packageDesktop({ target, options, installer, appDirectory, configDirectory, runNode }) {
    const outputDirectory = temporaryDirectory('desktop-package-');
    let keepUnpackedBuild = false;
    try {
        const configPath = path.join(configDirectory, 'electron-builder.json');
        const config = {
            extends: path.join(projectDirectory, 'electron-builder.yml'),
            directories: { output: outputDirectory },
            artifactName: path.basename(releasePath(target)),
            electronDownload: { cache: buildDirectory('cache', 'electron') },
            // Resolve linked dependencies from the installed project
            // Include only the compiled app from the shared build directory
            files: ['package.json', { from: path.join(appDirectory, 'out'), to: 'out' }],
            extraResources: [{ from: path.join(projectDirectory, 'src/shared/public/audio'), to: 'audio' }],
            afterPack: path.join(projectDirectory, 'build_scripts/package-est-core.cjs'),
            npmRebuild: false
        };
        const targetPlatform = target === 'win' ? 'win32' : 'linux';
        if (targetPlatform === process.platform) {
            config.electronDist = path.join(projectDirectory, 'node_modules/electron/dist');
        }
        writeJson(configPath, config);

        const exitCode = await runNode([
            toolPath('electron-builder'),
            `--${target}`,
            '--projectDir', projectDirectory,
            '--config', configPath,
            '--publish', 'never',
            ...options
        ]);
        if (exitCode !== 0) {
            return exitCode;
        }

        if (installer) {
            const builtInstaller = path.join(outputDirectory, path.basename(installer));
            publishRelease(installer, stagedPath => fs.copyFileSync(builtInstaller, stagedPath));
        } else if (options.includes('--dir')) {
            console.log('Unpacked desktop build: ' + outputDirectory);
            keepUnpackedBuild = true;
        }
        return 0;
    } finally {
        if (!keepUnpackedBuild) {
            fs.rmSync(outputDirectory, { recursive: true, force: true });
        }
    }
}

async function runElectron(command, args, configDirectory, env, runNode) {
    const isPackaging = command === 'package';
    const [target, ...packageOptions] = args;
    let installer;
    if (isPackaging) {
        if (!target) {
            throw new Error('Package target is required');
        }
        if (!['linux', 'win'].includes(target)) {
            throw new Error('Package target must be linux or win');
        }
        const skipInstaller = packageOptions.some(option => ['--dir', '--help', '-h'].includes(option));
        if (!skipInstaller) {
            installer = releasePath(target);
            checkRelease(installer);
        }
    }

    const action = {
        'electron-dev': 'dev',
        'electron-preview': 'preview',
        'electron-build': 'build',
        package: 'build'
    }[command];
    if (!action) {
        throw new Error('Unknown GUI command: ' + command);
    }

    const appDirectory = prepareApplication();
    for (const part of ['main', 'preload', 'renderer']) {
        buildDirectory('app', 'out', part);
    }
    const configPath = writeElectronViteConfig(configDirectory);
    env.ELECTRON_ENTRY = appDirectory;
    env.EST_GUI_SOURCE_ROOT = projectDirectory;

    const viteArgs = [toolPath('electron-vite'), action, '--config', configPath];
    if (action === 'build') {
        if (!isPackaging) {
            viteArgs.push(...args);
        }
    } else {
        viteArgs.push('--entry', appDirectory, ...args, '--', '--no-sandbox');
    }

    const exitCode = await runNode(viteArgs);
    if (!isPackaging || exitCode !== 0) {
        return exitCode;
    }
    return packageDesktop({ target, options: packageOptions, installer, appDirectory, configDirectory, runNode });
}

async function runWebBuild(args, runDirectory, env, runNode) {
    if (args.includes('--help') || args.includes('-h')) {
        return runNode([toolPath('vite'), 'build', '--help']);
    }

    checkRelease(releasePath('web'));
    env.EST_GUI_WEB_RELEASE = '1';
    return runNode([
        toolPath('vite'),
        'build',
        '--config', path.join(projectDirectory, 'vite.web.config.mjs'),
        '--configLoader', 'runner',
        '--outDir', path.join(runDirectory, 'web-site'),
        '--emptyOutDir',
        ...args
    ]);
}

function runLint(args, runNode) {
    const cache = path.join(buildDirectory('cache'), 'eslint');
    const existing = fs.lstatSync(cache, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() || existing.nlink !== 1)) throw new Error('Unsafe lint cache: ' + cache);
    return runNode([
        toolPath('eslint'),
        '--cache',
        '--cache-location', cache,
        '--fix',
        '.',
        ...args
    ]);
}

function buildEnvironment(runDirectory) {
    const tmp = path.join(runDirectory, 'tmp');
    fs.mkdirSync(tmp);
    const env = {
        ...process.env,
        TMPDIR: tmp, TMP: tmp, TEMP: tmp, APP_BUILDER_TMP_DIR: tmp,
        XDG_CACHE_HOME: buildDirectory('cache'),
        NODE_COMPILE_CACHE: buildDirectory('cache', 'node'),
        npm_config_cache: buildDirectory('cache', 'npm'),
        ELECTRON_CACHE: buildDirectory('cache', 'electron'),
        ELECTRON_BUILDER_CACHE: buildDirectory('cache', 'electron-builder')
    };
    // Preserve the user runtime directory for Electron development and preview
    if (process.platform === 'win32') env.EST_TRANSIENT_ROOT ??= path.join(os.tmpdir(), 'effectstreamer');
    return env;
}

async function runGui(command, args = [], { spawnTool = spawnProcess } = {}) {
    validateArguments(command, args);
    const isElectron = command.startsWith('electron-') || command === 'package';
    if (!isElectron && command !== 'web-build' && command !== 'lint') {
        throw new Error('Unknown GUI command: ' + command);
    }
    const releaseLock = acquireBuildLock(isElectron ? 'electron' : command === 'lint' ? 'lint' : 'web');
    try {
        const runDirectory = temporaryDirectory('run-');
        try {
            const env = buildEnvironment(runDirectory);
            const runNode = argv => spawnTool(process.execPath, argv, { cwd: projectDirectory, env });
            if (command === 'lint') return await runLint(args, runNode);
            if (isElectron) return await runElectron(command, args, runDirectory, env, runNode);
            return await runWebBuild(args, runDirectory, env, runNode);
        } finally {
            fs.rmSync(runDirectory, { recursive: true, force: true });
        }
    } finally {
        releaseLock();
    }
}

if (require.main === module) {
    runGui(process.argv[2], process.argv.slice(3))
        .then(code => { process.exitCode = code; })
        .catch(error => {
            console.error(error.message);
            process.exitCode = 1;
        });
}

module.exports = { runGui };
