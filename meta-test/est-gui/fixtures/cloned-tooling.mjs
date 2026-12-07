import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {checkoutPaths}=require('../../../meta-common/paths-transient.cjs');
const source=path.resolve(import.meta.dirname,'../../..');

export function clonedTooling({version} = {}) {
    const root=checkoutPaths().temporaryDirectory('est-gui','tool-policy-');
    const files=['meta-common/paths-transient.cjs','meta-common/etc-directwrite.cjs','meta-common/etc-runtool.cjs','est-gui/build_scripts/io-filestructure.cjs','est-gui/build_scripts/main.cjs','est-gui/build_scripts/io-release.cjs','est-gui/build_scripts/package-est-gui-web.cjs','est-gui/package.json','est-gui/vite.web.config.mjs','est-gui/electron.vite.config.mjs','est-gui/electron-builder.yml'];
    for(const file of files){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.copyFileSync(path.join(source,file),path.join(root,file));}
    if (version) {
        const manifest = path.join(root, 'est-gui/package.json');
        fs.writeFileSync(manifest, JSON.stringify({...JSON.parse(fs.readFileSync(manifest)), version}));
    }
    fs.symlinkSync(path.join(source,'est-gui/node_modules'),path.join(root,'est-gui/node_modules'),'dir');
    return {root,runGui:require(path.join(root,'est-gui/build_scripts/main.cjs')).runGui,
        close(){fs.rmSync(root,{recursive:true,force:true});}};
}
