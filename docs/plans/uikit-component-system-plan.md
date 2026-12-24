# Plan: uikit Component System

**Feature**: [uikit-component-system](../features/uikit-component-system.md)
**Status**: Game-box half not started. The settings-menu half was removed 2026-12-23 when the VR menu
became the DOM menu drawn into VR; its code (last at commit `7cd1a126`) is reference for the shape below.

Written once the extracted pieces grew past "a handful of small shared functions" into a real token
system, which is the trigger the feature doc set for needing a plan at all.

## The problem this solves

The DOM menus separated concerns for free: layout and copy in an HTML template, appearance in CSS,
behavior in TypeScript. The first uikit panels collapsed all three into one imperative class per
panel, plus style constants scattered across whichever file happened to build a given node. Direct
review feedback (2026-09-09) on PR #168:

> I would prefer these more driven by templates or something. Figuring out how to edit these menus
> through these files is not at all intuitive.

and:

> The old DOM based menus benefited from the fact that their nature separated form (HTML/template)
> from style (CSS) from function. These do not, so we have to try to build them in a way that can.

Concretely, before this pass: two different ways to define a VR panel (schema-driven vs.
hand-built); panel identity declared in three places, already drifted, one of them dead; style
values spread across four files with no single place to look.

## The shape

Three homes, one concern each. Editing a menu means opening exactly one of them.

| Concern | Lives in | Analogue |
|---|---|---|
| **Form / content** — identity, copy, controls | `client/src/ui/settings/schemas/<Name>Schema.ts` | the HTML template |
| **Style** — type scale, spacing, color | `client/src/styles/vr-menu.css` | the CSS file (literally) |
| **Function** — composition, wiring, lifecycle | `SettingsSchemaUIKitRenderer.ts`, `VRSettingsMenuShell.ts` | the TS file |

### Form: a schema *is* the panel

There is no per-panel class on the VR side. `SettingsPanelSchema` carries identity (`id`, `title`,
`icon`, optional `group`), whether the panel offers a reset, and its sections; a section carries
ordered `content` — controls and `note` copy interleaved. Both surfaces render the same schema, so
the DOM and VR versions of a panel cannot drift.

Adding a tab = writing a schema file and listing it in `VRMenuTabRegistry`. Nothing else.

### Style: plain CSS, digested into uikit's own StyleSheet

Appearance is written as an actual `.css` file (`client/src/styles/vr-menu.css`) and digested at
load into uikit's registry by a small strict parser (`scene/uikit/UikitCssParser.ts`). It is
imported as raw text (`?raw`), never injected into the page - uikit isn't a DOM, so the stylesheet
means nothing to the browser. `scene/uikit/VRMenuStyleSheet.ts` is just the seam: load, register,
and export `MENU_CLASS`.

The parser accepts a deliberate subset, and anything outside it **throws** rather than being
silently dropped, since a lost declaration is an invisible styling bug:

- single class selectors, optionally comma-grouped (`.a, .b { ... }`); no combinators, pseudo-classes,
  ids, nesting or at-rules
- `:root { --name: value }` constants read back with `var(--name)`; names the file doesn't declare
  fall through to `tokens.css`'s `--color-*` palette (via `resolveColorTokenVar` in `ColorTokens.ts`),
  so the stylesheet references the same color tokens the DOM UI does, by their real names
- kebab-case properties mapped to uikit's camelCase ones (including uikit-only `depth-test` and
  `render-order`); `12px` and `12` both mean the number 12 (uikit-px are unitless, scaled by
  `pixelSize`); `border-radius` expands to uikit's four corner properties

Two guards keep the CSS and the TypeScript that names its classes honest: a test asserts every
class in `MENU_CLASS` has a rule and vice versa, and the module throws at load if the CSS arrives
empty. The second exists because **Vitest blanks every `.css` file to an empty string by default,
`?raw` included**; `test/vitest.base.ts` opts this one file back in, and every vitest config merges
that base. A new config that doesn't merge it would otherwise leave the menu silently unstyled under
test - which is what the throw at load is there to catch.

The uikit machinery this rides on:

- **`StyleSheet`** — a mutable `Record<string, InProperties>` of named styles. Components take class
  names as their **second constructor argument** (`new Container(props, [MENU_CLASS.panelRoot])`),
  and expose `classList.add/remove/replace/toggle`.
- **Inherited properties** — `pixelSize`, `color`, `fontSize`, `depthTest`, `renderOrder` and others
  cascade to descendants automatically (`dist/properties/inheritance.js`). Non-inheriting properties
  (`gap`, `padding`, `backgroundColor`, …) can still be cascaded with the `'*'` star key.
