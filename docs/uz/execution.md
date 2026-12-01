# Execution controller’lari

[O‘zbekcha](../uz/execution.md) · [English](../en/execution.md) · [Docs](../README.md)

Settings → Execution’da **Main Thread** yoki **Web Worker**, CPU frequency
(1–1 000 000 target T/s), UI refresh limit va bounded bus history (128–8192 edge)
tanlanadi. Settings localStorage’da saqlanadi. Status bar active environment,
target frequency va measured T/s’ni ko‘rsatadi. Target — erishilgan tezlik kafolati
emas; scheduler cheksiz catch-up o‘rniga input uchun boshqaruvni bo‘shatadi.

Run frequency doim bir soniyadagi to‘liq T-state’lar sonini anglatadi.
Toolbar manual stepping uchun CLK va T-State beradi. CLK mode’da Hz/kHz,
T-State mode’da T/s/kT/s ko‘rsatiladi. 1 T/s’da rising/falling edge oralig‘i
500 ms. Clock Step bitta edge, T-State Step ikkita edge bajaradi.
Pause phase’ni saqlaydi; reset/load clock’ni low holatga qaytaradi.

## Ownership va delivery

`ExecutionEngine` — yagona CPU/bus implementation.
`EmulationRuntime` ikkala environment’da scheduling’ni boshqaradi.
`EmulationClient` controller metodlarini synchronous runtime call yoki typed
worker request’ga yo‘naltiradi. Main Thread’da message serialization, RAM mirror
yoki request queue yo‘q. UI read-only TypeScript interface ishlatadi;
register/flag va bus object’lari frozen. CPU, RAM, bus, scheduler object’lari
Svelte reactive proxy ichiga qo‘yilmaydi.

Load/reset’da RAM va CPU instance stable qoladi. Engine o‘zgargan 256-byte page
va per-page revision’larni kuzatadi. Main Thread UI stable RAM’ni bevosita o‘qiydi.
Worker UI’da bitta stable mirror bor; oddiy delivery authoritative RAM buffer
emas, dirty page’larni uzatadi. Initialization, restore va explicit
snapshot/resynchronization full memory copy uzatishi mumkin. Program loading
transactional; faqat mazmuni o‘zgargan page’lar belgilanadi. Reset RAM’ni saqlaydi.

Automatic delivery tanlangan refresh rate bilan cheklangan; haqiqiy rate timer
granularity va workload’ga bog‘liq. Presentation requestAnimationFrame orqali
coalesce qilinadi. Manual step, pause, reset, load, breakpoint hit va synchronization
request automatic throttling’ni chetlab o‘tadi. Performance matni taxminan 5 Hz
yangilanadi. O‘zgarmagan CPU/bus reference’lari mustaqil qayta ishlatiladi.
Memory formatting joriy viewport bilan cheklangan; cached occupancy block
faqat page revision o‘zgarganda qayta scan qilinadi.

Worker bitta unacknowledged automatic delivery’ga ruxsat beradi. Kutish paytida
dirty page va activity saqlanadi. Control har doim immediate response bera oladi.
Sequence number stale response’ni rad etadi. Renderer har memory delta’ni
presentation coalescing’dan oldin qo‘llaydi, activity summary’larni birlashtiradi
va consumption’ni acknowledge qiladi. Ring window capacity’dan tashqaridagi
oldingi edge’lar sonini explicit saqlaydi. SharedArrayBuffer/Atomics ishlatilmaydi.

## Nega DATA ba’zan Hi-Z ko‘rsatadi?

Oldingi 30 Hz current-state-only sampling qayta-qayta released bus phase’ga
to‘g‘ri kelishi mumkin. Masalan, 100 T/s’dagi NOP fetch/refresh loop 40 ms davom
etadi; har 40 ms’dan keyin publish qilish refresh oxirini ushlaydi. Serialization
driven qiymatni Hi-Z’ga aylantirmaydi: driven phase publication oralig‘ida sodir
bo‘lgan va ko‘rsatilmagan. Faqat refresh frequency’ni oshirish arbitrary CPU
frequency’da aliasing’ni hal qilmaydi.

