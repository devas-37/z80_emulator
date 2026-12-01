import { stageProject, prepareZ80Project } from "../project-files.ts"
import type { ProjectAssemblyContext } from "../../shared/project"
import { runAssembler } from "./process.ts"
import { parseZ80asmDiagnostics, parseZ80asmSymbols, parseZ80asmProgram } from "./z80asm.ts"
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { AssemblyRequest, AssemblyResult } from "../../shared/assembly"
import { parseDiagnostics, parseHex, parseListing, parseSymbols } from "./parsers.ts"

export async function assemble(
    request: AssemblyRequest,
    executable: string,
    signal?: AbortSignal,
    timeoutMs = 15000,
    project?: ProjectAssemblyContext,
): Promise<AssemblyResult> {
    const start = performance.now()
    const result: AssemblyResult = {
        success: false,
        revision: request.revision,
        segments: [],
        entryPoint: 0,
        diagnostics: [],
        symbols: {},
        mappings: [],
        listing: "",
        output: "",
        durationMs: 0,
    }
    let directory: string | undefined
    try {
        if (typeof request.source !== "string" || Buffer.byteLength(request.source) > 1024 * 1024 || !Number.isSafeInteger(request.revision))
            throw new Error("Invalid assembly request (maximum source size: 1 MiB)")
        signal?.throwIfAborted()
        directory = await mkdtemp(join(tmpdir(), "z80-assemble-"))
        const cwd = project ? join(directory, "workspace") : directory
        if (project) await stageProject(project.root, cwd)
        const entry = project?.entry ?? "main.asm"
        await writeFile(join(cwd, project?.active ?? "main.asm"), request.source, "utf8")
        const backend = request.assembler ?? "sjasmplus"
        if (backend !== "sjasmplus" && backend !== "z80asm") throw new Error("Invalid assembler selection")
        if (project && backend === "z80asm") await prepareZ80Project(cwd, project.root)
        const entrySource = project ? await readFile(join(cwd, entry), "utf8") : request.source
        const projectName = (file: string) =>
            file
                .replaceAll("\\", "/")
                .replace(cwd.replaceAll("\\", "/") + "/", "")
                .replace(/^\.\//, "")
        const args =
            backend === "z80asm"
                ? [
                      `--list=${join(directory, "main.lst")}`,
                      `--label=${join(directory, "main.sym")}`,
                      `--output=${join(directory, "main.bin")}`,
                      entry,
                  ]
                : [
                      "--nologo",
                      "--dirbol",
                      "--syntax=iFw",
                      "-Wno-fileorg",
                      "--color=off",
                      project ? "--fullpath=rel" : "--fullpath=off",
                      "--cleanonerror",
                      `--raw=${join(directory, "main.bin")}`,
                      `--hex=${join(directory, "main.hex")}`,
                      `--lst=${join(directory, "main.lst")}`,
                      `--sym=${join(directory, "main.sym")}`,
                      entry,
                  ]
        const execution = await runAssembler(executable, args, cwd, backend === "z80asm" ? "z80asm" : "SjASMPlus", signal, timeoutMs)
        result.output = execution.output
        result.diagnostics = backend === "z80asm" ? parseZ80asmDiagnostics(execution.output) : parseDiagnostics(execution.output)
        if (project)
            for (const diagnostic of result.diagnostics) {
                if (diagnostic.file) {
                    diagnostic.file = projectName(diagnostic.file)
                    if (diagnostic.file === project.entry) diagnostic.file = "main.asm"
                }
                diagnostic.message = diagnostic.message.replaceAll(cwd + "/", "")
            }
        if (execution.code !== 0) {
            if (!result.diagnostics.some((item) => item.severity === "error"))
                result.diagnostics.push({ severity: "error", message: "Assembly failed. See assembler output." })
        } else {
            signal?.throwIfAborted()
            const [listing, symbols] = await Promise.all(["main.lst", "main.sym"].map((file) => readFile(join(directory!, file), "utf8")))
            result.listing = listing
            if (backend === "z80asm") {
                const binary = await readFile(join(directory, "main.bin"))
                if (binary.length > 65536) throw new Error("Program exceeds the Z80 64 KiB memory boundary")
                const parsed = parseZ80asmProgram(listing, binary, entrySource, entry)
                result.segments = parsed.segments
                result.entryPoint = parsed.entryPoint
                result.mappings = parsed.mappings
                result.symbols = parseZ80asmSymbols(symbols)
            } else {
                const parsed = parseHex(await readFile(join(directory, "main.hex"), "utf8"))
                result.symbols = parseSymbols(symbols)
                result.mappings = parseListing(listing)
                result.segments = parsed.segments
                result.entryPoint = parsed.entryPoint
            }
            if (project) {
                for (const mapping of result.mappings) {
                    mapping.file = projectName(mapping.file)
                    if (mapping.file === entry) mapping.file = "main.asm"
                }
            }
            result.success = !result.diagnostics.some((item) => item.severity === "error")
        }
    } catch (error) {
        result.diagnostics.push({ severity: "error", message: error instanceof Error ? error.message : String(error) })
    } finally {
        if (directory) await rm(directory, { recursive: true, force: true })
        result.durationMs = Math.round(performance.now() - start)
    }
    if (!result.success) {
        result.segments = []
        result.mappings = []
        result.symbols = {}
    }
    return result
}
