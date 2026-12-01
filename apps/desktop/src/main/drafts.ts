import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { basename, dirname, isAbsolute, relative, sep, join } from "node:path"
import { randomUUID } from "node:crypto"
import type { DraftDocument, DraftWorkspace, LegacyDraft } from "../shared/drafts.ts"
import type { SourceFile } from "../shared/files.ts"

export class DraftStore {
    private state: DraftWorkspace = { version: 1, activeId: null, documents: [] }
    private durable: DraftWorkspace = structuredClone(this.state)
    private loaded = false
    private queue: Promise<unknown> = Promise.resolve()
    private readonly file: string
    constructor(file: string) {
        this.file = file
    }

    async load(): Promise<DraftWorkspace> {
        if (!this.loaded) {
            try {
                const data = JSON.parse(await readFile(this.file, "utf8"))
                if (!validWorkspace(data)) throw new Error("Invalid draft recovery file")
                this.state = data
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
            }
            this.durable = this.snapshot()
            this.loaded = true
        }
        return this.snapshot()
    }
    snapshot(): DraftWorkspace {
        return structuredClone(this.state)
    }
    get active(): DraftDocument | undefined {
        return this.state.documents.find((d) => d.id === this.state.activeId)
    }
    get(id: string): DraftDocument {
        const doc = this.state.documents.find((d) => d.id === id)
        if (!doc) throw new Error("Draft not found")
        return doc
    }
    async create(source = "", title = "Untitled"): Promise<void> {
        this.add({ path: null, source, savedSource: "", title })
        await this.persist()
    }
    private add(data: Pick<DraftDocument, "path" | "source" | "savedSource" | "title">): DraftDocument {
        const doc: DraftDocument = { ...data, id: randomUUID(), updatedAt: Date.now(), conflict: null }
        this.state.documents.push(doc)
        this.state.activeId = doc.id
        return doc
    }
    async open(file: SourceFile): Promise<void> {
        let doc = this.state.documents.find((d) => d.path === file.path)
        if (!doc) doc = this.add({ ...file, savedSource: file.source, title: basename(file.path) })
        this.state.activeId = doc.id
        this.reconcile(doc, file)
        doc.updatedAt = Date.now()
        await this.persist()
    }
    async activate(id: string, disk: SourceFile | null): Promise<void> {
        const doc = this.get(id)
        this.reconcile(doc, disk)
        this.state.activeId = id
        doc.updatedAt = Date.now()
        await this.persist()
    }
    private reconcile(doc: DraftDocument, disk: SourceFile | null): void {
        if (!doc.path) return
        if (!disk || disk.path !== doc.path) {
            doc.conflict = "Original file is unavailable — Save As required"
        } else if (doc.source === doc.savedSource && !doc.conflict) {
            doc.source = doc.savedSource = disk.source
        } else if (disk.source !== doc.savedSource) {
            doc.conflict = "File changed on disk — Save As required"
        } else doc.conflict = null
    }
    async update(id: string, source: string): Promise<void> {
        if (typeof source !== "string" || Buffer.byteLength(source, "utf8") > 1024 * 1024) throw new Error("Source exceeds 1 MiB")
        const doc = this.get(id)
        if (doc.source === source) {
            await this.persist()
            return
        }
        doc.source = source
        doc.updatedAt = Date.now()
        await this.persist()
    }
    async saved(path: string, source: string): Promise<void> {
        const doc = this.active
        if (!doc) throw new Error("No active draft")
        // Save As can replace a file that already has a draft. Keep its unsaved text detached.
        for (const other of this.state.documents)
            if (other !== doc && other.path === path) {
                other.path = null
                other.conflict = null
                other.savedSource = ""
            }
        Object.assign(doc, { path, source, savedSource: source, title: basename(path), conflict: null, updatedAt: Date.now() })
        await this.persist()
    }
    async remove(id: string): Promise<void> {
        this.get(id)
        this.state.documents = this.state.documents.filter((d) => d.id !== id)
        if (this.state.activeId === id) this.state.activeId = null
        await this.persist()
    }
    async relocate(from: string, to: string | null): Promise<void> {
        for (const doc of this.state.documents) {
            if (!doc.path) continue
            const tail = relative(from, doc.path)
            if (tail === ".." || tail.startsWith(`..${sep}`) || isAbsolute(tail)) continue
            if (to) {
                doc.path = tail ? join(to, tail) : to
                doc.title = basename(doc.path)
            } else {
                doc.path = null
                doc.savedSource = ""
                doc.conflict = null
            }
        }
        await this.persist()
    }
    async migrate(legacy: LegacyDraft | null, disk: SourceFile | null): Promise<void> {
        if (this.state.documents.length) return
        if (legacy) {
            const matched = legacy.path !== null && legacy.path === disk?.path
            const doc = this.add({ ...legacy, path: matched ? disk!.path : null, title: legacy.path ? basename(legacy.path) : "Untitled" })
            if (matched) this.reconcile(doc, disk)
            else doc.savedSource = ""
        } else if (disk) this.add({ ...disk, savedSource: disk.source, title: basename(disk.path) })
        else this.add({ path: null, source: "", savedSource: "", title: "Untitled" })
        await this.persist()
    }
    async flush(): Promise<void> {
        await this.queue
    }
    private async persist(): Promise<void> {
        if (!this.loaded) throw new Error("Draft store not loaded")
        const snapshot = this.snapshot()
        const content = JSON.stringify(snapshot)
        const task = this.queue
            .catch(() => {})
            .then(async () => {
                await mkdir(dirname(this.file), { recursive: true })
                const temporary = `${this.file}.${randomUUID()}.tmp`
                try {
                    await writeFile(temporary, content, { encoding: "utf8", flag: "wx" })
                    await rename(temporary, this.file)
                    this.durable = snapshot
                } finally {
                    await unlink(temporary).catch((error) => {
                        if (error.code !== "ENOENT") throw error
                    })
                }
            })
        this.queue = task
        try {
            await task
        } catch (error) {
            this.state = structuredClone(this.durable)
            throw error
        }
    }
}
function validWorkspace(value: unknown): value is DraftWorkspace {
    const v = value as DraftWorkspace
    if (!v || v.version !== 1 || !Array.isArray(v.documents)) return false
    const ids = new Set<string>()
    for (const d of v.documents) {
        if (
            !d ||
            typeof d.id !== "string" ||
            !d.id ||
            ids.has(d.id) ||
            !(d.path === null || (typeof d.path === "string" && isAbsolute(d.path))) ||
            typeof d.title !== "string" ||
            typeof d.source !== "string" ||
            typeof d.savedSource !== "string" ||
            !Number.isFinite(d.updatedAt) ||
            !(d.conflict === null || typeof d.conflict === "string")
        )
            return false
        ids.add(d.id)
    }
    return v.activeId === null || ids.has(v.activeId)
}
