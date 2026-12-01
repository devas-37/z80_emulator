# Folder project’lar va modular ASM

[O‘zbekcha](../uz/PROJECTS.md) · [English](../en/PROJECTS.md) · [Docs](../README.md)

Project folder’ni **File → Open Folder** yoki **Cmd/Ctrl+Shift+O** bilan oching.
Fayllar sidebar’da ko‘rinadi. Status bar’dagi sidebar tugmasi yoki **Cmd/Ctrl+B**
uni ochadi/yopadi. Folder expansion va sidebar visibility umumiy persisted UI API’dan foydalanadi.

- **File → New Project** yoki **Cmd/Ctrl+Shift+N** folder tanlaydi, minimal
  `main.asm` yaratadi va ochadi. Mavjud `main.asm` mazmuni saqlanib, o‘sha fayl ochiladi.
- Open Folder root’dagi `main.asm`ni ochadi. Entry yaratmaydi va boshqa ASM faylni
  avtomatik tanlamaydi. Entry yo‘q bo‘lsa, New File bilan `main.asm` yarating.
  Editor almashtirilishidan oldin Save/Discard/Cancel unsaved edit’larni himoya qiladi.
- Project entry doim root’dagi `main.asm`; hozir tahrirlanayotgan module bunga
  ta’sir qilmaydi. Tanlangan folder keyingi startup’da tiklanadi.
- `.asm`, `.inc`, `.z80`, `.s`, `.txt`, `.md`, `.json` fayllarni bosib oching.
  Asset’lar ro‘yxatda bor, ammo source sifatida tahrirlanmaydi. Directory qatorlari expand/collapse bo‘ladi.
- Hozir bitta editor buffer mavjud. Fayl almashtirishda unsaved edit’lar so‘raladi;
  bir nechta unsaved tab saqlanmaydi. Editor draft backup ishlashda davom etadi.
- External edit’dan keyin Refresh tree’ni qayta yuklaydi. App’dan save ham tree’ni
  yangilaydi. Hozir filesystem watcher yo‘q.
- Project yoki tree qatorida right-click orqali New File/Folder, Open, Rename,
  Move to Trash, Copy Relative Path, Reveal, Refresh va Close Project ochiladi.
  Root rename/trash qilinmaydi. File → New File project root’da fayl yaratadi;
  project bo‘lmasa Untitled buffer ochadi. File → Save As boshqa path’ga saqlaydi.

## Build

**Cmd/Ctrl+Shift+B** build qiladi. Active editor fayli project’ga tegishli bo‘lsa,
Build root’dagi `main.asm`ni assemble qiladi. Entry yo‘q bo‘lsa Build disabled.
Project temporary workspace’ga nusxalanadi; joriy editor matni o‘sha yerdagi
fayl ustiga qo‘yiladi. Unsaved entry/module edit’lari original faylga yozilmasdan
build’da qatnashadi. Boshqa module’lar diskdan olinadi; boshqa module’ga o‘tishdan
oldin edit’larni saqlang. Project tashqarisidagi saved fayl standalone build
oqimini saqlaydi. Project bo‘lmasa Untitled/example buffer standalone build qilinadi.

Assembler output’lari (`bin`, `hex`, `lst`, `sym`) project snapshot’dan tashqarida
yaratiladi va tozalanadi. Relative quoted INCLUDE va INCBIN path’lari qo‘llanadi.
SjASMPlus module-relative path’larni native hal qiladi. z80asm uchun staged quoted
path’lar module-relative target’ga normalize qilinadi, topilmasa root path olinadi;
line number’lar saqlanadi. Dynamic include expression/macro native assembler
behavior’ini saqlaydi; custom to‘liq preprocessor yoki linker yo‘q.

Build diagnostics include filename/line’larini saqlaydi. Joriy module o‘z lint
range’larini ko‘rsatadi; boshqa fayldagi error lint list’da filename bilan qoladi.
Source mapping include fayllarni saqlaydi. Automatic editor execution follow va
memory source inspection hozir faqat entry editor uchun ishlaydi; cross-module
debug navigation implementatsiya qilinmagan. Include editor’dan build qilinganda
ham upload compiled entry segmentlarini ishlatadi. Source o‘zgarishi oldingi
editor/build bog‘lanishini invalid qiladi.

Sinash uchun `sample-projects/modular`ni Open Folder bilan oching, Build va Run
qiling. RAM `$4000` qiymati `$2A` bo‘ladi. `lib/answer.inc`ni ochib, 42 ni 99 ga
almashtiring, save qilmasdan Build va Run qiling: RAM `$63` bo‘ladi, diskdagi fayl
o‘zgarmaydi. SjASMPlus va z80asm bilan test qilingan.

## Scope va cheklovlar

Project file access main process tanlagan canonical folder bilan cheklangan;
renderer request’lari relative path ishlatadi. Traversal va symlink escape rad
etiladi. Tree/staging symlink, `.git`, `node_modules`, `.DS_Store`, `out`, `dist`,
`dist-demo`, `release`ni tashlab ketadi. Limit: 5000 entry, 32 level,
har staged faylga 16 MiB, jami staged fayllarga 64 MiB.

Limit oshsa torroq source folder tanlang. Include dependency’lar tanlangan root
ichida bo‘lsin. Staging assembler script/directive’lari uchun OS sandbox emas:
native assembler host’dagi mavjud permission’larini saqlaydi.

Implementation: `main/project-files.ts`, scoped `files:*` IPC, project-aware
assembler staging, `ProjectSidebar.svelte` va App orchestration.
Test: `pnpm --filter @z80/desktop test:files` ichidagi `test/projects.test.mjs`.
