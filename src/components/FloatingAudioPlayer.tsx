import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Play, Pause, SpeakerHigh, SpeakerSlash, SpinnerGap, ArrowClockwise, WarningCircle, CaretUp, Clock, X, Microphone, MusicNotes, ArrowRight } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { resolveAssetUrl } from '@/lib/asset-url'
import type { Show, NowPlayingTrack } from '@/types'
import { useAudioPlayer, type PlaybackStatus } from './AudioPlayerContext'
import { STATION_CONFIG } from '@/data/config'
import { useCurrentShow } from '@/hooks/use-current-show'
import { useNowPlaying } from '@/hooks/use-now-playing'
import { getPresentersByIds } from '@/data/presenters'
import { formatNowPlayingAnnouncement, formatNowPlayingLine, isSameTrack, isSpeechProgramme } from '@/lib/now-playing'
import stationArtwork from '@/assets/images/sundown-radio-logo.png'
import SoundWave from './SoundWave'

// Settle delay before a changed track is announced to screen readers. Rapid or
// flapping feed updates within this window are coalesced so the polite live
// region is never read out disruptively; the visible line still updates at once.
const NOW_PLAYING_ANNOUNCE_DELAY_MS = 3500

// Accessible label for the main control, shared by the compact bar and the
// expanded panel so both describe the same real playback state. The control is
// never disabled: while connecting or buffering it reads as a stop action so a
// stuck connection can always be cancelled.
function getMainActionLabel(status: PlaybackStatus): string {
  switch (status) {
    case 'error':
      return `Retry ${STATION_CONFIG.name}`
    case 'connecting':
      return `Stop connecting to ${STATION_CONFIG.name}`
    case 'buffering':
      return `Stop ${STATION_CONFIG.name}`
    case 'playing':
      return `Pause ${STATION_CONFIG.name}`
    default:
      return `Play ${STATION_CONFIG.name} live`
  }
}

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

