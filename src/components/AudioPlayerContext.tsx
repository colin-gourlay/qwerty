import { createContext, useContext, useState, useRef, useEffect, useCallback, ReactNode } from 'react'

// The listener-facing playback lifecycle, derived from real audio element
// events rather than inferred from a button press:
// - idle:       nothing is playing; ready to start (initial state and after pause)
// - connecting: play was pressed and we are opening the stream (no sound yet)
// - buffering:  playback had started but stalled waiting for more data
// - playing:    audio is actually producing sound
// - error:      the stream could not be reached or dropped; recoverable via retry
export type PlaybackStatus = 'idle' | 'connecting' | 'buffering' | 'playing' | 'error'

interface AudioPlayerContextType {
  status: PlaybackStatus
  isPlaying: boolean
  isLoading: boolean
  isActive: boolean
  hasError: boolean
  volume: number
  isMuted: boolean
  play: () => void
  pause: () => void
  togglePlay: () => void
  setVolume: (volume: number) => void
  toggleMute: () => void
}

const AudioPlayerContext = createContext<AudioPlayerContextType | undefined>(undefined)

export function useAudioPlayer() {
  const context = useContext(AudioPlayerContext)
  if (!context) {
    throw new Error('useAudioPlayer must be used within AudioPlayerProvider')
  }
  return context
}

interface AudioPlayerProviderProps {
  children: ReactNode
  streamUrl: string
}

const DEFAULT_VOLUME = 0.7

// If the live stream has not started playing within this window after the
// listener presses play, treat it as a failed connection rather than leaving the
// UI spinning forever. Covers unreachable servers and stream timeouts that never
// emit an explicit error event.
const CONNECT_TIMEOUT_MS = 15000

// Coherent, user-facing label for the compact "Listen Live" calls-to-action in
// the header and across the site, so every control reflects the same real state.
export function getListenActionLabel(status: PlaybackStatus): string {
  switch (status) {
    case 'playing':
      return 'Now Playing'
    case 'connecting':
      return 'Connecting…'
    case 'buffering':
      return 'Buffering…'
    default:
      return 'Listen Live'
  }
}

export function AudioPlayerProvider({ children, streamUrl }: AudioPlayerProviderProps) {
  const [status, setStatus] = useState<PlaybackStatus>('idle')
  const [volume, setVolumeState] = useState(DEFAULT_VOLUME)
  const [isMuted, setIsMuted] = useState(false)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  // Whether the listener currently wants audio. Audio events only move the UI
  // into a loading/playing/error state while this is true, so background stream
  // chatter can never flip the player to "playing" without an explicit play press
  // — and the player never autoplays on load.
  const intendRef = useRef(false)
  // Whether sound has been produced since the current play press. Lets us tell an
  // initial "connecting" apart from a mid-playback "buffering" re-stall.
  const startedRef = useRef(false)
  const connectTimeoutRef = useRef<number | null>(null)

  const clearConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current)
      connectTimeoutRef.current = null
    }
  }, [])

  const failPlayback = useCallback(() => {
    clearConnectTimeout()
    intendRef.current = false
    startedRef.current = false
    audioRef.current?.pause()
    setStatus('error')
  }, [clearConnectTimeout])

  // A single, durable HTMLAudioElement backs the whole app. Because
  // AudioPlayerProvider is mounted above the router (see App.tsx), this element
  // and the playback state below survive every client-side route change, so
  // navigating between pages never stops or restarts the live stream. This effect
  // must depend only on `streamUrl` (clearConnectTimeout/failPlayback are stable):
  // reacting to volume or playback changes would recreate the element and
  // interrupt audio.
  useEffect(() => {
    const audio = new Audio()
    // Live radio is on-demand — don't open the stream connection until the
    // listener presses play, which also keeps playback close to live on resume
    // and guarantees no autoplay on page load.
    audio.preload = 'none'
    audio.src = streamUrl
    audio.volume = DEFAULT_VOLUME
    audioRef.current = audio

    const handleLoadStart = () => {
      if (intendRef.current && !startedRef.current) {
        setStatus('connecting')
      }
    }
    const handleWaiting = () => {
      if (intendRef.current) {
        setStatus(startedRef.current ? 'buffering' : 'connecting')
      }
    }
    const handleStalled = () => {
      if (intendRef.current) {
        setStatus(startedRef.current ? 'buffering' : 'connecting')
      }
    }
    const handlePlaying = () => {
      clearConnectTimeout()
      startedRef.current = true
      setStatus('playing')
    }
    const handleError = () => {
      if (intendRef.current) {
        failPlayback()
      }
    }
    const handleEnded = () => {
      // A live stream should not end; if the server drops the connection, surface
      // it as a recoverable error instead of leaving a silent "playing" state.
      if (intendRef.current) {
        failPlayback()
      }
    }

    audio.addEventListener('loadstart', handleLoadStart)
    audio.addEventListener('waiting', handleWaiting)
    audio.addEventListener('stalled', handleStalled)
    audio.addEventListener('playing', handlePlaying)
    audio.addEventListener('error', handleError)
    audio.addEventListener('ended', handleEnded)

    return () => {
      audio.removeEventListener('loadstart', handleLoadStart)
      audio.removeEventListener('waiting', handleWaiting)
      audio.removeEventListener('stalled', handleStalled)
      audio.removeEventListener('playing', handlePlaying)
      audio.removeEventListener('error', handleError)
      audio.removeEventListener('ended', handleEnded)
      clearConnectTimeout()
      audio.pause()
      audio.src = ''
    }
  }, [streamUrl, clearConnectTimeout, failPlayback])

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume
    }
  }, [volume, isMuted])

  const play = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return

    intendRef.current = true
    startedRef.current = false
    setStatus('connecting')

    clearConnectTimeout()
    connectTimeoutRef.current = window.setTimeout(() => {
      // Still trying to connect and nothing has played yet — treat as a failure
      // the listener can retry from.
      if (intendRef.current && !startedRef.current) {
        failPlayback()
      }
    }, CONNECT_TIMEOUT_MS)

    // After a prior failure the element holds a MediaError; reload it so a retry
    // re-opens the live stream on the same element — no duplicate audio session.
    if (audio.error) {
      audio.load()
    }

    audio.play().catch(() => {
      // Covers autoplay restrictions and immediate network failures.
      failPlayback()
    })
  }, [clearConnectTimeout, failPlayback])

  const pause = useCallback(() => {
    intendRef.current = false
    startedRef.current = false
    clearConnectTimeout()
    audioRef.current?.pause()
    setStatus('idle')
  }, [clearConnectTimeout])

  const togglePlay = useCallback(() => {
    // Any active or still-connecting session stops on toggle so the listener is
    // never trapped; from idle or error, toggling starts (or retries) playback.
    if (intendRef.current) {
      pause()
    } else {
      play()
    }
  }, [pause, play])

  const setVolume = useCallback((newVolume: number) => {
    setVolumeState(newVolume)
  }, [])

  const toggleMute = useCallback(() => {
    setIsMuted((muted) => !muted)
  }, [])

  const isPlaying = status === 'playing'
  const isLoading = status === 'connecting' || status === 'buffering'
  const isActive = isPlaying || isLoading
  const hasError = status === 'error'

  return (
    <AudioPlayerContext.Provider
      value={{
        status,
        isPlaying,
        isLoading,
        isActive,
        hasError,
        volume,
        isMuted,
        play,
        pause,
        togglePlay,
        setVolume,
        toggleMute,
      }}
    >
      {children}
    </AudioPlayerContext.Provider>
  )
}
