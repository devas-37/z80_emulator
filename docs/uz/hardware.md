# Z80 Hardware modal

[O‘zbekcha](../uz/hardware.md) · [English](../en/hardware.md) · [Docs](../README.md)

Hardware modal `firmware/code/code.ino` implementatsiya qilgan Simple v2
protocol’dan foydalanadi. App firmware flash qilmaydi; physical programmer’da
shu sketch oldindan ishlayotgan bo‘lishi kerak.

## Foydalanish

1. Z80 Hardware → Select port’da programmer UART’ini tanlab Connect bosing.
   Device ulanishi/uzilishida chooser yangilanadi. Cancel faqat chooser’ni yopadi;
   modal’ni yopish mavjud UART connection’ni saqlaydi.
2. App **115200 8N1** ochadi, bootloader uchun 1.5 s kutadi va framed `SIMPLE2`
   handshake’ni tekshiradi. Boshqa baud rate/legacy raw protocol taklif qilinmaydi.
   Board ham 115200 baud’da ishlashi kerak; repodagi sketch shu qiymatni belgilaydi.
3. Source’ni Build qilib Upload Program bosing. Har 16-byte block firmware’da
   verify qilinadi; host readback’ni solishtiradi. Verification o‘chirilmaydi.
   Source o‘zgarsa qayta muvaffaqiyatli build kerak.
4. Reset/start default yoqilgan; emulator joriy PC’si yoki arbitrary assembler
   entry point’dan emas, **$0000** dan boshlaydi. Nonzero origin’da Reset CPU’ni
   o‘chiring. Reset/start doim bus’ni release qiladi. Reset va release ikkalasi
   o‘chirilsa verified image held qoladi; ruxsatli holatda explicit Resume CPU /
   Reset/start tugmalari mavjud.
5. **Read RAM after upload** optional, default o‘chiq. Yoqilganda o‘sha UART
   connection framed `D` request bilan faqat emitted segmentlarni o‘qiydi.
   Read Memory debugger MemoryView’ni qayta ishlatadi: 256-byte HEX/ASCII page,
   oddiy pagination, katak Data Inspector popover va segment selector.
   Hardware’da address Go to va memory map yashirilgan. Mos source uchun
   Go to source modal’ni yopib editor’ga focus beradi. O‘qilmagan address `—`
   bilan chiqadi va tanlanmaydi; zero-filled RAM mirror yaratilmaydi.
   Checkbox o‘chiq bo‘lsa verified handover’dan keyin upload ortiqcha read’siz
   tugaydi. Manual Read Memory 1–65536 byte’lik valid range qabul qiladi.
   Copy page faqat ko‘rinayotgan page’ni nusxalaydi.

Har segment o‘z address’iga yoziladi. Gap’lar o‘qilmaydi, fill/rewrite qilinmaydi
va upload progress’ga kirmaydi. Full-span image yaratilmaydi. Segmentlar orasidagi
mavjud RAM o‘zgarmaydi.

Firmware bus held paytda boshqa address’dan BEGIN qayta boshlashni qo‘llaydi.
Host har segment uchun BEGIN + verified WRITE block yuboradi; barcha segment
muvaffaqiyatli bo‘lgach bir marta FINISH yuboradi. Keyingi segment xatosi oldingi
partial program’ni bajarishga ruxsat bermaydi. $0000 segment oxirgi yoziladi:
explicit reset/start uchun firmware’ning latest-BEGIN origin tekshiruvi to‘g‘ri
qoladi. Buning uchun firmware update kerak emas.

## Protocol va xatodagi behavior

Request/reply: `ZU`, version 2, command, uint16 little-endian sequence,
uint16 payload size va CRC-16/CCITT-FALSE. Request’da 8-byte random session token
bor; reply status va echo token qaytaradi. Header, bounds, CRC, command, sequence,
token, payload size ishlatishdan oldin tekshiriladi. Bir vaqtda bitta command
in-flight bo‘ladi. Firmware block maksimum 16 byte. uint32 BEGIN length butun
65536-byte address space’ni to‘g‘ri ifodalaydi.

