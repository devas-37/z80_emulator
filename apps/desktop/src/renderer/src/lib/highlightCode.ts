import Prism from "prismjs"
import "prismjs/components/prism-typescript.js"
import "prismjs/components/prism-bash.js"
import { highlightAsm } from "./highlightAsm.ts"

const svelte = Prism.languages.extend("markup", {
    script: {
        pattern: /(<script\b[^>]*>)[\s\S]*?(?=<\/script>)/i,
        lookbehind: true,
        greedy: true,
        inside: Prism.languages.typescript,
    },
    expression: { pattern: /\{[^{}]*\}/, inside: Prism.languages.typescript },
})
/** Display-only highlighting for bundled Markdown; unknown languages remain escaped text. */
export function highlightCode(source: string, language: string): string {
    const name = language.toLowerCase()
    if (name === "asm" || name === "z80") return highlightAsm(source)
    const grammar =
        name === "svelte"
            ? svelte
            : name === "ts" || name === "typescript"
              ? Prism.languages.typescript
              : name === "sh" || name === "bash"
                ? Prism.languages.bash
                : name === "js" || name === "javascript"
                  ? Prism.languages.javascript
                  : undefined
    return grammar ? Prism.highlight(source, grammar, name) : source.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}
