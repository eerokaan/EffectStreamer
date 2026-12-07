const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { displayName, version } = require('../package.json');
const { temporaryDirectory } = require('./io-filestructure.cjs');

function releasePath(target) {
    const suffix = {
        linux: 'Linux.AppImage',
        win: 'Windows.exe',
        web: 'Web.zip'
    }[target];
    const filename = `${displayName}-${version}-${suffix}`;
    if (!suffix || /[/\\]/.test(filename)) {
        throw new Error('Invalid GUI release name: ' + filename);
    }
    return path.resolve(__dirname, '../dist', filename);
}

function matchesPreviousRelease(existing, previous) {
    return previous &&
        existing.dev === previous.dev &&
        existing.ino === previous.ino &&
        existing.mtimeNs === previous.mtimeNs;
}

function checkRelease(destination, previousRelease) {
    const distDirectory = path.dirname(destination);
    try {
        fs.mkdirSync(distDirectory, { mode: 0o700 });
    } catch (error) {
        if (error.code !== 'EEXIST') {
            throw error;
        }
        if (!fs.lstatSync(distDirectory).isDirectory()) {
            throw new Error('Unsafe distribution directory: ' + distDirectory);
        }
    }

    const existing = fs.lstatSync(destination, { bigint: true, throwIfNoEntry: false });
    if (existing && !matchesPreviousRelease(existing, previousRelease)) {
        throw new Error(`Refusing to overwrite existing release: ${destination}; move it before rebuilding`);
    }
    return existing;
}

function publishRelease(destination, writeArtifact, previousRelease) {
    checkRelease(destination, previousRelease);
    const stagingDirectory = temporaryDirectory('publish-');
    const stagedArtifact = path.join(stagingDirectory, 'artifact');
    try {
        if (fs.statSync(stagingDirectory).dev !== fs.statSync(path.dirname(destination)).dev) {
            throw new Error('Publishing a release requires build and dist on the same filesystem');
        }
        writeArtifact(stagedArtifact);

        const existing = checkRelease(destination, previousRelease);
        if (existing) {
            // Replace only the unchanged release from this watch session
            fs.renameSync(stagedArtifact, destination);
        } else if (process.platform === 'linux') {
            // Move without overwriting on Linux filesystems that lack hard links
            // The staged file remains if another publisher claimed the destination
            execFileSync('mv', ['-nT', '--', stagedArtifact, destination]);
            if (fs.existsSync(stagedArtifact)) {
                throw new Error('Refusing to overwrite existing release: ' + destination);
            }
        } else {
            // A hard link succeeds only if the destination is still free
            fs.linkSync(stagedArtifact, destination);
        }

        console.log('Built ' + destination);
        return fs.lstatSync(destination, { bigint: true });
    } finally {
        fs.rmSync(stagingDirectory, { recursive: true, force: true });
    }
}

module.exports = { releasePath, checkRelease, publishRelease };
