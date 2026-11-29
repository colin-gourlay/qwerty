# Persistent audio player

This note documents how Sundown Radio keeps the live stream playing while a
listener browses the site, and the limits of that persistence. It is the
reference for the behaviour described in the PRD
("playback state persists across page navigation") and should be read before
changing the player's routing, provider, or audio-element lifecycle.

This is a **live radio** player, not an on-demand music player. There is no
track seeking, skipping, or autoplay — playback always starts from a listener
action and plays the current live output.

## How persistence works

The player is built around a **single, durable `HTMLAudioElement`** that is
created once and reused for the whole session.

- `AudioPlayerProvider` (`src/components/AudioPlayerContext.tsx`) owns that one
  audio element and all playback state. Playback is modelled as an explicit
  `status` state machine — `idle`, `connecting`, `buffering`, `playing`, or
  `error` — derived from the audio element's own events (`loadstart`, `waiting`,
  `stalled`, `playing`, `error`, `ended`) rather than inferred from a button
  press. Convenience flags (`isPlaying`, `isLoading`, `isActive`, `hasError`)
  and `volume` / `isMuted` are derived from it.
- The provider is mounted **above** `BrowserRouter` in `src/App.tsx`. React only
  re-renders what is inside `<Routes>` when the URL changes, so the provider —
  and the audio element it holds — is never unmounted by client-side navigation.
- The element is created in an effect that depends **only** on `streamUrl`. It
  does not react to volume or play/pause changes, so those never recreate or
  interrupt the element.
- Every control surface reads the same shared state through the
  `useAudioPlayer()` hook: the header "Listen Live" button, the
  `FloatingAudioPlayer`, and the "Listen Live" calls-to-action on the show,
  presenter, and Ways to Listen pages. There is exactly one `new Audio(...)` in
  the codebase, so there is no duplicate playback and no way for two controls to
  disagree about state.
- All in-app navigation uses React Router `<Link>` (never a plain
  `<a href="/route">`), so moving between pages is a client-side route change
  and does not reload the document.

Because playback state lives in the provider rather than in the presentational
player, re-rendering, expanding, or collapsing the `FloatingAudioPlayer` view
does not touch the audio element either.

## Playback status vs. live broadcast

The player distinguishes the listener's **playback** state from the station's
**broadcast** state, because the two are independent: Sundown Radio streams
24/7, so it can be on air even while this listener's player is paused.

- **Playback status** drives the main control's icon, label, and loading/disabled
  behaviour, plus a concise status line and a polite screen-reader announcement:
  - `idle` — "Ready to play", play icon.
  - `connecting` — "Connecting…", spinner; pressed while opening the stream.
  - `buffering` — "Buffering…", spinner; playback had started then stalled.
  - `playing` — "On air", pause icon.
  - `error` — "Can't connect — press retry", retry icon.
  The control is **never disabled**: while connecting or buffering it acts as a
  stop button, so a stuck connection can always be cancelled and the listener is
  never trapped. A connection that never starts within a timeout is treated as an
  `error` so the UI cannot spin forever.
- **Broadcast context** — the "LIVE" badge and the "On Air" programme — is driven
  by the schedule (`useCurrentShow`), not by playback, and stays visible whether
  the listener is playing, paused, or recovering from an error.
- The header "Now Playing" / "Listen Live" call-to-action reads the same shared
  status, so it is always synchronised with the `FloatingAudioPlayer` and never
  shows "Now Playing" until audio is actually playing.

## Visual identity

The player is a **self-contained dark Sundown Radio surface** rather than a white
toolbar, so it reads as a recognisable station component on any page — light or
dark — without competing with page hero artwork.

- Its palette lives in `--player-*` design tokens in `src/index.css` (mapped into
  Tailwind as `*-player-surface`, `*-player-accent`, etc.): a deep
  charcoal/deep-purple surface (brand hue ~285) with a warm sunset accent
  (hue ~66) for the primary control, the LIVE badge and focus rings. Text, muted
  text, hover, control and error values are chosen for WCAG AA contrast against
  the surface.
- The `.sundown-player` class draws the surface gradient, a subtle warm upper
  separator and a restrained shadow that lift the bar off page content (replacing
  the previous thin purple rule), and re-tints the shadcn `Slider` parts for the
  dark surface via their `data-slot` hooks without editing the ui component.
