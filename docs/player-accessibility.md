# Player accessibility audit (WCAG 2.2 AA)

This note records the accessibility and usability audit of the persistent
[`FloatingAudioPlayer`](../src/components/FloatingAudioPlayer.tsx) (the compact
bar and its expanded full player) against **WCAG 2.2 AA**, and the durable,
manual **regression test cases** for its key behaviours. It is the reference for
the accessibility guarantees described in
[`persistent-player.md`](./persistent-player.md) and should be read before
changing the player's controls, focus handling, colours, motion or live-region
announcements.

This is a **live radio** player, not an on-demand music player: there is no
seeking, skipping or autoplay, and the audit deliberately does not add any.

## Headline

The player meets WCAG 2.2 AA for its interactions. Every control is a native
button, a Radix slider, or a Radix/vaul Drawer, so the whole player is operable
by keyboard and exposes correct names, roles and states to assistive technology.
Colour contrast is comfortably above AA (7.3–16.3:1 — see the table below),
state is never conveyed by colour alone, touch targets are generously sized, the
polite live region is debounced so metadata churn is not read out, and motion is
disabled under `prefers-reduced-motion`.

The one gap found and fixed by this change was **keyboard focus visibility in
forced-colors / Windows High Contrast mode**: the player's focus indicator is a
Tailwind box-shadow `ring`, which forced-colors mode drops, and the shadcn
controls resolve `focus-visible:outline-none` to `outline-style: none`, so
focused controls had no visible indicator in that mode. A scoped
`@media (forced-colors: active)` rule in
[`src/index.css`](../src/index.css) now restores a system-coloured focus outline
for every player control and gives the expanded modal a system border.

## Audit against the WCAG 2.2 AA checklist

| Requirement | WCAG 2.2 AA refs | Status | Evidence |
| --- | --- | --- | --- |
| All core actions (play/pause, mute, volume, expand, collapse, retry) are keyboard-only operable | 2.1.1 Keyboard, 2.1.2 No Keyboard Trap | **Pass** | Native `<button>`s, Radix `Slider` (arrow keys) and a vaul `Drawer`. The main control is never disabled, so a stuck connection can always be stopped (`MainControl`). Verified by tabbing to each control and opening the drawer with <kbd>Enter</kbd>. |
| Contextual accessible names that reflect current state | 4.1.2 Name/Role/Value, 2.4.6 Headings/Labels, 2.5.3 Label in Name | **Pass** | `getMainActionLabel` → "Play … live" / "Pause …" / "Stop connecting to …" / "Stop …" / "Retry …" with `aria-busy` while loading and `aria-pressed` for active state (`FloatingAudioPlayer.tsx:28,174-176`); mute "Mute"/"Unmute" + `aria-pressed` (`:223-224`); slider labelled "Volume" (`:243`); expand "Open full player: …" with `aria-haspopup="dialog"`/`aria-expanded` from `DrawerTrigger`; collapse "Close full player" (`:300`); LIVE badge "Station is broadcasting live" (`:94`). |
| Current state is not conveyed by colour alone | 1.4.1 Use of Colour | **Pass** | Each state has a distinct icon **and** label: `Play` / `Pause` / `SpinnerGap` / `ArrowClockwise`, plus the status line ("Connecting…", "Buffering…", "Can't connect — press retry") and the live region. |
| Visible focus indicators, logical tab order, focus management for the expanded panel, no keyboard trap | 2.4.7 Focus Visible, 2.4.3 Focus Order, 2.4.11 Focus Not Obscured, 2.1.2 | **Pass** (forced-colors fixed here) | `focus-visible` rings on every control; the Drawer is a modal that traps focus, closes on <kbd>Esc</kbd> / overlay / close control and returns focus to the trigger. The fixed bar reserves its own height (`--player-height`) so it never obscures focused page content. Forced-colors focus outline added in `src/index.css`. |
| High contrast for small programme text, muted metadata, LIVE badge, controls and all states | 1.4.3 Contrast (Minimum), 1.4.11 Non-text Contrast | **Pass** | All ratios 7.3–16.3:1 (table below), computed from the `--player-*` tokens in `src/index.css`. |
| Touch target sizing and spacing on mobile | 2.5.8 Target Size (Minimum) | **Pass** | Mobile play control `h-12 w-12` (~57.6px), expand target `min-h-[48px]`, desktop mute `h-9 w-9` (~43.2px), expanded controls `h-14`/`h-10`, close `size-9` (~43.2px) — all ≥ 24px. (`--spacing` is 0.3rem, so one spacing unit ≈ 4.8px.) |
| AT receives playback-state changes but not noisy metadata churn | 4.1.3 Status Messages | **Pass** | A single `aria-live="polite" aria-atomic="true"` region (`:693`), empty on load (no announcement, no autoplay). Track announcements are debounced and change-gated by `NOW_PLAYING_ANNOUNCE_DELAY_MS` (3500ms) so rapid feed updates are not read out; the visible line still updates immediately (`:22,501,546`). |
| Text zoom, reflow and long names | 1.4.4 Resize Text, 1.4.10 Reflow | **Pass** | Sizes derive from the rem-based `--spacing`; the bar's reserved space is a live `--player-height` measurement so content keeps clearing it under zoom. Long track/programme names truncate with an ellipsis in `min-w-0` columns on the bar and are shown in full in the expanded panel. |
| Reduced-motion behaviour | 2.3.3 Animation from Interactions (AAA, honoured) | **Pass** | `@media (prefers-reduced-motion: reduce)` in `src/index.css` disables the LIVE pulse and the "on-air" equalizer and flattens transitions inside `.sundown-player`; state is still conveyed by icons, labels and the live region. |
| Forced-colours / high-contrast behaviour | 1.4.1, 2.4.7 | **Pass** (fixed here) | `@media (forced-colors: active)` restores a `Highlight` focus outline and a `CanvasText` border on the modal; icons, labels, images and the live region keep conveying state once accent colours are overridden by the system. |