// The expanded "full player" surface shown inside the Drawer. It turns the
// compact bar into a gateway to a richer on-air experience — larger artwork, the
// full programme title, description, presenters, broadcast window, the current
// track and a bounded "recently played" list — while reusing the shared playback
// and volume controls so opening it never creates a second audio element or
// restarts the stream. Every block is grounded: it renders only when the backing
// data exists, so the panel degrades gracefully when a programme, presenter
// details or track metadata are unavailable.
function ExpandedPlayerPanel({
  show,
  broadcastTimes,
  primaryTitle,
  nowPlayingLine,
  programmeTitle,
  isLiveContext,
  recentTracks,
  onNavigate,
}: {
  show: Show | null
  broadcastTimes: string | null
  primaryTitle: string
  nowPlayingLine: string | null
  programmeTitle: string
  isLiveContext: boolean
  recentTracks: NowPlayingTrack[]
  onNavigate: () => void
}) {
  // Read the shared playback state so the expanded controls drive the exact same
  // audio element as the compact bar — no duplicate player, always in sync.
  const { status, isPlaying, isLoading, isActive, hasError, volume, isMuted, togglePlay, setVolume, toggleMute } = useAudioPlayer()
  const presenters = show ? getPresentersByIds(show.presenters) : []

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-5 pb-6 pt-1">
        <div className="flex items-center justify-between gap-3">
          <DrawerDescription className="text-xs uppercase tracking-wide text-player-muted-foreground">
            Full player · {STATION_CONFIG.name}
          </DrawerDescription>
          <DrawerClose asChild>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Close full player"
              className="flex-shrink-0 text-player-muted-foreground hover:bg-player-border hover:text-player-foreground focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </DrawerClose>
        </div>

        {/* Hero — large artwork + the full, non-truncated primary line, which
            doubles as the dialog's accessible heading (DrawerTitle). */}
        <div className="flex items-start gap-4">
          <PlayerArtwork show={show} className="h-24 w-24 sm:h-28 sm:w-28" />
          <div className="min-w-0 flex-1">
            {isLiveContext && (
              <div className="mb-1.5">
                <LiveBadge />
              </div>
            )}
            <DrawerTitle className="text-lg font-semibold leading-snug tracking-tight text-player-foreground">
              {primaryTitle}
            </DrawerTitle>
            {/* With a track on the primary line, name the programme providing it
                as context so the two never duplicate the same heading. */}
            {nowPlayingLine && (
              <p className="mt-1 text-sm text-player-muted-foreground">
                {show ? programmeTitle : 'Live radio'}
              </p>
            )}
            {show?.genre && (
              <p className="mt-1 text-xs uppercase tracking-wide text-player-muted-foreground">{show.genre}</p>
            )}
          </div>
        </div>

        {/* On-air window, or the station tagline when nothing is scheduled */}
        <div className="flex items-center gap-2 text-sm text-player-muted-foreground">
          <Clock className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span>{broadcastTimes ? `On air ${broadcastTimes}` : STATION_CONFIG.tagline}</span>
        </div>

        {/* Shared playback + volume — same context, so no restart on toggle */}
        <div className="flex items-center gap-4 border-y border-player-border py-4">
          <MainControl
            onClick={togglePlay}
            label={getMainActionLabel(status)}
            isActive={isActive}
            isLoading={isLoading}
            isPlaying={isPlaying}
            hasError={hasError}
            className="h-14 w-14"
          />
          <VolumeControl
            volume={volume}
            isMuted={isMuted}
            setVolume={setVolume}
            toggleMute={toggleMute}
            className="flex-1"
            muteClassName="h-10 w-10"
            sliderWrapClassName="flex-1"
            showPercentage
          />
        </div>

        {/* Programme description */}
        {show?.description && (
          <p className="text-sm leading-relaxed text-player-muted-foreground">{show.description}</p>
        )}

        {/* Regular schedule, when the programme publishes one */}
        {show?.schedule && (
          <p className="text-xs text-player-muted-foreground">
            <span className="font-semibold text-player-foreground">Schedule: </span>
            {show.schedule}
          </p>
        )}

        {/* Presenters — only when the programme actually names any */}
        {presenters.length > 0 && (
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-player-muted-foreground">
              <Microphone className="h-4 w-4" aria-hidden="true" />
              {presenters.length === 1 ? 'Presenter' : 'Presenters'}
            </h3>
            <ul className="flex flex-col gap-1">
              {presenters.map((presenter) => (
                <li key={presenter.id}>
                  <Link
                    to={`/presenters/${presenter.id}`}
                    onClick={onNavigate}
                    className="flex items-center gap-3 rounded-lg p-2 hover:bg-player-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
                  >
                    <img
                      src={resolveAssetUrl(presenter.image)}
                      alt=""
                      className="h-10 w-10 flex-shrink-0 rounded-full border border-player-border object-cover"
                      loading="lazy"
                      decoding="async"
                      draggable={false}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-player-foreground">{presenter.name}</span>
                      {presenter.role && (
                        <span className="block truncate text-xs text-player-muted-foreground">{presenter.role}</span>
                      )}
                    </span>
                    <ArrowRight className="h-4 w-4 flex-shrink-0 text-player-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Recently played — grounded, observed tracks only; empty by default */}
        {recentTracks.length > 0 && (
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-player-muted-foreground">
              <MusicNotes className="h-4 w-4" aria-hidden="true" />
              Recently played
            </h3>
            <ul className="flex flex-col gap-1.5">
              {recentTracks.map((item, index) => (
                <li key={`${item.artist ?? ''}-${item.title}-${index}`} className="truncate text-sm text-player-muted-foreground">
                  {formatNowPlayingLine(item)}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Link to the full programme page */}
        {show && (
          <Link
            to={`/shows/${show.id}`}
            onClick={onNavigate}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-player-border px-4 py-2.5 text-sm font-medium text-player-foreground hover:bg-player-surface-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
          >
            View programme details
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  )
}

export default function FloatingAudioPlayer() {
  const { status, isPlaying, isLoading, isActive, hasError, volume, isMuted, togglePlay, setVolume, toggleMute } = useAudioPlayer()
  const { currentShow, currentSlot } = useCurrentShow()
  // Live track metadata, polled independently of the audio stream (see
  // useNowPlaying / docs/now-playing-metadata.md). Inert unless a trustworthy
  // feed is configured, in which case `track` is the current, trusted song and
  // `history` is the bounded list of recently observed tracks.
  const { track, history } = useNowPlaying()
  // Opening the expanded "full player" Drawer reveals richer, lower-priority
  // context (description, presenters, schedule, recent tracks) on every width.
  // It shares the same playback context, so expanding/collapsing never touches
  // the audio element or the compact bar's playback.
  const [isExpanded, setIsExpanded] = useState(false)
  // Debounced copy of the track used only for the screen-reader announcement, so
  // rapid feed changes do not produce disruptive readouts (the visible line
  // updates immediately).
  const [announcedTrack, setAnnouncedTrack] = useState<NowPlayingTrack | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Publish the collapsed bar height as --player-height so page content reserves
  // exactly enough space to clear the fixed bar — and keeps clearing it across
  // text zoom, orientation changes, breakpoint swaps and the bottom safe-area
  // inset. The expanded panel is a portal Drawer, so it is outside this root and
  // never contributes to the measured height.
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

  // A clearly speech-led programme (e.g. "News & Talk") usually leaves a stale
  // song in the feed, so suppress track details during talk and show programme
  // context instead. The trust/freshness filtering already lives in the hook.
  const nowPlayingTrack = track && !isSpeechProgramme(currentShow?.genre) ? track : null
  const nowPlayingLine = nowPlayingTrack ? formatNowPlayingLine(nowPlayingTrack) : null

  // Recently played list for the expanded panel: the hook's grounded history
  // minus the track currently shown, and suppressed entirely during speech-led
  // programmes. Empty when no feed is configured, so the section simply hides.
  const recentTracks = isSpeechProgramme(currentShow?.genre)
    ? []
    : history.filter((item) => !isSameTrack(item, nowPlayingTrack))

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
  const mainActionLabel = getMainActionLabel(status)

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
      <Drawer open={isExpanded} onOpenChange={setIsExpanded}>
        <div className="container mx-auto sundown-player-inner">
          {/* MOBILE — phone-first compact bar: small artwork + programme label as
              a single large expand target that opens the full player, with a
              prominent play/pause control alongside. */}
          <div className="flex items-center gap-2 py-2.5 sm:hidden">
            <DrawerTrigger asChild>
              <button
                type="button"
                className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
              >
                <span className="sr-only">Open full player: </span>
                <PlayerArtwork show={currentShow} className="h-12 w-12" />
                {/* The primary line (live track when available, else programme)
                    takes top priority and the full width; the LIVE state and
                    context move to the secondary line so long titles get as much
                    room as possible before truncating. */}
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
                <CaretUp className="h-4 w-4 flex-shrink-0 text-player-muted-foreground" aria-hidden="true" />
              </button>
            </DrawerTrigger>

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

          {/* DESKTOP/TABLET — balanced three zones: the centre column is
              auto-sized and the side columns share the remaining width equally,
              so the primary control is always centred regardless of
              programme-name length. */}
          <div className="hidden grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 py-3 sm:grid">
            {/* LEFT — artwork, LIVE state, primary line and context, as a single
                expand target that opens the full player. */}
            <DrawerTrigger asChild>
              <button
                type="button"
                className="flex min-w-0 items-center gap-3 rounded-lg px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
              >
                <span className="sr-only">Open full player: </span>
                <PlayerArtwork show={currentShow} className="h-12 w-12" />
                <span className="flex min-w-0 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    {isLiveContext && <LiveBadge />}
                    <span className="truncate text-sm font-semibold leading-tight tracking-tight text-player-foreground lg:text-base">
                      {primaryTitle}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs leading-tight">
                    <SecondaryLine
                      hasError={hasError}
                      isLoading={isLoading}
                      isPlaying={isPlaying}
                      statusLine={statusLine}
                      secondaryText={secondaryDefault}
                    />
                  </span>
                </span>
                <CaretUp className="h-4 w-4 flex-shrink-0 text-player-muted-foreground" aria-hidden="true" />
              </button>
            </DrawerTrigger>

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

        {/* Expanded full player — a portal Drawer (outside the measured root) that
            reuses the dark player surface. Modal, so it traps focus and closes on
            Escape, the overlay, or the close control, and returns focus to the
            expand trigger; playback keeps running behind it. */}
        <DrawerContent className="sundown-player border-player-border bg-player-surface text-player-foreground focus:outline-none">
          <ExpandedPlayerPanel
            show={currentShow}
            broadcastTimes={broadcastTimes}
            primaryTitle={primaryTitle}
            nowPlayingLine={nowPlayingLine}
            programmeTitle={programmeTitle}
            isLiveContext={isLiveContext}
            recentTracks={recentTracks}
            onNavigate={() => setIsExpanded(false)}
          />
        </DrawerContent>
      </Drawer>

      {/* Live status for screen readers — polite so it doesn't interrupt */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {liveRegionMessage}
      </span>
    </div>
  )
}
