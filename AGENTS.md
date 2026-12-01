# Z80 emulator loyihasi

## Maqsad

Electron desktop ilovasida Z80 assembler kodini yozish va emulyatsiya qilish.
CPU asosi — `packages/cpu/Z80.js`; CodeMirror esa Z80 ASM editor bo‘ladi.
Build oqimi mavjud: SjASMPlus Electron main’da yig‘adi, Intel HEX segmentlari Web Worker’dagi haqiqiy SRAM’ga yuklanadi. CodeMirror’da Z80 ASM highlighting va build diagnostikasi bor. Run/Step va Instruction, Machine Cycle, T-State execution rejimlari worker orqali ulangan.

## Texnologiyalar va qoidalar

- Monorepo: pnpm workspace (`apps/*`, `packages/*`).
- Desktop: Electron va electron-vite.
- Frontend: Svelte 5, TypeScript, CodeMirror 6.
- Yangi kod TypeScript’da, Svelte scriptlari `lang="ts"` bilan yoziladi.
- Mavjud `packages/cpu/Z80.js` va `sram.js` — JavaScript’dan olingan CPU manbalari. Ularni integratsiya qilishda TypeScript interfeyslarini aniq belgilang; CPU mantig‘ini alohida topshiriqsiz qayta yozmang.
- Svelte 5 runes, snippets va callback prop’lardan foydalaning.
- Paket manbalarini `packages/` ichida o‘zgartiring; `node_modules/@z80/*` workspace havolalari orqali tahrirlashdan saqlaning.
- `node_modules/`, `out/`, `dist/` generatsiya qilingan fayllardir.

## Hozirgi tuzilma

```text
apps/desktop/
  electron.vite.config.ts       Electron va renderer build konfiguratsiyasi
  svelte.config.ts              Svelte konfiguratsiyasi
  tsconfig.json                 Desktop va umumiy paketlar tip tekshiruvi
  src/main/index.ts             Electron oynasi va IPC handlerlar
  src/main/assembler/           SjASMPlus xizmati va HEX/listing/symbol parserlar
  src/preload/index.ts          Tor scope’dagi examples/assembler/files bridge
  src/shared/                   Typed IPC va emulation interfeyslari
  resources/assemblers/         Bundled SjASMPlus va uning litsenziyasi
  test/                        Haqiqiy assembler integration testlari
  src/renderer/
    index.html                  Renderer HTML entry
    src/main.ts                 Svelte ilovasini mount qilish
    src/App.svelte              Asosiy komponent va global style importi
    src/layout/layout.svelte    Ikki ustunli asosiy layout
    src/styles/github.css       GitHub Light/Dark CSS tokenlari
    src/emulation/              Web Worker va uning request client’i

packages/editor/
  package.json                  @z80/editor eksportlari
  src/index.ts                  Editor factory va umumiy eksportlar
  src/CodeMirror.svelte         Svelte 5 CodeMirror wrapper
  src/theme.ts                  GitHub tokenlariga bog‘langan editor theme
  src/wrapper.txt               Wrapper uchun dastlabki namuna

packages/ui/
  package.json                  @z80/ui eksportlari
  src/index.ts                  Paket entry
  src/layout/                   Box, Stack, Grid, Container, Divider
  src/components/               Button, Input, Checkbox, Select, Popover

packages/cpu/
  package.json                  @z80/cpu JavaScript ESM workspace paketi
  index.js                      Z80, SRAM va Machine eksportlari
  index.d.ts                    TypeScript consumer interfeyslari
  machine.js                    Transactional segment loading va CPU snapshot
  test/package.test.js          Paket importlari va CPU smoke testlari
  Z80.js                        Z80 instruction interpreter
  sram.js                       Uint8Array asosidagi SRAM

package.json                    Monorepo buyruqlari
pnpm-workspace.yaml             Workspace paketlari
pnpm-lock.yaml                  Dependency versiyalari
tsconfig.json                   Umumiy strict TypeScript konfiguratsiyasi
AGENTS.md                       Loyiha tuzilmasi va ishlash yo‘riqnomasi
```

## Paketlarning vazifalari

### `apps/desktop`

Paketlarni birlashtiradigan ilova qatlami. Hozir layout 50/50: chapda CodeMirror,
o‘ng panelda yig‘iladigan Bus va Registers/Memory mavjud. Editor `vim()`, `basicSetup` va `githubTheme` bilan ishlaydi.
Electron main’da Node API’lari ishlatiladi; renderer’da `nodeIntegration` o‘chiq,
`contextIsolation` va sandbox yoqilgan. Kelajakda kerak bo‘lsa, native imkoniyatlarni
preload/IPC orqali taqdim eting.

### `@z80/editor`

