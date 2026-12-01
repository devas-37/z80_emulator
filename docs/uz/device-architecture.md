# Generic device architecture va validation

[O‘zbekcha](../uz/device-architecture.md) · [English](../en/device-architecture.md) · [Docs](../README.md)

Har ikkala execution backend’da CPU bitta `DeviceRegistry`ga ega.
`Peripheral` identity, type, configuration, revision, port handler, timing, reset,
UI snapshot, full capture/restore, optional input va disposal’ni belgilaydi.
Device-specific logic `lcd2004/peripheral.ts`da qoladi.
`catalog.ts` ikkala backend uchun factory registration nuqtasi. Yangi factory’ni
shu yerga, view’ni `renderer/src/devices/views.ts`ga qo‘shing; core protocol
o‘zgarishi kerak emas. Instance’lar unique ID va configurable port range
ishlatadi; collision explicit xato beradi.

`ExecutionSnapshot.devices` generic entry’larni, `EngineCheckpoint.devices`
to‘liq device state, configuration va revision’larni saqlaydi. LCD save state’da
pending nibble, E/read latch, busy deadline va virtual time saqlanadi. UI view
DDRAM/CGRAM, cursor, shift, configuration va connector state’ni beradi;
uzluksiz o‘zgaruvchi virtual time UI payload’ga kirmaydi.

Registry immutable snapshot’larni revision bo‘yicha cache qiladi. O‘zgarmagan
collector device snapshot builder’ni chaqirmaydi. Full synchronization cached
view’larni qayta ishlatadi. Main mode ularni device mirror, clone yoki
serialization’siz bevosita uzatadi. UI snapshot writable authoritative memory’ga
alias bo‘lmasligi kerak; binary view’ga owned copy yoki kelajakdagi dedicated
channel kerak.

Worker delivery changed entry, explicit removal va full marker’larni olib keladi.
Renderer har delta’ni sequence validation’dan keyin, animation-frame
coalescing’dan oldin qo‘llaydi. Bu keyingi delta’da kelmagan oldingi o‘zgarishni
saqlaydi. O‘zgarmagan entry/data reference stable qoladi. Svelte device prop’lari
CPU state’iga emas, entry data’siga bog‘liq; component tab’lar orasida local
presentation state’ni saqlaydi. Har core publication’da kichik generic tab-list
reconciliation bor; har component uchun alohida subscription object yo‘q.

Generic `device-register`, `device-remove`, `device-input` amallari mutation’ni
authoritative backend’ga yo‘naltiradi. Input event command hisoblanadi, almashtiriladigan
UI snapshot emas. Backend switching barcha instance’larni capture/dispose qilib,
factory orqali qayta yaratadi; initialization xatosida oldingi backend tiklanadi.
Switch’dan keyin paused holat qoladi. Katta framebuffer/audio channel’lari
implementatsiya qilinmagan: ular periodic full buffer o‘rniga dedicated bounded
stream/dirty region ishlatishi kerak. Interface save state va UI payload bir xil
deb hisoblamaydi.

## Fayllar

- `packages/devices/src/registry.ts`: lifecycle, routing, revision cache, collector, mirror.
- `packages/devices/src/catalog.ts`, `lcd2004/peripheral.ts`: shared factory catalog va LCD adapter.
- `lcd2004/lcd2004.ts`, `parallel.ts`: observable revision, UI metadata va full state.
- `apps/desktop/src/shared/emulation.ts`: generic device snapshot, save state va command’lar.
- `renderer/src/emulation/{engine,runtime,client}.ts`: registry ownership, collection, transport.
- `renderer/src/devices/{views.ts,DevicesPanel.svelte,LcdDevice.svelte}`, App/Layout: generic UI.
- `packages/devices/test/registry.test.mjs`, desktop LCD/execution-mode testlari: regression coverage.

## Benchmark’lar

Mavjud `test/performance/execution-profile.mjs`ning bitta run natijalari;
har qator taxminan 1.05 soniya. Node runtime va haqiqiy worker_threads,
bir xil I/O-writing workload, history enabled. Raw data:
[devices-before.json](../benchmarks/devices-before.json),
[devices-after.json](../benchmarks/devices-after.json).
Bular observational comparison, statistik jihatdan tasdiqlangan performance kafolati emas.