- Decorative motion (the LIVE pulse and the "on air" equalizer) is disabled under
  `prefers-reduced-motion: reduce`; playback state is still conveyed by icons,
  labels and the live region, so nothing essential depends on motion.

### Programme artwork

The player shows the **on-air programme's own artwork** so a live programme (for
example Sundown Sessions) has its own identity instead of a generic station
image. The artwork is a small, decorative companion to the programme name — not
a separate piece of information — so it stays out of the accessibility tree.

- The current programme comes from `useCurrentShow`, which reads the authoritative
  schedule via `getCurrentShow()` (`src/lib/schedule-utils.ts`). As the on-air
  programme changes on the hook's own timer, the artwork updates in place — no
  page reload, and never touching the audio element.
- `PlayerArtwork` reserves a **fixed square footprint** (`aspect-square`, sized by
  the caller) and renders the image with `object-cover`, so unusually wide or tall
  artwork is cropped to the square without distortion and **without shifting the
  surrounding layout** when the source changes. The programme name sits beside it
  and truncates when long, so the tile never has to grow.
- A programme's configured `image` can be a remote URL or a root-relative public
  path (e.g. `/images/shows/…`). `resolveAssetUrl` (`src/lib/asset-url.ts`)
  prefixes root-relative paths with the deployed base URL (Vite `base`, e.g.
  `/qwerty/`) so configured artwork loads under a sub-path; remote URLs and data
  URIs pass through untouched.
- The **canonical Sundown Radio logo** (`src/assets/images/sundown-radio-logo.png`,
  bundled so its URL is always base-correct) is the dependable fallback. It is
  shown whenever a programme has no artwork, when there is no current programme,
  or when the programme image fails to load (`onError`). The player remembers the
  source that failed, so a later programme's artwork (a different source) shows
  immediately — one broken image can never suppress it, and a programme returning
  later gets a fresh attempt. The image is lazy-loaded and async-decoded and the
  fallback is only fetched when actually needed.

### Live track metadata

The player can show the current **track** ("Artist — Track") on top of the
programme context when a trustworthy live feed is configured. This is descriptive
only — there is **no** track progress, elapsed time, seeking or skipping, because
the stream is a single continuous live output. See
[`now-playing-metadata.md`](./now-playing-metadata.md) for the full audit,
feed-shape support and the enabling steps.

- `useNowPlaying` (`src/hooks/use-now-playing.ts`) polls the configured feed on
  **its own timer and `AbortController`**, completely decoupled from the audio
  element: a slow, failing, or CORS/mixed-content-blocked metadata request can
  never stall, pause or restart playback. It is **inert** (no network requests)
  unless a feed URL is set via `VITE_NOW_PLAYING_URL` or
  `STATION_CONFIG.nowPlaying.url`, so the default build behaves exactly as before.
- Parsing and trust rules live in the pure, dependency-free
  `src/lib/now-playing.ts` (parse the common SHOUTcast/Icecast/AzuraCast/simple
  shapes, reject placeholders/idents/station-name echoes, drop stale reads after
  `NOW_PLAYING_STALE_MS`). Track details are also suppressed during clearly
  speech-led programmes (`isSpeechProgramme`).
- When a trusted track exists it becomes the **primary line** and the programme
  moves to the secondary context line, so the two never repeat the same heading.
  Otherwise the player falls back to the programme name and a neutral **Live
  radio** indicator — never a fabricated track. Long track/artist names truncate
  with an ellipsis inside `min-w-0` columns (full text in the mobile details
  panel), and the polite screen-reader announcement is debounced and change-gated
  so rapid feed updates are not read out disruptively.
- No album artwork is shown for tracks: these feeds do not reliably provide cover
  art and it carries licensing constraints, so the programme/station artwork
  above is reused unchanged.

## Responsive layout

The player is **phone-first**, not a shrunken desktop toolbar. The two layouts
live side by side in `FloatingAudioPlayer` and are swapped at the Tailwind `sm`
breakpoint (640px) with `sm:hidden` / `hidden sm:grid`, so only one is in the
accessibility tree at a time.