CodeMirror va keyinchalik Z80 ASM til qo‘lloviga mas’ul. Wrapper `doc`, `extensions`,
`bind:view`, `docStore`, `onchange` va `onupdate` API’larini beradi. Komponent
yopilganda EditorView tozalanadi. Vim extension’i paketdan eksport qilinadi.

ASM syntax highlighting, completion va diagnostic ko‘rsatish shu paketga tegishli.
Assemblerning mashina kodi yaratish mantig‘ini editor komponentiga joylamang.

### `@z80/ui`

Emulator mantig‘idan mustaqil, qayta ishlatiladigan Svelte komponentlari.
Importlar: `@z80/ui`, `@z80/ui/layout`, `@z80/ui/components`.
API MUI uslubiga yaqin; bu MUI kutubxonasining o‘zi emas.
`Select` va `Popover` joylashuvi `@floating-ui/dom` orqali boshqariladi.
Mavjud CSS theme tokenlaridan foydalaning, ranglarni komponentlarga qotirib yozmang.

### `@z80/cpu` — JavaScript CPU paketi

JavaScript ESM workspace paketi; CPU uchun TypeScript majburiy emas.
Desktop dependency sifatida ulangan. `Machine` Web Worker’da ishlaydi; hozir build/load va snapshot mavjud, execution boshqaruvi desktop Web Worker qatlamida joylashgan.
`import { Z80, SRAM } from '@z80/cpu'` orqali foydalaniladi; default eksport ham
`Z80`. Subpath importlar: `@z80/cpu/Z80`, `@z80/cpu/sram`.
CPU paketi Svelte, DOM va Electron’ga bog‘liq bo‘lmasin.

`Z80.js` default eksporti `Z80` konstruktoridir. Bus callback’lari:

- `mem_read(address)` / `mem_write(address, value)`
- `io_read(port)` / `io_write(port, value)`
- Ixtiyoriy `opcode_read(address)`

Qaytaradigan API: `getState`, `setState`, `reset`, `instruction_steps`,
`interrupt_steps`, `run_instruction`, `interrupt`.
`SRAM` esa `init`, `read`, `write` metodlarini beradi; standart hajm 64 KiB.
Konstruktor `new.target` bilan tekshiriladi; DOM globaliga bog‘liq emas. Header’da tilga olingan `clocked-z80.ts` bu repoda yo‘q.
Mavjud mualliflik va litsenziya izohlarini saqlang.

## Rejalashtirilgan oqim

```text
CodeMirror (Z80 ASM manbasi)
  -> SjASMPlus (Electron main)
  -> mashina kodi va diagnosticlar
  -> SRAM / memory bus
  -> Z80 CPU
  -> registrlar, xotira va execution holati
  -> desktop UI
```

CPU bajarilishini editor lifecycle’iga bog‘lamang. Run/step/reset boshqaruvi va
frontendga holat chiqarish alohida integratsiya qatlamida bo‘lsin. Run rejimini
qo‘shishda UI’ni bloklamaydigan bajarish usulini tanlang. O‘ng paneldagi registr va xotira ko‘rinishlari worker snapshot’larini ko‘rsatadi; Bus panel execution engine snapshot’larini ko‘rsatadi.

## Buyruqlar va tekshiruv

- `pnpm install` — dependency’larni o‘rnatish.
- `pnpm dev` yoki `npm run dev` — desktop development rejimi.
- `pnpm check` — Svelte va TypeScript diagnostikasi.
- `pnpm build` — Electron va renderer production build.
- `pnpm start` — build qilingan ilovani ochish.
- `pnpm --filter @z80/desktop test:assembly` — haqiqiy SjASMPlus bilan integration testlari.
- `pnpm --filter @z80/cpu test` — CPU smoke va transactional RAM loading testlari.

Frontend o‘zgarishlaridan so‘ng `pnpm check` va `pnpm build` ishlating.
Hozirgi TypeScript konfiguratsiyasi `packages/cpu/*.js` fayllarini tekshirmaydi;
frontend check/build muvaffaqiyati CPU to‘g‘riligini tasdiqlamaydi.
CPU mantig‘i o‘zgarsa, instruction natijalari, flaglar, xotira/I/O va cycle
hisobini tekshiradigan maqsadli testlar kerak. `pnpm --filter @z80/cpu test`
paket eksportlari va Node muhitida instruction/memory/cycle smoke testlarini bajaradi;
bu hali to‘liq Z80 instruction test to‘plami emas.

# Z80 LAB — Assembler Integration

## Project context

Z80 LAB is a desktop Z80 development and emulation environment built with:

- Electron
- Svelte 5 (Runes)
- TypeScript
- CodeMirror 6
- Web Worker-based emulation engine

The application provides an assembly editor, CPU debugger, memory inspector, bus viewer, and virtual hardware devices.

## Objective