| Backend | Target T/s | Actual oldin → keyin | Deliveries/s oldin → keyin | Mean transport bytes oldin → keyin | Retained heap KiB oldin → keyin |
| ------- | ---------: | -------------------: | -------------------------: | ---------------------------------: | ------------------------------: |
| main    |       1000 |            999 → 997 |                55.2 → 53.3 |                              0 → 0 |                       -239 → 35 |
| main    |      10000 |          9988 → 9998 |                52.4 → 50.5 |                              0 → 0 |                     -296 → -490 |
| main    |     100000 |        99874 → 99651 |                52.4 → 51.4 |                              0 → 0 |                     -316 → 1109 |
| main    |    1000000 |      998790 → 997208 |                51.4 → 53.1 |                              0 → 0 |                     3580 → 1006 |
| worker  |       1000 |            997 → 998 |                53.3 → 51.4 |                      22455 → 22706 |                      987 → 1347 |
| worker  |      10000 |          9986 → 9996 |                50.4 → 49.5 |                      24777 → 27427 |                        66 → 503 |
| worker  |     100000 |        99664 → 99973 |                50.4 → 51.4 |                      24896 → 27507 |                     -217 → 1662 |
| worker  |    1000000 |      998585 → 996648 |                55.2 → 53.3 |                      24902 → 27514 |                     -161 → 1921 |

Ushbu run’da 1 MHz throughput ikkala mode’da 0.2% dan kam o‘zgargan.
Changed LCD payload kattalashgan: kengaytirilgan DDRAM/CGRAM metadata va immutable
array serialization oldingi display-only view’dan ko‘proq sarf talab qiladi.
Benchmark LCD GPIO’ga doim yozadi; idle-device bandwidth tejalishini o‘lchamaydi.
Regression test 10 000 o‘zgarmagan half cycle’da yangi LCD snapshot yo‘qligini,
o‘zgarishdan keyin bitta snapshot yaratilishini tekshiradi.

Alohida collector microbenchmark unchanged collection uchun taxminan 0.083 µs
(100 000 iteration), changed LCD collection uchun taxminan 16.65 µs
(10 000 iteration) o‘lchagan. Changed collection’da view generation/freezing ham
kiradi. Oldingi collector-cost o‘lchovi yo‘q; bu before/after taqqoslash emas.

UI FPS va aniq allocation hajmi **o‘lchanmagan**: harness browser rendering emas,
Node’da ishlaydi. Deliveries/s — FPS emas; retained heap delta allocated byte
emas va GC sabab manfiy bo‘lishi mumkin. Raw natijalarda GC count/time va host
loop delay ham bor. Haqiqiy component render count, Canvas FPS va framebuffer/audio
workload’lari uchun browser profiling kerak. UI rendering isolation yoki aniq
allocation yaxshilanishi o‘lchangan deb da’vo qilinmaydi.

## Validation va cheklovlar

Type/Svelte check va production build o‘tadi; mavjud CSS warning’lar qolgan.
Device unit suite cache reuse, immutable view, partial/stale/full update, removal,
port conflict, multiple instance va complete restoration’ni qamraydi.
Desktop emulation suite LCD ASM output, ikkala assembler, timing, worker execution,
checkpoint restoration va main → worker → main multiple-device switching’ni
tekshiradi. Mavjud CPU/stepping testlari o‘tadi.

Factory catalog har backend bilan compile qilinadi; arbitrary executable device
code Worker message orqali yuklanmaydi. Generic boundary’da snapshot payload
`unknown`; adapter/view ichida device-specific type ishlatiladi. Third-party
device input/configuration/state schema’larini validate qilishi va live writable
memory qaytarmasligi kerak. LCD mavjud 1 MHz virtual hardware clock va low-eight-bit
port decode’ni saqlaydi. Joriy LCD integration uchun qo‘shimcha configuration
qarorlari talab qilinmaydi.
