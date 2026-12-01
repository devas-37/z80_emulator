# z80asm 1.8

Native z80asm by Bas Wijnen and Jan Wilmans. Copyright and license text are preserved in COPYING and in the executable's --version output.

Source: https://download.savannah.gnu.org/releases/z80asm/z80asm-1.8.tar.gz
Project: https://www.nongnu.org/z80asm/

The bundled darwin-arm64 binary is from Homebrew z80asm 1.8; provenance and checksums are in manifest.json. Other targets use their own platform binary under this directory. During development, Z80ASM_PATH overrides the bundled executable.

Build uses --list=main.lst --label=main.sym --output=main.bin main.asm. Addressed SRAM segments come from the verified listing, cross-checked byte-for-byte against the binary; raw output alone does not preserve ORG gaps. DS fills, bounds, overlap and total binary coverage are checked before loading.

z80asm uses its native syntax (including `name: equ value`). Unlike SjASMPlus, byte overflow can be a warning with a truncated output byte; diagnostics retain the assembler's severity.
