# Z80 hardware modal

[O‘zbekcha](../uz/hardware.md) · [English](../en/hardware.md) · [Docs](../README.md)

The existing Hardware modal now speaks the exact Simple v2 protocol implemented
by `firmware/code/code.ino`. Firmware is not flashed by the app. The physical
programmer must already run this sketch.

## Use

1. Open Z80 Hardware → Select port, choose the programmer's UART and press Connect.
   The chooser updates while devices are plugged/unplugged. Cancel closes only
   the chooser; closing the modal retains an established UART connection.
2. The app opens **115200 8N1**, waits 1.5 seconds for the bootloader, then checks
   the framed `SIMPLE2` handshake. Other baud rates/legacy raw protocols are not
   offered. The board must also run at 115200 baud. The current repository sketch declares the matching 115200 baud.
3. Build the current source and press Upload Program. Every 16-byte block is
   verified by firmware and its readback is compared by the host. Verification
   cannot be disabled. Source changes require another successful build.
4. Reset/start is enabled by default and starts at **$0000**, not the emulator's
   current PC or an arbitrary assembler entry point. Nonzero origins require
   Reset CPU to be unchecked. Reset/start always releases the bus. With both
   reset and release unchecked the verified image stays held; explicit Resume
   CPU / Reset/start buttons are available when authorized.
5. **Read RAM after upload** is optional and off by default. When checked, the
   same UART connection reads only the emitted segments using framed `D`
   requests. Read Memory reuses the debugger MemoryView: 256-byte HEX/ASCII pages,
   simple pagination and cell Data Inspector popovers, with a segment selector.
   Hardware hides the address Go to controls and memory map. Matching source
   locations provide Go to source, which closes the modal and focuses the editor.
   Unread addresses show an em dash and cannot be selected; no zero-filled RAM mirror is created.
   With the checkbox off, upload ends after verified handover, without extra
   RAM reads. Manual Read Memory still accepts any valid range of 1–65536 bytes.
   Copy page copies only the visible page.

Each program segment is written directly at its own address. Gaps are never
read, filled, rewritten or included in upload progress. No full-span image is
created. Existing RAM between segments is left untouched.

The existing firmware supports restarting BEGIN at another address while the
bus is held. The host sends BEGIN + verified WRITE blocks for each segment and
sends FINISH only once, after all segments have succeeded. A later segment failure
therefore does not authorize the earlier partial program to execute. The $0000
segment is written last, keeping the firmware's latest-BEGIN origin check valid
for an explicit reset/start. This needs no firmware update.

## Protocol and failure behavior

Requests/replies use `ZU`, version 2, command, uint16 little-endian sequence,
uint16 payload size and CRC-16/CCITT-FALSE. Requests have an eight-byte random
session token; replies carry status followed by the echoed token. Each reply's
header, bounds, CRC, command, sequence, token and payload size are checked before
use. Only one command can be in flight. Firmware blocks are at most 16 bytes.
The uint32 BEGIN length correctly represents the entire 65536-byte address space.

A complete identified verify mismatch permits up to ten **complete-program** attempts
on the retained grant. There are no retries after timeout, CRC/session/sequence
errors, disconnect, bus grant failure, or lost execution acknowledgement.
FINISH must succeed before E (resume) or R (reset/start). Success is not reported
until the selected execution handover is acknowledged. A lost E/R reply reports
execution as unconfirmed and is never retried automatically.

Cancel stops between packets, with at most the current bounded request pending.
Neither cancel, error cleanup, modal close nor disconnect sends E/R. The firmware
keeps an incomplete upload held. Read Memory never authorizes a pre-existing
held/failed upload to run; Release after reading applies only when that read
started from a known released CPU. A successful upload followed by a failed RAM
snapshot is reported explicitly as two separate outcomes.

Session/transport failures close the unusable connection. Reconnect establishes
a fresh token; an unfinished upload must begin again. A held CPU reported by a
new handshake is not assumed to contain a trusted complete image. Runtime USB
unplug events invalidate the controller's connection/authorization state.

## Architecture

- `main/serial-chooser.ts`: Electron's select-serial-port event, hotplug list and
  validated top-level owner IPC. Serial permission checks are scoped to the app
  renderer. The port is selected explicitly; no first-device auto-selection.
- `shared/hardware.ts`, preload `window.serialChooser`: narrow typed chooser API.
- `hardware/serial.ts`: Web Serial stream transport in the sandboxed renderer.
- `hardware/protocol.ts`: framing, CRC, session/sequence identity and 5 s I/O limit.
- `hardware/programmer.ts`: SRAM segment transactions, verification and bus
  hold/release semantics, independent of UI/transport.
- `hardware/controller.ts`: one UART owner retained across modal openings.
- `HardwareModal.svelte`: connection, program/options, progress, cancel and paged
  RAM view. Hardware reads do not modify emulator RAM or CPU.

No new native dependency, raw device-path IPC, SharedArrayBuffer or Node
integration in the renderer is required. The chooser follows Electron's
[Web Serial API documentation](https://www.electronjs.org/docs/latest/tutorial/devices#web-serial-api).

## Verification and actual hardware limits

`pnpm --filter @z80/desktop test:hardware` compiles the repository's exact Arduino
sketch using its native GPIO/SRAM model and drives it through stdin/stdout pipes.
It tests the complete 64 KiB range, sparse origins, byte verification/retries,
CRC/session/sequence rejection, timeouts, partial serial reads, cancel/reconnect,
bus grant loss, unconfirmed handover, and the renderer Web Serial stream adapter.
It does not use a physical serial port or prove board-level timing/wiring.

The required BUSACK/clock, tri-state gating and persistent hold/reset interlocks
are documented in the [firmware guide](../../firmware/code/README.md). In particular, USB-UART DTR/RTS
must not reset the programmer during ordinary operations. Closing a UART handle
cannot guarantee CPU hold across MCU reset/power loss without those external
interlocks. Reset/start assumes the firmware's continuously running Z80 clock
of at least 1 kHz. No bootloader/fuse/firmware flashing or physical upload was
performed during implementation.

The sketch preserves RAM at startup and enables serial without acquiring the
CPU bus. No automatic RAM clear is performed.
