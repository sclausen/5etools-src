# Character Sheet Print View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A toolbar button that prints a filled-in, pen-friendly A4 character sheet through the browser's print dialog.

**Architecture:** `CharacterSheetUi` computes a `ctx` from a state copy without active effects and passes it to a new, stateless `CharacterSheetUiPrint`. That class builds static DOM, appends it to `<body>`, calls `window.print()`, and removes it on `afterprint`. A new SCSS include hides the sheet on screen and everything else in print.

**Tech Stack:** Existing `veT` DOM helpers, SCSS, native browser printing. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-charactersheet-print-design.md`

## Global Constraints

- No new dependencies; no unit tests in the repo (removed on purpose in `55f8f3e`).
- UI and sheet text in English.
- A4 portrait, black on white, also in night mode.
- Never write to the saved character. Never print `state.effectsActive` effects.
- Escape every user-entered string with `.qq()` or set it through `.vee.txt()`.
- Do not commit unless the user asks.

## Review Focus

- Name containing `<b>"&` prints literally, and the document title is restored afterwards (Task 1).
- Active Rage in the sheet: printed damage equals the damage without Rage, and the sheet still shows Rage (Task 1).
- Empty character (no class, species, items): prints without an exception and without `undefined` or `NaN` (Task 1).
- Printing twice, or cancelling and printing again: exactly one sheet in the DOM while printing, none after (Task 1).
- An entity from unloaded homebrew (`ent` missing): name prints with "(not found)" (Tasks 2 and 3).

## Verification harness (scratchpad only, not in the repo)

A Node script drives headless Chrome over CDP against `npm run serve:dev` (port 5050). It imports a fixture through `dbg_characterSheetPage._manager.pImport`, replaces `window.print` with a stub, clicks the print button, calls `Page.printToPDF` with `preferCSSPageSize: true`, then dispatches `afterprint`. Each PDF is converted to images and looked at. Fixtures: Fighter 1; Wizard/Warlock multiclass at level 15 or higher; empty character; Barbarian with active Rage; name with special characters. One run uses night mode.

---

### Task 1: Button, print flow, and core page

**Files:**
- Create: `js/charactersheet/charactersheet-ui-print.js`
- Create: `scss/includes/charactersheet-print.scss`
- Modify: `scss/charactersheet-bundle.scss` (add `@use "includes/charactersheet-print";`)
- Modify: `js/charactersheet/charactersheet-ui.js` (toolbar, new `_pDoPrint`)
- Modify: `js/charactersheet/charactersheet-ui-tab-actions.js` (rename `_RECHARGE_TO_DISPLAY` and `_MAX_RESOURCE_PIPS` to public statics)

**Interfaces:**
- Consumes: `CharacterSheetUi.pGetCtx(comp)`, which only calls `comp.getSaveableState().state`.
- Produces: `CharacterSheetUiPrint.print (ctx): void`; private static `_getSheet (ctx): HTMLElement`, `_getSection ({title, body, clazz = ""}): HTMLElement`, `_getCircles ({count, cntFilled = 0}): string`. Root class `ve-charsheet-print`.

