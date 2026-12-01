import type { EmulationRequest } from "../../../shared/emulation"
import { EmulationRuntime } from "./runtime"

const runtime = new EmulationRuntime((response) => self.postMessage(response), undefined, true)
self.onmessage = (event: MessageEvent<EmulationRequest>) => runtime.handle(event.data)
