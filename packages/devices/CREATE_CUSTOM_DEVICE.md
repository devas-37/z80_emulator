# Custom device yaratish

Bu qo‘llanma hozirgi registry arxitekturasiga mos. Misol sifatida **8 ta LED**
qurilmasini yaratamiz: ASM `OUT` bilan qiymat yozadi, `IN` bilan o‘qiydi, UI esa
bitlarni ko‘rsatadi. UI’dagi tugma ham controller orqali qurilmaga input yuboradi.

Barcha yo‘llar `emulator_electron/` loyiha ildizidan berilgan.

## 1. Fayllar va oqim

Yaratiladigan fayllar:

```text
packages/devices/src/led8/device.ts
apps/desktop/src/renderer/src/devices/Led8Device.svelte
packages/devices/test/led8.test.mjs
examples/devices/led8.asm
```

Ro‘yxatga qo‘shiladigan joylar:

```text
packages/devices/src/catalog.ts                         controller factory + default instance
apps/desktop/src/renderer/src/devices/views.ts          UI component
```

Oqim:

```text
ASM IN/OUT → engine → DeviceRegistry → device controller
                                      ↓ revision o‘zgarsa
                                device.snapshot()
                                      ↓
                  Main: cached view / Worker: partial update
                                      ↓
                          deviceViews → Svelte component

UI input → oninput(event) → execution controller → device.input(event)
```

Worker handler, `ExecutionSnapshot`, `EngineCheckpoint` yoki execution backend’ga
LED uchun alohida field/handler qo‘shmaysiz. `catalog.ts` ikkala backend tomonidan
import qilinadi; qurilma factory’si shu yerda ma’lum bo‘lishi kerak.

## 2. Controller yozish

`packages/devices/src/led8/device.ts`:

```ts
import type { Peripheral } from "../registry.ts"

export interface LedConfig {
    port: number
}
export interface LedSnapshot {
    value: number
}
interface LedSave {
    version: 1
    value: number
}

function byte(value: unknown): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 255) throw new Error("LED value must be a byte")
    return value
}

export function parseLedConfig(value: unknown): LedConfig {
    if (!value || typeof value !== "object" || !("port" in value)) throw new Error("LED configuration needs a port")
    return { port: byte(value.port) }
}

export class Led8Device implements Peripheral<LedSnapshot, LedConfig> {
    readonly type = "led8"
    readonly id: string
    readonly configuration: LedConfig
    readonly ports: readonly number[]
    revision = 0
    private value = 0

    constructor(id: string, configuration: LedConfig) {
        this.id = id
        this.configuration = Object.freeze(parseLedConfig(configuration))
        this.ports = Object.freeze([this.configuration.port])
    }

    private setValue(value: number): void {
        if (value === this.value) return
        this.value = value
        this.revision++
    }

    read(port: number): number {
        return (port & 255) === this.configuration.port ? this.value : 255
    }

    write(port: number, value: number): void {
        if ((port & 255) === this.configuration.port) this.setValue(value & 255)
    }

    // Oddiy latch vaqtga bog‘liq emas. Bu metodda snapshot yaratmaymiz.
    advance(_us: number): void {}

    reset(): void {
        this.setValue(0)
    }

    // Faqat UI uchun. Authoritative object yoki writable memory qaytarmang.
    snapshot(): LedSnapshot {
        return { value: this.value }
    }

    // To‘liq resume holati. Bu oddiy device uchun value yetarli.
    capture(): LedSave {
        return { version: 1, value: this.value }
    }

    restore(state: unknown): void {
        if (!state || typeof state !== "object" || !("version" in state) || state.version !== 1 || !("value" in state))
            throw new Error("Invalid LED save state")
        this.setValue(byte(state.value))
    }

    input(event: unknown): void {
        if (!event || typeof event !== "object" || !("type" in event) || event.type !== "set" || !("value" in event))
            throw new Error("Invalid LED input")
        this.setValue(byte(event.value))
    }

    // Event listener yoki boshqa resurs bo‘lsa, shu yerda tozalang.
    dispose(): void {}
}
```

`id` — instance nomi (`led-main`, `led-status`), `type` — factory/UI turi (`led8`).
Bir turdan ko‘p instance bo‘lishi mumkin. `revision` observable holat o‘zgarganda
oshadi; bir xil qiymatni qayta yozishda oshmaydi. Controller’ga Svelte, DOM yoki
Electron import qilmang. Node strip-types ishlatilgani uchun constructor parameter
property (`constructor(readonly id: string)`) o‘rniga yuqoridagi oddiy field’larni yozing.

## 3. Factory va default instance qo‘shish

`packages/devices/src/catalog.ts` boshiga import qo‘shing:

```ts
import { Led8Device, parseLedConfig } from "./led8/device.ts"
```

Mavjud `deviceFactories` map yaratilgandan keyin, `createDeviceRegistry()` dan oldin:

