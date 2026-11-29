# Now Playing metadata

This note is the **audit and implementation reference** for showing live
“Now Playing: Artist — Track” information in the persistent player. Read it
before changing `useNowPlaying`, `src/lib/now-playing.ts`, or the metadata
display in `FloatingAudioPlayer`.

It is a companion to [`persistent-player.md`](./persistent-player.md): the player
keeps the **live stream** playing across navigation, and this feature layers the
**current track** on top of the existing programme context **without ever**
coupling to, or jeopardising, playback.

This remains a **live radio** player. Track metadata is descriptive only — there
is no track progress bar, elapsed/remaining time, seeking, skipping, or
“next/previous” control, because the stream is a single continuous live output.

## Audit: where does song metadata come from?

The station streams from **CanStream** (`radio.canstream.co.uk:8117/live.mp3`,
configured as `STATION_CONFIG.streamUrl`). The realistic sources of
“now playing” data for that kind of stream are:

| Source | Shape | Freshness | Push/poll | Browser-reachable from this site? |
| --- | --- | --- | --- | --- |
| **In-band ICY metadata** (`StreamTitle` inside the MP3) | `Artist - Title` string | Changes at song boundaries | Embedded in the audio bytes | **No.** The HTML5 `<audio>` element does not expose ICY metadata to JavaScript. Reading it means re-fetching the stream with `fetch()` to parse `icy-metaint`, which doubles bandwidth and hits the CORS / mixed-content blockers below. |
| **SHOUTcast status** (`/stats?json=1`, `/currentsong`, `/7.html`) | JSON or `Artist - Title` | Song cadence | Poll | Usually **no** without a proxy: served over plain **HTTP**, and SHOUTcast does not send `Access-Control-Allow-Origin`. |
| **Icecast status** (`/status-json.xsl`) | `icestats.source[].title` | Song cadence | Poll | Same HTTP + CORS limitation as SHOUTcast. |
| **AzuraCast** (`/api/nowplaying/<station>`) | Rich JSON (`now_playing.song.{artist,title,text}`) | Song cadence; includes a server timestamp | Poll (also has SSE/websocket) | **Yes, if the station runs AzuraCast** and serves it over HTTPS with permissive CORS. This is the only clean browser-native option. |

### Blockers that shape the implementation

1. **Mixed content.** The site is served over **HTTPS** (GitHub Pages, base
   `/qwerty/`). A `fetch()`/`XMLHttpRequest` to an `http://` origin is
   *blockable* mixed content and is **always blocked** by browsers. The current
   stream URL is `http://…`, so any metadata endpoint on the same host must be
   exposed over **HTTPS** to be reachable.
2. **CORS.** Stream servers (SHOUTcast/Icecast) typically do **not** send
   `Access-Control-Allow-Origin`, so a cross-origin browser `fetch` is rejected
   even over HTTPS. The feed must send permissive CORS headers, or be proxied by
   a same-origin service (out of scope — this project ships **no backend**).
3. **Trust / licensing.** Community-radio metadata is frequently **stale,
   generic, or placeholder** (station idents, “Advert”, “Unknown”, the last song
   left hanging during a talk segment). We only show data we trust and otherwise
   fall back. We deliberately show **no album artwork**: cover art is not
   reliably provided by these feeds and carries **licensing** constraints, so the
   player reuses the programme’s own artwork (see `persistent-player.md`).

### Conclusion

There is **no verified, HTTPS, CORS-enabled now-playing endpoint** for this
station reachable directly from the browser today. Rather than hard-code a
guessed URL that would fail silently (mixed-content / CORS console errors on
every poll) and risk looking broken, the feature is **built in full but gated on
configuration**:

- When **no** feed is configured, the hook is completely inert (no network
  requests) and the player shows the programme name and a neutral **Live radio**
  indicator — exactly today’s behaviour.
- When a **trustworthy** feed is configured, the player shows
  “Artist — Track”, updating live and across navigation.

This satisfies the acceptance criteria (“Current artist/title is shown **when
reliable metadata exists**”) while guaranteeing the fallback path is the safe
default.

## Enabling live metadata

Point the player at a browser-reachable (HTTPS + CORS) now-playing feed in either
of two ways:

- **Build-time env var** (no code change): set `VITE_NOW_PLAYING_URL` for the
  build, e.g.
  `VITE_NOW_PLAYING_URL="https://example.azuracast.com/api/nowplaying/1" npm run build`.
- **Station config**: set `nowPlaying.url` in `src/data/config.ts`.

The env var takes precedence over the config value.

### Supported feed shapes

`parseNowPlaying` (in `src/lib/now-playing.ts`) sniffs the response, so the feed
can be any of:

- **AzuraCast** — `{ "now_playing": { "song": { "artist": "…", "title": "…" } } }`
  (or `song.text` as `Artist - Title`).
- **Icecast** — `{ "icestats": { "source": { "artist": "…", "title": "…" } } }`
  (`source` may be an array; the first playing source wins).
- **SHOUTcast v2** — `{ "songtitle": "Artist - Title" }`.
- **Simple JSON** — `{ "artist": "…", "title": "…" }` or `{ "title": "…" }`.
- **Plain text** — a bare `Artist - Title` (or just `Title`) body.

## Behaviour contract

- **Independent of playback.** `useNowPlaying` owns its own polling timer and
  `AbortController`. It never references the audio element, so a slow or failing
  metadata request can never stall, pause, or restart the stream. A metadata
  outage simply falls back to programme context.
- **Freshness.** A successful read is trusted for `NOW_PLAYING_STALE_MS`
  (90s — a few missed polls). Older data is dropped and the player falls back, so
  a frozen feed never shows a wrong “current” song indefinitely.
- **Polling cadence.** `NOW_PLAYING_POLL_MS` (20s) matches song cadence without
  hammering the station. Polling pauses while the tab is hidden
  (`visibilitychange`) and refreshes on return.
- **Trust filter.** `isTrustworthyTrack` rejects empty, `Unknown`/`N/A`/`Offline`
  placeholders, advert/sponsor idents, and values that are just the station name,
  so generic metadata falls back instead of being shown.
- **Talk segments.** When the on-air programme’s genre is speech-led
  (e.g. “News & Talk”) and not music, track metadata is suppressed
  (`isSpeechProgramme`), because the feed usually holds a stale song during
  speech. Mixed genres such as “Music & Talk” still show tracks.
- **Recent history.** `useNowPlaying` also exposes a bounded, grounded `history`
  (`NOW_PLAYING_HISTORY_MAX`, most-recent-first) built only from tracks actually
  observed as the current, trusted song. It powers the expanded full player’s
  “Recently played” list, is descriptive only (no seek/skip/replay), is also
  suppressed during talk segments, and is empty — so the section hides — whenever
  no feed is configured.
- **Long / punctuated / rapidly-changing text.** Visible track lines truncate
  with an ellipsis inside `min-w-0` flex columns so they never overlap the
  controls; the expanded full player shows the full, wrapped text. The polite
  screen-reader announcement is **debounced and change-gated**, so rapid or
  flapping updates do not produce disruptive announcements.
