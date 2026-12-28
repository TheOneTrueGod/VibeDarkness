---
name: editing-and-creating-components
description: Guidelines for editing and creating React components in this project. Use when working on UI components (including tooltips) so they match the existing Tailwind-powered dark theme and interaction patterns.
---

# Editing and Creating Components

## When to use this skill

Use this skill whenever you:
- Add or change React components under `app/js/components/` or `app/js/games/**/ui/components/`.
- Introduce new interactive UI (buttons, panels, tooltips, overlays) in the lobby or game UIs.
- Tweak layout or styling of existing components.

## General component guidelines

- **Stick to functional components**: Use React function components with hooks, no class components.
- **Use Tailwind for styling**: Prefer Tailwind utility classes over custom CSS. Reuse existing color tokens (e.g. `bg-dark-900`, `bg-surface-light`, `border-border-custom`, etc.) to stay on theme.
- **Dark-theme first**: Assume a dark background. Ensure:
  - Sufficient contrast between text and background.
  - Borders on dark-on-dark surfaces (`border-dark-600`, `border-border-custom`) for separation.
  - Hover states are visible but not overly bright.
- **Layout and spacing**:
  - Use flexbox (`flex`, `items-center`, `justify-between`, `gap-*`) for layout.
  - Keep vertical and horizontal padding consistent with nearby elements.
  - Align new controls with existing ones (e.g. card bars, headers).

## Nothing moves when something appears

Content that comes and goes must not push the rest of the screen around. A button that shifts as the player reaches for it gets misclicked, and a panel that jumps reads as a glitch. **Reserve the space**, also while it is empty:

- **Keep the container, change what is in it.** Always render the row at a fixed height (or `min-h-*`) and put the message inside it, instead of rendering `{message && <p>…</p>}` straight into a flex column. Examples: `PrepNotice`, the "Pick 1 more ability to continue" line over the Prepare screen's bar, and `CharacterSelectStatus` under the character list.
- **Don't put a passing message beside centred buttons.** The row re-centres and the buttons slide. Give the message its own line.
- **An empty slot is as big as a full one**, its label included. Example: `PowerCell` in `PrepDock`, where an open slot keeps the room for a name.
- **Text that varies in length** gets a fixed number of lines (`AbilityNameLabel`) or `truncate` with a `title`. Numbers that tick get `tabular-nums` or a fixed width.
- **Buttons that change label or state** keep their width (Ready is `w-[76px]` in every state). Hide with `invisible`, not by unmounting, when the size is only known from the content.
- **If reserving would leave a hole**, take the element out of the flow (`absolute`, a portal, a toast) so it covers instead of pushes.

This is for things that come and go while the player is on the screen. Content they open themselves (an accordion, a tab, a drawer) may move what is around it.

To check: step through every state, empty and full included, and compare `getBoundingClientRect()` of the neighbours. Small shifts are easy to miss by eye.

## Checking a component visually

Check visual changes in the **Storybook** (Ideas → Storybook), not a throwaway preview page. Controls are URL parameters, so link to the exact case (`/campaign/ideas/storybook/research-cards?node=mighty&pin=1`). If no entry shows your component or case, add a control or entry under `app/js/components/minionBattlesHomePage/Ideas/storybook/` (see its `AGENTS.md`). It needs no login; see "Checking UI visually" in `CLAUDE.md`.

## Tooltip and hover box rules

When adding or editing **tooltips, hover boxes, popovers, or any floating help UI**:

- **Prefer the shared helper**: use `AnchoredPortalTooltip` from `ui/components/AnchoredPortalTooltip.tsx`. It always applies `PORTAL_TOOLTIP_SURFACE_CLASS` (`bg-black` + border + light text), so a missing background cannot slip through. Prefer `placement` + default `autoFlip` so tips stay on-screen near edges.
- **Ability copy**: use `AbilityTooltip` with an `anchorRef` (do not invent zero-size portal wrappers). Character-select previews should use `AbilitySlotPreview` + `tooltipContext`.
- **Inline tooltips** (no portal): import and include `PORTAL_TOOLTIP_SURFACE_CLASS` on the tooltip element. Do not hand-roll background classes.
- **Never invent theme colors**: only use tokens that exist in `tailwind.config.js` (`bg-black`, `bg-dark-900`, `bg-surface`, `border-border-custom`, etc.). A class like `bg-dark-900` only works because `dark` is defined there — if Tailwind does not know the color, the class is silently dropped and the tooltip looks transparent.
- **Always set text and border colors** (already covered by `PORTAL_TOOLTIP_SURFACE_CLASS` when using the helper).
- **Keep tooltip content compact**:
  - Short title line (e.g. pile name) plus 1–2 lines of explanation.
  - Lists should use small text (`text-[11px]`–`text-xs`) and tight vertical spacing.
- **Positioning**:
  - Prefer `AnchoredPortalTooltip` so overflow-hidden parents cannot clip the tip; let auto-flip choose top/bottom/left/right.
  - For rare inline tips: `relative` on parent, `absolute` on tooltip.

## Interaction patterns

- **Hover vs click**:
  - Desktop-only hints can use `onMouseEnter` / `onMouseLeave` to show/hide tooltips.
  - If a tooltip contains important information for gameplay, consider a click/tap-based affordance for mobile (separate from this skill; coordinate with game UX).
- **Accessibility basics**:
  - Use `title` attributes for simple one-line hints.
  - For richer content, render actual tooltip elements with screen-readable text, not only icons.

## Accessibility + test hooks

- Prefer real `aria-label` / roles for interactive controls.
- For Playwright/agent automation, also set **`data-testid`** from `app/js/testing/testIds.ts` (see **playwright-e2e** skill). Do not invent one-off ids.

## Consistency with existing UI

- Match surrounding components:
  - Reuse existing class patterns from nearby elements (progress bars, card bars, sidebars).
  - Align font sizes (`text-xs`, `text-sm`) and padding with peers unless there is a strong reason to differ.
- When in doubt:
  - Look at similar components in the same area and copy their structure and base classes, then adapt as needed.

## After edits

- Run `npx tsc --noEmit` when types or interfaces changed.
- Run **`npm run lint:changed`** first, then the **minimal** Vitest scope (see **scoped-testing** skill). Do **not** run the full suite after every UI tweak — **`npm run ci`** covers that on a schedule.

