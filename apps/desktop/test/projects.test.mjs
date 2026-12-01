import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink, realpath } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { fileURLToPath } from "node:url"
import { ProjectFiles } from "../src/main/project-files.ts"
import { assemble } from "../src/main/assembler/service.ts"
import { ExecutionEngine } from "../src/renderer/src/emulation/engine.ts"

async function fixture(t) {
    const temporary = await mkdtemp(join(tmpdir(), "z80-project-test-"))
    t.after(() => rm(temporary, { recursive: true, force: true }))
    const root = join(temporary, "project")
    await mkdir(join(root, "lib/nested"), { recursive: true })
    await mkdir(join(root, "src"))
    const entry = ' org 0\n ld sp,$fffe\n call helper\n halt\n include "lib/helper.inc"\n'
    await writeFile(join(root, "main.asm"), entry)
    await writeFile(join(root, "src/start.asm"), entry.replace("lib/helper.inc", "../lib/helper.inc"))
    await writeFile(join(root, "lib/helper.inc"), 'helper:\n ld a,42\n ret\n include "nested/data.inc"\n')
    await writeFile(join(root, "lib/nested/data.inc"), ' db 1,2\n incbin "../../asset.bin"\n')
    await writeFile(join(root, "asset.bin"), Uint8Array.from([0xde, 0xad]))
    return { temporary, root, entry, manager: new ProjectFiles(join(temporary, "project.json")) }
}

test("folder tree, persistence, entry selection and refresh", async (t) => {
    const f = await fixture(t)
    const opened = await f.manager.open(f.root)
    assert.equal(opened.entry, "main.asm")
    assert.ok(opened.entries.some((entry) => entry.path === "lib/helper.inc"))
    const restored = await new ProjectFiles(join(f.temporary, "project.json")).restore()
    assert.equal(restored.entry, "main.asm")
    const context = await f.manager.context(await realpath(join(f.root, "lib/helper.inc")))
    assert.equal(context.active, "lib/helper.inc")
    assert.equal(context.entry, "main.asm")
    await rm(join(f.root, "main.asm"))
    assert.equal((await f.manager.refresh()).entry, null)
    await assert.rejects(f.manager.context(join(f.root, "lib/helper.inc")), /requires main.asm/)
})

test("file access rejects traversal, external symlinks, binary editor opens and hidden dependency trees", async (t) => {
    const f = await fixture(t)
    await writeFile(join(f.temporary, "outside.asm"), " halt")
    await symlink(join(f.temporary, "outside.asm"), join(f.root, "escape.asm"))
    await mkdir(join(f.root, "node_modules"))
    await writeFile(join(f.root, "node_modules/huge.asm"), " halt")
    const opened = await f.manager.open(f.root)
    assert.ok(!opened.entries.some((entry) => entry.path.startsWith("node_modules") || entry.path === "escape.asm"))
    await assert.rejects(f.manager.file("../outside.asm"), /outside/)
    await assert.rejects(f.manager.file(join(f.temporary, "outside.asm")), /authorized/)
    await assert.rejects(f.manager.file("escape.asm"), /outside/)
    await assert.rejects(f.manager.file("asset.bin"), /text/)
    assert.equal(await f.manager.context(join(f.temporary, "outside.asm")), undefined)
})

