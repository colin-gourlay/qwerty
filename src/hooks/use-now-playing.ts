import { useEffect, useRef, useState } from 'react'
import { STATION_CONFIG } from '@/data/config'
import {
  NOW_PLAYING_HISTORY_MAX,
  NOW_PLAYING_POLL_MS,
  NOW_PLAYING_STALE_MS,
  isSameTrack,
  isTrustworthyTrack,
  parseNowPlaying,
} from '@/lib/now-playing'
import type { NowPlayingTrack } from '@/types'

// A deployment can point the player at a verified HTTPS + CORS "now playing"
// feed via the VITE_NOW_PLAYING_URL build env var (preferred — no code change)
// or STATION_CONFIG.nowPlaying.url. When neither is set the hook is completely
// inert and never performs a network request, so the player simply shows
// programme context. See docs/now-playing-metadata.md.
const ENV_URL =
  typeof import.meta.env.VITE_NOW_PLAYING_URL === 'string'
    ? import.meta.env.VITE_NOW_PLAYING_URL.trim()
    : ''
const NOW_PLAYING_URL = ENV_URL || STATION_CONFIG.nowPlaying?.url || ''

export interface NowPlayingState {
  track: NowPlayingTrack | null
  // Previously observed tracks, most-recent-first, for the expanded player's
  // "recently played" list. Only grounded tracks that were actually seen as the
  // current, trusted song are kept; empty when no feed is configured.
  history: NowPlayingTrack[]
}

// Poll the configured now-playing feed and expose the current, trusted track.
//
// This is intentionally decoupled from the audio element and the playback
// lifecycle (AudioPlayerContext): it owns its own timer and AbortController and
// never references the stream, so a slow, failing, or CORS/mixed-content-blocked
// metadata request can never stall, pause, or restart playback. A metadata
// outage just falls back to programme context once the last good read goes
// stale.
export function useNowPlaying(): NowPlayingState {
  const [track, setTrack] = useState<NowPlayingTrack | null>(null)
  const [history, setHistory] = useState<NowPlayingTrack[]>([])
  const lastGoodRef = useRef(0)
  // Mirror of the current track so a transition can move the outgoing song into
  // history without reading React state inside the async poll.
  const currentTrackRef = useRef<NowPlayingTrack | null>(null)

  useEffect(() => {
    if (!NOW_PLAYING_URL) return

    let cancelled = false
    let controller: AbortController | null = null

    // Make `next` the current track. When it genuinely replaces a different
    // song, the outgoing song is prepended to the bounded, de-duplicated history
    // (most-recent-first). Identity is preserved when the song is unchanged — no
    // state is set — so consumers never re-render or re-announce on every poll.
    const commitTrack = (next: NowPlayingTrack | null) => {
      const previous = currentTrackRef.current
      if (isSameTrack(previous, next)) return
      if (previous && next) {
        setHistory((prev) =>
          prev.length > 0 && isSameTrack(prev[0], previous)
            ? prev
            : [previous, ...prev].slice(0, NOW_PLAYING_HISTORY_MAX),
        )
      }
      currentTrackRef.current = next
      setTrack(next)
    }

    const dropIfStale = () => {
      if (lastGoodRef.current && Date.now() - lastGoodRef.current > NOW_PLAYING_STALE_MS) {
        commitTrack(null)
      }
    }

    const poll = async () => {
      // Pause while the tab is hidden — metadata is only useful on screen and
      // this avoids background network churn. Playback is unaffected either way.
      if (typeof document !== 'undefined' && document.hidden) return

      controller?.abort()
      const activeController = new AbortController()
      controller = activeController

      try {
        const response = await fetch(NOW_PLAYING_URL, {
          signal: activeController.signal,
          cache: 'no-store',
          credentials: 'omit',
          headers: { Accept: 'application/json, text/plain, */*' },
        })
        if (cancelled) return
        if (!response.ok) {
          dropIfStale()
          return
        }
        const parsed = parseNowPlaying(await response.text())
        if (cancelled) return
        if (isTrustworthyTrack(parsed, { stationName: STATION_CONFIG.name })) {
          lastGoodRef.current = Date.now()
          commitTrack(parsed)
        } else {
          dropIfStale()
        }
      } catch {
        // Network error, CORS/mixed-content block, abort, or malformed body:
        // metadata is best-effort, so fall back quietly once stale.
        if (!cancelled) dropIfStale()
      }
    }

    poll()
    const interval = window.setInterval(poll, NOW_PLAYING_POLL_MS)
    const handleVisibility = () => {
      if (!document.hidden) poll()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      cancelled = true
      controller?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  return { track, history }
}
