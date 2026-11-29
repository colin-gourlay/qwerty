import type { NowPlayingTrack } from '@/types'

// Pure helpers for the live "now playing" track feed. This module has no React
// or DOM dependencies so the parsing and trust rules can be reasoned about and
// verified in isolation; the stateful polling lives in use-now-playing.ts and
// the presentation in FloatingAudioPlayer. See docs/now-playing-metadata.md.

// How often to re-read the feed. Live radio metadata changes at song cadence, so
// a relaxed interval keeps the display current without hammering the station.
export const NOW_PLAYING_POLL_MS = 20_000

// A successful read is trusted for this long before it is treated as stale and
// the player falls back to programme context. Tolerates a few missed polls so a
// brief outage does not flicker the display, while a frozen feed never shows a
// wrong "current" song indefinitely.
export const NOW_PLAYING_STALE_MS = 90_000

// How many previously-played tracks the expanded player keeps as a "recently
// played" list. Deliberately small and bounded: only grounded tracks actually
// observed as the current, trusted song during this session are retained, and
// the list is purely descriptive — it never implies seeking, skipping or replay.
export const NOW_PLAYING_HISTORY_MAX = 5

// Titles/artists that are not a real song: idents, adverts and stream
// placeholders. Matched (case-insensitively) against the cleaned text so
// generic metadata falls back instead of being shown as a track.
const GENERIC_PATTERNS: RegExp[] = [
  /^unknown\b/i,
  /^undefined$/i,
  /^null$/i,
  /^n\.?\/?a\.?$/i,
  /^none$/i,
  /^offline$/i,
  /^no\s*(song|track|title|data|information)\b/i,
  /^not\s*available\b/i,
  /advert(is(ement|ing))?s?/i,
  /sponsor/i,
  /^station\s*id\b/i,
  /^ident$/i,
  /^live\s*stream$/i,
]

const HTML_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  '#34': '"',
}

// Feeds frequently HTML-escape titles (e.g. "Simon &amp; Garfunkel"). Decode the
// handful of common entities plus numeric references, leaving anything else
// untouched.
function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const named = HTML_ENTITIES[entity] ?? HTML_ENTITIES[entity.toLowerCase()]
    if (named) return named
    if (entity[0] === '#') {
      const codePoint = entity[1] === 'x' || entity[1] === 'X'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10)
      if (Number.isFinite(codePoint) && codePoint > 0) {
        try {
          return String.fromCodePoint(codePoint)
        } catch {
          return match
        }
      }
    }
    return match
  })
}

// Normalise a raw metadata string: decode entities and collapse whitespace so
// line breaks, tabs and padding from the feed do not disrupt the layout.
function cleanText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return decodeEntities(value).replace(/\s+/g, ' ').trim()
}

function toTrack(artistRaw: unknown, titleRaw: unknown): NowPlayingTrack | null {
  const artist = cleanText(artistRaw)
  const title = cleanText(titleRaw)
  if (title) return { artist: artist || null, title }
  // Some feeds put the whole "Artist - Title" string in one field; if only an
  // artist-like field came through, treat it as the display title.
  if (artist) return { artist: null, title: artist }
  return null
}

