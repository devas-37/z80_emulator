/** Simple v2, byte-for-byte matching firmware/code/code.ino. */
export interface ByteTransport {
    write(bytes: Uint8Array): Promise<void>
    read(): Promise<Uint8Array>
    close(): Promise<void>
}
export class ProtocolError extends Error {}
export class FirmwareError extends Error {
    readonly status: number
    readonly data: Uint8Array
    constructor(status: number, data: Uint8Array) {
        super(
            (
                {
                    1: "Firmware rejected command/session/sequence",
                    2: "Request CRC rejected",
                    3: "RAM verification mismatch",
                    4: "BUSACK acquisition, bus grant or handover failed; inspect hardware",
                    5: "Incomplete upload or execution not authorized",
                } as Record<number, string>
            )[status] ?? `Unknown firmware status ${status}`,
        )
        this.status = status
        this.data = data
    }
}
export class VerificationError extends Error {}
export function crc16(bytes: Uint8Array): number {
    let crc = 0xffff
    for (const byte of bytes) {
        crc ^= byte << 8
        for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff
    }
    return crc
}
export function frame(command: number, sequence: number, payload: Uint8Array): Uint8Array {
    const bytes = new Uint8Array(payload.length + 10)
    bytes.set([0x5a, 0x55, 2, command, sequence & 255, sequence >>> 8, payload.length & 255, payload.length >>> 8])
    bytes.set(payload, 8)
    const checksum = crc16(bytes.subarray(2, bytes.length - 2))
    bytes[bytes.length - 2] = checksum & 255
    bytes[bytes.length - 1] = checksum >>> 8
    return bytes
}
export class SimpleProtocol {
    private sequence = 0
    private buffered = new Uint8Array(0)
    private broken = false
    private inFlight = false
    private readonly token: Uint8Array
    private readonly transport: ByteTransport
    private readonly timeout: number
    constructor(transport: ByteTransport, token = crypto.getRandomValues(new Uint8Array(8)), timeout = 5000) {
        if (token.length !== 8) throw new ProtocolError("Invalid session token")
        this.transport = transport
        this.token = token.slice()
        this.timeout = timeout
    }
    async hello(): Promise<number> {
        if (this.sequence !== 0) throw new ProtocolError("Session already initialized")
        const data = await this.exchange("H")
        if (data.length !== 8 || new TextDecoder().decode(data.subarray(0, 7)) !== "SIMPLE2" || data[7]! > 3) {
            await this.close()
            throw new ProtocolError("Device is not Simple v2 firmware")
        }
        return data[7]!
    }
    async close(): Promise<void> {
        this.broken = true
        await this.transport.close()
    }

    async exchange(command: string, data = new Uint8Array(0)): Promise<Uint8Array> {
        if (this.broken) throw new ProtocolError("Serial session is unusable; reconnect before retrying")
        if (this.inFlight) throw new ProtocolError("Another serial command is pending")
        if (this.sequence >= 0xffff || (command !== "H" && this.sequence === 0)) throw new ProtocolError("Reconnect to establish a new session")
        if (command.length !== 1 || data.length > 18) throw new ProtocolError("Invalid Simple v2 command")
        this.inFlight = true
        const sequence = this.sequence++
        const payload = new Uint8Array(8 + data.length)
        payload.set(this.token)
        payload.set(data, 8)
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
            const result = await Promise.race([
                this.transact(command.charCodeAt(0), sequence, payload),
                new Promise<never>((_, reject) => {
                    timer = setTimeout(() => reject(new ProtocolError("Serial response timed out; CPU execution state is unconfirmed")), this.timeout)
                }),
            ])
            if (result.status !== 0) throw new FirmwareError(result.status, result.data)
            return result.data
        } catch (error) {
            // Only a complete, CRC/identity-checked status-3 response can be retried.
            if (!(error instanceof FirmwareError) || error.status !== 3) {
                this.broken = true
                await this.transport.close().catch(() => {})
            }
            throw error
        } finally {
            clearTimeout(timer)
            this.inFlight = false
        }
    }
    private async transact(command: number, sequence: number, payload: Uint8Array): Promise<{ status: number; data: Uint8Array }> {
        if (this.buffered.length) throw new ProtocolError("Unexpected trailing serial response")
        await this.transport.write(frame(command, sequence, payload))
        const header = await this.take(8)
        if (header[0] !== 0x5a || header[1] !== 0x55 || header[2] !== 2 || header[7] !== 0 || header[6]! < 9 || header[6]! > 25)
            throw new ProtocolError("Invalid serial response header")
        const tail = await this.take(header[6]! + 2)
        const response = new Uint8Array(header.length + tail.length)
        response.set(header)
        response.set(tail, 8)
        const expectedCrc = response[response.length - 2]! | (response[response.length - 1]! << 8)
        if (crc16(response.subarray(2, response.length - 2)) !== expectedCrc) throw new ProtocolError("Serial response CRC mismatch")
        if (
            header[3] !== (command | 0x80) ||
            (header[4]! | (header[5]! << 8)) !== sequence ||
            !this.token.every((byte, i) => response[9 + i] === byte)
        )
            throw new ProtocolError("Stale or mismatched serial response identity")
        if (response[8]! > 5) throw new ProtocolError("Unknown firmware response status")
        return { status: response[8]!, data: response.slice(17, -2) }
    }
    private async take(count: number): Promise<Uint8Array> {
        while (this.buffered.length < count) {
            const chunk = await this.transport.read()
            if (!chunk.length) throw new ProtocolError("Serial device disconnected")
            if (chunk.length + this.buffered.length > 4096) throw new ProtocolError("Excess serial input")
            const joined = new Uint8Array(this.buffered.length + chunk.length)
            joined.set(this.buffered)
            joined.set(chunk, this.buffered.length)
            this.buffered = joined
        }
        const result = this.buffered.slice(0, count)
        this.buffered = this.buffered.slice(count)
        return result
    }
}
