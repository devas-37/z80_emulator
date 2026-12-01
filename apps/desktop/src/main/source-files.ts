import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises"
import { dirname, join, relative, isAbsolute, sep } from "node:path"
import { randomUUID } from "node:crypto"
import type { SourceFile } from "../shared/files"

export class SourceFiles {
    private currentPath: string | null = null
    private lastPath: string | null = null
    private readonly settingsPath: string

    constructor(settingsPath: string) {
        this.settingsPath = settingsPath
    }

    get currentFilePath(): string | null {
        return this.currentPath
    }
    get openPath(): string | undefined {
        return this.currentPath ?? this.lastPath ?? undefined
    }
    get savePath(): string {
        return this.currentPath ?? (this.lastPath ? join(dirname(this.lastPath), "untitled.asm") : "untitled.asm")
    }

    async restore(): Promise<SourceFile | null> {
        try {
            const settings: unknown = JSON.parse(await readFile(this.settingsPath, "utf8"))
            if (settings && typeof settings === "object" && "lastPath" in settings && typeof settings.lastPath === "string") {
                this.lastPath = settings.lastPath
            }
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT" && !(error instanceof SyntaxError)) throw error
        }
        if (!this.lastPath) return null
        try {
            return await this.open(this.lastPath)
        } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return null
            throw error
        }
    }

    async relocate(from: string, to: string): Promise<void> {
        if (!this.currentPath) return
        const tail = relative(from, this.currentPath)
        if (tail === ".." || tail.startsWith(`..${sep}`) || isAbsolute(tail)) return
        this.currentPath = tail ? join(to, tail) : to
        await this.remember(this.currentPath)
    }
    /** Restore a previously validated main-process selection after a failed transition. */
    restoreSelection(path: string | null): void {
        this.currentPath = path
    }
    newFile(): void {
        this.currentPath = null
    }

    async open(path: string): Promise<SourceFile> {
        if ((await stat(path)).size > 1024 * 1024) throw new Error("Source file exceeds 1 MiB")
        const source = await readFile(path, "utf8")
        await this.remember(path)
        this.currentPath = path
        return { path, source }
    }

    async save(source: string, path = this.currentPath): Promise<string> {
        if (typeof source !== "string" || Buffer.byteLength(source, "utf8") > 1024 * 1024) throw new Error("Source file exceeds 1 MiB")
        if (!path) throw new Error("Choose a save path first")
        await this.atomicWrite(path, source)
        await this.remember(path)
        this.currentPath = path
        return path
    }

    get needsSavePath(): boolean {
        return this.currentPath === null
    }

    private async remember(path: string): Promise<void> {
        await mkdir(dirname(this.settingsPath), { recursive: true })
        await this.atomicWrite(this.settingsPath, JSON.stringify({ lastPath: path }))
        this.lastPath = path
    }

    private async atomicWrite(path: string, content: string): Promise<void> {
        const temporary = `${path}.${randomUUID()}.tmp`
        try {
            await writeFile(temporary, content, { encoding: "utf8", flag: "wx" })
            await rename(temporary, path)
        } finally {
            await unlink(temporary).catch((error) => {
                if (error.code !== "ENOENT") throw error
            })
        }
    }
}