- **Phones (< 640px)** get a dedicated compact bar: small programme artwork, the
  programme label on its own full-width line (the single highest-priority label,
  truncated with an ellipsis when long), and a large, always-visible play / pause
  control on the trailing edge. The LIVE state and broadcast times sit on the
  secondary line so the title keeps as much width as possible.
  - Lower-priority details live in an **expandable panel**: the full,
    non-truncated programme title, its genre, the broadcast window, and the mute
    + volume controls (volume is low priority on phones, where hardware buttons
    dominate). The whole label area is the expand toggle (`aria-expanded` /
    `aria-controls`), giving a generous touch target; the panel is an overlay
    anchored above the bar, so opening it never pushes or reflows page content.
  - The panel is collapsed automatically when the layout grows past `sm` (via a
    `matchMedia` listener), so resizing or rotating back to a narrow width never
    restores a stale panel.
- **Tablets / desktop (≥ 640px)** keep the balanced three-zone layout (programme
  info · centred primary control · mute + volume), unchanged.
- Primary and secondary touch targets are sized from the `--spacing`-scaled
  utilities to stay at or above the ~44px minimum (e.g. the mobile play control
  is `h-12` ≈ 57.6px and the expand target is at least 48px tall).

### Clearing the bar, safe areas and zoom

The fixed bar must never hide page content or the footer, and must hold up under
text zoom, orientation changes and device safe areas.

- The player publishes its own collapsed height to a `--player-height` CSS custom
  property (set from a `ResizeObserver` in `FloatingAudioPlayer`), and the app
  shell reserves exactly that much bottom padding (`pb-[var(--player-height)]` in
  `src/App.tsx`). Because it is measured, the reserved space tracks text zoom
  (sizes are `rem`-based via `--spacing`), breakpoint swaps and the safe-area
  inset automatically — there is no hard-coded magic number. The expandable panel
  is absolutely positioned, so it is excluded from this measurement and overlays
  content rather than permanently reserving space.
- `index.html` sets `viewport-fit=cover`, and the surface reserves
  `env(safe-area-inset-bottom)` plus horizontal `env(safe-area-inset-*)` gutters
  (`.sundown-player` / `.sundown-player-inner` in `src/index.css`) so the bar
  clears the home indicator and landscape notches while its background still
  fills to the screen edge.
- The viewport meta intentionally keeps pinch-zoom enabled (no `maximum-scale` /
  `user-scalable=no`).

## What is preserved across client-side navigation

When a listener moves between pages (home, schedule, shows, show/presenter
profiles, news, about, etc.) without reloading the document:

- An actively playing stream keeps playing — it is not stopped or restarted.
- An intentional pause stays paused.
- Volume and mute settings are retained.
- The on-air programme information continues to update on its own timer.

## Full reload and external navigation limitations

A **full document reload** or **navigation to an external site** tears down the
page's JavaScript, including the audio element. This is a browser limitation,
not something the app can work around, and it applies to:

- Browser refresh / reload.
- Entering a new URL or using a bookmark.
- Following an external link (for example TuneIn, Radio Garden, or app-store
  links), the browser back/forward buttons across a document boundary, or
  closing and reopening the tab.

In these cases audio **will** be interrupted. The app does not promise
persistence beyond these browser limits and, importantly, **does not autoplay**
on load. After a reload the player returns to a safe, ready state:

- Playback is stopped and the player shows "Ready to play"; the listener presses
  play to resume.
- Volume resets to the default (0.7) and mute resets to off, because these
  preferences are session state and are not written to storage.

Streaming errors are also handled gracefully: if the stream cannot be reached
the player enters the `error` state and surfaces a concise "Can't connect —
press retry" message with a dedicated retry control. Retrying re-opens the
stream on the same single audio element, so recovery never creates a duplicate
audio session.

## Maintainer guardrails

To preserve uninterrupted playback across navigation, keep these invariants:

1. Keep `AudioPlayerProvider` above `BrowserRouter` in `src/App.tsx`. Never move
   it inside `<Routes>` or into a page component.
2. Keep a single audio element. Do not add another `new Audio(...)`, `<audio>`
   element, or parallel play/pause path; route every control through
   `useAudioPlayer()`.
