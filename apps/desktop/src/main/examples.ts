import { readdir, readFile } from "node:fs/promises"
import { join, relative, basename, dirname } from "node:path"
import type { AsmExample } from "../shared/examples"

/** Reads only bundled ASM files; renderer never supplies filesystem paths. */
export async function readExamples(root: string): Promise<AsmExample[]> {
    const examples: AsmExample[] = []
    async function visit(directory: string): Promise<void> {
        const entries = await readdir(directory, { withFileTypes: true })
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            const path = join(directory, entry.name)
            if (entry.isDirectory()) await visit(path)
            else if (entry.isFile() && entry.name.toLowerCase().endsWith(".asm")) {
                const source = await readFile(path, "utf8")
                const id = relative(root, path).replaceAll("\\", "/")
                const folder = dirname(id)
                const title = basename(id, ".asm").replaceAll("_", " ")
                examples.push({
                    id,
                    title: title.charAt(0).toUpperCase() + title.slice(1),
                    category: folder === "." ? "General" : folder.charAt(0).toUpperCase() + folder.slice(1),
                    filename: entry.name,
                    description: source.match(/^\s*;\s*(.+)/)?.[1] ?? "Z80 assembly example.",
                    source,
                })
            }
        }
    }
    await visit(root)
    return examples
}
