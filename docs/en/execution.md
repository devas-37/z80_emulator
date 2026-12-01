# Execution controllers

[O‘zbekcha](../uz/execution.md) · [English](../en/execution.md) · [Docs](../README.md)

Settings → Execution selects **Main Thread** or **Web Worker**, CPU frequency
(1–1,000,000 target T/s), UI refresh limit, and bounded bus history
(128–8192 edges). Settings persist in localStorage. The status bar reports the
active environment, target frequency and measured T/s. A target is not a guarantee
of achieved speed; the scheduler yields to input instead of running unlimited
catch-up work.

Run frequency always means complete T-states per second. The toolbar offers CLK and T-State for manual stepping. Frequencies display
as Hz/kHz in CLK mode and T/s/kT/s in T-State mode. At 1 T/s, rising and falling edges are 500 ms
apart. Clock Step advances one edge; T-State Step advances two edges. Pause keeps
the phase, and reset/load return the clock to low.

## Ownership and delivery

`ExecutionEngine` is the single CPU/bus implementation. `EmulationRuntime` owns
scheduling in either environment. `EmulationClient` routes controller methods to
a synchronous runtime call or a typed worker request. Main Thread execution has
no message serialization, RAM mirror or request queue. UI presentation uses a
read-only TypeScript interface; register/flag and bus objects are frozen. CPU,
RAM, bus and scheduler objects never enter Svelte reactive proxies.

RAM and the CPU instance remain stable during load/reset. The engine tracks
changed 256-byte pages and per-page revisions. Main Thread UI reads the stable
RAM directly. Worker UI owns one stable mirror; normal deliveries contain dirty
pages, never the authoritative RAM buffer. Initialization, restore and explicit
snapshot/resynchronization can send a full memory copy. Program loading is
transactional and marks only pages whose contents changed. Reset retains RAM.

Automatic deliveries are limited to the selected refresh rate;
actual rates depend on timer granularity and workload. Presentation is coalesced
through requestAnimationFrame. Manual steps, pause, reset, load, breakpoint hits
and synchronization requests bypass automatic throttling. Performance text
updates at about 5 Hz. Unchanged CPU and bus references are reused independently.
Memory formatting covers the current viewport; cached occupancy blocks
are rescanned only when their page revisions change.

The worker permits one unacknowledged automatic delivery. It retains dirty pages
and activity while waiting. Controls can always produce an immediate response.
Sequence numbers reject stale responses. The renderer applies every memory delta
before coalescing presentation, combines activity summaries, and acknowledges
consumption. The latest ring window includes an explicit count of older edges
outside the configured capacity. No SharedArrayBuffer/Atomics are used.

## Why DATA sometimes reads Hi-Z

The previous 30 Hz, current-state-only sampling can repeatedly land in released
bus phases. For example, a 100 T/s NOP fetch/refresh loop lasts 40 ms; publishing
after each 40 ms interval repeatedly captures the end of refresh. Serialization
does not convert a driven value into Hi-Z; the driven phases occurred between
publications and were not represented. Raising refresh frequency alone does not
solve aliasing at arbitrary CPU frequencies.

The current electrical state still controls the DATA pins. Separate fields show
the last actively driven data/address, activity since the previous UI update,
and recent half-cycle transitions. The preallocated ring records half-cycle
index, address, data, control bitset and drive state at each edge. It allocates no
transition object per edge. History display formats only the latest 32 rows and
is dormant while collapsed. Hi-Z is never replaced with a held data value. The
existing normal-instruction bus waveform and CPU instruction behavior are
unchanged.

## Switching and safety boundary

A switch pauses the old scheduler, captures state, disposes the old environment,
initializes the selected environment, restores state and synchronizes the UI.
It remains paused. Registers (including alternate registers and interrupt flags),
RAM, HALT, pending interrupt, bus/history, counters, breakpoints, stepping mode
and frequency configuration are preserved. Failed initialization rolls back to
the previous controller using the captured state.

JavaScript generator continuations cannot be serialized. Switching is therefore
allowed only at an instruction boundary with CLK low. A partial instruction
produces an actionable error and remains paused, intact. Close settings, use CLK or T-State
stepping to complete the current instruction, then switch again.
There is no implicit execution or reset to force a switch.

Device instances run alongside the CPU through the shared registry in either backend.
Full state participates in checkpoints; UI changes use device deltas. See
[device architecture](device-architecture.md). I/O callbacks execute at their
sampling edges; the LCD uses its nominal 1 MHz virtual hardware clock.

Controller APIs include `setBreakpoints(addresses)` and `interrupt(nonMaskable,
data)`; breakpoint editor UI is outside this change. Interrupt requests are
accepted at CPU instruction boundaries. Existing WAIT/external pin limitations
remain; this is not a new complete pin-accurate hardware model.

## Validation and profiling

- `pnpm --filter @z80/desktop test:emulation`: engine cycle/flag/memory/I/O tests,
  two-mode parity at 1/10/100/500/1000/10k/100k/1M target T/s, explicit 100/1000
  bus activity checks, real worker_threads switching, boundary refusal, rollback,
  deterministic breakpoints and pending NMI across restore.
- `pnpm --filter @z80/cpu test`: transactional loading and reset defaults.
- `pnpm --filter @z80/desktop test:files`: settings validation/persistence and files.
- `pnpm check` and `NODE_OPTIONS=--experimental-strip-types pnpm build`.
  Node 22.13 requires the flag to import the existing Svelte TypeScript config.
- `pnpm --filter @z80/desktop test:profile`: reproducible real-time Node benchmark.

[execution-profile.json](../execution-profile.json) records actual T/s, delivery rate, observed batch time,
serialized payload size, retained heap growth, GC observations and host event
loop delay. It uses real worker_threads and V8 payload serialization. Those
values are runtime measurements, not Chromium wire sizes or UI FPS. Heap growth
is not total allocation volume. Browser UI FPS, paint cost and graphical input
responsiveness still require profiling in an environment with Electron UI access.
The current execution environment denied Electron UI access and dev-server
socket binding, so no graphical verification is claimed.
