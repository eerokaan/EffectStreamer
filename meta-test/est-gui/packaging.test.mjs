import {it,expect} from 'vitest';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {getCoreSpawnOptions} from '../../est-gui/src/main/lib/coreProcess.js';
import {clonedTooling} from './fixtures/cloned-tooling.mjs';
const require=createRequire(import.meta.url),guiRequire=createRequire(new URL('../../est-gui/package.json',import.meta.url));
const {checkoutPaths}=require('../../meta-common/paths-transient.cjs');
const {runtimeFixture,runtimeCheckout}=require('../est-core/fixtures/runtime-sdk.cjs');
const {corePath}=require('../est-core/fixtures.cjs');

it('native launch selects the core from the application resources',()=>{
    const base=path.join(import.meta.dirname,'application-resources','est-core');
    const filename=process.platform==='win32'?'est-core.exe':'est-core';
    expect(getCoreSpawnOptions('receiver',{base}).executable).toBe(path.join(base,filename));
});

it('native packaging refuses a missing archive rather than silently shipping tracked binaries',async()=>{
    const names=['SDK','EST_NETSIM_PLUGIN','EST_GUI_CORE_RESOURCES'];
    const original=Object.fromEntries(names.map(name=>[name,process.env[name]]));
    const root=checkoutPaths().temporaryDirectory('est-gui','pack-missing-');
    const {checkout,archive}=runtimeCheckout(root,runtimeFixture(root),['est-gui/build_scripts/package-est-core.cjs','est-core/build_scripts/runtime-bundle.sh']);
    const afterPack=require(path.join(checkout,'est-gui/build_scripts/package-est-core.cjs'));
    try {
        for(const name of names)delete process.env[name];
        await fs.unlink(archive);
        await expect(afterPack({electronPlatformName:'linux',appOutDir:root,packager:{config:{}}})).rejects.toThrow(/gst-lib\.zip/);
        await expect(fs.access(path.join(root,'resources/est-core'))).rejects.toMatchObject({code:'ENOENT'});
    }
    finally {await fs.rm(root,{recursive:true,force:true});for(const [name,value] of Object.entries(original)){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
for(const target of ['linux','win'])it(`${target} packaged native resources are written into their actual destination`,async()=>{
    const root=checkoutPaths().temporaryDirectory('est-gui','pack-native-'),input=runtimeFixture(root,target);
    const {checkout}=runtimeCheckout(root,input,['est-gui/build_scripts/package-est-core.cjs','est-core/build_scripts/runtime-bundle.sh']);
    const afterPack=require(path.join(checkout,'est-gui/build_scripts/package-est-core.cjs'));
    const names=['SDK','EST_NETSIM_PLUGIN','EST_GUI_CORE_RESOURCES'],original=Object.fromEntries(names.map(name=>[name,process.env[name]]));
    try {
        for(const name of names)delete process.env[name];
        const appOutDir=path.join(root,'app');await fs.mkdir(path.join(appOutDir,'resources'),{recursive:true});
        await afterPack({electronPlatformName:target==='win'?'win32':'linux',appOutDir});
        expect(await fs.readFile(path.join(appOutDir,'resources/est-core/est-core'+(target==='win'?'.exe':'')),'utf8')).toBe('source-built-core');
        await expect(afterPack({electronPlatformName:target==='win'?'win32':'linux',appOutDir})).rejects.toThrow(/exist|overwrite/i);
    } finally {await fs.rm(root,{recursive:true,force:true});for(const [name,value] of Object.entries(original)){if(value===undefined)delete process.env[name];else process.env[name]=value;}}
});
it('packages only listed prebuilt files and refuses an interrupted bundle', async () => {
    const root = checkoutPaths().temporaryDirectory('est-gui', 'prebuilt-');
    const resources = path.join(root, 'prebuilt');
    const core = 'est-core';
    const plugin = 'gst-lib/x86_64-linux-gnu/lib/gstreamer-1.0/libestnetsim.so';
    const previous = process.env.EST_GUI_CORE_RESOURCES;
    const afterPack = require('../../est-gui/build_scripts/package-est-core.cjs');
    try {
        const fixture = runtimeFixture(root);
        await fs.cp(fixture.directory, resources, {recursive: true});
        await fs.writeFile(path.join(resources, 'gst-lib/est-core.so'), 'application');
        await fs.writeFile(path.join(resources, 'gst-lib/est-runtime-loader'), 'loader');
        for (const name of [core, '.notes']) await fs.writeFile(path.join(resources, name), name);
        const files = (await fs.readdir(resources, {recursive: true})).filter(name => name !== '.notes');
        await fs.writeFile(path.join(resources, '.bundle-files'), files.join('\0') + '\0');
        process.env.EST_GUI_CORE_RESOURCES = resources;
        const appOutDir = path.join(root, 'app');
        await afterPack({electronPlatformName: 'linux', appOutDir});
        const packaged = path.join(appOutDir, 'resources/est-core');
        expect(await fs.readFile(path.join(packaged, plugin), 'utf8')).toBe('netsim');
        await expect(fs.access(path.join(packaged, '.notes'))).rejects.toMatchObject({code: 'ENOENT'});

        await fs.copyFile(path.join(resources, '.bundle-files'), path.join(resources, '.bundle-pending'));
        await expect(afterPack({electronPlatformName: 'linux', appOutDir: path.join(root, 'retry')})).rejects.toThrow(/unfinished bundle/i);
        await fs.unlink(path.join(resources, '.bundle-files'));
        const writer = spawn('flock', ['-x', resources, 'sh', '-ec', 'echo locked; sleep 0.3; mv .bundle-pending .bundle-files'], {cwd: resources});
        await once(writer.stdout, 'data');
        await afterPack({electronPlatformName: 'linux', appOutDir: path.join(root, 'concurrent')});
        await fs.unlink(path.join(resources, '.bundle-files'));
        const legacy = path.join(root, 'legacy');
        await afterPack({electronPlatformName: 'linux', appOutDir: legacy});
        expect(await fs.readFile(path.join(legacy, 'resources/est-core', core), 'utf8')).toBe(core);
        const engine = path.join(resources, 'gst-lib/x86_64-linux-gnu/lib/libgstreamer-1.0.so.0');
        await fs.rename(engine, engine + '.saved');
        await expect(afterPack({electronPlatformName: 'linux', appOutDir: path.join(root, 'incomplete')})).rejects.toThrow(/libgstreamer/);
        await fs.rename(engine + '.saved', engine);

        const build = path.join(root, 'other checkout/est-gui/build');
        await fs.mkdir(build, {recursive: true});
        await fs.rename(resources, path.join(build, 'runtime'));
        await fs.symlink(path.join(build, 'runtime'), resources, 'dir');
        const publisher = spawn('flock', ['-x', build, 'sh', '-ec',
            'mv runtime previous; echo locked; sleep 0.3; mv previous runtime'], {cwd: build});
        await once(publisher.stdout, 'data');
        const prebuilt = path.join(root, 'from-checkout');
        await afterPack({electronPlatformName: 'linux', appOutDir: prebuilt});
        expect(await fs.readFile(path.join(prebuilt, 'resources/est-core', core), 'utf8')).toBe(core);
    } finally {
        if (previous === undefined) delete process.env.EST_GUI_CORE_RESOURCES;
        else process.env.EST_GUI_CORE_RESOURCES = previous;
        await fs.rm(root, {recursive: true, force: true});
    }
});
for(const target of ['linux','win'])it(`${target} packages the shared native audio`,async()=>{
    const fixture=clonedTooling(),gui=path.join(fixture.root,'est-gui');
    let effective,output;
    try {
        await fs.symlink(path.resolve(import.meta.dirname,'../../est-gui/src'),path.join(gui,'src'),'dir');
        expect(await fixture.runGui('package',[target,'--dir'],{spawnTool:async(_node,args)=>{
            if (args.includes('--publish')) {
                const configPath=args[args.indexOf('--config')+1];
                const {getConfig}=guiRequire('app-builder-lib/out/util/config/config.js');
                const projectDir=args[args.indexOf('--projectDir')+1];
                expect(projectDir).toBe(gui);
                effective=await getConfig(projectDir,configPath,null);
                output=effective.directories.output;
            }
            return 0;
        }})).toBe(0);
        expect(output.startsWith(path.join(gui,'build')+path.sep)).toBe(true);
        expect((await fs.stat(output)).isDirectory()).toBe(true);
        expect(effective.files).toEqual([{filter:['package.json']},{from:path.join(gui,'build/app/out'),to:'out'}]);
        expect(effective.directories.buildResources).toBe('build');
        expect(effective.electronDownload.cache).toBe(path.join(gui,'build/cache/electron'));
        expect(effective.extraResources).toEqual([{from:path.join(gui,'src/shared/public/audio'),to:'audio'}]);
        for (const language of ['german','english']) {
            const wav=await fs.readFile(path.join(effective.extraResources[0].from,`P501_C_${language}_f1_FB_48k.wav`));
            expect(wav.toString('ascii',0,4)).toBe('RIFF');expect(wav.readUInt32LE(24)).toBe(48000);
        }
    } finally {fixture.close();}
},60000);
it('a failed GUI package command returns the failure status without publishing a release',async()=>{
    const fixture=clonedTooling();
    try {
        expect(await fixture.runGui('package',['linux'],{spawnTool:async()=>7})).toBe(7);
        expect(await fs.readdir(path.join(fixture.root,'est-gui/dist'))).toEqual([]);
    } finally {fixture.close();}
});
it.skipIf(!process.env.EST_PACKAGED_GUI_DIR)('the packaged Electron resources contain the source core, P.501 and Node-only meta-common runtime',async()=>{
    const base=path.resolve(process.env.EST_PACKAGED_GUI_DIR),resources=path.join(base,'resources');
    const core=await fs.readFile(path.join(resources,'est-core/est-core')),source=await fs.readFile(corePath());
    expect(createHash('sha256').update(core).digest('hex')).toBe(createHash('sha256').update(source).digest('hex'));
    for (const file of ['est-core.so', 'est-runtime-loader']) {
        const packaged = await fs.readFile(path.join(resources, 'est-core/gst-lib', file));
        expect(packaged.equals(await fs.readFile(path.join(path.dirname(corePath()), 'gst-lib', file)))).toBe(true);
    }
    for (const language of ['german','english']) {
        const wav=await fs.readFile(path.join(resources,`audio/P501_C_${language}_f1_FB_48k.wav`));
        expect(wav.toString('ascii',0,4)).toBe('RIFF');expect(wav.readUInt32LE(24)).toBe(48000);
    }
    const {listPackage}=require('@electron/asar');const files=listPackage(path.join(resources,'app.asar'));
    expect(files).toContain('/node_modules/@effectstreamer/meta-common/core-environment.cjs');
    expect(files).toContain('/node_modules/engine.io-client/package.json');
    expect(files).not.toContain('/build');
    expect(files).toContain('/out/main/index.js');
    for (const language of ['german','english']) {
        expect(files).toContain(`/out/renderer/audio/P501_C_${language}_f1_FB_48k.wav`);
    }
});
