# UI state persistence API

[O‘zbekcha](../uz/UI_STATE.md) · [English](../en/UI_STATE.md) · [Docs](../README.md)

All renderer storage access goes through `state/ui-state.ts`.
`state/persisted.svelte.ts` provides a small reactive wrapper for Svelte components.
Namespace: `z80-lab:<key>`. Existing `z80-lab:preferences` values are preserved;
execution/assembler/bus/CPU preferences use this storage boundary.

## Adding component state

```svelte
<script lang="ts">
    import { persisted } from '../state/persisted.svelte'
    import { isBoolean, oneOf, integer } from '../state/ui-state'

    const collapsed = persisted('my-panel.collapsed', false, isBoolean)
    const format = persisted('my-panel.format', 'hex', oneOf('hex', 'decimal'))
    const limit = persisted('my-panel.limit', 8, integer(1, 64))
</script>

<input type="checkbox" bind:checked={collapsed.value} />
<button onclick={() => { format.value = 'decimal' }}>DEC</button>
```

Call `persisted()` during component initialization. Reading `.value` registers a
Svelte dependency. The setter writes only changed values accepted by the validator.
Mounting does not automatically write the fallback, so asynchronous initialization
cannot overwrite an existing saved value.

State uses `$state.raw`: for objects/arrays, assign a new `.value` rather than
mutating nested fields. Use unique keys. Create a wrapper for each key in one
owner component and pass it to children using bindings/props. Wrappers and
separate windows are not automatically synchronized.

## Plain TypeScript or authoritative device settings

```ts
import { readUIState, writeUIState, oneOf } from "./state/ui-state"

const mode = readUIState("keyboard.mode", "matrix", oneOf("matrix", "ps2"))
// After creating EmulationClient and receiving the initial snapshot:
await emulation.deviceInput("keyboard", { type: "mode", mode })
// When the user changes the mode:
writeUIState("keyboard.mode", "ps2")
```

Keyboard mode is not merely presentation state. At startup the app applies the
saved mode through the execution controller before enabling Build/Run.
It never mutates the UI snapshot. The selected mode is persisted; pressed keys
and FIFO contents are not stored through this API.

Validators: `isBoolean`, `isString`, `oneOf(...)`, `integer(min,max)`.
For complex values, provide a `(value: unknown): value is MyType` validator.
Store small JSON-serializable values. Invalid JSON, invalid values, or unavailable
storage fall back safely; quota/write errors do not stop editing or emulation.

## Persisted UI state

| Key                           | State                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `preferences`                 | Execution settings, assembler, step mode/speed, Bus/CPU collapse; legacy schema |
| `registers.tab`               | Registers / Memory                                                              |
| `registers.format`            | HEX / DEC                                                                       |
| `registers.alternate`         | Alternate register visibility                                                   |
| `devices.selected`            | Instance ID in the left Devices panel                                           |
| `devices.collapsed`           | Devices collapse state below the editor                                         |
| `keyboard.collapsed`          | Keyboard collapse state                                                         |
| `keyboard.mode`               | Matrix / PS/2                                                                   |
| `converter.collapsed`         | Converter collapse state                                                        |
| `memory.debugger.sixteenRows` | 8/16 rows                                                                       |
| `memory.debugger.location`    | Last manually selected address                                                  |
| `memory.debugger.browsing`    | Manual browsing or automatic follow                                             |
| `memory.debugger.follow`      | Selected PC/SP/HL/IX/IY, or auto                                                |
| `memory.hardware.*`           | Equivalent separate namespace for hardware memory                               |
| `lcd.<basePort>.blue`         | LCD color choice, scoped by instance port                                       |

Give MemoryView a scope such as `stateKey="memory.hardware"`. The scope must stay
constant during the component's lifetime; remount for another scope.
Automatic PC tracking does not write storage every frame: location is saved
only on user navigation. Register/memory values, RAM, popovers, clipboard feedback,
pressed keys, and pending commands are not UI preferences and are not persisted.

A removed/nonexistent device ID falls back to an available device on startup.
This API does not create runtime device instances; registry configuration and
save states handle that.

Validation: `pnpm --filter @z80/desktop test:files`, `pnpm check`, production build.

## Editor draft/session

Drafts are stored by Electron main in `userData/source-file.json.drafts.json`,
a versioned, atomically replaced recovery file. Each file and Untitled/example
document has its own stable ID, source, saved baseline and timestamp; the active
ID is restored on startup. The legacy `editor.session` localStorage entry is
imported once when no recovery workspace exists.

- Edits are sent through scoped IPC after 250 ms. Switching documents and normal
  window close/Quit await the latest edit and recovery write without a Save prompt.
