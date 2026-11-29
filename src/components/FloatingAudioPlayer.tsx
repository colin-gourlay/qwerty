import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Play, Pause, SpeakerHigh, SpeakerSlash, SpinnerGap, ArrowClockwise, WarningCircle, CaretUp, CaretDown, Clock } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import { resolveAssetUrl } from '@/lib/asset-url'
import type { Show, NowPlayingTrack } from '@/types'
import { useAudioPlayer } from './AudioPlayerContext'
import { STATION_CONFIG } from '@/data/config'
import { useCurrentShow } from '@/hooks/use-current-show'
import { useNowPlaying } from '@/hooks/use-now-playing'
import { formatNowPlayingAnnouncement, formatNowPlayingLine, isSameTrack, isSpeechProgramme } from '@/lib/now-playing'
import stationArtwork from '@/assets/images/sundown-radio-logo.png'
import SoundWave from './SoundWave'

// Below this width the player uses its dedicated phone-first compact layout; at
// and above it the balanced desktop three-zone layout takes over. Matches the
// Tailwind `sm` breakpoint used for the layout swap in the markup.
const DESKTOP_BREAKPOINT = '(min-width: 640px)'

// Settle delay before a changed track is announced to screen readers. Rapid or
// flapping feed updates within this window are coalesced so the polite live
// region is never read out disruptively; the visible line still updates at once.
const NOW_PLAYING_ANNOUNCE_DELAY_MS = 3500

// Programme artwork tile, shared by the compact bar, the desktop layout and the
// expanded details panel. It reserves a fixed square footprint so swapping
// artwork never shifts the surrounding layout, shows the on-air programme's own
// image when one is configured, and falls back to the canonical Sundown Radio
// logo whenever a programme has no artwork or its image fails to load. It is
// decorative — the programme name is always shown alongside it — so it is hidden
// from assistive tech.
function PlayerArtwork({ show, className }: { show: Show | null; className?: string }) {
  // Public artwork paths are resolved against the deployed base URL so a
  // configured programme image (e.g. Sundown Sessions) loads under any sub-path.
  const programmeArtwork = show?.image ? resolveAssetUrl(show.image) : null

  // Remember which source failed to load rather than a bare boolean: when the
  // on-air programme changes, the new source no longer matches the failed one,
  // so a single broken image never suppresses a later programme's artwork — and
  // a programme returning later gets a fresh attempt — without an extra effect.
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null)

  const showProgrammeArtwork = programmeArtwork !== null && programmeArtwork !== failedArtwork

  return (
    <div
      className={cn(
        'relative aspect-square flex-shrink-0 overflow-hidden rounded-lg border border-player-border bg-player-surface-raised shadow-sm',
        className,
      )}
      aria-hidden="true"
    >
      <img
        src={showProgrammeArtwork ? programmeArtwork : stationArtwork}
        alt=""
        className="h-full w-full object-cover"
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => {
          // Only a failed programme image falls back; the bundled station logo is
          // the last resort, so ignoring its (unexpected) errors avoids a loop.
          if (showProgrammeArtwork) setFailedArtwork(programmeArtwork)
        }}
      />
    </div>
  )
}

// Broadcast-state badge, driven by the schedule rather than playback, so it stays
// visible whether the listener is playing, paused, or recovering from an error.
function LiveBadge() {
  return (
    <span
      className="inline-flex flex-shrink-0 items-center gap-1 rounded bg-player-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-player-accent-foreground"
      aria-label="Station is broadcasting live"
    >
      <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-player-accent-foreground opacity-75" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-player-accent-foreground" />
      </span>
      LIVE
    </span>
  )
}

// Secondary status line: a transient playback status (error / loading) that
// temporarily replaces the default line (broadcast times or station tagline). It
// never repeats the programme name shown above it.
function SecondaryLine({
  hasError,
  isLoading,
  isPlaying,
  statusLine,
  secondaryText,
}: {
  hasError: boolean
  isLoading: boolean
  isPlaying: boolean
  statusLine: string | null
  secondaryText: string | null
}) {
  if (hasError) {
    return (
      <span className="inline-flex items-center gap-1 text-player-destructive">
        <WarningCircle weight="fill" className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
        {statusLine}
      </span>
    )
  }

  if (isLoading) {
    return (
      <span className="inline-flex items-center gap-1.5 text-player-muted-foreground">
        <SpinnerGap className="h-3 w-3 flex-shrink-0 animate-spin" aria-hidden="true" />
        {statusLine}
      </span>
    )
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-player-muted-foreground">
      {isPlaying && (
        <span className="flex-shrink-0 text-player-accent">
          <SoundWave />
        </span>
      )}
      <span className="truncate">{secondaryText}</span>
    </span>
  )
}