Integrate SjASMPlus as the primary Z80 assembler for compilation, source validation, diagnostics, symbol resolution, and source-level debugging.

Do not implement a custom assembler or duplicate instruction validation logic already provided by SjASMPlus.

## Assembler service

Create a dedicated, framework-independent assembler service in the Electron main process.

The service must:

- Accept assembly source code.
- Execute SjASMPlus using `child_process.spawn`.
- Generate machine code, listing files, and symbol tables.
- Capture stdout, stderr, and process exit codes.
- Parse errors and warnings into structured diagnostics.
- Return a typed assembly result.
- Handle process cancellation, timeouts, and execution failures.
- Clean up temporary files after execution.

Never execute the assembler directly from the renderer process.

Use argument arrays instead of shell command strings.

## SjASMPlus execution

Use the following command structure as a starting point:

```bash
sjasmplus \
  --raw=main.bin \
  --lst=main.lst \
  --sym=main.sym \
  main.asm
```

Verify all command-line options against the installed SjASMPlus version.

Do not assume that listing, symbol, or diagnostic formats are identical across different versions.

## Assembly result

The assembler service should expose a structured result containing:

- Compilation status
- Machine code or address-aware memory segments
- Errors and warnings
- Symbol table
- Source-to-address mappings
- Assembly duration
- Raw assembler output when needed for troubleshooting

Use explicit TypeScript types for all IPC requests and responses.

Do not return partially generated machine code as a successful compilation result.

## Memory layout

Correctly support assembly programs containing multiple `ORG` directives.

Example:

```asm
    ORG $0000

    LD HL, array
    HALT

    ORG $4000

array:
    DB 1, 2, 3, 4, 5
```

The instructions must be loaded at address `$0000`, while the array must be loaded at address `$4000`.

Never assume that a raw binary preserves logical memory addresses or automatically fills gaps between `ORG` directives.

Prefer address-aware memory segments or a verified 64 KB memory image.

Each memory segment should contain:

- Starting address
- Byte data

Validate memory boundaries before loading any segment into the emulator.

## Live source validation

Integrate assembler diagnostics with CodeMirror 6 using `@codemirror/lint`.

Requirements:

- Validate source code after a configurable debounce interval, initially 400 ms.
- Run validation asynchronously.
- Never block the editor or renderer thread.
- Cancel or supersede outdated validation requests.
- Discard results belonging to older source revisions.
- Display errors and warnings directly in the editor.
- Preserve accurate source file and line information.
- Distinguish warnings from compilation errors.

Live validation must never modify emulator memory, reset the CPU, or interrupt program execution.

Compilation and program loading must remain separate operations.

## Source mapping

Parse assembler listing files to establish mappings between source code and machine addresses.

Each mapping should include:

- Source file
- Source line
- Starting address
- Generated bytes

Source mappings must support:

- Highlighting the current instruction using the PC register.
- Converting editor breakpoints into memory addresses.
- Instruction-level stepping.
- Navigating from memory addresses to source code.
- Displaying generated opcodes.
- Resolving labels and symbols.

Handle directives, empty lines, comments, macros, included files, and lines that generate multiple instructions.

Do not assume that every source line corresponds to exactly one CPU instruction.

The debugger must use mappings from the currently loaded program, not from the latest unsaved editor revision.

## Symbol resolution

Parse SjASMPlus symbol files into a structured symbol table.

Use symbols to support:

- Memory navigation by label.
- Breakpoint creation by label.
- Address inspection.
- Debugger tooltips.
- Symbol search.
- Watch expressions.

Preserve assembler-defined symbol names and scopes.

## Electron architecture

Maintain clear process boundaries.

```text
Svelte Renderer
    |
    | Typed IPC
    v
Electron Preload
    |
    v
Electron Main
    |
    v
Assembler Service
    |
    v
SjASMPlus
```

The renderer must not have direct access to Node.js APIs, arbitrary filesystem operations, or process execution.

Expose only narrowly scoped assembler operations through the preload API.

Keep `contextIsolation` enabled and `nodeIntegration` disabled.

Treat assembly source as potentially untrusted input. Consider assembler directives that can read or write files, include external files, or execute scripting functionality. Do not treat a temporary working directory as a security sandbox.

## Emulation integration

Keep the assembler independent of the emulation engine.

The assembler generates program data. The emulator executes it.

The program loading workflow should be:

```text
Source
  -> Assemble
  -> Validate result
  -> Pause CPU
  -> Load memory segments
  -> Update source mappings
  -> Reset or configure CPU
  -> Run
```

Do not automatically clear the entire RAM unless explicitly requested by the user or required by the selected loading mode.

Do not modify the running emulator when compilation fails.

## Cross-platform distribution

Bundle SjASMPlus executables with the application for supported platforms.