- File → Recent Drafts reopens cached documents and can delete a draft. Deleting
  unsaved text requires confirmation; source files on disk are not deleted.
- Save, Save As, `:w` and Mod+S explicitly write source files. Cancel/failure keeps
  the draft. A clean document reloads current disk text.
- A dirty file changed externally or missing on activation retains its draft and
  shows a conflict notice. Save requests a path instead of silently overwriting
  the external version. Renderer-cached paths never set the main save target.
- Project rename updates descendant draft paths; Trash retains their text as
  detached Untitled drafts. RAM/build results/source maps are not restored.
- Recovery write failures are visible and block switching/closing. Corrupt recovery
  is kept intact and reported; it is never silently replaced.

Force kill/power failure may lose edits within the debounce/write interval.
Normal close flushes pending edits; this recovery does not write the source file.

## Monitor refresh: Auto / Manual

Settings UI Refresh Rate uses `refresh.mode` (`auto` by default / `manual`) and
`refresh.manual` (last manually selected Hz). The runtime always receives numeric
`ExecutionSettings.refreshRate` (1..1000 Hz, including fractional values).
Monitor changes do not overwrite the manual value.

The main process selects the monitor best matching the window using
`screen.getDisplayMatching(window.getBounds())` and sends `Display.displayFrequency`
through the scoped preload desktop API. It observes debounced move/resize, focus,
and display add/remove/metrics events. A visible window also polls every two seconds
because the OS may not emit frequency events; polling is cleaned up on close.
Invalid/0 Hz falls back to 60 Hz. This is the OS nominal rate, not instantaneous VRR FPS.

Auto updates only the numeric UI publication limit. It does not pause a running CPU
or alter clock frequency, pending instructions, or device timing.
Settings Apply still pauses and waits for pending auto configuration before switching
backends. CPU frequency and monitor Hz are independent.

The footer displays the effective UI limit and Auto/Manual mode. This is not a rendering
FPS guarantee: Chromium rAF/vsync and host workload may limit actual FPS.

Code: main/display.ts, shared/display.ts, preload desktop.getDisplay/onDisplay,
App auto sync, SettingsModal. Tests cover fallback/fractional Hz/persistence and
Run/CPU state preservation during refresh updates in both runtime transports.
Moving between physical monitors and changing OS refresh settings require separate
hardware/UI verification.

## Settings sections and workspace shortcuts

Settings has Execution, Display and Shortcuts tabs. `settings.tab` and
`settings.historyExpanded` use the shared persisted API. Assembler and execution
fields are staged until Apply; closing without Apply discards those edits.
Apply validates settings before pausing. Display Auto updates independently while
Run continues. Shortcuts is a reference list, not a key-remapping editor.

`renderer/src/utils/shortcuts.ts` is the single catalog for workspace handling,
tooltip labels, and Settings reference. Mod = Cmd on macOS, Ctrl on Windows/Linux.
Physical key codes keep letter shortcuts consistent across layouts.

| Action                         | Shortcut                  |
| ------------------------------ | ------------------------- |
| New / Open / Save              | Mod+N / Mod+O / Mod+S     |
| New Project / Open Folder      | Mod+Shift+N / Mod+Shift+O |
| Save As                        | Mod+Shift+S               |
| Toggle sidebar                 | Mod+B                     |
| Build                          | Mod+Shift+B               |
| Run / Pause                    | F5                        |
| Reset                          | Shift+F5                  |
| Step                           | F10                       |
| Tick (T-state) / Clock edge    | Alt+T / Alt+C             |
| Increase / Decrease CPU target | Alt+Up / Alt+Down         |
| Hardware                       | Mod+Shift+U               |
| Examples                       | Mod+Shift+E               |
| Instructions                   | Mod+Shift+L               |
| Settings                       | Mod+Comma                 |

Alt is Option on macOS; function keys may need Fn. Ctrl+Shift+I is reserved for
DevTools. Workspace shortcuts use capture so editor keymaps cannot consume them
first. Dialogs, focused virtual keyboards, menus, and select popovers retain their
own controls. Known file/function-key defaults are suppressed in blocked scopes
to avoid browser Save/Open/reload. Repeated keydown is ignored except for speed adjustments.

Topbar −/+ and shortcuts share `SPEED_STEPS` and `nextSpeed()`. Custom rates move
to the nearest higher/lower preset; range is 1..1,000,000 T/s.
Changes work while running through the existing controller Run request, preserving
CPU state and pending execution; only the scheduler rate changes.
Disabled/busy controls are respected. Manual T-state/CLK selection is separate
from the Run target, which is always T/s.