```ts
deviceFactories.set("led8", (id, configuration) => new Led8Device(id, parseLedConfig(configuration)))
```

`createDeviceRegistry()` ichida, mavjud LCD yaratilishidan keyin va `return` dan oldin:

```ts
registry.create("led-main", "led8", { port: 0x20 })
```

Ikkinchi instance kerak bo‘lsa:

```ts
registry.create("led-status", "led8", { port: 0x21 })
```

Registry duplicate ID va boshqa device band qilgan portni rad etadi. Hozirgi
routing **pastki 8 address bit** bilan ishlaydi: `$0020` va `$AB20` bir port.
LCD `$10`, `$11`, `$12` ni ishlatadi; `$20` bu misolda bo‘sh.

Port/configuration instance yaratilganda belgilanadi. Ularni joyida o‘zgartirmang:
routing jadvali eski portlarda qoladi. Yangi konfiguratsiya uchun instance’ni olib
tashlab qayta yarating yoki mos boshqaruv protokolini alohida loyihalang.

## 4. Svelte ko‘rinishini yozish

`apps/desktop/src/renderer/src/devices/Led8Device.svelte`:

```svelte
<script lang="ts">
    import type { LedSnapshot } from '@z80/devices/led8'

    let { data, oninput }: {
        data: unknown
        oninput?: (event: unknown) => void
    } = $props()

    function decode(value: unknown): LedSnapshot {
        if (!value || typeof value !== 'object' || !('value' in value) ||
            typeof value.value !== 'number' || !Number.isInteger(value.value) ||
            value.value < 0 || value.value > 255)
            throw new Error('Invalid LED snapshot')
        return value as LedSnapshot
    }
    const current = $derived(decode(data))
    const bits = Array.from({ length: 8 }, (_, index) => 7 - index)
</script>

<div class="led-device">
    <div class="leds" aria-label="LED data bits">
        {#each bits as bit}
            <span class="led" class:on={Boolean(current.value & (1 << bit))}
                aria-label={`D${bit}: ${(current.value >> bit) & 1}`}>
                D{bit}
            </span>
        {/each}
    </div>
    <output>{current.value.toString(2).padStart(8, '0')}</output>
    <button onclick={() => oninput?.({ type: 'set', value: current.value ^ 255 })}>
        Invert
    </button>
</div>

<style>
    .led-device { display: grid; gap: 16px; padding: 20px; }
    .leds { display: flex; flex-wrap: wrap; gap: 8px; }
    .led { border: 1px solid var(--border); border-radius: 50%; padding: 10px;
        color: var(--text-placeholder); background: var(--element-background); }
    .led.on { color: var(--success); background: var(--success-background); }
    output { font-family: ui-monospace, monospace; color: var(--text); }
</style>
```

Yuqoridagi type import **keyingi bo‘limdagi package export** orqali ishlaydi:

```ts
import type { LedSnapshot } from "@z80/devices/led8"
```

Komponent controller instance yaratmaydi, `write()` yoki `restore()` chaqirmaydi.
`data` read-only UI ko‘rinishi; uni o‘zgartirmang. `oninput` voqeani controller orqali
Main/Worker’dagi authoritative device’ga yuboradi. Komponent backend turini bilmaydi.

## 5. Type export va UI registry

`packages/devices/package.json` dagi `exports` obyektiga qo‘shing:

```json
"./led8": "./src/led8/device.ts"
```

Bu export type importni qulay qiladi; core protokoliga hech qanday field qo‘shmaydi.

`apps/desktop/src/renderer/src/devices/views.ts` ga import:

```ts
import Led8Device from "./Led8Device.svelte"
```

Mavjud `deviceViews` map’ga entry qo‘shing:

```ts
['led8', { label: 'LED ×8', component: Led8Device }],
```

UI registry **type** bo‘yicha, engine registry esa **instance ID** bo‘yicha ishlaydi.
Bir nechta instance tablarda alohida chiqadi. Hozir ularning tab label’lari bir xil
bo‘lishi mumkin; instance nomini ko‘rsatish kerak bo‘lsa `DevicesPanel.svelte` dagi
label’ga `device.id` ni ham kiriting.

## 6. ASM example

`examples/devices/led8.asm`:

```asm
; LED x8: write a pattern to the custom device and read it back.
LED_PORT: equ $20
        org $0000
        di
        ld a,$a5
        out (LED_PORT),a
        in a,(LED_PORT)
        ld ($4000),a
        halt
```

Ilovani qayta ishga tushiring. **Examples → Devices → Led8 → Paste to editor →
Build → Run**. LED’lar `10100101` ni, RAM `$4000` esa `$A5` ni ko‘rsatadi.
UI’dagi Invert’dan keyin qiymat `$5A` bo‘ladi. Reset LED’larni nolga qaytaradi.

## 7. Runtime’da qo‘shish va olib tashlash

Default instance o‘rniga ilovaning execution controller’i mavjud joyda:

```ts
await emulation.registerDevice("led-extra", "led8", { port: 0x22 })
await emulation.deviceInput("led-extra", { type: "set", value: 0xa5 })
await emulation.removeDevice("led-extra")
```

Bu yerda `emulation` — mavjud `EmulationClient` instance’i; yangi client yaratmang.
`App.svelte` da u optional bo‘lgani uchun kerakli joyda mavjudligini tekshiring.
Factory avval katalogga qo‘shilgan bo‘lishi shart. Runtime registration JavaScript
kodini Worker’ga yuklamaydi. Bir xil ID bilan default va runtime instance’ni
ikki marta yaratmang. Ilovada hozir umumiy “Add device” formasi mavjud emas.

## 8. Test

`packages/devices/test/led8.test.mjs`:

```js
import test from "node:test"
import assert from "node:assert/strict"
import { Led8Device } from "../src/led8/device.ts"
import { createDeviceRegistry } from "../src/catalog.ts"

test("LED I/O, revision, input and complete restore", () => {
    const device = new Led8Device("test", { port: 0x20 })
    device.write(0xab20, 0xa5)
    assert.equal(device.read(0x20), 0xa5)
    const revision = device.revision
    device.write(0x20, 0xa5)
    assert.equal(device.revision, revision)
    const saved = structuredClone(device.capture())
    device.reset()
    assert.equal(device.read(0x20), 0)
    device.restore(saved)
    assert.equal(device.read(0x20), 0xa5)
    device.input({ type: "set", value: 0x5a })
    assert.equal(device.snapshot().value, 0x5a)
})

test("unchanged registry entries are not republished", () => {
    const registry = createDeviceRegistry()
    registry.collect(true)
    const led = registry.enumerate().find((device) => device.type === "led8")
    assert.ok(led, "add the default led8 instance to catalog.ts first")
    registry.write(led.configuration.port, 0xa5)
    assert.equal(registry.collect().entries.length, 1)
    assert.equal(registry.collect().entries.length, 0)
    const saved = structuredClone(registry.capture())
    registry.reset()
    registry.restore(saved)
    assert.equal(registry.read(led.configuration.port), 0xa5)
})
```

Loyiha ildizidan:

```sh
pnpm --filter @z80/devices test
pnpm check
NODE_OPTIONS=--experimental-strip-types pnpm build
pnpm --filter @z80/desktop test:emulation
```

Oxirgi suite’dagi ba’zi mavjud testlar default katalogdagi LCD va keyboard instance’larini tekshiradi.
Default device qo‘shganda ularning membership expectation’larini yangilang; LCD’ni
olib tashlash yoki testlarni o‘chirish kerak emas. Yangi device uchun real ASM output,
Main/Worker parity va ikkala yo‘nalishda backend switching’ni ham tekshiring.

## 9. Murakkab device yozganda

- `advance(us)` virtual vaqt oladi. Timer/keyboard/UART mantig‘ida `Date.now()`,
  `setInterval()` yoki UI FPS’ga tayanmang. Hozir engine har yarim T-state’da
  `0.5 µs` beradi — nominal 1MHz virtual hardware clock.
- `advance()` CPU hot path’da: snapshot, serialize, yangi array/object yaratmang.
  Ichki hisoblagichlar har edge’da o‘zgarishi mumkin, lekin revision faqat observable
  holat o‘zgarganda oshsin.
- `capture()` timer remainder, pending transfer, FIFO, interrupt holati va barcha
  resume uchun kerakli ma’lumotni saqlasin. `snapshot()` shu maqsad uchun yetarli emas.
- FIFO/audio/input event’larini bitta “oxirgi qiymat” snapshot’iga almashtirmang.
  Queue chegarasi va overflow siyosatini belgilang. `input()` buyrug‘i kelgan
  event’ni authoritative device ichida qayta ishlaydi.
- VGA uchun to‘liq framebuffer’ni har global snapshot’da yubormang. Dirty regions,
  mustaqil chastota va owned transferable buffers uchun keyin alohida channel
  qo‘shiladi; hozir bunday tayyor transport yo‘q. Authoritative buffer’ni detach qilmang.
- Oddiy object/array snapshot’lar registry tomonidan freeze qilinadi. Typed array
  elementlari freeze qilinmaydi: ularni qaytarsangiz live authoritative array emas,
  alohida owned copy bo‘lishi shart.
- DOM, Canvas va media resurslari UI’da; CPU, registrlar, vaqt va device memory
  engine tomonda bo‘lsin. Listener/resurslarni `dispose()`/Svelte cleanup’da tozalang.

Amaldagi LCD namunasi: `src/lcd2004/peripheral.ts`, `parallel.ts`,
`lcd2004.ts` va `apps/desktop/src/renderer/src/devices/LcdDevice.svelte`.
Arxitektura va benchmark tafsilotlari: `docs/device-architecture.md`.
