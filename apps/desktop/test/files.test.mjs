import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile, readdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { SourceFiles } from "../src/main/source-files.ts"
import { defaultExecutionSettings } from "../src/shared/emulation.ts"
import { readPreferences, writePreferences } from "../src/renderer/src/state/preferences.ts"

async function fixture(t) {
    const directory = await mkdtemp(join(tmpdir(), "z80-files-"))
    t.after(() => rm(directory, { recursive: true, force: true }))
    const settings = join(directory, "settings.json")
    return { directory, settings, files: new SourceFiles(settings) }
}

test("first save, subsequent save and restart restore the same source/path", async (t) => {
    const { directory, settings, files } = await fixture(t)
    assert.equal(await files.restore(), null)
    assert.equal(files.needsSavePath, true)
    const path = join(directory, "test.asm")
    await files.save("    NOP\n", path)
    assert.equal(files.needsSavePath, false)
    await files.save("    HALT\n")
    assert.equal(await readFile(path, "utf8"), "    HALT\n")
    assert.deepEqual(await new SourceFiles(settings).restore(), { path, source: "    HALT\n" })
    assert.equal(
        (await readdir(directory)).some((name) => name.endsWith(".tmp")),
        false,
    )
})

test("New retains last directory but never overwrites the previous file implicitly", async (t) => {
    const { directory, files } = await fixture(t)
    const path = join(directory, "original.asm")
    await files.save("original", path)
    files.newFile()
    assert.equal(files.needsSavePath, true)
    assert.equal(files.savePath, join(directory, "untitled.asm"))
    await assert.rejects(files.save("new"), /Choose a save path/)
    assert.equal(await readFile(path, "utf8"), "original")
})

test("failed open/save preserves the active path and source", async (t) => {
    const { directory, files } = await fixture(t)
    const path = join(directory, "test.asm")
    await files.save("original", path)
    await assert.rejects(files.open(join(directory, "missing.asm")))
    await assert.rejects(files.save("new", join(directory, "missing", "test.asm")))
    assert.equal(files.savePath, path)
    assert.equal(await readFile(path, "utf8"), "original")
    await assert.rejects(files.save("x".repeat(1024 * 1024 + 1)), /exceeds/)
    assert.equal(await readFile(path, "utf8"), "original")
})

test("missing last file and corrupt preferences restore to a new file safely", async (t) => {
    const { settings, files } = await fixture(t)
    await writeFile(settings, JSON.stringify({ lastPath: "/missing/z80-test-file.asm" }))
    assert.equal(await files.restore(), null)
    assert.equal(files.needsSavePath, true)
    await writeFile(settings, "{invalid")
    assert.equal(await new SourceFiles(settings).restore(), null)
})

test("execution mode and panel collapse preferences persist and validate stored values", () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")
    let saved = null
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
            getItem: () => saved,
            setItem: (_, value) => {
                saved = value
            },
        },
    })
    try {
        const preferences = {
            execution: { environment: "main", frequency: 10000, refreshRate: 120, historyEnabled: false, historyCapacity: 2048 },
            assembler: "z80asm",
            executionMode: "t-state",
            executionSpeed: "50",
            busCollapsed: false,
            cpuCollapsed: true,
        }
        writePreferences(preferences)
        assert.deepEqual(readPreferences(), preferences)
        saved = JSON.stringify({
            execution: { environment: "bad", frequency: 0, refreshRate: 0, historyEnabled: "false", historyCapacity: 90000 },
            executionMode: "bad",
            executionSpeed: "999",
            busCollapsed: "false",
            cpuCollapsed: null,
        })
        assert.deepEqual(readPreferences(), {
            execution: { ...defaultExecutionSettings },
            assembler: "sjasmplus",
            executionMode: "t-state",
            executionSpeed: "1",
            busCollapsed: true,
            cpuCollapsed: false,
        })
        for (const executionMode of ["instruction", "machine-cycle"]) {
            saved = JSON.stringify({ executionMode })
            assert.equal(readPreferences().executionMode, "t-state")
        }
        saved = JSON.stringify({ executionSpeed: "500" })
        assert.equal(readPreferences().execution.frequency, 500)
        saved = "{invalid"
        assert.equal(readPreferences().executionMode, "t-state")
    } finally {
        if (original) Object.defineProperty(globalThis, "localStorage", original)
        else delete globalThis.localStorage
    }
})
