# Z80 Emulator — Ikki xil Execution Mode arxitekturasi

## Maqsad

Emulator execution architecture'ini ikkita mustaqil execution mode'ni qo‘llab-quvvatlaydigan qilib refactor qil.

- **Main Thread Mode** — emulatorni Web Worker ishlatmasdan, bevosita renderer process ichida bajarish.
- **Worker Mode** — emulatorni alohida Web Worker ichida bajarish.

Ikkala mode ham bir xil emulator core, instruction implementation, memory model, bus logic, device'lar va debugger funksiyalaridan foydalanishi kerak.

Main Thread Mode standart execution mode bo‘lishi kerak.

## 1. Architecture

Emulator core'ni uning execution environment'idan ajrat.

Emulator core quyidagilarga bog‘liq bo‘lmasligi kerak:

- Svelte reactivity.
- DOM API.
- Web Worker API.
- Electron IPC.
- UI rendering.
- Execution scheduling.

Ikkala mode uchun umumiy execution controller interface yarat.

Tavsiya etilgan struktura:

Ushbu strukturani mavjud loyiha architecture'iga moslashtir. Ishlayotgan component'larni keraksiz ravishda ko‘chirma yoki qayta yozma.

UI muayyan execution mode'ga bevosita bog‘lanmasdan, umumiy execution controller orqali ishlashi kerak.

## 2. Main Thread Mode

Emulatorni bevosita renderer process ichida bajar.

Ushbu mode'ning asosiy maqsadi debugging jarayonini soddalashtirish, communication overhead'ni kamaytirish va emulator state'iga samarali murojaat qilish imkoniyatini yaratishdir.

### Execution scheduler

`performance.now()` asosida ishlaydigan time accumulator'dan foydalan.

CPU timing aniqligini ta'minlash uchun `setInterval(tick, 1)` ga tayanma.

Scheduler quyidagilarni bajarishi kerak:

- O‘tgan vaqt va sozlangan frequency asosida bajarilishi kerak bo‘lgan T-state sonini hisoblash.
- Execution batch'lar orasida vaqtning kasr qismini saqlash.
- 1 Hz, 10 Hz va 100 Hz kabi past chastotalarni qo‘llab-quvvatlash.
- Performance imkon berganda 1000 Hz va undan yuqori chastotalarni qo‘llab-quvvatlash.
- Zarur bo‘lganda bitta scheduling iteration ichida bir nechta T-state bajarish.
- Busy-wait loop'lardan foydalanmaslik.
- Cheklanmagan synchronous execution loop'lardan foydalanmaslik.
- Pause, Resume yoki frequency o‘zgarganda timing accumulator'ni reset qilish.
- Application suspension yoki window inactivity'dan keyin haddan tashqari katta catch-up batch'larning oldini olish.

Foreground execution scheduling uchun mos holatlarda `requestAnimationFrame` ishlat.

CPU timing monitorning haqiqiy refresh rate'idan mustaqil bo‘lishi kerak.

### Execution budget

Har bir execution batch davomida bajariladigan synchronous ish miqdorini chekla.

Boshlang‘ich execution time budget sifatida taxminan 2–4 millisekunddan foydalan.

Budget tugaganda:

- Boshqaruvni browser'ga qaytar.
- Kutilayotgan input va rendering task'larini bajarishga imkon ber.
- Keyingi scheduling iteration'da execution'ni davom ettir.

Sozlangan CPU frequency'ni saqlab qolish uchun UI responsiveness'ni qurbon qilma.

Agar so‘ralgan frequency'ni ta'minlash imkonsiz bo‘lsa, haqiqiy o‘lchangan execution frequency'ni ko‘rsat.

### Direct state access

Main Thread Mode Worker uslubidagi serialization yoki message passing mexanizmlaridan foydalanmasligi kerak.

Quyidagi keraksiz operatsiyalardan qoch:

- `structuredClone()`
- JSON serialization
- Butun memory buffer'ni nusxalash
- Har bir T-state uchun snapshot object yaratish
- Message queue
- Oraliq state mirror'lar