for (const backend of ["sjasmplus", "z80asm"])
    for (const entry of ["main.asm", "src/start.asm"]) {
        test(`${backend}: ${entry}, nested includes, INCBIN, dirty module overlay and mappings`, async (t) => {
            const f = await fixture(t)
            const executable =
                process.env[backend === "z80asm" ? "Z80ASM_PATH" : "SJASMPLUS_PATH"] ||
                fileURLToPath(
                    new URL(
                        `../resources/assemblers/${backend}/${process.platform}-${process.arch}/${process.platform === "win32" ? backend + ".exe" : backend}`,
                        import.meta.url,
                    ),
                )
            const source = 'helper:\n ld a,99\n ret\n include "nested/data.inc"\n'
            const before = await readdir(f.root)
            const result = await assemble({ source, revision: 3, assembler: backend }, executable, undefined, 15000, {
                root: f.root,
                entry,
                active: "lib/helper.inc",
            })
            assert.equal(result.success, true, JSON.stringify(result.diagnostics))
            assert.ok(result.mappings.some((mapping) => mapping.file === "lib/helper.inc" && mapping.line === 2))
            assert.ok(result.mappings.some((mapping) => mapping.file === "main.asm"))
            assert.deepEqual(result.segments[0].bytes.slice(-4), [1, 2, 0xde, 0xad])
            const engine = new ExecutionEngine()
            engine.load(result.segments, result.entryPoint)
            for (let i = 0; i < 10 && !engine.halted; i++) engine.step("instruction")
            assert.equal(engine.snapshot().cpu.a, 99)
            assert.match(await readFile(join(f.root, "lib/helper.inc"), "utf8"), /ld a,42/)
            assert.deepEqual(await readdir(f.root), before, "assembler outputs must not appear in the project")
        })
    }

test("Open Folder never creates main; New Project creates and never overwrites it", async (t) => {
    const f = await fixture(t)
    await rm(join(f.root, "main.asm"))
    assert.equal((await f.manager.open(f.root)).entry, null)
    await assert.rejects(readFile(join(f.root, "main.asm")), { code: "ENOENT" })
    assert.equal((await f.manager.newProject(f.root)).entry, "main.asm")
    await writeFile(join(f.root, "main.asm"), "CUSTOM CONTENT")
    await f.manager.newProject(f.root)
    assert.equal(await readFile(join(f.root, "main.asm"), "utf8"), "CUSTOM CONTENT")
    await rm(join(f.root, "main.asm"))
    await writeFile(join(f.temporary, "outside.asm"), "outside")
    await symlink(join(f.temporary, "outside.asm"), join(f.root, "main.asm"))
    await assert.rejects(f.manager.newProject(f.root), /regular file/)
})

test("project file actions create, rename, reject collisions/traversal and keep main fixed", async (t) => {
    const f = await fixture(t)
    await f.manager.open(f.root)
    assert.equal(await f.manager.create("", "modules", true), "modules")
    assert.equal(await f.manager.create("modules", "test.inc", false), "modules/test.inc")
    await f.manager.rename("modules", "renamed")
    assert.equal(await readFile(join(f.root, "renamed/test.inc"), "utf8"), "")
    await assert.rejects(f.manager.create("", "main.asm", false), { code: "EEXIST" })
    await assert.rejects(f.manager.rename("renamed", "lib"), /already exists/)
    for (const name of ["..", "a/b", "a\\b", "", "nul\0.asm"]) await assert.rejects(f.manager.create("", name, false), /valid/)
    await assert.rejects(f.manager.target(".", false), /outside/)
    await assert.rejects(f.manager.rename("", "other"), /root/)
    await f.manager.rename("main.asm", "app.asm")
    assert.equal((await f.manager.refresh()).entry, null)
    assert.equal((await new ProjectFiles(join(f.temporary, "project.json")).restore()).entry, null)
    await f.manager.create("", "main.asm", false)
    assert.equal((await f.manager.refresh()).entry, "main.asm")
    await f.manager.close()
    assert.equal(await f.manager.refresh(), null)
    assert.equal(await new ProjectFiles(join(f.temporary, "project.json")).restore(), null)
})

test("renaming an active file directory updates its Save target", async (t) => {
    const { SourceFiles } = await import("../src/main/source-files.ts")
    const f = await fixture(t)
    await f.manager.open(f.root)
    const files = new SourceFiles(join(f.temporary, "files.json"))
    await files.open(await f.manager.file("lib/helper.inc"))
    const moved = await f.manager.rename("lib", "renamed")
    await files.relocate(moved.from, moved.to)
    assert.equal(files.currentFilePath, join(moved.to, "helper.inc"))
    await files.save("NEW SOURCE")
    assert.equal(await readFile(join(f.root, "renamed/helper.inc"), "utf8"), "NEW SOURCE")
    await assert.rejects(readFile(join(f.root, "lib/helper.inc")), { code: "ENOENT" })
})