### Measured contrast (player tokens)

Ratios of the `--player-*` tokens against their background surfaces (oklch →
sRGB). AA requires 4.5:1 for normal text, 3:1 for large text and UI components;
all player values also clear the AAA 7:1 bar for normal text.

| Foreground | Background | Ratio | Used for |
| --- | --- | --- | --- |
| `--player-foreground` | `--player-surface` | **16.3:1** | Primary programme / track title |
| `--player-foreground` | `--player-surface-raised` | **14.8:1** | Text on the artwork tile / raised blocks |
| `--player-muted-foreground` | `--player-surface` | **9.0:1** | Small secondary line, metadata, genre, times |
| `--player-accent` | `--player-surface` | **9.4:1** | Accent text / sound-wave / focus ring vs surface |
| `--player-accent-foreground` | `--player-accent` | **9.5:1** | LIVE badge text and the main control icon |
| `--player-destructive` | `--player-surface` | **7.3:1** | Error status line and warning icon |

## Known, accepted limitations

- **Volume slider thumb (~19px).** Below the 24px target minimum, but Radix
  sliders are exempt under WCAG 2.5.8 (essential / spacing) and the slider is
  fully keyboard-operable (arrow keys), so dragging is never required
  (2.5.7 Dragging Movements). The whole track is also a pointer target.
- **Connecting / buffering spinner under reduced motion.** The `SpinnerGap`
  loader keeps rotating under `prefers-reduced-motion` because it is a functional
  progress indicator, it is transient (bounded by the 15s connect timeout), and
  the same state is conveyed by the "Connecting…" / "Buffering…" text and the
  live region. Only decorative loops (the LIVE pulse and the equalizer) are
  disabled.
- **Expanded modal in forced colours.** The dimmed overlay flattens to the
  system background, so page content is visible in the panel's side margins; the
  panel itself is delineated by a `CanvasText` border and focus is still trapped,
  <kbd>Esc</kbd> still closes it, and focus returns to the trigger.

## Manual regression test cases

Run these after any change to the player's controls, focus handling, colours,
motion or announcements. They are the durable checklist supplementing the
automated checks below. This repository has no automated UI test runner, so these
are maintained as documented manual cases.