Execution controller emulator core'ga bevosita murojaat qila olishi kerak.

UI consumer'larga read-only state taqdim et. Barcha mutation'lar controller method'lari orqali bajarilsin.

### Svelte 5 reactivity optimizatsiyasi

Butun emulator instance'ni deep reactive qilma.

Quyidagi object'lar deep reactive proxy'lardan tashqarida saqlanishi kerak:

- CPU instance
- RAM
- Bus
- Device instance'lari
- Framebuffer'lar
- Internal execution state

UI invalidation uchun yengil reactive state'dan foydalan.

Quyidagi yondashuvlarni afzal ko‘r:

- Almashtiriladigan UI state uchun `$state.raw()`.
- Mutable buffer'lar uchun revision counter.
- Debugger'da ko‘rinayotgan ma'lumotlar uchun derived value.
- Emulator object'lari uchun stable reference.
- CPU, memory, bus va device'lar uchun mustaqil update revision'lar.

Faqat bitta subsystem o‘zgarganda butun emulator UI'ni invalidate qilma.

### Rendering optimizatsiyasi

CPU execution frequency va UI rendering frequency'ni bir-biridan ajrat.

CPU sekundiga yuzlab yoki minglab T-state bajarishi mumkin, ammo UI odatda har bir animation frame uchun ko‘pi bilan bir marta yangilanishi kerak.

Tavsiya etilgan yangilanish strategiyasi:

| Subsystem            | Yangilanish strategiyasi            |
| -------------------- | ----------------------------------- |
| CPU registers        | Har bir frame'da bir marta          |
| CPU flags            | Har bir frame'da bir marta          |
| Bus indicators       | Joriy holat va so‘nggi activity     |
| Memory viewer        | Tegishli memory o‘zgarganda         |
| Stack viewer         | SP yoki tegishli memory o‘zgarganda |
| Disassembly          | PC yoki program memory o‘zgarganda  |
| VGA                  | Mustaqil framebuffer rendering      |
| LCD                  | Display tarkibi o‘zgarganda         |
| Performance counters | Sekundiga taxminan 4–10 marta       |

Manual stepping, breakpoint, reset va pause operatsiyalari UI'ni darhol yangilashi kerak.

### Memory optimizatsiyasi

RAM'ni stable `Uint8Array` ichida saqla.

Execution davomida butun 64 KiB memory buffer'ni qayta yaratma yoki nusxalama.

Memory o‘zgarishlarini samarali mexanizm orqali kuzat:

- Dirty address ranges.
- Dirty pages.
- Memory revision counters.

Memory Viewer faqat ko‘rinayotgan qatorlarni render qilishi kerak.

Har bir yangilanishda butun memory space uchun formatlangan hexadecimal string'lar yaratishdan qoch.

Katta memory view'lar uchun virtualization ishlat.

## 3. Worker Mode

Xuddi shu emulator core'ni alohida Web Worker ichida bajar.

Worker Mode yuqori chastotali execution va renderer'ni bloklashi mumkin bo‘lgan workload'lar uchun mo‘ljallangan.

Worker emulatorning asosiy va ishonchli state'iga egalik qiladi.

Renderer typed message protocol orqali Worker bilan aloqa qilishi kerak.

### Snapshot optimizatsiyasi

Har bir T-state'dan keyin to‘liq emulator snapshot yuborma.

CPU execution va snapshot delivery jarayonlarini bir-biridan ajrat.

CPU frequency'dan mustaqil ravishda standart snapshot delivery frequency sifatida taxminan 60 Hz ishlat.

Har bir snapshot faqat renderer uchun zarur ma'lumotlarni o‘z ichiga olishi kerak:

- Sequence number.
- Joriy T-state counter.
- CPU registers.
- CPU flags.
- Execution status.
- Joriy bus state.
- So‘nggi bus transitions.
- Memory o‘zgarishlari.
- Tegishli device o‘zgarishlari.

O‘zgarmagan device state yoki butun RAM tarkibini takroran yuborma.

Quyidagi operatsiyalardan keyin snapshot'ni darhol yubor:

- Manual stepping.
- Breakpoint hit.
- Pause.
- Reset.
- Program loading.
- Explicit state synchronization request.

### Memory synchronization

Renderer ichida local RAM mirror saqla.

To‘liq RAM buffer'ni faqat initialization, state restore yoki explicit memory resynchronization vaqtida yubor.

Oddiy execution davomida faqat o‘zgargan address'lar yoki dirty memory range'larni yubor.

Katta memory update'lar uchun TypedArray ishlat.

Foydali bo‘lgan holatlarda transferable buffer'lardan foydalan, lekin emulatorning asosiy RAM buffer'iga egalik huquqini renderer'ga transfer qilma.

### Message queue management

Renderer queue ichida haddan tashqari ko‘p snapshot message'lar yig‘ilishining oldini ol.

Eskirgan snapshot'larni aniqlash uchun sequence number ishlat.

Register va counter kabi almashtirilishi mumkin bo‘lgan state'larni birlashtir.

Memory delta yoki bus history'ni xavfsiz birlashtirmasdan yoki explicit resynchronization qilmasdan tashlab yuborma.

Zarur bo‘lgan holatlarda bounded buffering va backpressure mexanizmlarini implement qil.

### SharedArrayBuffer

Oddiy message passing yetarli emasligi profiling orqali isbotlanmaguncha SharedArrayBuffer yoki Atomics qo‘shma.

Worker'ning boshlang‘ich implementation'i sodda va maintainable bo‘lib qolishi kerak.

## 4. Bus Visualization

Mavjud implementation'da Worker Mode taxminan 100 Hz chastotada ishlaganda data bus pinlari doim Hi-Z holatida ko‘rinishi haqida muammo aniqlangan.

Pastroq chastotalarda va Main Thread Mode'da signallar to‘g‘ri ko‘rinadi.

CPU yoki bus behavior'ini o‘zgartirishdan oldin muammoning haqiqiy sababini aniqlash kerak.

Quyidagilarni tekshir:

- Snapshot capture timing.
- T-state execution boundaries.
- Execution batching.
- Message serialization.
- State mapping.
- Snapshot throttling.
- Svelte rendering behavior.

Signallarni UI'da ko‘rinadigan qilish uchungina emulation qilinayotgan bus'ning elektr behavior'ini o‘zgartirma.

### Bus state representation

Quyidagi ma'lumotlarni alohida representation sifatida saqla:

- Joriy elektr bus state.
- Oxirgi faol uzatilgan data value.
- Oxirgi faol address.
- So‘nggi bus transitions.
- Oldingi UI update'dan keyingi bus activity.

Hi-Z haqiqiy va aniq elektr state bo‘lib qolishi kerak.

Haqiqiy Hi-Z state'ni oldingi data value bilan almashtirma.

### Bus transition tracking

Bus transition'larni emulation timing'ining tegishli chegaralarida capture qil.

So‘nggi transition'larni bounded ring buffer ichida saqla.

Har bir transition tegishli bus activity'ni qayta tiklash uchun yetarli ma'lumotni o‘z ichiga olishi kerak:

- T-state index.
- Address bus.
- Data bus.
- Control signal state'lari.
- Data bus drive state.

Imkon qadar ixcham representation'lardan foydalan.

Uzluksiz execution davomida cheklanmagan memory allocation'lardan qoch.

Main Thread Mode va Worker Mode bir xil bus visualization semantics'ni qo‘llab-quvvatlashi kerak.

Yuqori CPU frequency'da UI har bir T-state'ni alohida render qilingan frame sifatida ko‘rsata olmaydi.

CPU frequency darajasida render qilishga urinish o‘rniga so‘nggi signal history'ni saqla.

## 5. Execution Mode Switching

Emulator configuration'iga execution mode setting qo‘sh.

Mavjud mode'lar:

- Main Thread
- Web Worker

Tanlangan mode application qayta ishga tushirilgandan keyin ham saqlanishi kerak.

Mode almashtirilganda:

1. Joriy execution controller'ni pause qil.
2. Uning scheduler'ini to‘xtat.
3. Emulatorning to‘liq state'ini capture qil.
4. Oldingi execution environment'ni dispose qil.
5. Tanlangan execution controller'ni initialize qil.
6. Emulator state'ini restore qil.
7. UI'ni synchronize qil.

Barcha tegishli state'larni saqla:

- CPU registers.
- Alternate registers.
- Flags.
- RAM.
- Program counter.
- Stack pointer.
- Interrupt state.
- HALT state.
- Internal CPU execution state.
- Bus state.
- Device state.
- Breakpoints.
- Execution counters.
- Sozlangan frequency.

Execution mode almashtirilishi emulatorni yashirin ravishda reset qilmasligi yoki yuklangan program'larning yo‘qolishiga sabab bo‘lmasligi kerak.

Agar mavjud core o‘zining internal execution state'ini serialize qila olmasa, mode almashtirishni xavfsiz execution boundary'lar bilan chekla yoki foydalanuvchi tasdig‘i bilan explicit reset talab qil.

Bir vaqtning o‘zida faqat bitta execution controller faol bo‘lishini ta'minla.

## 6. Settings UI

Emulator settings ichiga alohida Execution bo‘limini qo‘sh.

Quyidagi setting'larni taqdim et:

- Execution Mode: Main Thread / Web Worker
- CPU Frequency
- UI Refresh Rate
- Bus History Enabled
- Bus History Capacity

Advanced optimization parameter'larini oddiy foydalanuvchilardan yashir, agar ular debugging uchun foydali bo‘lmasa.

Emulator status bar'ida faol execution mode'ni ko‘rsat.

Ixtiyoriy ravishda quyidagilarni ham ko‘rsat:

- Target CPU frequency.
- Actual CPU frequency.
- UI FPS.
- Execution batch duration.
- Worker snapshot rate.

## 7. Performance va correctness testing

Ikkala execution mode'ni bir xil program'lar va bir xil boshlang‘ich emulator state'lari yordamida test qil.

Ikkala mode quyidagi bir xil natijalarni berishini tekshir:

- Register value'lari.
- Flag value'lari.
- RAM tarkibi.
- Instruction count.
- T-state count.
- Bus transitions.
- Interrupt behavior.
- Device output'lari.

Quyidagi chastotalarda execution'ni test qil:

- 1 Hz
- 10 Hz
- 100 Hz
- 500 Hz
- 1000 Hz
- 10 kHz
- Qo‘llab-quvvatlanadigan yuqoriroq chastotalar

100 Hz va 1000 Hz chastotalarda data bus visualization muammosini alohida tekshir.

Quyidagi ko‘rsatkichlarni o‘lcha:

- UI frame rate.
- Actual CPU frequency.
- Execution batch duration.
- Memory allocation.
- Garbage collection pressure.
- Worker message frequency.
- Snapshot payload size.
- Input responsiveness.

Execution mode'dan qat'i nazar, breakpoint va manual stepping deterministic bo‘lib qolishini ta'minla.

## 8. Implementation cheklovlari

- Architecture'ga o‘zgartirish kiritishdan oldin mavjud implementation'ni o‘rgan.
- Mavjud emulator funksiyalarini saqla.
- Imkon qadar mavjud abstraction'lardan qayta foydalan.
- Keraksiz dependency'lar qo‘shma.
- Emulator core'ni takrorlama.
- Execution architecture'ni ortiqcha murakkablashtirma.
- UI rendering'ga moslashtirish uchun Z80 instruction behavior'ini o‘zgartirma.
- Correctness, responsiveness va maintainability'ni ustuvor qil.
- Advanced optimization qo‘shishdan oldin profiling o'tkaz.
- Main Thread Mode'ni imkon qadar sodda saqla.

Yakuniy implementation interactive debugging uchun yengil Main Thread Mode va yuqori chastotali execution uchun optimallashtirilgan Worker Mode'ni taqdim etishi kerak.

Bunda ikkala mode ham yagona emulator core implementation'idan foydalanishi shart.
