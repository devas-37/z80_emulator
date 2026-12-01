# ZX Spectrum keyboard matrix

Z80 asosidagi ZX Spectrum 40-key layout: 4 fizik qator, 8×5 elektr matrix.
UI o‘ng inspector ichida alohida Keyboard section’da. Mouse bilan ushlab turing,
yoki panel fokusda bo‘lganda fizik klaviaturada yozing. Shift → Caps Shift,
Ctrl → Symbol Shift. Fokus chiqsa, window blur bo‘lsa yoki panel yig‘ilsa
barcha tugmalar qo‘yib yuboriladi. Multi-pointer orqali bir nechta tugma bosiladi.
Screen-reader/native button activation tugmani toggle qiladi.

`IN A,(C)` uchun C=$FE; B dagi nol bit tegishli half-row’ni tanlaydi.
D0..D4 active-low: 0 = pressed. Bir nechta half-row tanlansa natija AND qilinadi.

| Port  | D0 → D4                      |
| ----- | ---------------------------- |
| $FEFE | Caps Shift, Z, X, C, V       |
| $FDFE | A, S, D, F, G                |
| $FBFE | Q, W, E, R, T                |
| $F7FE | 1, 2, 3, 4, 5                |
| $EFFE | 0, 9, 8, 7, 6                |
| $DFFE | P, O, I, U, Y                |
| $BFFE | Enter, L, K, J, H            |
| $7FFE | Space, Symbol Shift, M, N, B |

Example: `examples/devices/keyboard_matrix.asm`. Build → Run, keyboard panel’ni
fokuslang va A’ni ushlab turing: RAM $4000 = $FE; released holatda $FF.
100000 T/s tavsiya etiladi. Bu ASCII yoki PS/2 FIFO emas; eski ps2.asm boshqa
protokol uchun. Key input umumiy controller orqali authoritative backend’ga boradi;
pressed holat snapshot/checkpoint va Main ↔ Worker switch’da saqlanadi.

Bu keyboard-only model: D5..D7 = 1, EAR/tape, audio/border ULA va electrical
ghosting simulyatsiya qilinmagan. Emulator hozir faqat low-byte $FE’ni dekodlaydi,
Spectrum ULA’ning barcha even-port alias’lari emas. OS autorepeat takroriy keydown’lari
matrix state’ni o‘zgartirmaydi; ROM/program o‘z repeat siyosatini bajaradi.

Mapping manbasi: [Sinclair ZX Spectrum manual, chapter 23](https://worldofspectrum.net/ZXSpectrum128%2B3Manual/chapter8pt23.html).

## Matrix / PS/2 tanlovi

Keyboard header’dagi select controller orqali rejimni almashtiradi. Default Matrix.
PS/2 rejimi keyboard-to-host Scan Code Set 2 + FIFO adapteri; CLK/DATA bit timing,
keyboard host commands/ACK, LED/typematic va extended E0 keys implementatsiya qilinmagan.
UI layout hozirgi 40 tugma bo‘lib qoladi. Caps Shift → left Shift ($12),
Symbol Shift → left Ctrl ($14). A make=$1C, break=$F0 $1C.

- Matrix: $FE orqali oldingi matrix scanning; $60/$64 o‘qish $FF qaytaradi.
- PS/2: $64 status bit0 = data ready, bit7 = FIFO overflow. Status o‘qish queue’ni
  o‘zgartirmaydi. $60 o‘qish bitta baytni consume qiladi; bo‘sh FIFO $FF qaytaradi.
  $FE matrix porti bu rejimda $FF qaytaradi.
- FIFO maksimal 256 bayt. Overflow’da yangi butun make/break sequence tashlab yuboriladi,
  prefix yarim yozilmaydi. Bit7 Reset yoki rejim almashguncha turadi; overflow’dan keyin
  guest key state’ini qayta sinxronlash kerak bo‘lishi mumkin.
- Fokus yo‘qolishi/panel yig‘ilishi pressed key’lar uchun break code’larni FIFO’ga yozadi;
  avvalgi o‘qilmagan byte’lar saqlanadi. Bir xil down takrorlanishi queue’ni to‘ldirmaydi.
- Rejim almashtirish pressed keys, FIFO va overflow’ni tozalaydi. Build/Reset pressed/FIFO’ni
  tozalaydi, tanlangan rejimni saqlaydi. Backend switching esa rejim va FIFO’ni to‘liq saqlaydi.
- $60/$64 portlari har ikkala rejimda device uchun rezerv qilinadi, routing o‘zgarmaydi.

Example: `examples/devices/ps2_keyboard.asm`. PS/2’ni tanlang → Build → Run,
keyboard’ni fokuslab tugma bosing. Kodlar $4000..$40FF ring buffer’ga yoziladi.
Eski `ps2.asm` ham bu FIFO portlarini o‘qiy oladi, lekin oynani avtomatik ochish
haqidagi eski kommentariy hozirgi UI uchun amal qilmaydi.

Scan code manbasi: [Scan Codes Set 2](https://www.sra.uni-hannover.de/Lehre/WS21/L_BST/doc/ps2keyboardset2.html).

## Header interrupt actions

Keyboard collapse header’da INT va NMI CPU action tugmalari bor. Ular keyboard
matrix/FIFO orqali emas, execution controller `interrupt(nonMaskable, 0xff)` orqali
CPU’ga pending interrupt yuboradi. INT IFF1/EI delay va joriy IM rejimiga amal qiladi;
NMI vector $0066. IM1 INT vector $0038; IM0/IM2 uchun acknowledge data $FF.

Build qilingan dastur bo‘lmaganda va build/control amali davomida tugmalar disabled.
Run’da interrupt keyingi ruxsat etilgan instruction chegarasida olinadi. Paused
holatda tugma CPU vaqtini surmaydi: Step yoki Run bosilganda bajariladi. Mavjud
engine bitta pending interrupt slot saqlaydi; yangi request oldingi pending request’ni
almashtiradi. Bu action’lar persisted UI preferences’da saqlanmaydi.
