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
  audio element and all playback state (`isPlaying`, `isBuffering`, `hasError`,
  `volume`, `isMuted`).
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
the player surfaces "Stream unavailable — tap play to retry" and pressing play
retries, all on the same single audio element.

## Maintainer guardrails

To preserve uninterrupted playback across navigation, keep these invariants:

1. Keep `AudioPlayerProvider` above `BrowserRouter` in `src/App.tsx`. Never move
   it inside `<Routes>` or into a page component.
2. Keep a single audio element. Do not add another `new Audio(...)`, `<audio>`
   element, or parallel play/pause path; route every control through
   `useAudioPlayer()`.
3. Keep the audio-creation effect's dependency list limited to `streamUrl`.
   Adding `volume`, `isMuted`, or `isPlaying` would recreate the element and cut
   off the stream.
4. Use `<Link>` for internal navigation; reserve plain `<a href>` for external
   URLs and `tel:` / `mailto:` links.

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
