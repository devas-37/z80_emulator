# Folder projects and modular ASM

[O‘zbekcha](../uz/PROJECTS.md) · [English](../en/PROJECTS.md) · [Docs](../README.md)

Use **File → Open Folder** or **Cmd/Ctrl+Shift+O** to open a project folder.
Its files appear in the sidebar. The status bar sidebar button or **Cmd/Ctrl+B** toggles it;
folder expansion and sidebar visibility use the shared persisted UI API.

- **File → New Project** or **Cmd/Ctrl+Shift+N** chooses a folder, creates a minimal
  `main.asm` and opens it. Existing `main.asm` content is preserved and opened.
- Open Folder opens root `main.asm` when present. It never creates an entry or picks
  another ASM file automatically. If missing, create `main.asm` yourself using New File.
  Save/Discard/Cancel protects the current editor before replacement.
- The project entry is always root `main.asm`, independently from the module currently
  being edited. The selected folder is restored on next launch.
- Click `.asm`, `.inc`, `.z80`, `.s`, `.txt`, `.md`, or `.json` files to open them.
  Assets are listed but cannot be edited as source. Directory rows expand/collapse.
- There is currently one editor buffer. Switching files prompts about unsaved edits;
  it does not keep multiple unsaved tabs. The existing editor draft backup remains active.
- Refresh reloads the tree after external edits. Saving from the app also refreshes it.
  There is no filesystem watcher yet.
- Right-click the project or a tree row for New File/Folder, Open, Rename, Move to
  Trash, Copy Relative Path, Reveal, Refresh and Close Project. Root cannot be renamed
  or trashed. File → New File creates a file in the project root; without a project it
  opens an Untitled buffer. File → Save As saves under another path.

## Build

**Cmd/Ctrl+Shift+B** builds. When the active editor file belongs to the project, Build
assembles root `main.asm`. Building is disabled while that entry is missing.
The project is copied into a temporary workspace and the current editor text overlays
its file there. Unsaved entry/module edits therefore participate in the build without
writing them to the original source file. Other modules come from disk; save edits
before switching to another module. A saved file opened outside the project retains
the standalone build flow. Without a project, Untitled/example buffers build standalone.

Assembler outputs (`bin`, `hex`, `lst`, `sym`) go outside the project snapshot and
are cleaned up. Relative quoted INCLUDE and INCBIN paths are supported. SjASMPlus
handles module-relative paths natively; z80asm staged quoted paths are normalized to
module-relative targets (falling back to root paths), preserving line numbers. Dynamic
include expressions/macros retain native assembler behavior; there is no custom full
preprocessor or linker.

Build diagnostics keep included filenames/lines; the current module can show its own
lint ranges. Other-file errors remain in the lint list with their filename. Source
mappings retain included files. Automatic editor execution follow and memory source
inspection currently work for the entry editor only; cross-module debug navigation is
not implemented. Upload still uses the compiled entry segments when building from an
include editor. Source changes invalidate the previous editor/build association.

For initial testing, Open Folder at `sample-projects/modular`, Build and Run. RAM `$4000`
becomes `$2A`. Open `lib/answer.inc`, change 42 to 99, Build without saving and Run:
RAM becomes `$63`; the disk file remains unchanged. Both SjASMPlus and z80asm are tested.

## Scope and limits

Project file access is scoped to the main-process-selected canonical folder; renderer
requests use relative paths. Traversal and symlink escapes are rejected. Tree/staging
skip symlinks, `.git`, `node_modules`, `.DS_Store`, `out`, `dist`, `dist-demo`, `release`.
Limits: 5000 entries, 32 levels, 16 MiB per staged file and 64 MiB staged total.
Choose a narrower source folder if a project exceeds these limits. Included dependencies
should be under the selected root. This staging is not an OS sandbox for assembler
scripts/directives; the native assembler retains its existing host permissions.

Implementation: `main/project-files.ts`, scoped `files:*` IPC, project-aware assembler
staging, `ProjectSidebar.svelte`, App orchestration. Tests: `test/projects.test.mjs`
inside `pnpm --filter @z80/desktop test:files`.
