# @z80/devices — LCD 20×4

HD44780 asosidagi virtual LCD2004: alohida TypeScript controller va Svelte 5
Canvas ko‘rinishi. Controller DOM, Electron yoki CPU paketiga bog‘liq emas.
Ekranni bosganda **Black on green** va **White on blue** almashadi; klaviaturada
Tab bilan fokuslab Enter/Space ham ishlaydi. Rang almashishi LCD xotirasini o‘zgartirmaydi.

## Demoni ochish

Repo ildizidan (`emulator_electron/`):

```sh
pnpm install
pnpm --filter @z80/devices demo
```

Terminaldagi lokal URL’ni oching. Demo: 4 qator matn, custom yurak belgisi,
counter, backlight va contrast. Manba: `examples/LcdDemo.svelte`.

## Eng sodda foydalanish

```ts
import { Lcd2004 } from "@z80/devices/lcd2004"

const lcd = new Lcd2004()
lcd.command(0x38) // 8-bit interface, ikki ichki qator, 5×8 nuqta
lcd.command(0x0c) // display ON, cursor OFF, blink OFF
lcd.command(0x06) // yozganda address +1, display shift yo‘q
lcd.clear()
lcd.setCursor(0, 0) // column 0..19, row 0..3
lcd.print("Salom Z80!")
lcd.setCursor(0, 1)
lcd.print("LCD 20x4")
const snapshot = lcd.snapshot()
```

`command()` / `data()` oldingi buyruq tugashini virtual vaqt ichida avtomatik
kutadi. `print()` ham shunday ishlaydi. Bu o‘rganish uchun qulay API.
Svelte’da o‘zgargan snapshot’ni qayta tayinlang:

```svelte
<script lang="ts">
    import { Lcd2004 } from '@z80/devices/lcd2004'
    import LcdDisplay from '@z80/devices/Lcd2004.svelte'

    const lcd = new Lcd2004()
    lcd.command(0x38)
    lcd.command(0x0c)
    lcd.command(0x06)
    lcd.print('Hello, LCD!')
    let snapshot = $state.raw(lcd.snapshot())

    function update() {
        lcd.setCursor(0, 1)
        lcd.print('Updated')
        snapshot = lcd.snapshot()
    }
</script>

<LcdDisplay {snapshot} backlight={true} contrast={0.85} />
<button onclick={update}>Update</button>
```

Paketni boshqa workspace paketdan import qilish uchun uning `dependencies`
qismiga `"@z80/devices": "workspace:*"` qo‘shib, `pnpm install` bajaring.

## Registrlar va vaqt

| API                  | Vazifa                                                      |
| -------------------- | ----------------------------------------------------------- |
| `write(false, byte)` | Instruction register; busy bo‘lsa `false` qaytarib yozmaydi |
| `write(true, byte)`  | Data register; busy bo‘lsa yozmaydi                         |
| `read(false)`        | Bit 7 = busy flag, bit 6..0 = address counter               |
| `read(true)`         | Data o‘qish va address’ni siljitish; busy paytida 0         |
| `advance(us)`        | Controller virtual vaqtini mikrosekundda oldinga surish     |
| `snapshot()`         | 80 ta belgi kodi va har biri uchun 8 ta 5-bit pixel qatori  |

Oddiy buyruq/data operatsiyasi — 37 µs, clear/home — 1520 µs.
Vaqt haqiqiy wall clock’dan mustaqil. Blink uchun ham vaqtni oldinga suring
(demo buni interval orqali qiladi). `new Lcd2004()` display OFF va 8-bit holatda
boshlanadi. `0x0c` yuborilmaguncha harflar ko‘rinmaydi.

## Desktop Z80 bilan tayyor ulanish

