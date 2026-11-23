import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {checkoutPaths,createTransientPaths}=require('../../../common/transient-paths.cjs');
const source=path.resolve(import.meta.dirname,'../../..');

export function clonedTooling() {
    const root=checkoutPaths().temporaryDirectory('est-gui','tool-policy-');
    const files=['common/transient-paths.cjs','common/direct-write.cjs','common/run-tool.cjs','est-gui/build_scripts/run.cjs','est-gui/package.json','est-gui/vite.web.config.mjs','est-gui/electron-builder.yml'];
    for(const file of files){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.copyFileSync(path.join(source,file),path.join(root,file));}
    fs.symlinkSync(path.join(source,'est-gui/node_modules'),path.join(root,'est-gui/node_modules'),'dir');
    const paths=createTransientPaths({anchor:root});
    return {root,paths,runGui:require(path.join(root,'est-gui/build_scripts/run.cjs')).runGui,
        close(){fs.rmSync(paths.base,{recursive:true,force:true});fs.rmSync(root,{recursive:true,force:true});}};
}
