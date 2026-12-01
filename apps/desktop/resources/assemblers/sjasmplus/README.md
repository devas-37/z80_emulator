# Bundled SjASMPlus

SjASMPlus 1.24.1, built from the official `v1.24.1` source tag with `make -j4 USE_LUA=0`.
The bundled executable currently targets macOS ARM64. Source and binary checksums are
recorded in `manifest.json`; upstream license is in `LICENSE.md`. Lua support is disabled.

The build copies these resources to `out/resources/assemblers/sjasmplus`.
A packaged application can instead provide `resources/assemblers/sjasmplus/<platform>-<arch>/sjasmplus`
(`sjasmplus.exe` on Windows). Add a verified matching binary before distributing another target.
Development can override the executable with `SJASMPLUS_PATH`.

The assembler uses native SjASMPlus source syntax: indent instructions; labels may start at column one.
Directives at column one are enabled with `--dirbol`. Fake instructions are disabled and warnings
are treated as errors. `fileorg` is suppressed because address placement is read from Intel HEX;
the raw binary is generated but never used to infer ORG addresses.

This native executable is not a sandbox. Assemble trusted local sources; source directives such as
INCLUDE/INCBIN, OUTPUT and SHELLEXEC retain SjASMPlus behavior. The service uses argument arrays,
a private temporary directory, cancellation, output limits, and a timeout; these do not restrict
native directive filesystem access.
