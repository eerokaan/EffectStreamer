const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');

function digest(value) {
    return createHash('sha256').update(value).digest('hex').slice(0, 16);
}

function segment(value) {
    if (typeof value !== 'string' || !value || value === '.' || value === '..' || /[/\\\0\r\n]/.test(value)) {
        throw new Error('Unsafe transient path segment');
    }
    return value;
}

function canonicalAnchor(value) {
    const absolute = path.resolve(value);
    try {
        return fs.realpathSync(absolute);
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        const parent = path.dirname(absolute);
        if (parent === absolute) throw error;
        return path.join(canonicalAnchor(parent), path.basename(absolute));
    }
}

function createTransientPaths({ anchor, platform = process.platform, systemTemp, userId } = {}) {
    const windows = platform === 'win32';
    const platformPath = windows ? path.win32 : path.posix;
    let root = '/tmp/effectstreamer';
    if (windows) {
        const inheritedRoot = systemTemp === undefined && process.env.EST_TRANSIENT_ROOT;
        root = inheritedRoot || platformPath.join(systemTemp ?? os.tmpdir(), 'effectstreamer');
    }
    const identity = userId ?? (windows ? os.userInfo().username : process.getuid());
    const userDirectory = windows ? 'user-' + digest(String(identity)) : 'uid-' + identity;
    const base = platformPath.join(root, userDirectory, digest(canonicalAnchor(anchor)));

    function insideBase(value) {
        return value.startsWith(base + platformPath.sep);
    }

    function checkDirectory(directory) {
        const stat = fs.lstatSync(directory);
        const sharedRoot = directory === root && stat.uid === 0 && (stat.mode & 0o1000);
        const permissionsAllowed = windows || sharedRoot ||
            (stat.uid === process.getuid() && (stat.mode & 0o022) === 0);
        if (stat.isSymbolicLink() || !stat.isDirectory() || !permissionsAllowed) {
            throw new Error('Unsafe transient directory ownership, permissions, or symlink: ' + directory);
        }
    }

    function* pathsFromRoot(destination) {
        let current = root;
        yield current;
        for (const part of platformPath.relative(root, destination).split(platformPath.sep)) {
            if (!part) continue;
            current = platformPath.join(current, part);
            yield current;
        }
    }

    function ensureDirectory(directory) {
        if (directory !== base && !insideBase(directory)) {
            throw new Error('Output is outside the private managed transient namespace: ' + directory);
        }
        for (const current of pathsFromRoot(directory)) {
            try {
                fs.mkdirSync(current, { mode: 0o700 });
            } catch (error) {
                if (error.code !== 'EEXIST') throw error;
            }
            checkDirectory(current);
        }
        return directory;
    }

    function assertManagedOutput(value) {
        const resolved = platformPath.resolve(value);
        if (!insideBase(resolved)) {
            throw new Error('Output must be inside the private managed transient namespace: ' + base);
        }
        for (const current of pathsFromRoot(resolved)) {
            let stat;
            try {
                stat = fs.lstatSync(current);
            } catch (error) {
                if (error.code === 'ENOENT') continue;
                throw error;
            }
            if (stat.isSymbolicLink()) throw new Error('Unsafe transient output symlink: ' + current);
            if (current !== resolved || stat.isDirectory()) checkDirectory(current);
        }
        return resolved;
    }

    const paths = {
        root,
        base,
        path(component, ...parts) {
            return platformPath.join(base, ...[component, ...parts].map(segment));
        },
        directory(component, ...parts) {
            return ensureDirectory(paths.path(component, ...parts));
        },
        assertManagedOutput,
        temporaryDirectory(component, prefix) {
            const runs = paths.directory(component, 'runs');
            const directory = fs.mkdtempSync(platformPath.join(runs, segment(prefix)));
            fs.chmodSync(directory, 0o700);
            return directory;
        },
        environment(component, env = process.env, runDirectory) {
            let run = runDirectory || env.EST_TRANSIENT_RUN_DIR;
            if (!run || !insideBase(platformPath.resolve(run))) {
                if (runDirectory) throw new Error('Run directory is outside the managed namespace');
                run = paths.temporaryDirectory(component, 'run-');
            }
            run = ensureDirectory(assertManagedOutput(run));
            const temporary = ensureDirectory(platformPath.join(run, 'tmp'));
            return {
                ...env,
                EST_TRANSIENT_ROOT: root,
                EST_TRANSIENT_RUN_DIR: run,
                TMPDIR: temporary,
                TMP: temporary,
                TEMP: temporary,
                XDG_CACHE_HOME: paths.directory(component, 'cache'),
                NODE_COMPILE_CACHE: paths.directory(component, 'cache', 'node'),
            };
        },
        acquireLock(component, name) {
            const lock = platformPath.join(paths.directory(component, 'locks'), segment(name) + '.lock');
            try {
                fs.mkdirSync(lock, { mode: 0o700 });
            } catch (error) {
                if (error.code === 'EEXIST') {
                    throw new Error('Build lock exists: ' + lock + '; stop the owner or remove this stale lock after confirming it is inactive');
                }
                throw error;
            }

            let owned = true;
            return () => {
                if (owned) {
                    fs.rmdirSync(lock);
                    owned = false;
                }
            };
        },
        acquireProcessLock(component, name) {
            const lock = platformPath.join(paths.directory(component, 'locks'), segment(name) + '.process-lock');
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    fs.mkdirSync(lock, { mode: 0o700 });
                    const owner = platformPath.join(lock, String(process.pid));
                    fs.mkdirSync(owner, { mode: 0o700 });

                    let owned = true;
                    function release() {
                        if (!owned) return;
                        owned = false;
                        process.off('exit', release);
                        fs.rmdirSync(owner);
                        fs.rmdirSync(lock);
                    }
                    process.once('exit', release);
                    return release;
                } catch (error) {
                    if (error.code !== 'EEXIST') throw error;
                }

                // Retry once if the single recorded owner is no longer running.
                checkDirectory(lock);
                const owners = fs.readdirSync(lock);
                if (attempt !== 0 || owners.length !== 1 || !/^[1-9]\d*$/.test(owners[0])) {
                    throw new Error('Another instance holds the state lock: ' + lock);
                }
                if (isProcessAlive(Number(owners[0]))) {
                    throw new Error('Another instance holds the state lock: ' + lock);
                }
                const owner = platformPath.join(lock, owners[0]);
                checkDirectory(owner);
                fs.rmdirSync(owner);
                fs.rmdirSync(lock);
            }
            throw new Error('Could not acquire state lock: ' + lock);
        },
    };
    return paths;
}

function isProcessAlive(pid) {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        if (error.code === 'ESRCH') return false;
        if (error.code === 'EPERM') return true;
        throw error;
    }
}

function checkoutPaths() {
    return createTransientPaths({ anchor: path.resolve(__dirname, '..') });
}

if (require.main === module) {
    try {
        const [command, component, ...parts] = process.argv.slice(2);
        if (command !== 'path') throw new Error('Usage: paths-transient.cjs path COMPONENT SEGMENTS...');
        console.log(checkoutPaths().path(component, ...parts));
    } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
    }
}

module.exports = { createTransientPaths, checkoutPaths };
