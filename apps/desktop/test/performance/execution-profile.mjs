// Node runtime benchmark: measures scheduling/transport, not browser rendering FPS.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads"
import { PerformanceObserver, performance, monitorEventLoopDelay } from "node:perf_hooks"
import { serialize } from "node:v8"
import { EmulationRuntime } from "../../src/renderer/src/emulation/runtime.ts"

const program = [0x3e, 0x5a, 0x32, 0x00, 0x40, 0xd3, 0x10, 0x3c, 0xc3, 0x02, 0x00]
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function measure(frequency, transport, emit) {
    let count = 0,
        bytes = 0,
        maxBatchMs = 0,
        gcMs = 0,
        gcCount = 0
    let last
    const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
            gcMs += entry.duration
            gcCount++
        }
    })
    observer.observe({ entryTypes: ["gc"] })
    const before = process.memoryUsage()
    const runtime = new EmulationRuntime(
        (result) => {
            last = result
            if (result.success && result.id === 0) {
                count++
                // Measure serialized payload only in the worker path; direct execution has no serialization.
                if (transport) bytes += serialize(result).byteLength
                maxBatchMs = Math.max(maxBatchMs, result.delivery.metrics.batchMs)
                emit?.(result)
            }
        },
        undefined,
        transport,
    )
    parentPort?.on("message", (request) => runtime.handle(request))
    runtime.handle({ command: "load", segments: [{ address: 0, bytes: program }], entryPoint: 0, id: 1 })
    const start = performance.now()
    runtime.handle({ command: "run", mode: "t-state", speed: frequency, id: 2 })
    await wait(1050)
    runtime.handle({ command: "pause", id: 3 })
    const elapsed = performance.now() - start
    runtime.dispose()
    const after = process.memoryUsage()
    await wait(0)
    observer.disconnect()
    return {
        target: frequency,
        actual: Math.round((last.snapshot.totalTStates * 1000) / elapsed),
        deliveriesPerSecond: +((count * 1000) / elapsed).toFixed(1),
        meanPayloadBytes: transport && count ? Math.round(bytes / count) : 0,
        maxBatchMs: +maxBatchMs.toFixed(3),
        heapGrowthKiB: Math.round((after.heapUsed - before.heapUsed) / 1024),
        gcCount,
        gcMs: +gcMs.toFixed(3),
    }
}

if (!isMainThread) {
    const result = await measure(workerData.frequency, true, (response) => parentPort.postMessage({ snapshot: response }))
    parentPort.postMessage({ result })
} else {
    const results = []
    for (const environment of ["main", "worker"]) {
        for (const frequency of [1, 10, 100, 500, 1000, 10000, 100000, 1000000]) {
            const delay = monitorEventLoopDelay({ resolution: 10 })
            delay.enable()
            let result
            if (environment === "main") result = await measure(frequency, false)
            else
                result = await new Promise((resolve, reject) => {
                    const worker = new Worker(new URL(import.meta.url), { workerData: { frequency } })
                    worker.on("error", reject)
                    worker.on("message", (message) => {
                        if (message.snapshot) worker.postMessage({ command: "ack", sequence: message.snapshot.delivery.sequence, id: 0 })
                        else {
                            resolve(message.result)
                            void worker.terminate()
                        }
                    })
                })
            delay.disable()
            results.push({ environment, ...result, hostEventLoopP99Ms: +(delay.percentile(99) / 1e6).toFixed(2) })
        }
    }
    process.stdout.write(
        `${JSON.stringify({ measuredAt: new Date().toISOString(), note: "Node runtime and real worker_threads. UI FPS is not measured. Heap growth is retained heap delta, not total allocated bytes. Payload size is Node V8 serialization, not Chromium wire size.", results }, null, 2)}\n`,
    )
}