// Main control: play / stop-while-loading / pause / retry. Never disabled, so a
// stuck connection can always be stopped and the listener is never trapped.
function MainControl({
  onClick,
  label,
  isActive,
  isLoading,
  isPlaying,
  hasError,
  className,
}: {
  onClick: () => void
  label: string
  isActive: boolean
  isLoading: boolean
  isPlaying: boolean
  hasError: boolean
  className?: string
}) {
  return (
    <Button
      size="icon"
      onClick={onClick}
      aria-label={label}
      aria-pressed={isActive}
      aria-busy={isLoading}
      className={cn(
        'flex-shrink-0 rounded-full bg-player-accent text-player-accent-foreground shadow-lg transition-colors hover:bg-player-accent-hover focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface',
        className,
      )}
    >
      {isLoading ? (
        <SpinnerGap className="h-6 w-6 animate-spin" aria-hidden="true" />
      ) : isPlaying ? (
        <Pause weight="fill" className="h-6 w-6" aria-hidden="true" />
      ) : hasError ? (
        <ArrowClockwise className="h-6 w-6" aria-hidden="true" />
      ) : (
        <Play weight="fill" className="h-6 w-6" aria-hidden="true" />
      )}
    </Button>
  )
}

// Mute toggle + volume slider. Volume is a lower-priority control on phones
// (hardware buttons dominate), so the slider is only shown on wider layouts and
// inside the expanded mobile panel via the `sliderWrapClassName` prop.
function VolumeControl({
  volume,
  isMuted,
  setVolume,
  toggleMute,
  className,
  muteClassName,
  sliderWrapClassName,
  showPercentage,
}: {
  volume: number
  isMuted: boolean
  setVolume: (volume: number) => void
  toggleMute: () => void
  className?: string
  muteClassName?: string
  sliderWrapClassName?: string
  showPercentage?: boolean
}) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Button
        size="icon"
        variant="ghost"
        onClick={toggleMute}
        aria-label={isMuted ? 'Unmute' : 'Mute'}
        aria-pressed={isMuted}
        className={cn(
          'flex-shrink-0 text-player-muted-foreground hover:bg-player-border hover:text-player-foreground focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface',
          muteClassName,
        )}
      >
        {isMuted ? (
          <SpeakerSlash className="h-4 w-4" aria-hidden="true" />
        ) : (
          <SpeakerHigh className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>

      <div className={sliderWrapClassName} aria-label="Volume control">
        <Slider
          value={[isMuted ? 0 : volume * 100]}
          onValueChange={(value) => setVolume(value[0] / 100)}
          max={100}
          step={1}
          aria-label="Volume"
          className="cursor-pointer"
        />
      </div>

      {showPercentage && (
        <span className="w-9 flex-shrink-0 text-right text-xs tabular-nums text-player-muted-foreground" aria-hidden="true">
          {Math.round((isMuted ? 0 : volume) * 100)}%
        </span>
      )}
    </div>
  )
}