```text
resources/
  assemblers/
    sjasmplus/
      darwin-arm64/
      darwin-x64/
      win32-x64/
      linux-x64/
```

Resolve the executable using the current platform and architecture.

Support a configurable executable path during development.

Do not require end users to install Homebrew, system packages, or development tools.

Respect SjASMPlus licensing and platform-specific executable signing requirements.

## UI/UX requirements

Keep the interface minimal, compact, and professional.

The primary workspace consists of two resizable sections:

- Left: Assembly editor.
- Right: Memory, Bus View, and Debugger.

Assembler diagnostics should appear inline in the editor rather than in unnecessary permanent panels.

Provide clear states for:

- Ready
- Assembling
- Compilation successful
- Compilation failed
- Program running
- Program paused
- Program halted

VGA and other virtual devices should be available in separate windows when needed.

Avoid excessive cards, decorative elements, large headers, and unnecessary navigation sidebars.

## Code quality

- Use Svelte 5 Runes for reactive UI state.
- Keep assembler logic outside Svelte components.
- Avoid unnecessary abstractions and dependencies.
- Keep modules small and focused.
- Reuse existing project utilities and conventions.
- Avoid unnecessary global state.
- Do not store large binary buffers in deeply reactive state.
- Preserve existing functionality.
- Do not perform unrelated refactoring.
- Do not introduce new dependencies without a clear technical reason.

## Testing

Add tests covering:

- Valid Z80 instructions.
- Invalid instruction operands.
- Out-of-range values.
- Undefined labels.
- Forward references.
- `DB`, `DW`, `DS`, and `EQU` directives.
- Multiple `ORG` directives.
- Memory boundary validation.
- Diagnostic parsing.
- Listing parsing.
- Symbol resolution.
- Compilation cancellation.
- Stale validation responses.
- Missing assembler executable.
- Failed compilation preserving the currently loaded program.

Use real SjASMPlus output fixtures for parser tests.

## Implementation workflow

Before making changes:

1. Inspect the existing project structure.
2. Identify the editor, emulator, IPC, and memory-loading interfaces.
3. Check the installed SjASMPlus version and actual output formats.
4. Determine the smallest integration that satisfies the requirements.
5. Implement the assembler service and typed IPC boundary.
6. Integrate compilation and live diagnostics.
7. Implement source mapping and symbol resolution.
8. Verify memory loading and debugger integration.
9. Run relevant tests and type checks.

Do not invent APIs, file formats, or assembler capabilities.

If a technical requirement cannot be satisfied, report the limitation instead of silently implementing an incorrect workaround.

Prioritize correctness, responsiveness, maintainability, and a clean user experience.

## Amaldagi Build / RAM yuklash oqimi

- `Build` source revision snapshot’ini Electron main’ga yuboradi.
- SjASMPlus 1.24.1 argument array bilan chaqiriladi; shell wrapper ishlatilmaydi.
- `--hex` adresli segmentlar uchun, `--raw`, `--lst`, `--sym` artefaktlar uchun olinadi.
- HEX checksum, 64 KiB chegarasi, segment va entry point tekshiriladi.
- Assembler yoki loading xatosida RAM va CPU saqlanadi. Muvaffaqiyatli Build/load butun RAM’ni nol qilib, yangi segmentlarni yuklaydi.
- Kod build davomida o‘zgarsa, eski natija yuklanmaydi. Stop build jarayonini bekor qiladi.
- Muvaffaqiyatli build CPU’ni birinchi emitted manzilga reset qiladi va paused holatda qoldiradi.
- Loaded source mappings va symbols oxirgi muvaffaqiyatli build bilan saqlanadi.
- Run/Step, Stop/Pause, Reset va uchala execution mode ulangan; live debounce validation va breakpoint hali implementatsiya qilinmagan.
- Hozir bundled native assembler faqat darwin-arm64 uchun bor. Boshqa target uchun binar qo‘shish yoki dev’da `SJASMPLUS_PATH` kerak.
- SjASMPlus’ning native source sintaksisiga amal qiling: instruction’lar indent qilinadi; directive’lar uchun `--dirbol` yoqilgan.

## Execution engine