Desktop ilovasida LCD emulyatsiya engine’iga ulangan. **Examples → Devices →
Lcd2004 pins → Paste to editor → Build → Run** orqali ishga tushiring.
Run tezligini 100000 yoki 1000000 T/s tanlang; default 100 T/s’da namuna sekin ishlaydi.
Namuna to‘rt qatorni yozadi, busy flag’ni tekshiradi va LCD’dan o‘qilgan birinchi
`H` belgisini RAM `$4000` ga saqlaydi.

| Port (low byte) | OUT                                   | IN                                   |
| --------------- | ------------------------------------- | ------------------------------------ |
| `$10`           | D0–D7 host latch                      | Pinlardagi data; Hi-Z holatida `$FF` |
| `$11`           | Bit 0=RS, 1=R/W, 2=E, 3=backlight (A) | Control latch                        |
| `$12`           | VO virtual DAC, 0..255                | VO latch                             |

VSS va K GND’ga, VDD +5V’ga ulangan. VO ideal virtual DAC orqali boshqariladi:
0 = 0V/maksimal contrast, 255 = 5V/contrast yo‘q; default 38 (~0.75V).
A anode backlight biti orqali +5V/GND, K cathode GND. Kuchlanishlar UI modeli,
analog yoki elektr xavfsizligi simulyatsiyasi emas.

R/W=0 bo‘lsa host D0–D7’ni boshqaradi. R/W=1 holatda host shinani bo‘shatadi,
LCD faqat E=1 davomida javob beradi; E=0 bo‘lsa pinlar Z. Buyruq yoki belgi
**E falling edge** paytida latch bo‘ladi. IN o‘zi E pulsini yaratmaydi.
O‘qish tugaganda avval R/W’ni saqlab E’ni tushiring, keyin R/W’ni o‘zgartiring.

CPU past 8 port bitini dekodlaydi, shuning uchun `OUT (n),A` va `OUT (C),A`
bilan bir xil GPIO’ga murojaat qilinadi. `$10/$11` command/data registrlari emas:
bular **data bus va control latch**. Eski `lcd.asm` boshqa qurilma protokoliga oid;
ushbu qurilma uchun `lcd2004_pins.asm` ishlating.

Vaqt **1MHz virtual hardware clock** asosida har yarim T-state’da 0.5 µs oldinga
suriladi; Run target tezligi faqat playback tezligini o‘zgartiradi. HALT sikllarida
ham LCD va blink vaqti davom etadi, Pause’da to‘xtaydi. CPU I/O uchun helper
`command()`/`data()` emas, GPIO adapter `LcdParallelPort` ishlatiladi.

Build/load va Reset LCD’ni ham boshlang‘ich holatga qaytaradi (display OFF,
bo‘sh DDRAM/CGRAM, backlight ON); bekor qilingan/yaroqsiz load holatni saqlaydi.
Main Thread ↔ Web Worker almashganda DDRAM, CGRAM, busy timer, pin latch’lari va
4-bit pending nibble checkpoint ichida saqlanadi. UI snapshot’lari detached.

`LcdParallelPort`, `LCD_PORTS`, `LCD_CONTROL`, `LCD_CLOCK_HZ` paketning
`@z80/devices/lcd2004` eksportidan olinadi. Desktop I/O adapteri controller’ni
CPU bilan bir thread/worker ichida ishlatadi va UI’ga faqat snapshot yuboradi.

## 4-bit parallel interface

`setPins({ rs, rw, e, data })`: D7..D0 `data` bitlarida. 4-bit holatda D7..D4
ishlatiladi, avval high nibble, keyin low nibble. RS/RW/data’ni E puls davomida
barqaror saqlang. Yozish E falling edge’da latch qilinadi. Read’da `readPins()`ni
E HIGH vaqtida chaqiring; LCD bus’ni boshqarmaganda `null` (Hi-Z) qaytaradi.

