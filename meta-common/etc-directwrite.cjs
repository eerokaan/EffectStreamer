const fs = require('node:fs');
const path = require('node:path');

const pendingWrites = new Map();
const { O_WRONLY, O_CREAT, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
const openFlags = O_WRONLY | O_CREAT | (O_NOFOLLOW || 0) | (O_NONBLOCK || 0);

function assertRegularFile(stat) {
    if (!stat.isFile() || stat.nlink !== 1) {
        throw new Error('Direct-save destination must be a regular, non-symlink, non-hardlinked file');
    }
}

function destinationKey(destination) {
    const directory = fs.realpathSync(path.dirname(path.resolve(destination)));
    return path.join(directory, path.basename(destination));
}

async function performWrite(destination, contents, { mode = 0o600, flush = false } = {}) {
    try {
        assertRegularFile(await fs.promises.lstat(destination));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }

    const file = await fs.promises.open(destination, openFlags, mode);
    try {
        assertRegularFile(await file.stat());
        await file.chmod(mode);
        await file.truncate(0);
        await file.writeFile(contents);
        if (flush) await file.sync();
    } finally {
        await file.close();
    }
}

async function writeFileDirect(destination, contents, options = {}) {
    const key = destinationKey(destination);
    const previous = pendingWrites.get(key) || Promise.resolve();

    // A previous failure belongs to its caller; later writes can still proceed
    const current = previous.catch(() => {}).then(() => performWrite(destination, contents, options));
    pendingWrites.set(key, current);

    try {
        await current;
    } finally {
        if (pendingWrites.get(key) === current) pendingWrites.delete(key);
    }
}

function writeFileDirectSync(destination, contents, { mode = 0o600, flush = false } = {}) {
    if (pendingWrites.has(destinationKey(destination))) {
        throw new Error('A direct save is in progress for this destination');
    }
    try {
        assertRegularFile(fs.lstatSync(destination));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }

    const file = fs.openSync(destination, openFlags, mode);
    try {
        assertRegularFile(fs.fstatSync(file));
        fs.fchmodSync(file, mode);
        fs.ftruncateSync(file, 0);
        fs.writeFileSync(file, contents);
        if (flush) fs.fsyncSync(file);
    } finally {
        fs.closeSync(file);
    }
}

module.exports = { writeFileDirect, writeFileDirectSync };
