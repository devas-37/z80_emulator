# Hardware memory interpretation

[O‘zbekcha](../uz/memory-inspector.md) · [English](../en/memory-inspector.md) · [Docs](../README.md)

Read Memory va debugger bir xil MemoryView, instruction inspector va source index
ishlatadi. Ikkalasi raw qiymatlar bilan birga instruction interpretation ko‘rsatadi.
Source index App’da oxirgi muvaffaqiyatli program/source asosida bir marta quriladi.

Ma’lum katak bosilganda HEX, unsigned/signed byte, little-endian word, ASCII,
binary va shu address’dan boshlanishi mumkin bo‘lgan Z80 instruction ko‘rsatiladi.
Decoder faqat snapshot byte’larini o‘qiydi; CPU’ni bajarmaydi va memory bus/device
callback’larini chaqirmaydi. Base, CB, ED, DD, FD, DDCB, FDCB oilalari, signed
index offset, relative target, repeated/ignored index prefix va keng tarqalgan
undocumented encoding’lar qo‘llanadi. Undefined ED opcode raw DB byte’lariga
fallback qiladi; byte yetishmasa incomplete instruction chiqadi. Prefix chain
16 byte bilan cheklangan. Timing/cycle count yoki taxminiy execution result berilmaydi.

Raw byte o‘zining code yoki data ekanini bildirmaydi. Mos build metadata bo‘lmasa,
panel **Possible instruction** deydi va tanlangan address’dan decode qiladi.
Bu rejimda operand tanlash boshqa ehtimoliy instruction chiqarishi mumkin;
UI arbitrary RAM’dan instruction boundary’larini taxmin qilmaydi.

Joriy readback oxirgi muvaffaqiyatli build listing byte’lariga mos kelganda:

- Tanish instruction source line instruction boundary’larini beradi. Operand
  bosilganda to‘liq instruction, start address va selected-byte offset chiqadi.
  Uning barcha ma’lum byte’lari highlight qilinadi.
- Tanish DB/DW va boshqa emitting directive’lar directive va mos source line bilan
  **Data** deb ko‘rsatiladi. Numeric/ASCII/binary qiymatlar saqlanadi. Source matni
  edited document’dan emas, loaded build’dan olinadi.
- Noma’lum/macro/include source shakllarida ehtiyotkor yondashiladi: confirmed
  code/data classification o‘ylab topilmaydi. Byte’lari o‘zgargan yoki yetishmagan
  source mapping classification uchun ishlatilmaydi.

Source indexing har loaded build/source uchun bir marta quriladi. Selected
instruction faqat inspector ochiq paytda decode qilinadi. Instruction-source
matching 256-byte region bilan cheklangan; uzun data declaration’lar local
16-byte matching window ishlatadi. Data classification mos local build byte’larini
bildiradi, butun device image build’ga mos degani emas. UI update vaqtida butun
memory’ni code/data classification qilish bajarilmaydi. O‘qilmagan kataklar
tanlanmaydi, decode yoki UInt16 display uchun nol byte’ga aylantirilmaydi.

Implementation:

- `utils/z80-disassembler.ts`: pure bounded decoder.
- `utils/memory-inspection.ts`: source index, matching, selected-byte context.
- `MemoryView.svelte`: optional instruction inspector va byte highlighting.
- `App.svelte`: shared loaded source index; debugger/layout va HardwareModal
  uni o‘z memory snapshot’i bilan MemoryView’ga uzatadi.

`test/memory-inspection.test.mjs` prefix, signed offset, 16-bit wraparound,
truncation, undefined opcode, non-mutation, source matching, stale mapping,
continuation row, data declaration va bounded read’larni tekshiradi.
Assembler oracle bundled real SjASMPlus orqali 1135 case’ni round-trip qiladi;
supported undocumented register/bit-operation syntax ham kiradi.
[Official assembler documentation](https://z00m128.github.io/sjasmplus/).
Command: `pnpm --filter @z80/desktop test:hardware`.

Ikkala inspector’da mos source entry uchun **Go to source** mavjud. U editor’da
tegishli line’ni select/reveal qiladi; hardware navigation avval modal’ni yopadi.
Editor loaded build’dan farq qilsa, hardware operation busy bo‘lsa yoki mapped
include fayl ochilmagan bo‘lsa amal disabled. U document almashtirmaydi va CPU/RAM
state’ini o‘zgartirmaydi. Hardware memory faqat First/Previous/Page/Next/Last
pagination ishlatadi; debugger navigation va memory map mavjudligicha qoladi.
