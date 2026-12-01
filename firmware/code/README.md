# Pro Mini RAM programmer: verified upload va explicit execution

Target: ATmega328P **5 V / 16 MHz**, UART **115200 8N1**.
Pin assignment’lari o‘zgarmagan. Host dasturi va sketch’ni birga yangilang.
Protocol — **Simple v2**. Eski raw Simple upload command’lari ataylab
bajarilmaydi: ularda transaction identity, packet integrity va upload
tugallanganini tekshirish uchun metadata yo‘q.

## ATmega328PB, 16 MHz

Chip marking **ATmega328PB** bo‘lsa, MiniCore’da mos target tanlang:
ATmega328, Variant **328PB**, Clock **External 16 MHz**.
Sketch lokal MiniCore 3.1.3 bilan ham compile qilingan:

```sh
arduino-cli compile --fqbn MiniCore:avr:328:variant=modelPB,clock=16MHz_external firmware/code
```

Programmer UART’i **115200**; bootloader upload baud — alohida sozlama.
MiniCore PB variant’da A0..A5 Arduino pin 14..19 ga mos keladi.
Haqiqiy wiring, oscillator/fuse va chip marking’ni alohida tekshiring:
compile muvaffaqiyati ulangan chip’ni aniqlamaydi. RAM host dasturi
bootloader/fuse programming bajarmaydi.
[MiniCore sozlash](https://github.com/MCUdude/MiniCore#how-to-install).

## Startup

Startup RAM’ni saqlaydi va UART’ni 115200 baud’da boshlaydi.
CPU bus olinmaydi, RAM o‘qilmaydi/yozilmaydi va Z80 reset qilinmaydi.
Bus faqat explicit upload, read yoki start amalida olinadi.

## CPU va bus holatlari

| State                              | Output / execution                                                                                            | Keyingi amal                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Startup                            | Output’lar parked, BUSREQ released, RAM o‘zgarmagan.                                                          | UART explicit command’larni kutadi.                                                         |
| Held                               | Drive’dan oldin BUSACK va bizning BUSREQ LOW ekanligi tekshiriladi; transaction oralig‘ida output’lar parked. | Upload yoki read; release’dan oldin upload verification tugashi kerak.                      |
| Upload in progress / failed verify | BUSREQ saqlanadi; transaction oralig‘ida control va shift output’lar o‘chiriladi.                             | Mavjud grant bilan to‘liq upload retry; reset/release yo‘q.                                 |
| Verified                           | E’lon qilingan barcha byte yozilgan, readback tekshirilgan, mos FINISH qabul qilingan.                        | Host muvaffaqiyatni bildirishdan oldin E (release) yoki R (reset/start) yuboradi.           |
| Grant lost / failed handover       | Barcha MCU bus driver’lari o‘chirilgan; BUSREQ LOW, RESET latched LOW.                                        | Wiring/clock tekshiruvi va boshqariladigan physical recovery; automatic reacquisition yo‘q. |
| Released                           | BUSREQ release’dan oldin barcha umumiy output’lar o‘chiriladi.                                                | CPU ishlaydi; keyingi upload bus’ni qayta oladi.                                            |

CLI’dagi `upload` yozish/verification davomida bus’ni ushlab, keyin
reset’siz release qiladi; CPU joriy PC’dan davom etadi. Idle/boot’da
BUSREQ assert qilinmaydi.

`upload --start` verification’dan keyin oraliq release’siz $0000’dan
reset/start qiladi. `start` — explicit reset/start; `resume` —
reset’siz release. MCU’ning joriy session’ida tugallanmagan yoki failed
upload bo‘lsa, start/resume rad etiladi.

Yuklangan dastur uchun reset/start origin’i $0000 bo‘lishi kerak.
Yangi dasturda eski PC’dan resume qilish o‘rniga, $0000’da to‘liq
image/boot jump bilan `--start` ishlating. FINISH faqat verification’ni
belgilaydi; host muvaffaqiyatni bildirishdan oldin yakuniy E/R ACK olishi kerak.

Har bir byte firmware’da verify qilinadi, readback host’da ham tekshiriladi.
Faqat to‘liq, identity’si aniqlangan verification mismatch automatic retry’ga
ruxsat beradi — jami **10 attempt**gacha. Har retry CPU held holatda butun
range’ni qayta yozadi. Timeout, CRC/identity xatosi, disconnect, BUSACK loss
va start/release xatosi automatic retry’ni to‘xtatadi. Start/release reply
yo‘qolsa, execution **tasdiqlanmagan** hisoblanadi; automatic retry mumkin emas.

Tugallanmagan packet **250 ms inactivity**dan keyin bekor qilinadi:
output’lar parked, BUSREQ asserted qoladi. CRC/header xatosida 250 ms
quiet interval’gacha input tashlanadi; payload byte’lari execution command
deb qayta talqin qilinmaydi. To‘liq CRC-bad frame command’ni bajarmasdan
status 2 qaytaradi, muvaffaqiyat qaytarmaydi. Reply identity host’da tekshiriladi.
Buzilgan header/truncated frame ishonchli response hosil qila olmaydi va
timeout bilan tugashi mumkin.

Reconnect tugallanmagan upload’ni invalid qiladi; BEGIN’dan qayta boshlang.
To‘liq packet’lar orasidagi disconnect ham CPU’ni held qoldiradi.
BUSACK acquisition/handover timeout — **1 soniya**, UART host I/O timeout —
**5 soniya**. Xatoda automatic reset/release yo‘q.

> CLI command’lari alohida host dasturiga tegishli. `z80-uploader/`
> ushbu repo tarkibida yo‘q; desktop integration [bu yerda](../../docs/hardware.md).

## Kerakli wiring va software himoyasi chegaralari

Quyidagilar haqiqiy board’da tekshirilishi kerak; wiring tasdiqlangan deb hisoblanmasin:

| Pro Mini          | Kerakli ulanish                                                     |
| ----------------- | ------------------------------------------------------------------- |
| D9 / D12 / D11    | 595 SER / SRCLK / RCLK                                              |
| D10 / D13         | Ikkala 595 /OE / /SRCLR                                             |
| D5 / D6 / D7 / D8 | 299 DSR / DSL / S0 / S1                                             |
| D4 / A0 / A1      | Ikkala 299 /OE input / CP / alohida Q7 serial output                |
| A2 / A3           | Z80 /BUSREQ / /BUSACK                                               |
| A4                | SRAM decoder’ga umumiy /MREQ                                        |
| A5                | Z80 /RESET; programmer MCU reset’i emas                             |
| D2 / D3           | SRAM /WE / /OE control net’lari, quyidagi isolation shartlari bilan |

- Ikkala 595 /OE va ikkala 299 /OE input’iga external pull-up kerak:
  MCU GPIO’lari input bo‘lganida, bootloader/reset/power loss’da output’lar
  disabled qolsin. 299 /MR inactive HIGH turishi kerak. Chip variant/pinout,
  umumiy GND, supply voltage, logic threshold va decoupling’ni tekshiring.
- MCU’ga yaqin 595 A0..A7’ni beradi; uning serial output’i A8..A15 beruvchi
  uzoq register’ga ulanadi. Avval high address byte, keyin low byte shift
  qilinadi. Ikkala byte’dan keyingina, output’lar disabled holatda latch
  qilinadi. Chain tartibini tekshiring.
- 299 shift yo‘nalishi S1=0/S0=1: DSR → Q0 → … → Q7.
  MSB-first loading faqat physical I/O mapping mos bo‘lganda D0..D7’ni
  to‘g‘ri beradi. Parallel capture’da S1=S0=1, /OE HIGH qoladi;
  har shift clock’dan oldin Q7 sample qilinadi.
- **CPU/buffer control driver’lari BUSACK vaqtida haqiqatan tri-state bo‘lishi
  kerak.** D2/D3 Z80 /WR va /RD’ni alohida boshqarmaydi. Schematic’da ular
  direct net yoki gated SRAM control ekanligi aniq bo‘lsin. Bus grant’da
  enabled qoladigan push-pull decoder/buffer output’lariga MCU output’ini
  qarama-qarshi ulamang. A4 /MREQ uchun ham shu shart. /IORQ va boshqa
  bus master’larni tekshiring.
- SRAM /CE tanlangan address va /MREQ’dan, CPU-only /RD va /WR’dan mustaqil
  decode qilinishi kerak. Read: address stable → /MREQ LOW → /OE LOW →
  capture → /OE HIGH → /MREQ HIGH. Write: address/data stable, /OE HIGH →
  /MREQ LOW → /WE LOW → /WE HIGH → data hold → /MREQ HIGH → data disabled.
  Faqat SRAM qo‘llanadi; haqiqiy writable range, alias, ROM/peripheral
  decode’lari noma’lum.
- **Asynchronous BUSACK loss’da qat’iy no-contention kafolati uchun external
  grant gating/interlocking kerak.** MCU address/data enable va umumiy
  control driver’larini haqiqiy grant/request signallari bilan gate qiling.
  GPIO polling grant tekshiruvi va output o‘zgarishi orasidagi interval’ni
  yo‘q qila olmaydi.
- **MCU reset, bootloader, power loss va cable/DTR hodisalarida external
  persistent CPU hold/reset interlocking kerak.** MCU reset’da GPIO’lar input
  bo‘ladi, volatile session state yo‘qoladi. Bu interval’da software BUSREQ
  asserted qolishini kafolatlay olmaydi. External latch/interlock bo‘lmasa,
  programmer reset’i BUSREQ’ni release qilganda qisman yozilgan RAM bajarilishi
  mumkin. Oddiy ishlatishda, ayniqsa alohida upload/start chaqiruvlarida,
  USB-UART DTR/RTS auto-reset’ni uzing. Sketch boshqaruvni olguncha GPIO’lar
  input turadi; yo‘qolgan dirty/verification history tiklanmaydi.
- /BUSREQ, /BUSACK, /MREQ, /OE, /WE va /RESET external pull-up’lari undriven
  net’larda inactive level beradi. Faqat /BUSREQ pull-up MCU reset’da CPU hold’ni
  **saqlamaydi**. RESET LOW drive qilinadi yoki input sifatida release
  qilinadi; active HIGH qilinmaydi. Fault output’lar o‘chirilgach RESET’ni
  latch qiladi. Reset bus grant hisoblanmaydi.

Pin assignment’lari o‘zgarmagan. Mavjud wiring’ga qarab buffer isolation,
grant gating va persistent hold/reset latch uchun hardware o‘zgarishi kerak
bo‘lishi mumkin. Source fayllar bu circuit’lar mavjudligini tasdiqlamaydi.

## Timing

Mavjud vaqt zaxiralari: `BUS_SETTLE_US=10`, `WRITE_PULSE_US=10`,
`SHIFT_HALF_US=2`. Bular 595/299, decoder va wiring uchun setup/hold
vaqt beradi; muayyan SRAM minimum timing’i deb hisoblanmaydi.
Haqiqiy chip datasheet’i va logic analyzer bilan tekshiring.

RESET BUSREQ release’dan oldin va keyin 10 ms ushlanadi. Z80 clock
uzluksiz **kamida 1 kHz** ishlasa, bu uch clock’lik reset talabidan katta.
Ushbu pin map to‘xtagan clock’ni aniqlay olmaydi. Host UART ochilgach
Arduino bootloader uchun 1.5 s kutadi; bu retry delay emas.

Reference behavior [Zilog CPU manual](https://www.zilog.com/docs/z80/z80cpu_um.pdf),
[Nexperia 74HC299 datasheet](https://assets.nexperia.com/documents/data-sheet/74HC299.pdf)
va [TI 74HC595 datasheet](https://www.ti.com/lit/ds/symlink/sn74hc595.pdf)
asosida tekshirilgan. Bu hujjatlar board’ingizdagi component yoki wiring’ni
aniqlamaydi.

## Desktop RAM inspector

Muvaffaqiyatli verification’dan keyingi **Z80 reset/start ($0000)** amali
upload form’da default yoqilgan. Reset’siz resume uchun uni o‘chiring.
Reset/start uchun ORG $0000 va A5 → Z80 /RESET ulanishi kerak.

Desktop’dagi **Read RAM after upload** default o‘chiq. Yoqilganda faqat
emitted segmentlar o‘qiladi; ORG oralig‘idagi bo‘sh joylar o‘qilmaydi.
Memory view o‘qilgan byte’larni ko‘rsatadi, o‘qilmagan kataklar `—` bilan belgilanadi.

Framed D command har request’da CRC/session identity bilan 16 byte’gacha
o‘qiydi. Host va firmware bir xil protocol versiyasida bo‘lishi kerak.
Desktop upload va readback uchun bitta UART connection ishlatadi;
muvaffaqiyatli upload handover’dan keyingi read bus’ni alohida oladi.
Read xatosi RAM’ga yozmaydi va oldindan mavjud failed-upload hold’ni
yashirin release qilmaydi.

## Serial Monitor RAM dump

Host dasturi connection’i yopilgan holda **115200 baud + Newline/CR/CRLF** ishlating:

```text
read 4000 0010
read 0000 0100
read
```

Address va byte count — HEX; `$` va `0x` prefix’lari ishlaydi.
Oxirgi command $0000..$7FFF (32 KB) o‘qiydi; bu aniqlangan RAM map emas,
default range. Har qatorda 16 byte chiqadi.

Ishlayotgan, ishonchli session’dan dump keyin bus release qilinadi.
Held/upload session’dan dump esa **hold’ni saqlaydi**. RAM read execution’ga
ruxsat bermaydi va upload xatosini tozalamaydi. Dump paytida grant fault
driver’larni o‘chirib, reset’ni latch qiladi. Katta dump davomida CPU held qoladi.

## Build va verification

Repo root’idan:

```sh
arduino-cli compile --fqbn arduino:avr:pro:cpu=16MHzatmega328 firmware/code
clang++ -std=c++11 -Wall -Wextra -Werror -I firmware/code/tests \
  firmware/code/tests/busreq_test.cpp -o /tmp/busreq-test
/tmp/busreq-test
pnpm --filter @z80/desktop test:hardware
```

Native testlar aynan shu sketch’ni GPIO/SRAM modeli bilan compile qiladi.
Ular protocol kodini tekshiradi; physical Z80 arbitration, analogue timing,
voltage level yoki haqiqiy reset behavior’ni tasdiqlamaydi.

Testlar firmware’ni avtomatik flash qilmaydi. Ishlatishdan oldin acquisition,
write/read, release/reset va sun’iy grant loss’ni logic analyzer’da tekshiring.
External interlock’lar MCU reset va USB disconnect’da ham ishlashini tekshiring.