- `src/renderer/src/emulation/engine.ts` bitta `instruction_steps()` generatorini T-state’lar orqali boshqaradi; rejim almashtirish pending instruction’ni saqlaydi.
- Instruction — instruction chegarasigacha, Machine Cycle — joriy M-cycle oxirigacha, T-State va Tick — bitta takt.
- `internal` operatsiyalari `newCycle` bo‘lmasa oldingi M-cycle’ni uzaytiradi. Bus transferlari sampling edge’da bir marta bajariladi.
- `runtime.ts` Main Thread va Web Worker uchun umumiy scheduler; Run tezligi barcha rejimlarda T/s. UI delivery default 60 Hz bilan cheklangan; worker dirty page delta va acknowledgement backpressure ishlatadi. Tafsilotlar: `docs/execution.md`.
- Reset va muvaffaqiyatli load pending generatorni bekor qiladi; noto‘g‘ri load execution holatini saqlaydi. HALT’da clock davom etadi: M1/refresh sikllari va R yangilanadi, PC saqlanadi; Run faqat Stop/Pause bilan to‘xtaydi.
- Bus signallari butun T-state darajasidagi model; WAIT/INT/NMI va tashqi qurilma boshqaruvi hozircha ulanmagan.
- `pnpm --filter @z80/desktop test:emulation` — execution granularity, CPU cycle parity, memory/I/O sampling va worker runtime testlari.

## Source files va UI preferences

- Build oldidagi New/Open ikonali tugmalar native file dialoglaridan foydalanadi. `:w` / `:write` va CodeMirror’dagi Cmd/Ctrl+S bitta save callback’iga ulangan.
- `main/source-files.ts` source o‘qish/yozish va oxirgi path’ni `userData/source-file.json` ichida saqlashga mas’ul; renderer faqat tor `window.files` IPC API’sidan foydalanadi.
- New/Open saqlanmagan o‘zgarishlar uchun Save/Discard/Cancel taklif qiladi. Yangi hujjatning birinchi save’i path so‘raydi; keyingi save’lar shu path’ga yozadi. Startup’da oxirgi fayl diskdan tiklanadi.
- Execution mode hamda Bus/CPU collapse holatlari renderer localStorage’da saqlanadi (`state/preferences.ts`).
- `pnpm --filter @z80/desktop test:files` — source file persistence, failure handling, UI preferences va Vim/Mod-S save binding testlari.

## Editor execution follow

- CodeMirror Run vaqtida oxirgi yuklangan dastur source mapping’i bo‘yicha joriy instruction qatorini highlight qilib ko‘rinishga olib keladi; cursor/selection/focus o‘zgarmaydi.
- `ExecutionSnapshot.instructionAddress` partial instruction vaqtida start manzilni, instruction chegarasida keyingi PC’ni, HALT’da HALT opcode manzilini beradi.
- Editor source yuklangan source’dan farq qilsa follow va execution highlight bekor qilinadi; eski mapping yangi revision’ga qo‘llanmaydi.
- Highlight extension `packages/editor/src/execution.ts` ichida; desktop source lookup `emulation/source-map.ts` ichida.
- `pnpm --filter @z80/editor test` editor save va execution highlight testlarini bajaradi.

## Assembler tanlash

- Settings (topbar menu) ichida SjASMPlus 1.24.1 yoki z80asm 1.8 tanlanadi; tanlov preferences’da saqlanadi. Default — SjASMPlus.
- Typed `AssemblyRequest.assembler` Electron main’da tekshiriladi; assembler executable path renderer’dan olinmaydi. `Z80ASM_PATH` va `SJASMPLUS_PATH` development override’lari mavjud.
- Shared spawn/cancel/timeout qatlami `main/assembler/process.ts` ichida. z80asm native diagnostic/symbol/listing adapter’i `main/assembler/z80asm.ts` ichida.
- z80asm raw binary’da ORG gap’lari yo‘q. Listing manzillari va binary baytlari cross-check qilinib segmentlar tiklanadi; DS fill’lari, overlap, to‘liq binary coverage va 64 KiB chegarasi load’dan oldin tekshiriladi.
- Assemblerlarning native syntax va warning severity’lari saqlanadi; z80asm’da `name: equ value` ishlatiladi. z80asm’da unindented HALT instruction sifatida qabul qilinadi.
- Har ikkala native executable hozir darwin-arm64 uchun bundled. z80asm COPYING, provenance va checksums `resources/assemblers/z80asm/` ichida.
- `test:assembly` ikkala haqiqiy assembler bilan ishlaydi; z80asm fixture’lari `test/fixtures/z80asm/` ichida.

## Manual CLK

- `CLK` paused holatda bitta clock edge (yarim T-state) bajaradi. Bus CLK indikatori haqiqiy engine phase’ini ko‘rsatadi.
- `Tick` va T-State Step ikkita edge bajaradi, boshlang‘ich clock phase’ini saqlaydi. Instruction/M-cycle Step joriy granularity chegarasigacha davom etadi.
- Engine generatori rising edge’da bus holatini ko‘rsatadi; opcode rising T3’da, boshqa memory/I/O transferlar yakuniy falling edge’da sample qilinadi. Bu model WAIT/interrupt va barcha tashqi pinlarning yarim takt timing’ini hali modellashtirmaydi.
- Pause clock phase’ini saqlaydi; Reset va muvaffaqiyatli Build/load CLK’ni low holatga qaytaradi.