### 1. Keyboard-only operation

1. With the keyboard only, <kbd>Tab</kbd> to the player. Focus order on desktop
   is: expand trigger → play/pause → mute → volume slider.
2. Each focused control shows a visible focus ring.
3. <kbd>Enter</kbd>/<kbd>Space</kbd> on play/pause starts, then stops, playback;
   the icon and accessible label change with state.
4. <kbd>Enter</kbd>/<kbd>Space</kbd> on mute toggles mute; arrow keys on the
   slider change volume.
5. <kbd>Enter</kbd> on the expand trigger opens the full player.
6. **Expected:** every action succeeds; focus is never lost or trapped on the bar.

### 2. Expanded panel focus management

1. Open the full player from the bar (mouse, keyboard and touch).
2. <kbd>Tab</kbd> cycles **only** through the panel's controls: close → play →
   mute → volume → presenter link(s) → "View programme details" → back to close.
3. <kbd>Esc</kbd>, the overlay, and the close control each dismiss the panel.
4. **Expected:** focus stays inside the open panel and returns to the trigger
   that opened it on close; the stream keeps playing throughout.

### 3. Screen-reader announcements

1. With a screen reader running, load a page. **Expected:** nothing about the
   player is announced on load (no autoplay).
2. Press play. **Expected:** "Connecting…" then "Playing …" (or "Now playing
   Artist — Track, Programme" when a feed is configured) is announced politely.
3. With a now-playing feed configured, let several tracks change quickly.
   **Expected:** the visible line updates immediately, but announcements are
   coalesced (no rapid-fire readouts).
4. Trigger a stream error (e.g. offline). **Expected:** "… stream unavailable.
   Press retry to try again." is announced; the control reads as "Retry …".

### 4. Contrast, zoom and reflow

1. Zoom text to 200% and set the viewport to 320px wide.
2. **Expected:** the bar and expanded panel remain usable, controls do not
   overlap, long names truncate on the bar (full in the panel), and page content
   / footer still clears the fixed bar.

### 5. Touch targets (mobile)

1. On a phone-width viewport, confirm the play/pause control and the expand
   target are comfortably tappable and do not sit flush against each other.
2. **Expected:** targets are ≥ 44px with visible spacing.

### 6. Reduced motion

1. Enable "Reduce motion" at the OS/browser level.
2. **Expected:** the LIVE pulse and the "on-air" equalizer stop animating;
   playback state is still clear from icons, labels and the live region.

### 7. Forced colours / high contrast

1. Enable Windows High Contrast (or Chrome DevTools → Rendering →
   *Emulate CSS media feature forced-colors: active*).
2. <kbd>Tab</kbd> through the bar and the open panel.
3. **Expected:** every focused control shows a visible system-coloured outline;
   control icons and text remain legible; the "LIVE" text and all status text are
   readable; the open panel is bounded by a visible border.

## Automated checks performed

Supplementing the manual cases above (WCAG 2.2 technique / best practice: automate
what you can, then verify by keyboard, screen reader and real devices):

- **Contrast** was computed directly from the `--player-*` oklch tokens (the
  table above); all pairs clear AA (and AAA for text).
- **Keyboard focus and forced-colours** were verified by driving the production
  build in headless Chrome with `forcedColors: 'active'`, tabbing to each control
  in the bar and the expanded panel, and asserting the computed focus outline.
  With the fix, every control resolves to a solid system-coloured `outline` on
  `:focus-visible` (previously `outline-style: none` with the box-shadow ring
  dropped). The same run confirmed the Drawer's focus trap and tab order. To
  reproduce: build (`npm run build`), serve (`npm run preview`), and emulate
  forced-colors in DevTools (Rendering panel) or via Playwright
  `browser.newContext({ forcedColors: 'active' })`.

## Related

- [`persistent-player.md`](./persistent-player.md) — player architecture,
  persistence guarantees and maintainer guardrails.
- [`now-playing-metadata.md`](./now-playing-metadata.md) — the optional,
  decoupled live-track feed and its trust/announcement rules.
