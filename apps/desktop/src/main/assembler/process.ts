import { spawn } from "node:child_process"

export async function runAssembler(
    executable: string,
    args: string[],
    cwd: string,
    name: string,
    signal?: AbortSignal,
    timeoutMs = 15000,
): Promise<{ code: number | null; output: string }> {
    return new Promise((resolve, reject) => {
        const env = { ...process.env }
        delete env.SJASMPLUSOPTS
        const child = spawn(executable, args, { cwd, env, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
        let output = ""
        let failure: Error | undefined
        const stop = (error: Error) => {
            failure ??= error
            child.kill("SIGKILL")
        }
        const timer = setTimeout(() => stop(new Error("Assembly timed out")), timeoutMs)
        const cancel = () => stop(new Error("Assembly cancelled"))
        signal?.addEventListener("abort", cancel, { once: true })
        if (signal?.aborted) cancel()
        const collect = (chunk: Buffer) => {
            if (output.length + chunk.length > 1024 * 1024) stop(new Error("Assembler output exceeded 1 MiB"))
            else output += chunk.toString("utf8")
        }
        child.stdout.on("data", collect)
        child.stderr.on("data", collect)
        child.once("error", (error) => {
            failure = new Error(`Could not start ${name}: ${error.message}`)
        })
        child.once("close", (code) => {
            clearTimeout(timer)
            signal?.removeEventListener("abort", cancel)
            if (failure) reject(failure)
            else resolve({ code, output })
        })
    })
}