## Execution environment va UI revisions

- Settings → Execution: Main Thread / Web Worker, target CPU T/s, UI refresh rate, history enabled/capacity. `preferences.execution` orqali saqlanadi.
- `EmulationClient` ikkala rejimda yagona `EmulationRuntime`/`ExecutionEngine`dan foydalanadi. Main Thread’da direct call va stable RAM; Worker’da typed protocol, sequence va dirty 256-byte page delta ishlatiladi.
- Core object’larni `$state` deep proxy ichiga qo‘ymang. UI snapshot `$state.raw`, memory/page revision alohida; CPU/bus o‘zgarmasa consumer reference saqlanadi.
- Mode switch faqat instruction boundary va CLK low’da; generator continuation serialize qilinmaydi. Partial instruction’da reject qiladi, reset yoki yashirin execution yo‘q.
- Bus current electrical state, last active data/address, since-update activity va bounded packed history alohida. Hi-Z o‘rniga oxirgi data’ni qo‘ymang.
- `test:emulation` real worker_threads parity/switch/breakpoint/interrupt testlarini ham bajaradi. `test:profile` runtime benchmark; grafik UI FPS deb talqin qilmang.

## Physical Z80 hardware

- `HardwareModal.svelte` real Simple v2 upload/read ishlatadi; implementatsiya `renderer/src/hardware/`, qo‘llanma `docs/hardware.md`.
- Firmware: `firmware/code/code.ino`, sketch’da 38400 8N1. Desktop UART 115200 8N1 ishlatadi; qurilma baud’i mos bo‘lishi kerak. Electron Web Serial chooser main’da, byte stream sandboxed renderer’da; Node integration/native addon qo‘shilmagan.
- Verify majburiy. Har segment o‘z addressiga B/W bilan yoziladi; oraliq RAM o‘qilmaydi/yozilmaydi. F faqat barcha segmentlardan keyin; $0000 segment oxirgi yoziladi, shunda reset origin tekshiruvi to‘g‘ri ishlaydi. Read RAM after upload checkbox default off, yoqilsa faqat emitted segmentlar o‘qiladi.
- FINISH’dan keyin E/R ACK kerak. Xatoda/cancel’da E/R yubormang; faqat identified verification mismatch to‘liq upload retry’iga ruxsat beradi (10 attempt).
- Read oldindan mavjud hold/failed-upload holatini release qilmaydi. Emulyator RAM/CPU’si hardware read bilan o‘zgarmaydi.
- `pnpm --filter @z80/desktop test:hardware` exact Arduino sketch native GPIO/SRAM model’i va Web Serial adapter/controller integration’ini tekshiradi. Fizik hardware test deb talqin qilmang.

- Hardware Read Memory ham debugger’dagi `MemoryView.svelte`ni ishlatadi. `baseAddress` partial snapshot address’ini, `showRegisters={false}` hardware ko‘rinishini belgilaydi. O‘qilmagan kataklar `—`; ularni 00 bilan to‘ldirmang. Katak Data Inspector popover’i modal ichiga portal qilinadi.
- Hardware va debugger Data Inspector `inspectInstructions` flag bilan pure `z80-disassembler.ts` decoder’ni yoqadi. `sourceIndex` faqat last successful build source/mapping’idan olinadi; snapshot baytlari mos kelmasa source classification qo‘llanmaydi. Raw RAM uchun Possible instruction, DB/DW uchun matching local Data ko‘rsatiladi. CPU yoki bus callback orqali decode qilmang. Batafsil `docs/memory-inspector.md`; real SjASMPlus oracle test `test:hardware` ichida.

- `inspectionSourceIndex` App’da bitta derived index sifatida yaratiladi; Layout → DebuggerPanel va HardwareModal shu bir xil index’ni MemoryView’ga uzatadi. Source index’ni har snapshot yoki har katak uchun qayta qurmang.

- Data Inspector Go to source Layout.goToSourceLine orqali editor qatorini select/reveal/focus qiladi. Editor loaded build source’dan farq qilsa yoki include fayli ochilmagan bo‘lsa navigate qilmang. Hardware MemoryView `paginationOnly={true}`: faqat pagination, Go to address va memory map yo‘q.

- Firmware startup RAM’ni o‘zgartirmaydi, bus’ni olmaydi va 115200 UART’ni boshlaydi. STARTUP_TEST RAM saqlanishi va BUSACK holatidan qat’i nazar UART boshlanishini tekshiradi.

## Virtual LCD2004

