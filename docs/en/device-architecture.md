# Generic device architecture and validation

[O‘zbekcha](../uz/device-architecture.md) · [English](../en/device-architecture.md) · [Docs](../README.md)

The CPU owns one `DeviceRegistry` in either execution backend. `Peripheral` defines identity,
type, configuration, revision, port handlers, timing, reset, UI snapshot, full capture/restore,
optional input and disposal. Device-specific logic stays in `lcd2004/peripheral.ts`.
`catalog.ts` is the factory registration point shared by both backends. Register a new
factory there and its view in `renderer/src/devices/views.ts`; the core protocol needs no edits.
Instances use unique IDs and configurable port ranges; collisions fail explicitly.

`ExecutionSnapshot.devices` contains generic entries; `EngineCheckpoint.devices` contains
complete device states, configurations and revisions. LCD save states retain pending nibbles,
E/read latches, busy deadlines and virtual time. UI views expose DDRAM/CGRAM, cursor,
shift, configuration and connector state, excluding continuously changing virtual time.

The registry caches immutable snapshots by revision. Unchanged collectors never call the
device snapshot builder. Full synchronization reuses cached views. Main mode passes these
views directly with no device mirror, cloning or serialization. UI snapshots must not alias
writable authoritative memory; binary views require an owned copy or a future dedicated channel.

Worker deliveries contain changed entries plus explicit removals/full markers. The renderer
applies each delta after sequence validation and before animation-frame coalescing. This
preserves changes omitted by later deltas. Unchanged entry/data references remain stable.
Svelte device props depend on each entry's data rather than CPU state; components keep
local presentation state across tabs. There is still a small generic tab-list reconciliation
per core publication, rather than separate subscription objects per component.

Generic `device-register`, `device-remove`, `device-input` controller operations route
mutations to the authoritative backend. Input events are commands, not replaceable UI
snapshots. Backend switching captures, disposes and recreates all instances using factories;
failed initialization restores the previous backend. Existing switching behavior stays paused.
Large framebuffer/audio channels are intentionally not implemented: they must use dedicated,
bounded streams/dirty regions, not periodic full buffers. The interfaces do not assume that
save states and UI payloads are identical.

## Files

- `packages/devices/src/registry.ts`: lifecycle, routing, revision cache, collector, mirror.
- `packages/devices/src/catalog.ts`, `lcd2004/peripheral.ts`: shared factory catalog and LCD adapter.
- `lcd2004/lcd2004.ts`, `parallel.ts`: observable revisions, expanded UI metadata, full state.
- `apps/desktop/src/shared/emulation.ts`: generic device snapshots, save states, commands.
- `renderer/src/emulation/{engine,runtime,client}.ts`: registry ownership, collection, transport.
- `renderer/src/devices/{views.ts,DevicesPanel.svelte,LcdDevice.svelte}` and App/Layout: generic UI.
- `packages/devices/test/registry.test.mjs`, desktop LCD/execution-mode tests: regression coverage.

## Benchmarks

Single runs of existing `test/performance/execution-profile.mjs`, ~1.05 seconds per row,
Node runtime plus real worker_threads. Same I/O-writing workload, history enabled. Raw data:
[devices-before.json](../benchmarks/devices-before.json) and [devices-after.json](../benchmarks/devices-after.json).
These are observational comparisons, not statistically significant performance guarantees.

| Backend | Target T/s | Actual before → after | Deliveries/s before → after | Mean transport bytes before → after | Retained heap KiB before → after |
| ------- | ---------: | --------------------: | --------------------------: | ----------------------------------: | -------------------------------: |
| main    |       1000 |             999 → 997 |                 55.2 → 53.3 |                               0 → 0 |                        -239 → 35 |
| main    |      10000 |           9988 → 9998 |                 52.4 → 50.5 |                               0 → 0 |                      -296 → -490 |
| main    |     100000 |         99874 → 99651 |                 52.4 → 51.4 |                               0 → 0 |                      -316 → 1109 |
| main    |    1000000 |       998790 → 997208 |                 51.4 → 53.1 |                               0 → 0 |                      3580 → 1006 |
| worker  |       1000 |             997 → 998 |                 53.3 → 51.4 |                       22455 → 22706 |                       987 → 1347 |
| worker  |      10000 |           9986 → 9996 |                 50.4 → 49.5 |                       24777 → 27427 |                         66 → 503 |
| worker  |     100000 |         99664 → 99973 |                 50.4 → 51.4 |                       24896 → 27507 |                      -217 → 1662 |
| worker  |    1000000 |       998585 → 996648 |                 55.2 → 53.3 |                       24902 → 27514 |                      -161 → 1921 |

At 1MHz, throughput changed by less than 0.2% in both modes in this run. Changed LCD
payloads increased: expanded DDRAM/CGRAM metadata and immutable array serialization cost
more than the previous display-only view. This benchmark writes to LCD GPIO constantly;
it does not measure the idle-device bandwidth savings. A regression test verifies zero new
LCD snapshots during 10,000 unchanged half cycles, and one snapshot after a change.

A separate collector microbenchmark measured ~0.083 µs per unchanged collection
(100,000 iterations) and ~16.65 µs per changed LCD collection (10,000 iterations),
including view generation/freezing for changed collections. No historical collector-cost
measurement exists; these numbers are not an apples-to-apples before/after comparison.

UI FPS and exact allocation volume were **not measured**: the available harness runs Node,
not browser rendering. Deliveries/s are not FPS; retained heap deltas are not allocated
bytes and may be negative due to GC. Raw results also include GC count/time and host
loop delay. Browser profiling remains necessary to verify actual component render counts,
Canvas FPS and framebuffer/audio workloads. No claim of measured UI rendering isolation
or exact allocation improvement is made.

## Validation and limitations

Type/Svelte check and production build pass (existing CSS warnings remain). Device unit
suite covers cache reuse, immutable views, partial/stale/full updates, removal, port
conflicts, multiple instances and complete restoration. Desktop emulation suite covers
LCD ASM output, both assemblers, timing, worker execution, checkpoint restoration and
multiple devices switching main → worker → main. Existing CPU/stepping tests pass.

Factory catalogs are compiled into each backend; arbitrary executable device code is not
loaded through Worker messages. Snapshot payloads use `unknown` at the generic boundary,
with device-specific types inside each adapter/view. Third-party device implementations
must validate their input/configuration/state schemas and never return live writable memory.
The LCD keeps its existing fixed 1MHz virtual hardware clock and low-eight-bit port decode.
No additional configuration decisions are required for the current LCD integration.
