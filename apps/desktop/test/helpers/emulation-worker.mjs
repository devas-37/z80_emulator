import { parentPort } from "node:worker_threads"
import { EmulationRuntime } from "../../src/renderer/src/emulation/runtime.ts"
const runtime = new EmulationRuntime((result) => parentPort.postMessage(result), undefined, true)
parentPort.on("message", (request) => runtime.handle(request))