- `packages/devices` — DOM’dan mustaqil HD44780/A00 controller, GPIO adapter va Canvas Svelte display. Rang LCD ustiga bosganda almashadi.
- Desktop engine `LcdParallelPort`ni CPU bilan bir thread/worker’da yuritadi. `$10` D0–D7 latch/bus, `$11` bits 0=RS, 1=RW, 2=E, 3=backlight; `$12` VO DAC. Low 8 port bitlari dekodlanadi. Bu command/data avtomatik portlari emas: firmware E pulsini yaratadi.
- VSS/K=GND, VDD=5V; VO ideal virtual DAC (0..255 → 0..5V). R/W=1 paytida host data bus’ni release qiladi, LCD E=1 bo‘lsa drive qiladi; aks holda Hi-Z. Read tugaganda avval E tushadi, keyin RW o‘zgaradi.
- Nominal virtual hardware clock 1MHz; har half T-state 0.5us. Run target T/s faqat playback tezligi. Snapshot publish yoki UI orqali device vaqtini alohida yurgizmang.
- `ExecutionSnapshot.devices` UI’ga detached holat beradi; `EngineCheckpoint.devices` DDRAM/CGRAM, timer, pinlar va pending nibble’ni saqlaydi. Reset/muvaffaqiyatli load LCD’ni qayta boshlaydi; failed load holatni saqlaydi.
- Chap panel 50/50 editor/devices; `devices/DevicesPanel.svelte` tab registry, `LcdDevice.svelte` 16-pin connector va ekran. UI’da alohida emulyatsiya controllerini ishga tushirmang.
- `examples/devices/lcd2004_pins.asm` to‘rt qator yozadi, BF poll va data readback (`RAM $4000 = $48`) bajaradi. Eski `lcd.asm` boshqa protocol; yangi modelga mos deb hisoblamang.
- `test:emulation` ichidagi `lcd-device.test.mjs` real assembler, to‘rt stepping mode, worker run/checkpoint, reset va GPIO yo‘nalishini tekshiradi. `pnpm --filter @z80/devices test` controller testlari. Qo‘llanma: `packages/devices/README.md`.

## Generic device registry

- `packages/devices/src/registry.ts` owns generic lifecycle, port routing and revision-cached UI views. Factory catalog: `catalog.ts`; LCD adapter: `lcd2004/peripheral.ts`.
- Add a device factory and a UI view in `renderer/src/devices/views.ts`; do not add device-specific fields to core snapshots or checkpoints.
- Worker `Delivery.devices` is a delta: omission means unchanged, removals are explicit, full replaces membership. Apply deltas before frame coalescing and reject stale sequences.
- Save states preserve configurations, IDs, revisions and full device internals; never restore from UI snapshots. Main mode uses immutable cached views directly.
- See `docs/device-architecture.md` for contracts, validation and benchmark limitations.

## Keyboard va memory viewport

- Default registry’da `keyboard` (`spectrum-keyboard`, port $FE) bor. Controller: `packages/devices/src/keyboard/device.ts`; UI `devices/KeyboardDevice.svelte` o‘ng inspector’da alohida section. Chap device tabs keyboard’ni qayta render qilmaydi.
- 40-key ZX Spectrum layout, 8x5 active-low matrix: high address byte row select, D0..D4 data; EAR/ULA/ghosting simulyatsiyasi yo‘q. Focused panel physical key events va pointer hold’larni umumiy device input orqali yuboradi; focus loss/blur release-all bajaradi. Qo‘llanma keyboard/README.md; ASM example keyboard_matrix.asm.
- MemoryView default 8 rows; `16 rows` checkbox 256-byte/128-byte viewport’ni almashtiradi. RAM dirty-page cache hanuz 256-byte aligned, display/pagination alohida stride ishlatadi. Yashirin pastki 128 baytni tashlab ketadigan 256-byte navigation qo‘ymang.

## Keyboard protocol selection

- `MatrixKeyboard` endi Matrix/PS2 rejimlarini o‘zida saqlaydi. Header Select generic device input `{type:'mode', mode:'matrix'|'ps2'}` yuboradi; default matrix. Global snapshot/protocolga maxsus handler qo‘shilmagan.
- PS2 controller FIFO: $60 data dequeue, $64 bit0 ready/bit7 sticky overflow, $FE inactive. Ports $FE/$60/$64 har ikkala rejimda rezerv. 256-byte ring queue butun sequence’larni qabul/drop qiladi. Scan set2 map keyboard/scancodes.ts ichida.
- Release-all PS2 break code’larini queue’ga qo‘shadi; reset esa queue’ni tozalaydi va tanlangan mode’ni saqlaydi. Mode switch pressed/FIFO/overflow’ni tozalaydi. Capture/restore mode va pending FIFO’ni ham saqlaydi.
- `ps2_keyboard.asm` ring buffer $4000..$40FF; keyboard tests make/break, overflow, worker switching va Z80 IN consume’ni tekshiradi. Bu CLK/DATA yoki host command/ACK simulyatori emas.

## Shared persisted UI state

