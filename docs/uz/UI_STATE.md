# UI state saqlash API

[O‘zbekcha](../uz/UI_STATE.md) · [English](../en/UI_STATE.md) · [Docs](../README.md)

Barcha renderer storage kirishlari `state/ui-state.ts` orqali o‘tadi. Svelte
komponentlar uchun `state/persisted.svelte.ts` kichik reactive wrapper beradi.
Namespace: `z80-lab:<key>`. Eski `z80-lab:preferences` qiymatlari saqlangan;
execution/assembler/bus/CPU preferences shu storage boundary’dan foydalanadi.

## Komponentga yangi state qo‘shish

```svelte
<script lang="ts">
    import { persisted } from '../state/persisted.svelte'
    import { isBoolean, oneOf, integer } from '../state/ui-state'

    const collapsed = persisted('my-panel.collapsed', false, isBoolean)
    const format = persisted('my-panel.format', 'hex', oneOf('hex', 'decimal'))
    const limit = persisted('my-panel.limit', 8, integer(1, 64))
</script>

<input type="checkbox" bind:checked={collapsed.value} />
<button onclick={() => { format.value = 'decimal' }}>DEC</button>
```

`persisted()` komponent initialization vaqtida chaqiriladi. `.value` o‘qilishi
Svelte dependency sifatida kuzatiladi. Setter faqat o‘zgargan va validator qabul
qilgan qiymatni yozadi. Mount vaqtida fallback avtomatik yozilmaydi, shuning uchun
asynchronous initialization saqlangan qiymatni bosib ketmaydi.

State `$state.raw` ichida: object/array bo‘lsa ichki field’ni mutatsiya qilmang,
`.value` ga yangi qiymat tayinlang. Unique key ishlating. Bir key uchun wrapper’ni
bir owner komponentda yarating, bolalarga binding/props orqali uzating; wrappers
orasida yoki alohida oynalar orasida avtomatik sinxronlash hozir yo‘q.

## Oddiy TypeScript yoki authoritative device setting

```ts
import { readUIState, writeUIState, oneOf } from "./state/ui-state"

const mode = readUIState("keyboard.mode", "matrix", oneOf("matrix", "ps2"))
// Mavjud EmulationClient yaratilib dastlabki snapshot olingach:
await emulation.deviceInput("keyboard", { type: "mode", mode })
// Foydalanuvchi rejimni o‘zgartirganda:
writeUIState("keyboard.mode", "ps2")
```

Keyboard turi oddiy presentation field emas: app startup’da saqlangan rejim
execution controller orqali qo‘llanadi, keyin Build/Run ready bo‘ladi. UI snapshot’iga
mutatsiya qilinmaydi. Mode tanlovi saqlanadi; pressed keys/FIFO bu API’ga yozilmaydi.

Validatorlar: `isBoolean`, `isString`, `oneOf(...)`, `integer(min,max)`.
Murakkab qiymatlar uchun `(value: unknown): value is MyType` validator yozing.
JSON bilan serializatsiya qilinadigan kichik qiymatlarni saqlang. Buzilgan JSON,
yaroqsiz qiymat yoki storage ruxsati yo‘q bo‘lsa fallback ishlaydi; quota/write xatosi
editor va emulyatsiyani to‘xtatmaydi.

## Hozir saqlanadigan UI holatlari

| Key                           | Holat                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `preferences`                 | Execution settings, assembler, step mode/speed, Bus/CPU collapse; eski schema |
| `registers.tab`               | Registers / Memory                                                            |
| `registers.format`            | HEX / DEC                                                                     |
| `registers.alternate`         | Alternate registrlar ko‘rinishi                                               |
| `devices.selected`            | Chap Devices panelidagi instance ID                                           |
| `devices.collapsed`           | Editor ostidagi Devices collapse                                              |
| `keyboard.collapsed`          | Keyboard collapse                                                             |
| `keyboard.mode`               | Matrix / PS/2                                                                 |
| `converter.collapsed`         | Converter collapse holati                                                     |
| `memory.debugger.sixteenRows` | 8/16 qator                                                                    |
| `memory.debugger.location`    | Oxirgi qo‘lda tanlangan manzil                                                |
| `memory.debugger.browsing`    | Manual browsing yoki avtomatik follow                                         |
| `memory.debugger.follow`      | Tanlangan PC/SP/HL/IX/IY, yoki auto                                           |
| `memory.hardware.*`           | Hardware memory uchun alohida xuddi shunday namespace                         |
| `lcd.<basePort>.blue`         | LCD rang tanlovi, port bo‘yicha instance scope                                |

