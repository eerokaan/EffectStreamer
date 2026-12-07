import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {buildDirectory}=require('./build_scripts/io-filestructure.cjs');
const renderer=resolve(import.meta.dirname, 'src/renderer/windowMain');

export default defineConfig({
    root:resolve(import.meta.dirname, 'src/web'), publicDir:resolve(import.meta.dirname, 'src/shared/public'),
    cacheDir:buildDirectory('cache','vite-web'),
    // Linked CommonJS contracts change in place without a lockfile/version bump.
    optimizeDeps: { include: ["@effectstreamer/meta-common"], force: true },
    plugins: [react(), tailwindcss(), {
        name: 'explicit-web-output',
        apply: 'build',
        config(config) {
            if (!config.build?.outDir) throw new Error('Use npm run build:web, or specify an outDir for a test build.');
        }
    }, process.env.EST_GUI_WEB_RELEASE === '1' && require('./build_scripts/package-est-gui-web.cjs')()],
    resolve: { alias: { "/src/renderer/windowMain": renderer, "@": renderer, "@runtime-platform": resolve(renderer, "runtime/browser.js") } },
    build: { emptyOutDir:false, commonjsOptions: { include: [/node_modules/, /[/\\]meta-common[/\\]/] } }
});
