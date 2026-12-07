import {it,expect,vi} from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {AdmZip,build,loadConfigFromFile} from './tools.mjs';
import {clonedTooling} from './fixtures/cloned-tooling.mjs';
const require=createRequire(import.meta.url),{checkoutPaths}=require('../../meta-common/transient-paths.cjs');
const project=path.resolve(import.meta.dirname,'../../est-gui');
it('the browser entry uses shared public assets and a checkout-local Vite cache',async()=>{
    const {default:config}=await import('../../est-gui/vite.web.config.mjs');
    expect(config.cacheDir).toBe(path.join(project,'build/cache/vite-web'));
    expect(config.root).toBe(path.join(project,'src/web'));
    expect(fs.existsSync(path.join(config.root,'index.html'))).toBe(true);
    expect(config.publicDir).toBe(path.join(project,'src/shared/public'));
});
it('Electron dev/preview resolve the local build app and checkout source inputs',async()=>{
    const fixture=clonedTooling(),gui=path.join(fixture.root,'est-gui'),app=path.join(gui,'build/app');
    try {
        for(const [command,option] of [['electron-dev','--rendererOnly'],['electron-preview','--skipBuild']]) {
            const code=await fixture.runGui(command,[option],{spawnTool:async(_node,args,{cwd,env})=>{
                expect(args.slice(-3)).toEqual([option,'--','--no-sandbox']);
                expect(cwd).toBe(gui);
                expect(env.ELECTRON_ENTRY).toBe(app);
                expect(env.EST_GUI_SOURCE_ROOT).toBe(gui);
                const proxy=args[args.indexOf('--config')+1];
                expect(proxy.startsWith(path.join(gui,'build')+path.sep)).toBe(true);
                const loaded=await loadConfigFromFile({command:'build',mode:'production'},proxy,gui,'silent');
                expect(loaded.config.renderer.publicDir).toBe(path.join(gui,'src/shared/public'));
                for(const part of ['main','preload','renderer']) {
                    expect(loaded.config[part].build.outDir).toBe(path.join(app,'out',part));
                    expect(loaded.config[part].cacheDir).toBe(path.join(gui,'build/cache/vite-'+part));
                }
                return 0;
            }});
            expect(code).toBe(0);
        }
        expect(JSON.parse(fs.readFileSync(path.join(app,'package.json'))).main).toBe('out/main/index.js');
        expect(fs.realpathSync(path.join(app,'node_modules'))).toBe(fs.realpathSync(path.join(gui,'node_modules')));
        expect(fs.readdirSync(path.join(gui,'build/runs'))).toEqual([]);
    } finally {fixture.close();}
});
it('standalone Vite builds require an explicit destination instead of silently publishing a second bundle',async()=>{
    const fixture=clonedTooling();
    try {
        const gui=path.join(fixture.root,'est-gui');
        fs.mkdirSync(path.join(gui,'src/web'),{recursive:true});
        fs.writeFileSync(path.join(gui,'src/web/index.html'),'<!doctype html><title>Build fixture</title>');
        await expect(build({configFile:path.join(gui,'vite.web.config.mjs'),configLoader:'runner',logLevel:'silent'})).rejects.toThrow(/build:web|outDir/);
    } finally {fixture.close();}
});
it('electron-build rejects a symlinked application output before a tool can empty another directory',async()=>{
    const fixture=clonedTooling(),outside=path.join(fixture.root,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'keep'),'keep');
    const app=path.join(fixture.root,'est-gui/build/app');
    fs.mkdirSync(app,{recursive:true});
    fs.symlinkSync(outside,path.join(app,'out'));
    try {
        await expect(fixture.runGui('electron-build',[],{spawnTool:async()=>0})).rejects.toThrow(/symlink|unsafe/i);
        expect(fs.readFileSync(path.join(outside,'keep'),'utf8')).toBe('keep');
    } finally {fixture.close();}
});
it('refuses a symlinked build root before creating scratch or cache directories',async()=>{
    const fixture=clonedTooling(),outside=path.join(fixture.root,'outside');
    try {
        fs.mkdirSync(outside);
        fs.symlinkSync(outside,path.join(fixture.root,'est-gui/build'));
        await expect(fixture.runGui('web-build',['--help'],{spawnTool:async()=>0})).rejects.toThrow(/unsafe|symlink/i);
        expect(fs.readdirSync(outside)).toEqual([]);
    } finally {fixture.close();}
});
const version = '2.4.0-beta.3';
const releases = [
    ['EffectStreamer-2.4.0-beta.3-Web.zip', 'web-build', []],
    ['EffectStreamer-2.4.0-beta.3-Linux.AppImage', 'package', ['linux']],
    ['EffectStreamer-2.4.0-beta.3-Windows.exe', 'package', ['win']],
];
for(const [filename,command,args] of releases)it(`publishes only ${filename} and preserves existing releases`,async()=>{
    const fixture=clonedTooling({version}),gui=path.join(fixture.root,'est-gui'),dist=path.join(gui,'dist');
    const release=path.join(dist,filename), sibling=path.join(dist,'previous-release');
    const buildInputs=['icon.ico','icon.png','runtime/est-core','linux/gst-lib.zip','win/est-core.exe'];
    try {
        fs.mkdirSync(dist);fs.writeFileSync(sibling,'keep');
        for (const input of buildInputs) {
            const file=path.join(gui,'build',input);
            fs.mkdirSync(path.dirname(file),{recursive:true});
            fs.writeFileSync(file,input);
        }
        if (command === 'web-build') {
            fs.mkdirSync(path.join(gui,'src/web'),{recursive:true});
            fs.mkdirSync(path.join(gui,'src/shared/public/audio'),{recursive:true});
            fs.writeFileSync(path.join(gui,'src/web/.env.production'),'VITE_TOOL_TMP=${TMPDIR}\n');
            fs.writeFileSync(path.join(gui,'src/web/index.html'),'<title>Release fixture</title><p>%VITE_TOOL_TMP%</p>');
            fs.writeFileSync(path.join(gui,'src/shared/public/audio/test.wav'),'test audio');
            expect(await fixture.runGui(command,args)).toBe(0);
            const zip=new AdmZip(release);
            expect(zip.readAsText('index.html')).toContain('Release fixture');
            expect(zip.readAsText('index.html')).toContain(path.join(gui,'build/runs')+path.sep);
            expect(zip.readAsText('audio/test.wav')).toBe('test audio');
        } else {
            expect(await fixture.runGui(command,args,{spawnTool:async(_node,argv)=>{
                if (!argv.includes('--publish')) return 0;
                const config=JSON.parse(fs.readFileSync(argv[argv.indexOf('--config')+1]));
                expect(config.artifactName).toBe(filename);
                fs.mkdirSync(config.directories.output,{recursive:true});
                fs.writeFileSync(path.join(config.directories.output,filename),'installer',{mode:0o755});
                fs.mkdirSync(path.join(config.directories.output,'unpacked'));
                fs.writeFileSync(path.join(config.directories.output,'builder-debug.yml'),'debug');
                return 0;
            }})).toBe(0);
            expect(fs.readFileSync(release,'utf8')).toBe('installer');
            if (args[0]==='linux') fs.accessSync(release,fs.constants.X_OK);
        }
        expect(fs.readdirSync(dist).sort()).toEqual([filename,'previous-release'].sort());
        expect(fs.readdirSync(path.join(gui,'build/runs'))).toEqual([]);
        for (const input of buildInputs) expect(fs.readFileSync(path.join(gui,'build',input),'utf8')).toBe(input);
        await expect(fixture.runGui(command,args,{spawnTool:()=>{throw new Error('tools must not start');}})).rejects.toThrow(/exist|overwrite/i);
        expect(fs.readFileSync(sibling,'utf8')).toBe('keep');
    } finally {fixture.close();}
},60000);
for(const [filename,command,args] of releases)it(`${filename} refuses a symlinked dist ancestor or target`,async()=>{
    const fixture=clonedTooling({version}),dist=path.join(fixture.root,'est-gui/dist'),outside=path.join(fixture.root,'outside');
    try {
        fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'keep'),'keep');
        fs.symlinkSync(outside,dist);
        await expect(fixture.runGui(command,args,{spawnTool:async()=>0})).rejects.toThrow(/symlink|unsafe/i);
        fs.unlinkSync(dist);fs.mkdirSync(dist);fs.symlinkSync(path.join(outside,'missing'),path.join(dist,filename));
        await expect(fixture.runGui(command,args,{spawnTool:async()=>0})).rejects.toThrow(/symlink|unsafe|exist|overwrite/i);
        expect(fs.readdirSync(outside)).toEqual(['keep']);
        expect(fs.readFileSync(path.join(outside,'keep'),'utf8')).toBe('keep');
    } finally {fixture.close();}
});
it('preserves a release that appears while the installer is being built', async()=>{
    const fixture=clonedTooling({version});
    const name='EffectStreamer-2.4.0-beta.3-Windows.exe';
    const destination=path.join(fixture.root,'est-gui/dist',name);
    try {
        await expect(fixture.runGui('package',['win'],{spawnTool:async(_node,argv)=>{
            if (argv.includes('--publish')) {
                const config=JSON.parse(fs.readFileSync(argv[argv.indexOf('--config')+1]));
                fs.writeFileSync(path.join(config.directories.output,name),'new build');
                fs.writeFileSync(destination,'another release');
            }
            return 0;
        }})).rejects.toThrow(/exist|overwrite/i);
        expect(fs.readFileSync(destination,'utf8')).toBe('another release');
    } finally {fixture.close();}
});
it('a web watch rebuild updates its ZIP without keeping assets removed from the site', ()=>{
    const fixture=clonedTooling({version});
    const site=fs.mkdtempSync(path.join(fixture.root,'watch-site-'));
    const zipPlugin=require(path.join(fixture.root,'est-gui/build_scripts/package-est-gui-web.cjs'))();
    const release=path.join(fixture.root,'est-gui/dist/EffectStreamer-2.4.0-beta.3-Web.zip');
    try {
        fs.writeFileSync(path.join(site,'index.html'),'first build');
        fs.writeFileSync(path.join(site,'old.js'),'old asset');
        zipPlugin.writeBundle({dir:site});
        expect(new AdmZip(release).readAsText('old.js')).toBe('old asset');
        fs.unlinkSync(path.join(site,'old.js'));
        fs.writeFileSync(path.join(site,'index.html'),'second build');
        zipPlugin.writeBundle({dir:site});
        const zip=new AdmZip(release);
        expect(zip.getEntries().map(entry=>entry.entryName)).toEqual(['index.html']);
        expect(zip.readAsText('index.html')).toBe('second build');
    } finally {fixture.close();}
});
it('preserves a web ZIP moved aside during a watch build', ()=>{
    const fixture=clonedTooling({version});
    const site=fs.mkdtempSync(path.join(fixture.root,'watch-site-'));
    const plugin=require(path.join(fixture.root,'est-gui/build_scripts/package-est-gui-web.cjs'))();
    const release=path.join(fixture.root,'est-gui/dist/EffectStreamer-2.4.0-beta.3-Web.zip');
    try {
        fs.writeFileSync(path.join(site,'index.html'),'original');
        plugin.writeBundle({dir:site});
        fs.renameSync(release,release+'.backup');
        fs.writeFileSync(path.join(site,'index.html'),'updated');
        plugin.writeBundle({dir:site});
        expect(new AdmZip(release+'.backup').readAsText('index.html')).toBe('original');
        expect(new AdmZip(release).readAsText('index.html')).toBe('updated');
    } finally {fixture.close();}
});
it('keeps the previous complete ZIP when a watch rebuild runs out of space', ()=>{
    const fixture=clonedTooling({version});
    const site=fs.mkdtempSync(path.join(fixture.root,'watch-site-'));
    const plugin=require(path.join(fixture.root,'est-gui/build_scripts/package-est-gui-web.cjs'))();
    const release=path.join(fixture.root,'est-gui/dist/EffectStreamer-2.4.0-beta.3-Web.zip');
    try {
        fs.writeFileSync(path.join(site,'index.html'),'original');
        plugin.writeBundle({dir:site});
        const original=fs.readFileSync(release);
        fs.writeFileSync(path.join(site,'index.html'),'updated');
        const write=fs.writeSync;
        vi.spyOn(fs,'writeSync').mockImplementationOnce(fd=>{
            write(fd,Buffer.from('incomplete'),0,10,0);
            throw new Error('disk full');
        });
        expect(()=>plugin.writeBundle({dir:site})).toThrow('disk full');
        expect(fs.readFileSync(release)).toEqual(original);
        expect(fs.readdirSync(path.dirname(release))).toEqual([path.basename(release)]);
    } finally {vi.restoreAllMocks();fixture.close();}
});
for(const [command,args] of [['web-build',['--outDir','/outside']],['electron-build',['--outDir=/outside']],['package',['linux','--config.directories.output=/outside']],['lint',['--cache-location','/outside']]]) {
    it(`${command} rejects forwarded output/configuration overrides`,async()=>{
        const fixture=clonedTooling();
        try {await expect(fixture.runGui(command,args,{spawnTool:async()=>0})).rejects.toThrow(/unsupported|override|managed/i);}
        finally {fixture.close();}
    });
}
it('Vitest module-cache writes are configured below the managed cache rather than node_modules',async()=>{
    const {default:config}=await import('./vitest.config.mjs');
    expect(config.test.fsModuleCachePath).toBe(checkoutPaths().path('est-gui','cache','vitest-modules'));
});
it('the application lint launcher receives managed artifact paths and preserves failures',async()=>{
    expect(fs.existsSync(path.join(project,'build_scripts/main.cjs'))).toBe(true);
    const {runGui}=require('../../est-gui/build_scripts/main.cjs');
    let call;expect(await runGui('lint',[],{spawnTool:async(executable,args,options)=>{call={args,...options};return 9;}})).toBe(9);
    for (const variable of ['TMPDIR','TMP','TEMP','APP_BUILDER_TMP_DIR','XDG_CACHE_HOME','NODE_COMPILE_CACHE','npm_config_cache','ELECTRON_CACHE','ELECTRON_BUILDER_CACHE']) {
        expect(call.env[variable].startsWith(path.join(project,'build')+path.sep)).toBe(true);
    }
    expect(call.args[call.args.indexOf('--cache-location')+1]).toBe(path.join(project,'build/cache/eslint'));
});
it('GUI builds refuse a competing stable-output lock',async()=>{
    const fixture=clonedTooling();
    try {
        fs.mkdirSync(path.join(fixture.root,'est-gui/build/locks/electron.lock'),{recursive:true});
        await expect(fixture.runGui('electron-build',[],{spawnTool:async()=>0})).rejects.toThrow(/lock/i);
    } finally {fixture.close();}
});
