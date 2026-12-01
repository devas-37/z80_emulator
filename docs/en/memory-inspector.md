# Hardware memory interpretation

[O‘zbekcha](../uz/memory-inspector.md) · [English](../en/memory-inspector.md) · [Docs](../README.md)

Read Memory and the debugger share the same MemoryView, instruction inspector
and source index. Both show instruction interpretation alongside raw values.
The source index is built once in App from the last successful program/source.

Clicking a known cell shows its HEX, unsigned/signed byte, little-endian word,
ASCII and binary values, plus a possible Z80 instruction starting at that address.
The decoder reads only snapshot bytes: it never executes the CPU or calls memory
bus/device callbacks. It supports the base, CB, ED, DD, FD, DDCB and FDCB families,
signed index offsets, relative targets, repeated/ignored index prefixes and common
undocumented encodings. Undefined ED opcodes fall back to raw DB bytes; missing
bytes report an incomplete instruction. Prefix chains are capped at 16 bytes.
No timing/cycle count or inferred execution result is claimed.

A raw byte does not identify itself as code or data. Without matching build
metadata, the panel says **Possible instruction** and decodes from the selected
address. Selecting an operand in this mode can produce a different plausible
instruction; the UI does not guess instruction boundaries from arbitrary RAM.

When the current readback matches the last successful build's listing bytes:

- A recognized instruction source line provides its instruction boundaries.
  Clicking an operand then shows the full instruction, its start address and
  selected-byte offset. All its known bytes are highlighted.
- Recognized DB/DW and related emitting directives show **Data** with the
  directive and matching source line. Existing numeric/ASCII/binary values stay
  visible. Source text is the loaded build's source, not the edited document.
- Unknown/macro/include source forms stay conservative: no confirmed code/data
  classification is invented. Source mappings with changed or missing bytes are
  ignored for classification.

Source indexing is built once per loaded build/source. Selected instructions
are decoded only while the inspector is open. Instruction-source matching is
bounded to a 256-byte region; long data declarations use local 16-byte matching
windows. Data classification therefore describes the matching local build bytes,
not a claim that the whole device image matches the build. No whole-memory
code/data classification pass runs during UI updates. Unread cells remain
unselectable and do not become zero bytes for decoding or UInt16 display.

Implementation:

- `utils/z80-disassembler.ts`: pure bounded decoder.
- `utils/memory-inspection.ts`: source index, matching and selected-byte context.
- `MemoryView.svelte`: optional instruction inspector and byte highlighting.
- `App.svelte`: shared loaded source index; debugger/layout and HardwareModal
  pass it to MemoryView alongside their own memory snapshot.

`test/memory-inspection.test.mjs` checks prefix forms, signed offsets, 16-bit
wraparound, truncation, undefined opcodes, non-mutation, source matching,
stale mappings, continuation rows, data declarations and bounded reads. Its
assembler oracle round-trips 1135 cases through the bundled real SjASMPlus,
including supported undocumented register/bit-operation syntax. See the
[official assembler documentation](https://z00m128.github.io/sjasmplus/).
Run with `pnpm --filter @z80/desktop test:hardware`.

Matching source entries include **Go to source** in both inspectors. It selects
and reveals the corresponding line in the editor; hardware navigation closes the
modal first. The action is disabled while the editor differs from the loaded
build, while the hardware operation is busy, or when the mapped include file is
not open. It does not replace documents or change CPU/RAM state. Hardware memory
uses First/Previous/Page/Next/Last pagination only; debugger navigation and its
memory map remain available.