MemoryView uchun `stateKey="memory.hardware"` kabi scope beriladi. Scope komponent
lifetime’i davomida o‘zgarmas; boshqa scope kerak bo‘lsa komponentni qayta mount qiling.
Avtomatik PC tracking har kadrda storage yozmaydi: location faqat user navigatsiyasida
saqlanadi. Register/memory qiymatlari, RAM, popover, clipboard feedback, pressed keys
va pending commands saqlanmaydi — bular UI preferences emas.

O‘chirilgan/nonexistent device ID keyingi startup’da mavjud device’ga fallback qiladi.
Bu API runtime device instance’larini yaratmaydi; buning uchun registry konfiguratsiyasi
va save-state tizimi mavjud.

Tekshiruv: `pnpm --filter @z80/desktop test:files`, `pnpm check`, production build.

## Editor draft/session

Draftlar Electron main orqali `userData/source-file.json.drafts.json` ichiga
versiyalangan va atomik JSON sifatida yoziladi. Har bir fayl, Untitled va example
alohida ID, matn, saved baseline va timestamp oladi; faol ID restart’da tiklanadi.
Eski `editor.session` localStorage yozuvi recovery workspace yo‘q bo‘lsa ko‘chiriladi.

- Tahrir 250 ms debounce bilan tor IPC orqali yoziladi. Fayl almashtirish va normal
  close/Quit oxirgi draft yozilishini kutadi; Save dialogi chiqmaydi.
- File → Recent Drafts keshlangan hujjatlarga qaytish va draftni o‘chirish imkonini
  beradi. Dirty draft o‘chirish tasdiqlanadi; diskdagi source fayl o‘chirilmaydi.
- Save, Save As, `:w` va Mod+S source faylni yozadi. Cancel/xatoda draft qoladi.
  Clean hujjat ochilganda diskdagi yangi matn olinadi.
- Dirty fayl tashqarida o‘zgargan yoki yo‘qolgan bo‘lsa draft va konflikt xabari
  ko‘rsatiladi; Save path so‘raydi. Renderer cache path’i save manzilini belgilamaydi.
- Project rename barcha tegishli draft path’larini yangilaydi; Trash matnni
  Untitled draft sifatida saqlaydi. RAM/build/source mapping tiklanmaydi.
- Recovery yozish xatosi ko‘rsatiladi va switch/close to‘xtatiladi. Buzilgan recovery
  fayli ustidan yozilmaydi; xato ko‘rsatiladi.

Force kill yoki elektr uzilishida debounce/yozish oralig‘idagi tahrir yo‘qolishi mumkin.
Normal close pending matnni flush qiladi; source faylga avtomatik Save qilinmaydi.

## Monitor refresh: Auto / Manual

Settings’dagi UI Refresh Rate tanlovi `refresh.mode` (`auto` default / `manual`)
va `refresh.manual` (oxirgi qo‘lda tanlangan Hz) key’larida saqlanadi. Actual runtime
har doim numeric `ExecutionSettings.refreshRate` oladi (1..1000 Hz, fractional ham).
Manual qiymat monitor o‘zgarganda almashtirilmaydi.

Main process `screen.getDisplayMatching(window.getBounds())` bilan oynaga eng ko‘p
mos monitorni tanlaydi, `Display.displayFrequency` ni preload’dagi tor desktop API
orqali renderer’ga uzatadi. Move/resize debounce, focus, display add/remove/metrics
hodisalari kuzatiladi. OS frequency event bermasligi mumkinligi uchun visible
window’da 2 sekundlik polling ham bor; window yopilganda tozalanadi. Invalid/0 Hz
uchun fallback 60 Hz. O‘qiladigan qiymat OS nominal rate’i, VRR instantaneous FPS emas.