```ts
function pulse(rs: boolean, data: number) {
    lcd.setPins({ rs, rw: false, e: false, data })
    lcd.setPins({ rs, rw: false, e: true, data })
    lcd.setPins({ rs, rw: false, e: false, data })
}
// Yangi controller'da 4-bit startup:
pulse(false, 0x30)
lcd.advance(4100)
pulse(false, 0x30)
lcd.advance(100)
pulse(false, 0x30)
lcd.advance(100)
pulse(false, 0x20)
lcd.advance(37)
function write4(rs: boolean, byte: number) {
    pulse(rs, byte & 0xf0)
    pulse(rs, (byte << 4) & 0xf0)
    lcd.advance(byte <= 3 && !rs ? 1520 : 37)
}
write4(false, 0x28)
write4(false, 0x0c)
write4(false, 0x06)
write4(true, 0x41) // A
```

## Qatorlar, shrift va custom belgilar

20×4 fizik qator boshlari: `0x00, 0x40, 0x14, 0x54`. Ichkarida ikki 40-belgili
qator bor. Birinchi fizik qator oxiridan keyin yozish uchinchi qatorga davom etadi.
Har bir ko‘rinadigan qatorga `setCursor(0, row)` bilan alohida o‘ting.

Font — **HD44780 A00** bitmap jadvali, oddiy CSS/OS shrifti emas. Har bir belgi
5×8 nuqta, qatorlar MSB-left (`bit 4` chap nuqta). A02/klon modullarda shrift
farq qilishi mumkin. A00’da `0x5c` — yen, `0x7e/0x7f` — o‘ng/chap strelka.
`print()` raw A00 kodlarni qabul qiladi: Unicode tarjima yoki newline handling
yo‘q. Maxsus belgilarni byte kodi bilan yozing, masalan `lcd.data(0xdf)` — daraja.

```ts
lcd.createChar(0, [0, 10, 31, 31, 14, 4, 0, 0])
lcd.setCursor(0, 2)
lcd.data(0) // CGRAM slot 0 (slotlar 0..7)
```

`createChar()` oldingi address va entry mode’ni tiklaydi. CGRAM o‘zgarsa, shu slot
ko‘rsatilayotgan barcha kataklar yangilanadi. `clear()` CGRAM’ni o‘chirmaydi.

## Model chegaralari

Bu fixed 20×4 / 5×8 command-level emulyator. Kuchlanishlarning analog xulqi, power-up analog reset,
pin setup/hold timing, I²C backpack, 1-line/5×10 rejimlari modellashtirilmaydi.
Function-set’dagi N/F bitlari geometriyani o‘zgartirmaydi. Data read to‘g‘ridan-to‘g‘ri
joriy address’dan qaytadi; fizik DR prefetch/dummy-read pipeline modellashtirilmagan.
Backlight/contrast ko‘rinish parametrlari. Busy va blink vaqt qiymatlari nominal,
oscillator/harorat toleranslari yo‘q.

## Tekshirish va manbalar

```sh
pnpm --filter @z80/devices test
pnpm --filter @z80/devices build:demo
```

- [Hitachi HD44780U datasheet](https://www.sparkfun.com/datasheets/LCD/HD44780.pdf)
- [20×4 qator joylashuvi — Orient Display](https://orientdisplay.com/knowledge-base/reference/standard-character-lcd-configurations/)
- [A00 bitmap manbasi — char-lcd](https://github.com/jazz-soft/char-lcd)
- Font litsenziyasi: `THIRD_PARTY_NOTICES.md`.

## Yangi device qo‘shish

`src/registry.ts` dagi `Peripheral` interfeysini implementatsiya qiling. `src/catalog.ts`
ga factory va desktop `devices/views.ts` ga UI komponentini qo‘shing. Bir turdan bir
nechta instance uchun alohida ID va port konfiguratsiyasini bering. `revision` faqat
observable o‘zgarishlarda yangilansin; `snapshot()` live writable xotirani qaytarmasin.
UI snapshot va to‘liq `capture()` holatini alohida saqlang. Batafsil:
`../../docs/device-architecture.md`.