To‘liq identified verify mismatch saqlangan grant’da **butun program** uchun
10 attempt’gacha ruxsat beradi. Timeout, CRC/session/sequence xatosi, disconnect,
bus grant failure yoki lost execution acknowledgement’dan keyin retry yo‘q.
E (resume) yoki R (reset/start)dan oldin FINISH muvaffaqiyatli bo‘lishi kerak.
Tanlangan execution handover ACK kelmaguncha muvaffaqiyat bildirilmaydi.
E/R reply yo‘qolsa execution unconfirmed deb ko‘rsatiladi, automatic retry qilinmaydi.

Cancel packet’lar orasida to‘xtaydi; ko‘pi bilan joriy bounded request pending
qoladi. Cancel, error cleanup, modal close va disconnect E/R yubormaydi.
Firmware incomplete upload’ni held saqlaydi. Read Memory oldingi held/failed
upload’ga execution ruxsati bermaydi; Release after reading faqat read known
released CPU’dan boshlanganda qo‘llanadi. Muvaffaqiyatli upload va undan keyingi
failed RAM snapshot ikkita alohida natija sifatida ko‘rsatiladi.

Session/transport xatosi ishlamaydigan connection’ni yopadi. Reconnect yangi token
yaratadi; unfinished upload qayta boshlanishi kerak. Yangi handshake’dagi held
CPU trusted complete image deb hisoblanmaydi. Runtime USB unplug controller’ning
connection/authorization state’ini invalid qiladi.

## Architecture

- `main/serial-chooser.ts`: Electron select-serial-port event, hotplug list va
  validated top-level owner IPC. Serial permission app renderer bilan cheklangan.
  Port explicit tanlanadi; first-device auto-selection yo‘q.
- `shared/hardware.ts`, preload `window.serialChooser`: tor typed chooser API.
- `hardware/serial.ts`: sandboxed renderer’dagi Web Serial stream transport.
- `hardware/protocol.ts`: framing, CRC, session/sequence identity, 5 s I/O limit.
- `hardware/programmer.ts`: UI/transport’dan mustaqil SRAM segment transaction,
  verification va bus hold/release semantics.
- `hardware/controller.ts`: modal ochilishlari orasida saqlanadigan yagona UART owner.
- `HardwareModal.svelte`: connection, program/options, progress, cancel va paged
  RAM view. Hardware read emulator RAM yoki CPU’sini o‘zgartirmaydi.

Yangi native dependency, raw device-path IPC, SharedArrayBuffer yoki renderer
Node integration talab qilinmaydi. Chooser Electron’ning
[Web Serial API documentation](https://www.electronjs.org/docs/latest/tutorial/devices#web-serial-api)
qoidalariga amal qiladi.

## Verification va haqiqiy hardware cheklovlari

`pnpm --filter @z80/desktop test:hardware` repodagi Arduino sketch’ni native
GPIO/SRAM modeli bilan compile qilib, stdin/stdout pipe orqali boshqaradi.
To‘liq 64 KiB range, sparse origin, byte verification/retry, CRC/session/sequence
rejection, timeout, partial serial read, cancel/reconnect, bus grant loss,
unconfirmed handover va renderer Web Serial stream adapter tekshiriladi.
Physical serial port ishlatilmaydi; board-level timing/wiring isbotlanmaydi.

Kerakli BUSACK/clock, tri-state gating va persistent hold/reset interlock’lar
[firmware qo‘llanmasida](../../firmware/code/README.md) yozilgan.
Oddiy amallarda USB-UART DTR/RTS programmer’ni reset qilmasligi kerak.
External interlock’siz UART handle yopilishi MCU reset/power loss’da CPU hold’ni
kafolatlamaydi. Reset/start firmware talab qilgan uzluksiz kamida 1 kHz Z80
clock’ni nazarda tutadi. Implementation davomida bootloader/fuse/firmware
flashing yoki physical upload bajarilmagan.

Sketch startup’da RAM’ni saqlaydi, CPU bus’ni olmasdan serial’ni boshlaydi.
Automatic RAM clear bajarilmaydi.
