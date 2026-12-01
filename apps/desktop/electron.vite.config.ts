import { cp, rm } from "node:fs/promises"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { defineConfig } from "electron-vite"
import { svelte } from "@sveltejs/vite-plugin-svelte"

const root = fileURLToPath(new URL(".", import.meta.url))

export default defineConfig({
    main: {
        plugins: [
            {
                name: "bundle-asm-examples",
                async closeBundle() {
                    const destination = resolve(root, "out/examples")
                    await rm(destination, { recursive: true, force: true })
                    await cp(resolve(root, "resources"), resolve(root, "out/resources"), { recursive: true })
                    await cp(resolve(root, "../../logo.png"), resolve(root, "out/resources/icon.png"))
                    await cp(resolve(root, "../../examples"), destination, {
                        recursive: true,
                        filter: (source) => !/\.[^/]+$/.test(source) || source.endsWith(".asm"),
                    })
                },
            },
        ],
        build: {
            rollupOptions: {
                input: resolve(root, "src/main/index.ts"),
            },
        },
    },
    preload: {
        build: { rollupOptions: { input: resolve(root, "src/preload/index.ts"), output: { format: "cjs", entryFileNames: "index.js" } } },
    },
    renderer: {
        plugins: [svelte()],
        resolve: { dedupe: ["svelte", "@codemirror/state", "@codemirror/view"] },
    },
})