- Yangi UI tanlovlari uchun `state/persisted.svelte.ts` dagi `persisted(key, fallback, validator)` helper ishlating; binding target `setting.value`. Komponent boshida yaratiladi, `$state.raw`, validator va redundant-write suppression ishlatadi.
- Oddiy TS/device-mode startup uchun `state/ui-state.ts` readUIState/writeUIState. Direct localStorage kirishini yangi komponentlarga qo‘shmang. Eski preferences schema/key shu boundary orqali saqlangan.
- Keyboard mode startup’da snapshot’dan so‘ng controller orqali tiklanadi; ready undan keyin. Keyboard FIFO/pressed keys va emulation memory preferences’da saqlanmaydi.
- Memory stateKey scope debugger/hardware uchun alohida, location faqat user navigatsiyasida yoziladi. PC follow har frame’da storage yozmasin. Device selection empty startup list tufayli overwrite bo‘lmasin.
- Qo‘llanma va keylar: docs/UI_STATE.md. Storage tests test/ui-state.test.mjs test:files tarkibida.

## Editor session recovery

- Main `drafts.ts` har fayl/Untitled uchun ID, source, baseline, path va active selection’ni `userData/source-file.json.drafts.json`ga atomik yozadi. Renderer `state/draft-writer.ts` 250ms debounce va awaitable flush ishlatadi.
- Fayl almashtirish/yopishda Save dialogi yo‘q. Close/Quit renderer flush va main recovery write’ni kutadi; xatoda oyna ochiq qoladi. Faqat explicit Save/:w/Mod+S source faylga yozadi.
- Recent Drafts menyusi alohida hujjatlarni ochadi/o‘chiradi. Dirty delete tasdiqlanadi; project rename barcha descendant path’larni ko‘chiradi, trash draft matnini detach qilib saqlaydi.
- Disk baseline mos kelmasa/missing bo‘lsa draft konflikt bilan tiklanadi va Save As so‘raydi. Cached renderer path save target bo‘lolmaydi. Eski `editor.session` faqat main restore tasdiqlagan path bilan migrate bo‘ladi.
- `test/drafts.test.mjs` recovery, multi-document, conflict, rename/trash, persistence failure, debounced writer va close guard’ni tekshiradi; `test:files` tarkibida.

## Display-aware UI refresh

- `main/display.ts` oyna monitorini Electron screen orqali o‘qiydi; scoped IPC va preload desktop getDisplay/onDisplay API. Move/resize/focus/display events + visible window 2s polling, closed cleanup. Invalid rate → 60 Hz.
- `refresh.mode` auto(default)/manual va `refresh.manual` shared UI storage’da. Worker/runtime numeric refreshRate 1..1000 qabul qiladi; global execution schema’ga Auto string kiritmang.
- App Auto refresh update same-backend configure orqali pause qilmasdan yuboriladi; user Settings Apply pending update’ni kutadi. CPU period va device 1MHz virtual clock o‘zgarmasin. Auto config xatosi cheksiz retry loop bo‘lmasin.
- Manual rate monitor Hz bilan overwrite bo‘lmasin. Footer UI limit — actual browser FPS emas. docs/UI_STATE.md’da cheklovlar yozilgan.

## Workspace shortcuts and settings

- Shortcut catalog and speed presets: renderer/src/utils/shortcuts.ts. Settings reference and TopBar tooltips use the same definitions. Default bindings fixed; no remapping UI yet.
- App window keydown capture handles recognized bindings, exact modifiers, composition/repeat, blocked dialog/keyboard/select/menu scopes and busy states. Do not register another competing global shortcut handler or override native DevTools binding.
- TopBar CPU speed −/+, select and keyboard paths call App changeSpeed(); while Run active, controller.run retimes existing execution without resetting core/device state. CPU target display is T/s independently from manual CLK mode.
- Settings Execution/Display/Shortcuts tabs use persisted UI state. Assembler choice is now staged until successful Apply, matching execution/display edits. History options are in an expandable advanced section. Validate before pausing on Apply.

## Folder project actions

- Project entry is fixed to root `main.asm`; Open Folder never creates it. File → New Project chooses a folder and creates a minimal entry with exclusive write, preserving any existing regular `main.asm`.
- File popup owns file/project actions. Status bar sidebar toggle uses Mod+B; Build uses Mod+Shift+B. Keep shortcuts in the shared catalog.
- ProjectFiles scopes tree/file mutations to the canonical selected root. New files use exclusive writes, rename rejects collisions, Trash uses Electron shell and forbids the root. Relocate SourceFiles save target after file/directory rename.
- Right-click sidebar actions and ProjectNameDialog use existing Save/Discard/Cancel before replacing affected dirty source. One editor buffer remains; details and limits are in docs/PROJECTS.md.
