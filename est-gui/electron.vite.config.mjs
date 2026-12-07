import { resolve } from "path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {createRequire} from 'node:module';
const {buildDirectory}=createRequire(import.meta.url)('./build_scripts/io-filestructure.cjs');
const source=import.meta.dirname;
const output=part=>buildDirectory('app','out',part);
const cache=part=>buildDirectory('cache','vite-'+part);
const watch = {ignored: [resolve(source, 'build').replaceAll('\\', '/') + '/**']};

export default defineConfig({
    main: {
        root:source, cacheDir:cache('main'), build:{outDir:output('main'),emptyOutDir:true},
        resolve: {
            alias: [{ find: "@", replacement: resolve(source, "./src") }]
        }
    },
    preload: {
        root:source, cacheDir:cache('preload'), build:{outDir:output('preload'),emptyOutDir:true},
        resolve: {
            alias: [{ find: "@", replacement: resolve(source, "./src") }]
        }
    },
    renderer: {
        server: {watch},
        cacheDir:cache('renderer'), publicDir: resolve(source, "src/shared/public"),
        build: {
            outDir:output('renderer'),emptyOutDir:true,
            commonjsOptions: { include: [/node_modules/, /[/\\]meta-common[/\\]/] },
            rollupOptions: {
                input: {
                    windowMain: resolve(source, "./src/renderer/windowMain.html")
                }
            }
        },
        resolve: {
            alias: [{ find: "@", replacement: resolve(source, "./src/renderer/windowMain") }, { find: "@runtime-platform", replacement: resolve(source, "./src/renderer/windowMain/runtime/electron.js") }]
        },
        plugins: [react(), tailwindcss()]
    }
});
