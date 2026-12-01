<p align="center">
  <img src="logo.png" alt="Z80 LAB app icon" width="128" />
</p>

# Z80 LAB

Z80 assembly yozish, dasturlarni bajarish hamda CPU registerlari, memory, bus signallari va virtual hardware’ni o‘rganish uchun open-source desktop workspace.

Electron, Svelte 5, TypeScript va CodeMirror 6 asosida yaratilgan. Native assembler’lar Electron main process’da ishlaydi. Emulation default holatda Web Worker’da bajariladi; Main Thread backend ham mavjud.

## Imkoniyatlar

- **Assembly editor:** Z80 syntax highlighting, Vim bindings, inline build diagnostics va source execution highlighting.
- **Native assembler’lar:** Settings orqali SjASMPlus 1.24.1 yoki z80asm 1.8 tanlash.
- **Address-aware loading:** bir nechta `ORG`, symbol table va source mapping. Build yoki load xatosida joriy dastur saqlanadi.
- **Execution controls:** Run, Pause, Reset va alohida clock edge’gacha manual stepping. Engine instruction, machine-cycle va T-state granularity’ni ham qo‘llaydi.
- **Debugger:** asosiy va alternate registerlar, flaglar, memory inspection, disassembly va source navigation.
- **Flag Inspector:** oldingi/hozirgi qiymatlar hamda saqlangan operandlar asosidagi instruction-specific sabablar. Tracking target tezlik ≤100 T/s bo‘lganda va manual stepping’da ishlaydi.
- **Bus viewer:** address/data signallari, clock phase, activity va cheklangan history.
- **Virtual device’lar:** HD44780 LCD2004 hamda ZX Spectrum matrix va PS/2 scan-code rejimlaridagi keyboard.
- **Converter:** to‘rtta guruhga ajratilgan clickable 16-bit BIN, o‘zaro sinxron HEX va DEC inputlar.
- **Fayl va project’lar:** native file dialog, folder project, include, save shortcut va editor draft recovery.
- **Physical hardware:** repodagi Simple v2 firmware va Web Serial orqali upload hamda memory readback.

## Ishga tushirish

**Node.js 24** va **pnpm 10.4.1** ishlating. Testlar Node’ning TypeScript stripping imkoniyatidan foydalanadi.

Repo root’ida:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Build qilingan ilovani ishga tushirish:

```sh
pnpm build
pnpm start
```

`pnpm build` Electron/renderer build output’ini yaratadi; installer yaratmaydi.

### Platform support

Bundled assembler executable’lari hozir faqat **macOS ARM64** uchun mavjud. Boshqa platformalarda mos native executable path’larini development override orqali bering:

- `SJASMPLUS_PATH` — SjASMPlus path’i.
- `Z80ASM_PATH` — z80asm path’i.

POSIX shell uchun misol:

```sh
SJASMPLUS_PATH=/path/to/sjasmplus Z80ASM_PATH=/path/to/z80asm pnpm dev
```

Boshqa target uchun standalone ilova tarqatishdan oldin tekshirilgan binary qo‘shish kerak. Batafsil: [SjASMPlus](apps/desktop/resources/assemblers/sjasmplus/README.md) va [z80asm](apps/desktop/resources/assemblers/z80asm/README.md).

## Birinchi dastur

Default SjASMPlus assembler’da quyidagi kodni kiriting:

```asm
    ORG $0000

    LD A, 5
    LD B, 3
    ADD A, B
    HALT
```

1. **Build** orqali assemble qiling va dastur memory’ga yuklanishini kuting.
2. **Step** bilan qadamlang yoki **Run** bosing.
3. Registerlar, flaglar, memory va bus activity’ni kuzating.

Muvaffaqiyatli build emulator RAM’ini tozalaydi, segmentlarni yuklaydi, execution’ni birinchi emitted address’dan boshlashga tayyorlaydi va CPU’ni paused holatda qoldiradi. Reset RAM’ni saqlaydi. HALT’da emulated clock ishlashda davom etadi; to‘xtatish uchun Pause bosing.

SjASMPlus instruction’lari indent bilan yoziladi. Har bir assembler o‘z native syntax’idan foydalanadi; masalan, z80asm’da `name: equ value` ishlatiladi.

[Examples](examples) ichidan [LCD pin control](examples/devices/lcd2004_pins.asm), [keyboard matrix scanning](examples/devices/keyboard_matrix.asm) va [PS/2 keyboard input](examples/devices/ps2_keyboard.asm) misollarini ko‘ring.

### Virtual timing

Run target T/s — playback tezligi. Virtual hardware nominal **1 MHz** clock bilan ishlaydi: har bir half T-state device vaqtini **0.5 µs** oldinga suradi.

