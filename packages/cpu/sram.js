export class SRAM {
    constructor(size = 65536) {
        this.sram = new Uint8Array(size)
    }
    init(data) {
        if (data.length > this.sram.length) throw new RangeError("Dastur xotiraga sig‘maydi")
        this.sram.fill(0)
        this.sram.set(data)
    }
    write(address, data) {
        this.sram[address & 0xffff] = data & 0xff
    }
    read(address) {
        return this.sram[address & 0xffff] ?? 0
    }
}
