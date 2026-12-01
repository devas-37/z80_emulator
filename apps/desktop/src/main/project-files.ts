import { readdir, realpath, stat, readFile, writeFile, rename, mkdir, lstat } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { randomUUID } from "node:crypto"
import type { ProjectSnapshot, ProjectEntry, ProjectAssemblyContext } from "../shared/project.ts"
import { isAssemblyFile, isProjectTextFile } from "../shared/project.ts"
const ignored = new Set([".git", "node_modules", ".DS_Store", "out", "dist", "dist-demo", "release"])
export async function projectEntries(root: string): Promise<ProjectEntry[]> {
    const entries: ProjectEntry[] = []
    async function visit(folder: string, depth: number) {
        if (depth > 32) throw new Error("Project folder nesting exceeds 32 levels")
        for (const item of (await readdir(folder, { withFileTypes: true })).sort(
            (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
        )) {
            if (ignored.has(item.name) || item.isSymbolicLink()) continue
            const full = join(folder, item.name)
            if (!item.isDirectory() && !item.isFile()) continue
            entries.push({ path: relative(root, full).split(sep).join("/"), directory: item.isDirectory() })
            if (entries.length > 5000) throw new Error("Project has more than 5000 files/folders")
            if (item.isDirectory()) await visit(full, depth + 1)
        }
    }
    await visit(root, 0)
    return entries
}
export function projectRelative(root: string, file: string): string | null {
    const path = relative(root, file)
    return !path || path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path) ? null : path.split(sep).join("/")
}
export class ProjectFiles {
    private root: string | null = null
    private entry: string | null = null
    private settingsPath: string
    constructor(settingsPath: string) {
        this.settingsPath = settingsPath
    }
    async open(root: string): Promise<ProjectSnapshot> {
        const canonical = await realpath(root)
        if (!(await stat(canonical)).isDirectory()) throw new Error("Choose a project folder")
        const entries = await projectEntries(canonical)
        this.root = canonical
        this.entry = entries.some((e) => !e.directory && e.path === "main.asm") ? "main.asm" : null
        await this.remember()
        return this.snapshot(entries)
    }
    async restore(): Promise<ProjectSnapshot | null> {
        let saved: { root?: unknown; entry?: unknown }
        try {
            saved = JSON.parse(await readFile(this.settingsPath, "utf8"))
        } catch {
            return null
        }
        if (!saved || typeof saved.root !== "string") return null
        try {
            const result = await this.open(saved.root)
            return this.snapshot(result.entries)
        } catch {
            this.root = null
            this.entry = null
            return null
        }
    }
    async refresh(): Promise<ProjectSnapshot | null> {
        if (!this.root) return null
        const entries = await projectEntries(this.root)
        this.entry = entries.some((e) => e.path === "main.asm" && !e.directory) ? "main.asm" : null
        await this.remember()
        return this.snapshot(entries)
    }
    async file(path: string): Promise<string> {
        if (!this.root || typeof path !== "string" || isAbsolute(path)) throw new Error("No authorized project file")
        const file = await realpath(resolve(this.root, path))
        if (!projectRelative(this.root, file)) throw new Error("File is outside the project folder")
        if (!isProjectTextFile(file)) throw new Error("This asset cannot be opened as text")
        return file
    }
    async newProject(root: string): Promise<ProjectSnapshot> {
        const canonical = await realpath(root)
        try {
            await writeFile(join(canonical, "main.asm"), "; Z80 project\n        org $0000\n        halt\n", { encoding: "utf8", flag: "wx" })
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
            if (!(await lstat(join(canonical, "main.asm"))).isFile()) throw new Error("main.asm is not a regular file")
        }
        return this.open(canonical)
    }
    async close(): Promise<void> {
        this.root = null
        this.entry = null
        await this.remember()
    }
    async target(path: string, allowRoot = true): Promise<string> {
        if (!this.root || typeof path !== "string" || isAbsolute(path)) throw new Error("No authorized project path")
        const target = await realpath(resolve(this.root, path))
        if ((!allowRoot && target === this.root) || (target !== this.root && !projectRelative(this.root, target)))
            throw new Error("Path is outside the project")
        return target
    }
    async create(parent: string, name: string, directory: boolean): Promise<string> {
        validateName(name)
        const folder = await this.target(parent)
        if (!(await stat(folder)).isDirectory()) throw new Error("Choose a folder")
        const target = join(folder, name)
        if (directory) await mkdir(target)
        else await writeFile(target, "", { encoding: "utf8", flag: "wx" })
        return projectRelative(this.root!, target)!
    }
    async rename(path: string, name: string): Promise<{ from: string; to: string }> {
        validateName(name)
        const from = await this.target(path)
        if (from === this.root) throw new Error("Cannot rename the project root")
        const to = join(dirname(from), name)
        if (to === from) return { from, to }
        try {
            await lstat(to)
            throw new Error("A file or folder with that name already exists")
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
        }
        await rename(from, to)
        return { from, to }
    }
    async context(active: string | null): Promise<ProjectAssemblyContext | undefined> {
        if (!active || !this.root) return undefined
        const file = await realpath(active)
        const within = projectRelative(this.root, file)
        if (!within) return undefined
        if (!this.entry) throw new Error("Project requires main.asm in the root folder")
        return { root: this.root, entry: this.entry, active: within }
    }
    private snapshot(entries: ProjectEntry[]): ProjectSnapshot {
        return { root: this.root!, name: basename(this.root!), entry: this.entry, entries }
    }
    private async remember() {
        await mkdir(dirname(this.settingsPath), { recursive: true })
        const temporary = `${this.settingsPath}.${randomUUID()}.tmp`
        await writeFile(temporary, JSON.stringify({ root: this.root, entry: this.entry }), "utf8")
        await rename(temporary, this.settingsPath)
    }
}
export async function stageProject(root: string, destination: string): Promise<void> {
    root = await realpath(root)
    const entries = await projectEntries(root)
    let total = 0
    await mkdir(destination, { recursive: true })
    for (const entry of entries) {
        const source = join(root, entry.path),
            target = join(destination, entry.path)
        if (entry.directory) {
            await mkdir(target, { recursive: true })
            continue
        }
        const canonical = await realpath(source)
        if (!projectRelative(root, canonical)) throw new Error("Project file escaped selected folder")
        const size = (await stat(canonical)).size
        total += size
        if (size > 16 * 1024 * 1024 || total > 64 * 1024 * 1024) throw new Error("Project snapshot exceeds 16 MiB per file / 64 MiB total")
        const data = await readFile(canonical)
        if (data.length > 16 * 1024 * 1024) throw new Error("Project file grew beyond snapshot limit")
        await writeFile(target, data)
    }
}