Playback’ni sekinlashtirish LCD busy vaqtini bekor qilmaydi. Dastur yetarli virtual CPU cycle kutishi yoki busy flag’ni poll qilishi kerak. LCD yozuvni E falling edge’da latch qiladi; data port’ga byte yozishning o‘zi command yoki belgi yubormaydi.

## Project tuzilmasi

```text
apps/desktop/       Electron main/preload, Svelte workspace va emulation runtime
packages/cpu/       Framework’dan mustaqil JavaScript Z80 CPU va SRAM
packages/editor/    CodeMirror integration va Z80 editor extension’lari
packages/ui/        Umumiy Svelte UI component’lari
packages/devices/   Device registry, LCD/keyboard model va view’lari
examples/           Assembly misollari
sample-projects/    Folder project misollari
firmware/           Physical hardware firmware va native test harness
docs/               Architecture va foydalanish hujjatlari
```

CPU va device model’lari editor lifecycle’idan mustaqil ishlaydi. Renderer native imkoniyatlarga tor scope’dagi preload/IPC API orqali kiradi.

## Development va testlar

```sh
pnpm check
pnpm build

pnpm --filter @z80/cpu test
pnpm --filter @z80/editor test
pnpm --filter @z80/devices test
pnpm --filter @z80/desktop test:assembly
pnpm --filter @z80/desktop test:emulation
pnpm --filter @z80/desktop test:files
pnpm --filter @z80/desktop test:hardware
```

Assembler testlari haqiqiy native executable’lardan foydalanadi. Hardware testlari uchun `clang++` kerak; ular firmware’ning native modeli va serial integration’ni tekshiradi, physical hardware tekshiruvi hisoblanmaydi. CPU testlari to‘liq Z80 conformance suite emas.

Runtime benchmark:

```sh
pnpm --filter @z80/desktop test:profile
```

Benchmark throughput natijasi grafik UI FPS’ini bildirmaydi.

## Hujjatlar

[O‘zbekcha va English hujjatlar](docs/README.md).

- [Execution engine va scheduling](docs/uz/execution.md)
- [Device architecture](docs/uz/device-architecture.md)
- [Custom device yaratish](packages/devices/CREATE_CUSTOM_DEVICE.md)
- [LCD controller va GPIO interface](packages/devices/README.md)
- [Keyboard protocol’lari](packages/devices/src/keyboard/README.md)
- [Memory Inspector](docs/uz/memory-inspector.md)
- [Folder project’lar](docs/uz/PROJECTS.md)
- [Persisted UI state](docs/uz/UI_STATE.md)
- [Physical hardware ulash](docs/uz/hardware.md)

## Hozirgi cheklovlar

Bus modeli digital execution timing’ni ko‘rsatadi; analogue electrical behavior yoki barcha physical pin timing’ini to‘liq simulyatsiya qilmaydi. Keyboard PS/2 rejimi scan-code FIFO sifatida ishlaydi, CLK/DATA wire-level simulation emas.

Assembler process’lari native dasturlar bo‘lib, sandbox emas. Ishonchli source’larni assemble qiling: include, file-output va scripting directive’lari native imkoniyatlardan foydalanishi mumkin.

## Hissa qo‘shish

Bug report, xatoni takrorlaydigan assembly misollari, hujjatlarni yaxshilash va aniq vazifaga qaratilgan patch’lar qabul qilinadi. Emulation xatosini yuborishda assembler/backend, kutilgan natija va haqiqiy natijani ko‘rsating.

CPU, device, assembler va UI vazifalarini alohida saqlang. O‘zgarishga tegishli check va testlarni bajaring, upstream copyright va license notice’larini saqlang.

## Litsenziya

Loyihaning original kodi [MIT License](LICENSE) asosida tarqatiladi.
[O‘zbekcha tarjima](LICENSE.uz.md) tanishish uchun berilgan; original matn `LICENSE` faylida saqlanadi.

Third-party kod, bundled executable va moslashtirilgan asset’lar o‘z litsenziyalari ostida qoladi. Loyiha litsenziyasi ularning shartlarini almashtirmaydi.

## Third-party manbalar

- **Molly Howell** yaratgan Z80 interpreter: MIT notice [Z80.js](packages/cpu/Z80.js) ichida saqlangan.
- **SjASMPlus:** [bundled license](apps/desktop/resources/assemblers/sjasmplus/LICENSE.md).
- **z80asm:** GPL-3.0-or-later; [COPYING](apps/desktop/resources/assemblers/z80asm/COPYING) va [source/provenance](apps/desktop/resources/assemblers/z80asm/README.md).
- LCD A00 bitmap pattern’lari **jazz-soft/char-lcd** asosida moslashtirilgan; MIT notice [third-party notices](packages/devices/THIRD_PARTY_NOTICES.md) ichida.
