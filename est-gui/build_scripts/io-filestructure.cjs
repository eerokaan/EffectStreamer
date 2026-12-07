const fs = require('node:fs');
const path = require('node:path');

const projectDirectory = path.resolve(__dirname, '..');

function segment(value) {
    if (typeof value !== 'string' || !value || value === '.' || value === '..' || /[/\\:\0]/.test(value)) {
        throw new Error('Invalid build path component: ' + value);
    }
    return value;
}

function buildDirectory(...parts) {
    let directory = projectDirectory;
    for (const part of ['build', ...parts]) {
        directory = path.join(directory, segment(part));
        try {
            fs.mkdirSync(directory, { mode: 0o700 });
        } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            // Allow directories owned by another user in a shared checkout
            // Reject symlinks and other entries that are not directories
            if (!fs.lstatSync(directory).isDirectory()) throw new Error('Unsafe build directory: ' + directory);
        }
    }
    return directory;
}

function temporaryDirectory(prefix) {
    return fs.mkdtempSync(path.join(buildDirectory('runs'), segment(prefix)));
}

function acquireBuildLock(name) {
    const lock = path.join(buildDirectory('locks'), segment(name) + '.lock');
    try {
        fs.mkdirSync(lock, { mode: 0o700 });
    } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        throw new Error('Build lock exists: ' + lock + '; stop the owner or remove this stale lock after confirming it is inactive');
    }
    return () => fs.rmdirSync(lock);
}

module.exports = { buildDirectory, temporaryDirectory, acquireBuildLock };
