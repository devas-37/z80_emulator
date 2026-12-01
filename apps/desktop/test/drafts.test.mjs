import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile, rename, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DraftStore } from "../src/main/drafts.ts"
import { SourceFiles } from "../src/main/source-files.ts"
import { createDraftWriter } from "../src/renderer/src/state/draft-writer.ts"
import { draftCloseGuard } from "../src/main/draft-close.ts"

async function fixture(t) {
    const dir = await mkdtemp(join(tmpdir(), "z80-drafts-"))
    t.after(() => rm(dir, { recursive: true, force: true }))
    const path = join(dir, "recovery.json")
    const store = new DraftStore(path)
    await store.load()
    return { dir, path, store }
}
test("A → B → A and restart retain independent edits without writing source files", async (t) => {
    const { dir, path, store } = await fixture(t)
    const files = new SourceFiles(join(dir, "source.json"))
    const a = join(dir, "a.asm"),
        b = join(dir, "b.asm")
    await writeFile(a, "A disk")
    await writeFile(b, "B disk")
    await store.open(await files.open(a))
    const aId = store.active.id
    await store.update(aId, "A edited")
    await store.open(await files.open(b))
    await store.update(store.active.id, "B edited")
    await store.activate(aId, await files.open(a))
    assert.equal(store.active.source, "A edited")
    const restored = new DraftStore(path)
    await restored.load()
    assert.deepEqual(restored.snapshot(), store.snapshot())
    assert.equal(await readFile(a, "utf8"), "A disk")
    assert.equal(await readFile(b, "utf8"), "B disk")
})
test("multiple Untitled/example documents retain distinct IDs and active selection", async (t) => {
    const { path, store } = await fixture(t)
    await store.create("first")
    const first = store.active.id
    await store.create("second")
    assert.notEqual(store.active.id, first)
    await store.activate(first, null)
    assert.equal(store.active.source, "first")
    const restored = new DraftStore(path)
    await restored.load()
    assert.equal(restored.active.id, first)
    assert.equal(restored.snapshot().documents.length, 2)
})
test("clean file reload, dirty external conflict and missing originals preserve drafts", async (t) => {
    const { dir, store } = await fixture(t)
    const path = join(dir, "a.asm")
    await store.open({ path, source: "old" })
    const id = store.active.id
    await store.activate(id, { path, source: "external" })
    assert.equal(store.active.source, "external")
    await store.update(id, "draft")
    await store.activate(id, { path, source: "changed again" })
    assert.equal(store.active.source, "draft")
    assert.match(store.active.conflict, /changed on disk/)
    await store.activate(id, null)
    assert.match(store.active.conflict, /unavailable/)
    await store.saved(join(dir, "copy.asm"), "draft")
    assert.equal(store.active.conflict, null)
    assert.equal(store.active.source, store.active.savedSource)
})
test("legacy recovery only associates paths validated by restored disk file", async (t) => {
    const { dir, store } = await fixture(t)
    const path = join(dir, "old.asm")
    await store.migrate({ path, source: "dirty", savedSource: "old" }, { path, source: "old" })
    assert.equal(store.active.path, path)
    assert.equal(store.active.source, "dirty")
    const other = new DraftStore(join(dir, "other.json"))
    await other.load()
    await other.migrate({ path, source: "dirty", savedSource: "old" }, null)
    assert.equal(other.active.path, null)
    assert.equal(other.active.source, "dirty")
    await other.migrate(null, { path, source: "ignored" })
    assert.equal(other.snapshot().documents.length, 1)
})
test("folder rename remaps all descendant drafts; trash detaches without losing text", async (t) => {
    const { dir, store } = await fixture(t)
    const old = join(dir, "old"),
        next = join(dir, "new")
    await store.open({ path: join(old, "a.asm"), source: "a" })
    const id = store.active.id
    await store.update(id, "edited")
    await store.open({ path: join(old, "nested", "b.asm"), source: "b" })
    await store.open({ path: join(dir, "old-other", "c.asm"), source: "c" })
    await store.relocate(old, next)
    assert.equal(store.get(id).path, join(next, "a.asm"))
    assert.equal(store.snapshot().documents[1].path, join(next, "nested", "b.asm"))
    assert.equal(store.active.path, join(dir, "old-other", "c.asm"))
    await store.relocate(next, null)
    assert.equal(store.get(id).path, null)
    assert.equal(store.get(id).source, "edited")
    assert.equal(store.get(id).savedSource, "")
})
test("corrupt recovery is preserved and cannot be overwritten", async (t) => {
    const { path } = await fixture(t)
    await writeFile(path, "{broken")
    const store = new DraftStore(path)
    await assert.rejects(store.load())
    await assert.rejects(store.create("new"), /not loaded/)
    assert.equal(await readFile(path, "utf8"), "{broken")
})
test("failed recovery writes preserve the prior durable workspace and can retry", async (t) => {
    const { dir, path, store } = await fixture(t)
    await store.create("old")
    const id = store.active.id
    const backup = join(dir, "backup.json")
    await rename(path, backup)
    await mkdir(path)
    await assert.rejects(store.update(id, "new"))
    assert.equal(store.active.source, "old")
    await rm(path, { recursive: true })
    await rename(backup, path)
    await store.update(id, "new")
    const restored = new DraftStore(path)
    await restored.load()
    assert.equal(restored.active.source, "new")
})
test("Save As detaches an existing target draft instead of dropping its changes", async (t) => {
    const { dir, store } = await fixture(t)
    const path = join(dir, "target.asm")
    await store.open({ path, source: "disk" })
    const other = store.active.id
    await store.update(other, "other draft")
    await store.create("replacement")
    await store.saved(path, "replacement")
    assert.equal(store.get(other).source, "other draft")
    assert.equal(store.get(other).path, null)
    assert.equal(store.active.path, path)
})
test("debounced writer flushes latest edits before transitions and retries failures", async () => {
    const calls = []
    let fail = true
    const writer = createDraftWriter(
        async (id, source) => {
            if (fail) throw Error("disk failed")
            calls.push([id, source])
        },
        () => {},
        10000,
    )
    writer.schedule("a", "old")
    writer.schedule("a", "latest")
    await assert.rejects(writer.flush(), /disk failed/)
    fail = false
    await writer.flush()
    assert.deepEqual(calls, [["a", "latest"]])
    writer.schedule("b", "next")
    await writer.flush()
    assert.deepEqual(calls[1], ["b", "next"])
})
test("close waits for flush, coalesces requests, and does not close after failure", async () => {
    let release,
        closes = 0,
        requests = 0,
        errors = 0,
        prevented = 0
    const guard = draftCloseGuard({
        flush: () => {
            requests++
            return new Promise((resolve) => {
                release = resolve
            })
        },
        close: () => {
            closes++
        },
        onerror: async () => {
            errors++
        },
    })
    const event = {
        preventDefault() {
            prevented++
        },
    }
    const first = guard(event),
        second = guard(event)
    assert.equal(first, second)
    assert.equal(requests, 1)
    assert.equal(closes, 0)
    release()
    await first
    assert.equal(closes, 1)
    assert.equal(errors, 0)
    assert.equal(guard(event), undefined)
    assert.equal(prevented, 2)
    const failed = draftCloseGuard({
        flush: async () => {
            throw Error("disk")
        },
        close: () => {
            closes++
        },
        onerror: async () => {
            errors++
        },
    })
    await failed(event)
    assert.equal(closes, 1)
    assert.equal(errors, 1)
})
test("a failed older queued edit never overwrites a newer successful edit", async () => {
    let rejectFirst
    const calls = []
    const writer = createDraftWriter(
        async (id, source) => {
            calls.push(source)
            if (source === "old")
                await new Promise((_, reject) => {
                    rejectFirst = reject
                })
        },
        () => {},
        10000,
    )
    writer.schedule("a", "old")
    const first = writer.flush()
    await Promise.resolve()
    await Promise.resolve()
    writer.schedule("a", "new")
    const next = writer.flush()
    rejectFirst(Error("old failed"))
    await assert.rejects(first)
    await next
    await writer.flush()
    assert.deepEqual(calls, ["old", "new"])
})
