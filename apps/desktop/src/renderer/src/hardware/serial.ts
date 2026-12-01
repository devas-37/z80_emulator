import type { SerialDevice } from "../../../shared/hardware"
import type { ByteTransport } from "./protocol.ts"

/** No Node integration or native addon in the renderer; Chromium owns the UART handle. */
export class WebSerialTransport implements ByteTransport {
    private readonly port: SerialDevice
    private readonly reader: ReadableStreamDefaultReader<Uint8Array>
    private readonly writer: WritableStreamDefaultWriter<Uint8Array>
    private closing: Promise<void> | undefined
    constructor(port: SerialDevice) {
        if (!port.readable || !port.writable) throw new Error("Serial port has no readable/writable stream")
        this.port = port
        this.reader = port.readable.getReader()
        this.writer = port.writable.getWriter()
    }
    async read(): Promise<Uint8Array> {
        const { value, done } = await this.reader.read()
        if (done || !value) throw new Error("Serial device disconnected")
        return value
    }
    write(bytes: Uint8Array): Promise<void> {
        return this.writer.write(bytes)
    }
    close(): Promise<void> {
        return (this.closing ??= this.shutdown())
    }
    private async shutdown(): Promise<void> {
        await Promise.allSettled([this.reader.cancel(), this.writer.abort()])
        this.reader.releaseLock()
        this.writer.releaseLock()
        await this.port.close()
    }
}