// Split a bare "Artist - Title" string on the first hyphen/dash separator.
function parseTrackString(raw: string): NowPlayingTrack | null {
  const text = cleanText(raw)
  if (!text) return null
  const match = text.match(/^(.*?)\s+[-–—]\s+(.*)$/)
  if (match && match[2].trim()) {
    const artist = match[1].trim()
    return { artist: artist || null, title: match[2].trim() }
  }
  return { artist: null, title: text }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseJsonShape(value: unknown): NowPlayingTrack | null {
  if (typeof value === 'string') return parseTrackString(value)

  if (Array.isArray(value)) {
    for (const entry of value) {
      const track = parseJsonShape(entry)
      if (track) return track
    }
    return null
  }

  if (!isRecord(value)) return null

  // AzuraCast: { now_playing: { song: { artist, title, text } } }
  const nowPlaying = value.now_playing
  if (isRecord(nowPlaying) && isRecord(nowPlaying.song)) {
    const song = nowPlaying.song
    const track = toTrack(song.artist, song.title)
    if (track) return track
    if (typeof song.text === 'string') return parseTrackString(song.text)
  }

  // Icecast: { icestats: { source: {…} | [{…}] } }
  const icestats = value.icestats
  if (isRecord(icestats) && icestats.source !== undefined) {
    const track = parseJsonShape(icestats.source)
    if (track) return track
  }

  // Direct artist/title fields. When both are present they are kept as-is
  // (AzuraCast / simple JSON); a lone title may itself be a combined
  // "Artist - Title" string (Icecast's title field), so it is split.
  const directArtist = cleanText(value.artist)
  const directTitle = cleanText(value.title)
  if (directArtist && directTitle) return { artist: directArtist, title: directTitle }
  if (directTitle) return parseTrackString(directTitle)
  if (directArtist) return parseTrackString(directArtist)

  // SHOUTcast v2 and common single-string fields.
  const stringFields = [value.songtitle, value.song, value.nowplaying, value.streamtitle, value.StreamTitle]
  for (const field of stringFields) {
    if (typeof field === 'string') {
      const track = parseTrackString(field)
      if (track) return track
    }
  }

  return null
}

// Parse a now-playing response body (JSON or plain text) into a track, sniffing
// the common SHOUTcast/Icecast/AzuraCast/simple shapes. Returns null when the
// body has no usable track; trustworthiness is a separate check.
export function parseNowPlaying(raw: string): NowPlayingTrack | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    return parseJsonShape(JSON.parse(trimmed))
  } catch {
    return parseTrackString(trimmed)
  }
}

// Whether a parsed track is worth showing: non-empty, not a known placeholder or
// advert ident, and not merely the station name. Narrows the type so callers can
// safely display it.
export function isTrustworthyTrack(
  track: NowPlayingTrack | null,
  options: { stationName: string },
): track is NowPlayingTrack {
  if (!track) return false

  const title = track.title.trim()
  if (!title) return false

  const station = options.stationName.trim().toLowerCase()
  const combined = `${track.artist ?? ''} ${title}`.trim().toLowerCase()
  if (station && (title.toLowerCase() === station || combined === station)) return false

  if (GENERIC_PATTERNS.some((pattern) => pattern.test(title))) return false
  const artist = track.artist
  if (artist && GENERIC_PATTERNS.some((pattern) => pattern.test(artist))) return false

  // Reject punctuation-only / single-character noise.
  if (title.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return false

  return true
}

export function isSameTrack(a: NowPlayingTrack | null, b: NowPlayingTrack | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.artist === b.artist && a.title === b.title
}

// A clearly speech-led programme (e.g. "News & Talk") where feed metadata is
// usually a stale leftover song, so track details should be suppressed. Mixed
// genres such as "Music & Talk" still count as music and keep showing tracks.
export function isSpeechProgramme(genre: string | null | undefined): boolean {
  if (!genre) return false
  const value = genre.toLowerCase()
  const speech = /\b(talk|news|discussion|phone-?in|interview|debate|documentary|spoken)\b/.test(value)
  const music = /\b(music|chart|pop|rock|soul|funk|disco|jazz|dance|indie|alternative|mix(ed)?|groove|session|playlist|easy listening|specialist|classical|hip[- ]?hop|electronic|acoustic|folk|reggae|country)\b/.test(value)
  return speech && !music
}

// Visible line, e.g. "Daft Punk — Get Lucky" (em dash per the design), or just
// the title when no artist is known.
export function formatNowPlayingLine(track: NowPlayingTrack): string {
  return track.artist ? `${track.artist} — ${track.title}` : track.title
}

// Screen-reader phrasing, which reads more naturally than the punctuated line.
export function formatNowPlayingAnnouncement(track: NowPlayingTrack): string {
  return track.artist ? `${track.title} by ${track.artist}` : track.title
}
