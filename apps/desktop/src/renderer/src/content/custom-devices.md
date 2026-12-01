# Custom device yaratish

Virtual device Z80 bilan I/O portlari orqali ishlaydi. Controller TypeScript’da yoziladi,
ko‘rinishi esa Svelte komponenti bo‘ladi. Hozir device qo‘shish loyiha source’ini
tahrirlash va ilovani qayta build qilish orqali bajariladi; ASM editoridagi kod
device’ning o‘zini yaratmaydi.

## 1. Controller yozing

Masalan, $20 portiga yozilgan oxirgi baytni eslab qoladigan qurilma yarating.
Fayl: `packages/devices/src/byte-latch/device.ts`.

```ts
import type { Peripheral } from "../registry.ts"

export class ByteLatch implements Peripheral<{ value: number }, { port: number }> {
    readonly type = "byte-latch"
    readonly id: string
    readonly configuration: { port: number }
    readonly ports: readonly number[]
    revision = 0
    private value = 0

    constructor(id: string, configuration: unknown) {
        const config = configuration as { port?: unknown } | null
        if (!config || typeof config.port !== "number" || !Number.isInteger(config.port) || config.port < 0 || config.port > 255)
            throw new Error("Invalid latch port")
        this.id = id
        this.configuration = Object.freeze({ port: config.port })
        this.ports = [config.port]
    }

    read(_port: number): number {
        return this.value
    }

    write(_port: number, value: number): void {
        const next = value & 255
        if (next === this.value) return
        this.value = next
        this.revision++
    }

    advance(_us: number): void {}
    reset(): void {
        this.write(this.configuration.port, 0)
    }
    snapshot(): { value: number } {
        return { value: this.value }
    }
    capture(): { value: number } {
        return { value: this.value }
    }

    restore(state: unknown): void {
        const saved = state as { value?: unknown } | null
        if (!saved || typeof saved.value !== "number" || !Number.isInteger(saved.value) || saved.value < 0 || saved.value > 255)
            throw new Error("Invalid latch state")
        this.write(this.configuration.port, saved.value)
    }
}
```

Controller DOM, Svelte yoki Electron’ga bog‘liq bo‘lmasin. U Main Thread va Web Worker’da
bir xil ishlashi kerak.

## 2. Factory va instance qo‘shing

`packages/devices/src/catalog.ts` ichida controllerni import qiling va
`createDeviceRegistry` funksiyasidan oldin factory’ni ro‘yxatdan o‘tkazing:

```ts
import { ByteLatch } from "./byte-latch/device.ts"

deviceFactories.set("byte-latch", (id, configuration) => new ByteLatch(id, configuration))
```

Shu fayldagi `createDeviceRegistry()` funksiyasida, `return registry` oldidan instance yarating:

```ts
registry.create("my-latch", "byte-latch", { port: 0x20 })
```

Har instance’ning ID’si yagona bo‘lishi kerak. Registry portning pastki 8 bitini
dekodlaydi; `read/write` esa to‘liq 16-bit port manzilini oladi.
Bir portni ikki device egallasa registry xato beradi.

Standart qurilmalarda $10–$12 LCD uchun, $FE/$60/$64 keyboard uchun band.
$20 ushbu misolda bo‘sh port sifatida tanlandi.

## 3. Svelte view qo‘shing

Fayl: `apps/desktop/src/renderer/src/devices/ByteLatchDevice.svelte`.

```svelte
<script lang="ts">
    let { data }: { data: unknown } = $props()
    const current = $derived(data as { value: number })
</script>

<p>Latch: ${current.value.toString(16).toUpperCase().padStart(2, "0")}</p>
```

`apps/desktop/src/renderer/src/devices/views.ts` ichida import va view yozuvini qo‘shing:

```ts
import ByteLatchDevice from "./ByteLatchDevice.svelte"

deviceViews.set("byte-latch", {
    label: "Byte Latch",
    component: ByteLatchDevice,
})
```

View device instance’i bilan Devices tabida ko‘rinadi. Core snapshot yoki worker
protocol’iga device uchun alohida field qo‘shish kerak emas.

## 4. ASM’dan sinab ko‘ring

```asm
    ORG $0000
    LD A, $2A
    OUT ($20), A
    IN A, ($20)
    LD ($4000), A
    HALT
```

Build → Run yoki Step qiling. View’da $2A, RAM $4000’da esa $2A chiqishi kerak.

## Lifecycle qoidalari

- `revision` UI’da ko‘rinadigan holat o‘zgarganda oshadi. Registry snapshot’ni shu revision bo‘yicha cache qiladi.
- `snapshot()` UI uchun ajratilgan ma’lumot qaytaradi. Mutable array yoki buffer’ni controller bilan bo‘lishmang.
- `capture()/restore()` to‘liq ichki holatni saqlaydi: navbatlar, timer, latch va pending operatsiyalar ham kiradi. Restore input’ni tekshirsin.
- `advance(us)` virtual hardware vaqtidir. Timerlarni UI refresh, `setInterval` yoki browser FPS bilan yurgizmang.
- `reset()` deterministik boshlang‘ich holatga qaytarsin. Failed load mavjud holatni buzmasligi kerak.
- UI input kerak bo‘lsa view’dan `oninput?.(event)` yuboring va controller’da `input(event)` orqali tekshirib qo‘llang. UI snapshot’ini bevosita o‘zgartirmang.
- Tashqi resurslar kerak bo‘lsa ixtiyoriy `dispose()` ularni tozalasin. Katta video/audio oqimlarini har snapshot’da to‘liq yubormang.

## Tekshiruv

Controller testlarini `packages/devices/test/` ichiga qo‘shing: port read/write,
reset, revision, noto‘g‘ri configuration/state va capture → restore tengligi.

Main Thread hamda Web Worker rejimlarida bir xil ASM natijasini tekshiring.
Backend almashganda device holati saqlanishini ham sinang.

```sh
pnpm --filter @z80/devices test
pnpm --filter @z80/desktop test:emulation
pnpm check
pnpm build
```