- [ ] **Step 1:** Write the harness and fixtures in the scratchpad. Run it. Expected: FAIL, no "Print Character" button.
- [ ] **Step 2:** Implement `print(ctx)`: remove any leftover `.ve-charsheet-print`, append the sheet, set `document.title` to the character name, register a one-time `afterprint` listener that removes the sheet and restores the title, call `window.print()`.
- [ ] **Step 3:** Add `async _pDoPrint ()` to `CharacterSheetUi`: copy the state, set `effectsActive` to `{}`, pass `{getSaveableState: () => ({state})}` to `pGetCtx`, then print. Add the button (`glyphicon-print`, title and aria-label "Print Character") after `btnExport`, and to `_elesRequireActive`.
- [ ] **Step 4:** Build the core page:
  - Header: name; classes with level and subclass; species; background.
  - Abilities with modifier and score; saves and skills with total and marker (`○` none, `●` proficient, `★` expertise); "Adv"/"Dis" where `rollMode` is set.
  - AC, initiative, speed plus `speedsOther`, size, proficiency bonus, passive perception.
  - HP maximum filled in; current and temporary HP as empty boxes. Hit dice as `total` and die size with a write-in box; 3 + 3 death save circles; 1 inspiration and `MAX_EXHAUSTION` exhaustion circles; an empty conditions line.
  - Attacks: `derived.weapons`, `derived.unarmedStrike`, and prepared damage spells, with the same columns as the Actions tab, as plain text.
  - Activities: name, time, attack/DC, effect, range.
  - Resources (`derived.resources` and `state.resources`) with recharge: empty circles up to 10, above that a write-in box and "/ max".
  - Defenses, damage reduction, and senses.
- [ ] **Step 5:** Write the SCSS with `mix-is-print`: sheet hidden on screen; in print, hide all other `body` children while the sheet exists, reset body height and overflow, `@page` A4 portrait, black on white, `break-inside: avoid` on rows and small boxes, repeated table headers.
- [ ] **Step 6:** Run `npm run build:css` and the harness for all fixtures. Expected: every Task 1 line of Review Focus holds, values match the sheet, nothing is cut off.
- [ ] **Step 7:** Run `npm run lint:js:single -- js/charactersheet` and `npm run test:css`. Expected: no errors.

### Task 2: Features and possessions

**Files:**
- Modify: `js/charactersheet/charactersheet-ui-print.js`, `scss/includes/charactersheet-print.scss`
- Modify: `js/charactersheet/charactersheet-ui-tab-actions.js` (make `_PROF_TYPE_TO_DISPLAY` and `_getProficiencyDisplay` public statics)

**Interfaces:**
- Consumes: `_getSection`, `_getCircles`; `CharacterSheetUiTabFeatures.getFeatures ({meta, featureOptions})`.
- Produces: private static `_getSectionsPossessions (ctx): HTMLElement[]`.

- [ ] **Step 1:** Feature names grouped as in the Features tab: class, subclass, options, species, feats, custom. Names only.
- [ ] **Step 2:** Proficiencies by type; inventory with equipped, attuned, name, quantity, weight; attunement and carried weight; coins with their current amounts.
- [ ] **Step 3:** Filled-in details (alignment to weight, appearance, personality, backstory) and `state.notes`, skipping empty ones, then ruled blank lines. No portrait.
- [ ] **Step 4:** Run the harness, including a fixture with an unresolvable item. Expected: "(not found)" prints; long notes flow onto the next page.
- [ ] **Step 5:** Run both linters as in Task 1.

### Task 3: Spells

**Files:**
- Modify: `js/charactersheet/charactersheet-ui-print.js`, `scss/includes/charactersheet-print.scss`

**Interfaces:**
- Consumes: `_getSection`, `_getCircles`; `ctx.spells`, `ctx.derived.{spellcasting, slots, pactSlots}`.
- Produces: private static `_getSectionSpells (ctx): HTMLElement | null`; `null` without spells, slots, and pact slots.

- [ ] **Step 1:** Per source: name, ability, save DC, attack bonus.
- [ ] **Step 2:** Per level: empty slot circles (pact slots labelled separately), then name, time, range, notes (Concentration, Ritual, Material), free-cast circles, source. Prepared marker filled when `isPrepared`, "Always" for granted spells that need no preparation, none for cantrips. Starts on a new page.
- [ ] **Step 3:** Run the harness for the multiclass caster, the Fighter, and a fixture with an unresolvable spell. Expected: slots match the Spells tab; the Fighter has no spell page; "(not found)" prints.
- [ ] **Step 4:** Run both linters, then the harness once more for all fixtures and in night mode. Look at every page.
