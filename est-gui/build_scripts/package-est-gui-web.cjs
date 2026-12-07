const fs = require('node:fs');
const path = require('node:path');
const AdmZip = require('adm-zip');
const { releasePath, publishRelease } = require('./io-release.cjs');

module.exports = function webZip() {
    const releaseFile = releasePath('web');
    let previousRelease;

    return {
        name: 'effectstreamer-web-zip',
        apply: 'build',
        writeBundle({ dir: siteDirectory }) {
            const zip = new AdmZip();
            const entries = fs.readdirSync(siteDirectory, { recursive: true, withFileTypes: true });
            for (const entry of entries) {
                if (!entry.isFile()) {
                    continue;
                }
                const sourcePath = path.join(entry.parentPath, entry.name);
                const archivePath = path.relative(siteDirectory, sourcePath);
                
                // Keep archived site files readable even with a private build umask
                zip.addFile(archivePath, fs.readFileSync(sourcePath), '', 0o644);
            }

            const archive = zip.toBuffer();
            previousRelease = publishRelease(
                releaseFile,
                stagedPath => fs.writeFileSync(stagedPath, archive),
                previousRelease
            );
        }
    };
};