DATA pin’lari joriy electrical state’ni ko‘rsatadi. Alohida field’larda last active
data/address, oldingi UI update’dan beri activity va recent half-cycle transition
saqlanadi. Preallocated ring har edge’da half-cycle index, address, data, control
bitset va drive state yozadi; har edge uchun transition object yaratmaydi.
History faqat oxirgi 32 qatorni formatlaydi, collapsed paytda ishlamaydi.
Hi-Z o‘rniga held data qo‘yilmaydi. Normal instruction bus waveform va CPU
instruction behavior saqlangan.

## Backend switching va cheklovlar

Switch eski scheduler’ni pause qiladi, state’ni capture qiladi, eski environment’ni
dispose qilib, yangisini initialize qiladi, state’ni tiklaydi va UI’ni sync qiladi.
Natija paused qoladi. Asosiy/alternate register, interrupt flag, RAM, HALT, pending
interrupt, bus/history, counter, breakpoint, stepping mode va frequency
configuration saqlanadi. Initialization xatosida captured state bilan oldingi
controller tiklanadi.

JavaScript generator continuation serialize qilinmaydi. Shuning uchun switch
faqat instruction boundary va CLK low’da mumkin. Partial instruction’da tushunarli
xato chiqadi, paused holat buzilmaydi. Settings’ni yoping, CLK yoki T-State bilan
instruction’ni tugating, keyin qayta switch qiling. Switch uchun yashirin
execution yoki reset qilinmaydi.

Device instance’lari umumiy registry orqali CPU bilan bir backend’da ishlaydi.
Ularning full state’i checkpoint’ga kiradi, UI o‘zgarishlari device delta orqali
uzatiladi. Batafsil: [device architecture](device-architecture.md).
I/O callback’lar sampling edge’da bajariladi; LCD nominal 1 MHz virtual clock
ishlatadi.

Controller API’da `setBreakpoints(addresses)` va
`interrupt(nonMaskable, data)` bor. Breakpoint editor UI bu mexanizmdan alohida.
Interrupt CPU instruction boundary’da qabul qilinadi. WAIT/external pin
cheklovlari saqlangan; bu to‘liq pin-accurate hardware model emas.

## Validation va profiling

- `pnpm --filter @z80/desktop test:emulation`: engine cycle/flag/memory/I/O,
  ikkala backend parity’si (1/10/100/500/1000/10k/100k/1M target T/s),
  100/1000 bus activity, haqiqiy worker_threads switching, boundary refusal,
  rollback, deterministic breakpoint va restore’dan keyingi pending NMI.
- `pnpm --filter @z80/cpu test`: transactional loading va reset default’lari.
- `pnpm --filter @z80/desktop test:files`: settings validation/persistence va fayllar.
- `pnpm check`, `pnpm build`. Eski Node 22.13’da Svelte TypeScript config import’i
  uchun `NODE_OPTIONS=--experimental-strip-types` kerak.
- `pnpm --filter @z80/desktop test:profile`: takrorlash mumkin bo‘lgan real-time
  Node benchmark.

[execution-profile.json](../execution-profile.json) actual T/s, delivery rate,
observed batch time, serialized payload size, retained heap growth, GC observation
va host event-loop delay’ni saqlaydi. Haqiqiy worker_threads va V8 payload
serialization ishlatiladi. Bular runtime o‘lchovlari, Chromium wire size yoki UI
FPS emas. Heap growth total allocation hajmi emas. Browser UI FPS, paint cost
va graphical input responsiveness Electron UI profiling’ini talab qiladi.
Oldingi profiling environment’da Electron UI va dev-server socket binding’ga
ruxsat bo‘lmagan; grafik verification o‘tkazilgan deb da’vo qilinmaydi.