3. Keep the audio-creation effect keyed on `streamUrl` only. Its other
   dependencies (`clearConnectTimeout`, `failPlayback`) are `useCallback`-stable,
   so the effect still runs once per stream URL. Never add `volume`, `isMuted`,
   `status`, or `isPlaying` — that would recreate the element and cut off the
   stream. Status transitions use refs (`intendRef`, `startedRef`) inside the
   long-lived event listeners so they never need the effect to re-run.
4. Use `<Link>` for internal navigation; reserve plain `<a href>` for external
   URLs and `tel:` / `mailto:` links.
5. Keep the player a self-contained dark surface: style it from the `--player-*`
   tokens / `.sundown-player` rules in `src/index.css` rather than the page-level
   `card`/`primary` tokens, so its contrast holds on both light and dark pages,
   and keep decorative motion behind `prefers-reduced-motion`.
6. Keep the bar's reserved space measured, not hard-coded. The page clears the
   fixed player via `--player-height` (published from the `ResizeObserver` in
   `FloatingAudioPlayer` and consumed as `pb-[var(--player-height)]` in
   `src/App.tsx`). If you add chrome to the bar, keep it inside the measured
   root and keep the expandable panel absolutely positioned so it overlays rather
   than reserving space. Preserve `viewport-fit=cover` and the
   `env(safe-area-inset-*)` padding, and do not disable pinch-zoom.
7. Keep programme artwork decorative, square and fault-tolerant. Derive the
   current programme from `useCurrentShow` / `getCurrentShow()` rather than new
   time maths in the player; keep the `PlayerArtwork` tile a fixed
   `aspect-square` footprint with `object-cover` so artwork changes never shift
   layout; resolve configured image paths through `resolveAssetUrl` so public
   artwork loads under the deployed base; and always fall back to the bundled
   canonical Sundown Radio logo on a missing programme or image `onError`. The
   tile stays `aria-hidden` because the programme name already names it.
8. Keep live track metadata decoupled and optional. Fetch it only through
   `useNowPlaying`, which owns its own timer/`AbortController` and never touches
   the audio element, so a metadata outage can never affect playback; keep it
   inert unless a feed URL is configured. Keep parsing/trust rules pure in
   `src/lib/now-playing.ts`. Never add track progress, elapsed time, seek, skip,
   or album artwork, and keep the fallback to programme context + a neutral
   "Live radio" indicator. See [`now-playing-metadata.md`](./now-playing-metadata.md).

## Acceptance checklist

- [x] Client-side route changes do not stop or restart an active stream — the
      provider sits above the router and is never remounted on navigation.
- [x] A single audio element/player instance drives all UI controls — one
      `new Audio(...)`, shared via `useAudioPlayer()`.
- [x] Player is present across appropriate station pages — `FloatingAudioPlayer`
      is rendered at the app root, below every route.
- [x] Volume, mute, and play/pause stay consistent when navigating — state lives
      in the provider, not in any page.
- [x] Full reload / external navigation limitations are documented and handled
      gracefully — see above; the player returns to a ready, non-autoplaying
      state and retries stream errors on demand.
- [x] Phones get a first-class compact layout (small artwork, full-width
      programme label, large play/pause) with lower-priority details in an
      expandable overlay panel — not a compressed desktop layout.
- [x] The fixed bar never obscures footer/page content, and stays clear under
      text zoom, orientation changes and device safe areas — via the measured
      `--player-height` and `env(safe-area-inset-*)` padding.
- [x] The on-air programme's own artwork is shown and updates in place as the
      schedule changes, with the canonical Sundown Radio logo as a dependable
      fallback for missing or broken images — a fixed square, decorative tile
      that never shifts layout or interrupts playback.
- [x] Live track metadata ("Artist — Track") is shown when a trustworthy feed is
      configured and updates in place while playing and across navigation;
      incomplete, stale, generic or talk-segment metadata falls back to the
      programme name and a neutral "Live radio" indicator without interrupting
      playback. Long titles truncate without overlapping controls, and no
      misleading on-demand controls (progress, seek, skip) are introduced — see
      [`now-playing-metadata.md`](./now-playing-metadata.md).