Auto mode faqat numeric UI publication limitini yangilaydi; running CPU’ni pause
qilmaydi, clock frequency, pending instruction yoki device timing’ga tegmaydi.
Settings Apply oldingi kabi pause qiladi va backend switch’dan oldin pending auto
configuration tugashini kutadi. CPU frequency va monitor Hz mustaqil.

Footer effective UI limit va Auto/Manual holatini ko‘rsatadi. Bu rendering FPS kafolati
emas: Chromium rAF/vsync va host yuklamasi real FPS’ni cheklashi mumkin.

Code: main/display.ts, shared/display.ts, preload desktop.getDisplay/onDisplay,
App auto sync, SettingsModal. Tests fallback/fractional Hz/persistence va har ikki
runtime transport’da refresh update paytida Run va CPU state saqlanishini tekshiradi.
Real monitorlar orasida ko‘chirish va OS refresh sozlamalarini o‘zgartirish alohida
hardware/UI tekshiruvini talab qiladi.

## Settings bo‘limlari va workspace shortcut’lar

Settings’da Execution, Display va Shortcuts tab’lari mavjud. `settings.tab` va
`settings.historyExpanded` shared persisted API’dan foydalanadi. Assembler va
execution field’lari Apply’gacha staged turadi; Apply’siz yopish edit’larni
bekor qiladi. Apply pause’dan oldin settings’ni validate qiladi. Display Auto
Run davomida mustaqil yangilanadi. Shortcuts tab reference list, key-remapping
editor emas.

`renderer/src/utils/shortcuts.ts` workspace handling, tooltip label va Settings
reference uchun yagona shortcut catalog. Mod — macOS’da Cmd, Windows/Linux’da
Ctrl. Physical key code letter shortcut’larni keyboard layout’larida izchil qiladi.

| Action                         | Shortcut                  |
| ------------------------------ | ------------------------- |
| New / Open / Save              | Mod+N / Mod+O / Mod+S     |
| New Project / Open Folder      | Mod+Shift+N / Mod+Shift+O |
| Save As                        | Mod+Shift+S               |
| Toggle sidebar                 | Mod+B                     |
| Build                          | Mod+Shift+B               |
| Run / Pause                    | F5                        |
| Reset                          | Shift+F5                  |
| Step                           | F10                       |
| Tick (T-state) / Clock edge    | Alt+T / Alt+C             |
| Increase / Decrease CPU target | Alt+Up / Alt+Down         |
| Hardware                       | Mod+Shift+U               |
| Examples                       | Mod+Shift+E               |
| Instructions                   | Mod+Shift+L               |
| Settings                       | Mod+Comma                 |

Alt macOS’da Option; function key uchun Fn kerak bo‘lishi mumkin. Ctrl+Shift+I
ataylab DevTools uchun qoldirilgan. Workspace shortcut capture ishlatadi:
editor keymap uni oldin ushlay olmaydi. Dialog, focused virtual keyboard,
menu va select popover o‘z control’larini saqlaydi. Blocked scope’da browser
Save/Open/reload bo‘lmasligi uchun tanish file/function-key default’lari
suppressed. Speed adjustment’dan boshqa repeated keydown e’tiborsiz qoldiriladi.

Topbar −/+ va shortcut’lar `SPEED_STEPS`, `nextSpeed()`ni birga ishlatadi.
Custom rate eng yaqin yuqori/past preset’ga o‘tadi; range 1..1 000 000 T/s.
O‘zgarishlar mavjud controller Run request orqali running holatda ham ishlaydi:
CPU state va pending execution saqlanadi, faqat scheduler rate yangilanadi.
Disabled/busy control’lar hisobga olinadi. Manual T-state/CLK step tanlovi
Run target’dan alohida; Run target har doim T/s.