/** z80asm resolves includes from CWD, unlike SjASMPlus. Normalize staged quoted
 * INCLUDE/INCBIN paths to their module directory, preserving every source line. */
export async function prepareZ80Project(root: string, originalRoot: string): Promise<void> {
    for (const entry of await projectEntries(root)) {
        if (entry.directory || !/\.(asm|inc|z80|s)$/i.test(entry.path)) continue
        const file = join(root, entry.path),
            source = await readFile(file, "utf8")
        const lines = source.split("\n")
        for (let i = 0; i < lines.length; i++) {
            const match = lines[i].match(/^(\s*(?:[\w.]+:\s*)?(?:include|incbin)\s+)(["'])([^"'\r\n]+)\2(.*)$/i)
            if (!match) continue
            let target: string
            if (isAbsolute(match[3])) {
                const path = projectRelative(originalRoot, match[3])
                if (!path) continue
                target = resolve(root, path)
            } else {
                target = resolve(dirname(file), match[3])
                try {
                    await stat(target)
                } catch {
                    target = resolve(root, match[3])
                }
            }
            if (!projectRelative(root, target)) throw new Error("Include path is outside the project folder")
            lines[i] = match[1] + match[2] + target.split(sep).join("/") + match[2] + match[4]
        }
        await writeFile(file, lines.join("\n"), "utf8")
    }
}

export function validateName(name: string): void {
    if (
        typeof name !== "string" ||
        !name.trim() ||
        name !== name.trim() ||
        name === "." ||
        name === ".." ||
        name.length > 255 ||
        /[\\/\x00-\x1f]/.test(name)
    )
        throw new Error("Enter a valid file or folder name (no path separators)")
}