export default function FloatingAudioPlayer() {
  const { status, isPlaying, isLoading, isActive, hasError, volume, isMuted, togglePlay, setVolume, toggleMute } = useAudioPlayer()
  const { currentShow, currentSlot } = useCurrentShow()
  // Live track metadata, polled independently of the audio stream (see
  // useNowPlaying / docs/now-playing-metadata.md). Inert unless a trustworthy
  // feed is configured, in which case `track` is the current, trusted song.
  const { track } = useNowPlaying()
  // On phones the lower-priority details (broadcast times, extra metadata and
  // volume) live in an expandable panel so the compact bar can prioritise the
  // programme label and a large play/pause target.
  const [isExpanded, setIsExpanded] = useState(false)
  // Debounced copy of the track used only for the screen-reader announcement, so
  // rapid feed changes do not produce disruptive readouts (the visible line
  // updates immediately).
  const [announcedTrack, setAnnouncedTrack] = useState<NowPlayingTrack | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Publish the collapsed bar height as --player-height so page content reserves
  // exactly enough space to clear the fixed bar — and keeps clearing it across
  // text zoom, orientation changes, breakpoint swaps and the bottom safe-area
  // inset. The details panel is absolutely positioned, so it is excluded from
  // this measurement and overlays content instead of permanently reserving space.
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const updateHeight = () => {
      document.documentElement.style.setProperty('--player-height', `${root.offsetHeight}px`)
    }

    updateHeight()
    const observer = new ResizeObserver(updateHeight)
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  // Collapse the mobile panel once the layout reaches the desktop breakpoint, so
  // rotating or resizing back to a narrow width never restores a stale panel.
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_BREAKPOINT)
    const collapseOnDesktop = () => {
      if (query.matches) setIsExpanded(false)
    }

    collapseOnDesktop()
    query.addEventListener('change', collapseOnDesktop)
    return () => query.removeEventListener('change', collapseOnDesktop)
  }, [])

  // A clearly speech-led programme (e.g. "News & Talk") usually leaves a stale
  // song in the feed, so suppress track details during talk and show programme
  // context instead. The trust/freshness filtering already lives in the hook.
  const nowPlayingTrack = track && !isSpeechProgramme(currentShow?.genre) ? track : null
  const nowPlayingLine = nowPlayingTrack ? formatNowPlayingLine(nowPlayingTrack) : null

  // Debounce + change-gate the screen-reader announcement so rapid or flapping
  // updates are not read out disruptively; the visible line is never debounced.
  useEffect(() => {
    if (isSameTrack(announcedTrack, nowPlayingTrack)) return
    const timer = window.setTimeout(() => setAnnouncedTrack(nowPlayingTrack), NOW_PLAYING_ANNOUNCE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [nowPlayingTrack, announcedTrack])

  // The programme name is the stable station context. When a trusted track is
  // available it becomes the primary line and the programme moves to the
  // secondary context line, so the two lines never repeat the same heading. When
  // no programme is scheduled we fall back to the station name.
  const programmeTitle = currentShow ? currentShow.name : STATION_CONFIG.name
  const primaryTitle = nowPlayingLine ?? programmeTitle

  // Whether the station is broadcasting live right now: a scheduled programme or
  // a live track both qualify, so the LIVE indicator can show even off-schedule.
  const isLiveContext = Boolean(currentShow) || Boolean(nowPlayingTrack)

  // Broadcast window for the current programme, e.g. "18:00–22:00".
  const broadcastTimes = currentSlot ? `${currentSlot.startTime}–${currentSlot.endTime}` : null

  // Transient playback status that temporarily replaces the secondary line.
  const statusLine =
    status === 'error'
      ? "Can't connect — press retry"
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'buffering'
          ? 'Buffering…'
          : null

  // Default secondary line when playback is idle or playing. With a track on the
  // primary line this carries the programme context; otherwise it falls back to
  // the broadcast times, a neutral "Live radio" indicator, or the station
  // tagline — never a fabricated track.
  const secondaryDefault = nowPlayingLine
    ? currentShow
      ? programmeTitle
      : 'Live radio'
    : currentShow
      ? broadcastTimes ?? 'Live radio'
      : STATION_CONFIG.tagline

  // Main control acts as play / stop-while-loading / pause / retry. It is never
  // disabled, so a stuck connection can always be stopped.
  const mainActionLabel =
    status === 'error'
      ? `Retry ${STATION_CONFIG.name}`
      : status === 'connecting'
        ? `Stop connecting to ${STATION_CONFIG.name}`
        : status === 'buffering'
          ? `Stop ${STATION_CONFIG.name}`
          : status === 'playing'
            ? `Pause ${STATION_CONFIG.name}`
            : `Play ${STATION_CONFIG.name} live`

  // Polite screen-reader announcement; empty while idle so nothing is read on load.
  const liveRegionMessage =
    status === 'error'
      ? `${STATION_CONFIG.name} stream unavailable. Press retry to try again.`
      : status === 'connecting'
        ? `Connecting to ${STATION_CONFIG.name}`
        : status === 'buffering'
          ? 'Buffering stream'
          : status === 'playing'
            ? announcedTrack
              ? `Now playing ${formatNowPlayingAnnouncement(announcedTrack)}${currentShow ? `, ${currentShow.name}` : ''}`
              : `Playing ${currentShow ? currentShow.name : STATION_CONFIG.name}`
            : ''

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={`${STATION_CONFIG.name} player`}
      className="sundown-player fixed bottom-0 left-0 right-0 z-50"
    >
      {/* MOBILE expanded details — an overlay sheet anchored to the top of the
          compact bar. Absolutely positioned so it never pushes page content, and
          only present on phone widths. */}
      <div
        id="player-details-panel"
        className={cn('absolute inset-x-0 bottom-full sm:hidden', !isExpanded && 'hidden')}
      >
        <div className="container mx-auto sundown-player-inner pb-2">
          <div className="max-h-[70vh] overflow-y-auto rounded-xl border border-player-border bg-player-surface-raised px-4 py-4 shadow-xl">
            <div className="flex items-start gap-3">
              <PlayerArtwork show={currentShow} className="h-14 w-14" />
              <div className="min-w-0 flex-1">
                {isLiveContext && (
                  <div className="mb-1">
                    <LiveBadge />
                  </div>
                )}
                {/* Full, non-truncated primary line — the compact bar truncates
                    long track/programme names, so the expanded view shows them in
                    full. */}
                <p className="text-sm font-semibold leading-snug tracking-tight text-player-foreground">
                  {primaryTitle}
                </p>
                {/* With a track on the primary line, name the programme providing
                    it as context so the two never duplicate the same heading. */}
                {nowPlayingLine && (
                  <p className="mt-0.5 text-xs text-player-muted-foreground">
                    {currentShow ? programmeTitle : 'Live radio'}
                  </p>
                )}
                {currentShow?.genre && (
                  <p className="mt-0.5 text-xs text-player-muted-foreground">{currentShow.genre}</p>
                )}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-2 text-xs text-player-muted-foreground">
              <Clock className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span>{broadcastTimes ? `On air ${broadcastTimes}` : STATION_CONFIG.tagline}</span>
            </div>

            <div className="mt-3 border-t border-player-border pt-3">
              <VolumeControl
                volume={volume}
                isMuted={isMuted}
                setVolume={setVolume}
                toggleMute={toggleMute}
                muteClassName="h-10 w-10"
                sliderWrapClassName="flex-1"
                showPercentage
              />
            </div>
          </div>
        </div>
      </div>

      <div className="container mx-auto sundown-player-inner">
        {/* MOBILE — phone-first compact bar: small artwork + programme label as a
            single large expand target, with a prominent play/pause control. */}
        <div className="flex items-center gap-2 py-2.5 sm:hidden">
          <button
            type="button"
            onClick={() => setIsExpanded((expanded) => !expanded)}
            aria-expanded={isExpanded}
            aria-controls="player-details-panel"
            className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
          >
            <PlayerArtwork show={currentShow} className="h-12 w-12" />
            {/* The primary line (live track when available, else programme) takes
                top priority and the full width; the LIVE state and context move
                to the secondary line so long titles get as much room as possible
                before truncating. */}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-semibold leading-tight tracking-tight text-player-foreground">
                {primaryTitle}
              </span>
              <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs leading-tight">
                {isLiveContext && <LiveBadge />}
                <SecondaryLine
                  hasError={hasError}
                  isLoading={isLoading}
                  isPlaying={isPlaying}
                  statusLine={statusLine}
                  secondaryText={secondaryDefault}
                />
              </span>
            </span>
            <span className="flex-shrink-0 text-player-muted-foreground" aria-hidden="true">
              {isExpanded ? <CaretDown className="h-4 w-4" /> : <CaretUp className="h-4 w-4" />}
            </span>
          </button>

          <MainControl
            onClick={togglePlay}
            label={mainActionLabel}
            isActive={isActive}
            isLoading={isLoading}
            isPlaying={isPlaying}
            hasError={hasError}
            className="h-12 w-12"
          />
        </div>

        {/* DESKTOP/TABLET — balanced three zones: the centre column is auto-sized
            and the side columns share the remaining width equally, so the primary
            control is always centred regardless of programme-name length. */}
        <div className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 py-3 sm:grid">
          {/* LEFT — artwork, LIVE state, primary line (track or programme) and context */}
          <div className="flex min-w-0 items-center gap-3">
            <PlayerArtwork show={currentShow} className="h-12 w-12" />
            <div className="flex min-w-0 flex-col">
              <div className="flex min-w-0 items-center gap-2">
                {isLiveContext && <LiveBadge />}
                <span className="truncate text-sm font-semibold leading-tight tracking-tight text-player-foreground lg:text-base">
                  {primaryTitle}
                </span>
              </div>
              <div className="mt-0.5 text-xs leading-tight">
                <SecondaryLine
                  hasError={hasError}
                  isLoading={isLoading}
                  isPlaying={isPlaying}
                  statusLine={statusLine}
                  secondaryText={secondaryDefault}
                />
              </div>
            </div>
          </div>

          {/* CENTRE — single, prominent play / pause / loading / retry control */}
          <div className="justify-self-center">
            <MainControl
              onClick={togglePlay}
              label={mainActionLabel}
              isActive={isActive}
              isLoading={isLoading}
              isPlaying={isPlaying}
              hasError={hasError}
              className="h-12 w-12"
            />
          </div>

          {/* RIGHT — mute and volume (playback behaviour unchanged) */}
          <VolumeControl
            volume={volume}
            isMuted={isMuted}
            setVolume={setVolume}
            toggleMute={toggleMute}
            className="justify-end"
            muteClassName="h-9 w-9"
            sliderWrapClassName="hidden w-24 md:block lg:w-28"
          />
        </div>
      </div>

      {/* Live status for screen readers — polite so it doesn't interrupt */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {liveRegionMessage}
      </span>
    </div>
  )
}