- **Layer precedence** — a node's own `base` layer outranks anything inherited. This is why a child
  that sets its own `pixelSize` silently opts out of a root-driven rescale, and why only roots set
  it now.

`MENU_CLASS` exports the names rather than using bare strings, so a typo is a compile error and
importing a name is what guarantees the registration module has run. Classes may be combined
(`[MENU_CLASS.standalonePanelRoot, MENU_CLASS.categoryPanel]`); `classList.replace` swaps state
classes, as the tab buttons do for active/inactive.

### Function

`buildSettingsPanel(schema, appSettings)` turns any schema into geometry and returns a `reset()`.
The shell owns tab switching and the one genuinely dynamic style value (`pixelSize`, which tracks
the user's font-scale setting and therefore can't live in a static stylesheet — see
`VRMenuPixelSize.ts`).

## What this unlocked

- **UI Font Scale applies live.** Previously believed impossible ("setProperties on pixelSize didn't
  visibly relayout"); that was a misdiagnosis. uikit properties are reactive signals throughout — the
  blocker was per-panel `pixelSize` overriding the inherited value. Verified in-browser at 0.8x,
  1.0x and 1.6x on an already-open menu.
- **Per-control descriptions render in VR.** The schema always carried them; the uikit renderer
  simply never read them.

## Remaining

1. **Game-box panels** (`GameBoxFoldDimensions.ts`, `GameBoxPanelStyle.ts`, `GameBoxPanelParts.ts`,
   and the three `GameBox*Panel` classes) still build imperatively with their own constants. They
   are the feature doc's other half and its acceptance criteria are not met until they adopt this
   stylesheet. Deliberately not touched in the same pass (direct request: settings menu now, game
   box later) to keep the diff reviewable.
2. **`setTheme()` from `@pmndrs/uikit-default`.** Its `Button`/`Slider` variants read a theme of
   signals, so pointing that theme at `COLOR_TOKENS` would make the pre-styled controls match the
   app palette live. Skipped here because it is global — it would restyle the game box's controls
   too, which belongs with item 1. The confirmation dialog (`VRMenuConfirmDialog`, built on
   uikit-default's `AlertDialog`) is now a visible case of this: its buttons and surface come from
   that theme, so they only approximately match the app palette until `setTheme()` is pointed at it.
3. **Control kinds beyond `range`, `toggle`, `action` and `select`.** `toggle` and `action` landed
   with the Application panel (a switch bound to a boolean setting; a button that raises
   `SettingsActionRequested`, with optional confirmation and a flatscreen-only flag). `select`
   landed with the Graphics panel: a row of options bound to a string setting, with the current one
   highlighted. Each kind is a schema variant plus a uikit renderer case; the DOM renderer
   deliberately rejects the new kinds, since the DOM panels that would use them are deleted at the
   menu flip rather than rewritten onto the schema. Still unrepresented: text input, and the
   Camera/Controls/Cache/Debug panels that need it or other new kinds.

   uikit traps found along the way, both of which bit the toggle and select rows:
   - **`ClassList` does not dedupe.** `add()` appends a class it already holds and `remove()` drops
     one copy, so a naive swap leaves stale classes after a few state changes and the wrong colour
     wins. Guard adds with `contains()` and loop removes.
   - **A component's own hover colour outranks class layers.** uikit-default's `Button` sets a
     hover `backgroundColor` that stays applied to the clicked button and hides a class-driven
     highlight. State shown by classes needs a plain `Container` (as the select options are), until
     pseudo-class mapping (item 5) exists.
4. **Rows don't observe external setting changes.** A row's displayed value resyncs on `reset()` and
   on its own drag, not when something else writes the same setting. Fine today; revisit if two
   surfaces are ever open at once.
5. **Pseudo-class state in the stylesheet.** Selectors are single classes only, so hover/active/focus
   styling can't be written as `.x:hover { ... }` yet; uikit does support state variants natively
   (`hover: { ... }` conditionals, with `'*'` cascading), so mapping `:hover` and friends onto those
   is the natural extension once a panel needs one. Until then the parser rejects it loudly.
6. **DOM tab groups still declared separately.** `schema.group` records which group a panel belongs
   to, but `PauseMenuManager.registerDefaultPanels()` still calls `registerTabGroup` by hand. Wiring
   the DOM side to read groups off schemas would finish removing the duplication.
