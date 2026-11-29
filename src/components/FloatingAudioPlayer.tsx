import { Play, Pause, SpeakerHigh, SpeakerSlash, SpinnerGap, ArrowClockwise, WarningCircle, Radio } from '@phosphor-icons/react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { useAudioPlayer } from './AudioPlayerContext'
import { STATION_CONFIG } from '@/data/config'
import { useCurrentShow } from '@/hooks/use-current-show'
import SoundWave from './SoundWave'

// Fallback artwork tint used when the current programme has no colour of its own
// (keeps the left zone branded even during an off-schedule gap).
const FALLBACK_ARTWORK_COLOR = 'oklch(0.38 0.15 285)'

export default function FloatingAudioPlayer() {
  const { status, isPlaying, isLoading, isActive, hasError, volume, isMuted, togglePlay, setVolume, toggleMute } = useAudioPlayer()
  const { currentShow, currentSlot } = useCurrentShow()

  // The programme name is the single most important label, shown exactly once in
  // the left zone. When nothing is scheduled we fall back to the station name so
  // the bar always has a primary title — but we never show both at once, which is
  // what previously made "Sundown Radio" and the programme name feel redundant.
  const primaryTitle = currentShow ? currentShow.name : STATION_CONFIG.name

  // Broadcast window for the current programme, e.g. "18:00–22:00".
  const broadcastTimes = currentSlot ? `${currentSlot.startTime}–${currentSlot.endTime}` : null

  // Transient playback status that temporarily replaces the secondary line. It
  // never repeats the programme name — that is already shown above, and the
  // central control plus the LIVE badge communicate playback and broadcast state.
  const statusLine =
    status === 'error'
      ? "Can't connect — press retry"
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'buffering'
          ? 'Buffering…'
          : null

  // Default secondary line when playback is idle or playing: the broadcast times
  // for the current programme, or the station tagline when off schedule.
  const secondaryDefault = currentShow ? broadcastTimes : STATION_CONFIG.tagline

  // Main control acts as play / stop-while-loading / pause / retry. It is never
  // disabled, so a stuck connection can always be stopped and the listener is
  // never trapped.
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
            ? `Playing ${currentShow ? currentShow.name : STATION_CONFIG.name}`
            : ''

  return (
    <div
      role="region"
      aria-label={`${STATION_CONFIG.name} player`}
      className="sundown-player fixed bottom-0 left-0 right-0 z-50"
    >
      <div className="container mx-auto px-4 sm:px-6 lg:px-8">
        {/* Three balanced zones: the centre column is auto-sized and the side
            columns share the remaining width equally, so the primary control is
            always centred regardless of how long the programme name is. */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 py-2.5 sm:py-3">

          {/* LEFT — programme artwork, LIVE state, programme name and times */}
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="relative hidden h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg border border-player-border shadow-sm sm:block"
              style={{ backgroundColor: currentShow?.color ?? FALLBACK_ARTWORK_COLOR }}
              aria-hidden="true"
            >
              {currentShow?.image ? (
                <img src={currentShow.image} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-white">
                  <Radio weight="fill" className="h-6 w-6" />
                </span>
              )}
            </div>

            <div className="flex min-w-0 flex-col">
              <div className="flex min-w-0 items-center gap-2">
                {currentShow && (
                  <span
                    className="inline-flex items-center gap-1 rounded bg-player-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-player-accent-foreground flex-shrink-0"
                    aria-label="Station is broadcasting live"
                  >
                    <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-player-accent-foreground opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-player-accent-foreground" />
                    </span>
                    LIVE
                  </span>
                )}
                <span className="truncate text-sm font-semibold leading-tight tracking-tight text-player-foreground lg:text-base">
                  {primaryTitle}
                </span>
              </div>

              <div className="mt-0.5 text-xs leading-tight">
                {hasError ? (
                  <span className="inline-flex items-center gap-1 text-player-destructive">
                    <WarningCircle weight="fill" className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
                    {statusLine}
                  </span>
                ) : isLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-player-muted-foreground">
                    <SpinnerGap className="h-3 w-3 flex-shrink-0 animate-spin" aria-hidden="true" />
                    {statusLine}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-player-muted-foreground">
                    {isPlaying && (
                      <span className="text-player-accent">
                        <SoundWave />
                      </span>
                    )}
                    <span className="truncate">{secondaryDefault}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* CENTRE — single, prominent play / pause / loading / retry control */}
          <div className="justify-self-center">
            <Button
              size="icon"
              onClick={togglePlay}
              aria-label={mainActionLabel}
              aria-pressed={isActive}
              aria-busy={isLoading}
              className="h-11 w-11 rounded-full bg-player-accent text-player-accent-foreground shadow-lg transition-colors hover:bg-player-accent-hover focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface sm:h-12 sm:w-12"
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
          </div>

          {/* RIGHT — mute and volume (playback behaviour unchanged) */}
          <div className="flex items-center justify-end gap-2">
            <Button
              size="icon"
              variant="ghost"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              aria-pressed={isMuted}
              className="h-9 w-9 text-player-muted-foreground hover:bg-player-border hover:text-player-foreground focus-visible:ring-2 focus-visible:ring-player-accent focus-visible:ring-offset-2 focus-visible:ring-offset-player-surface"
            >
              {isMuted ? (
                <SpeakerSlash className="h-4 w-4" aria-hidden="true" />
              ) : (
                <SpeakerHigh className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>

            <div className="hidden w-24 md:block lg:w-28" aria-label="Volume control">
              <Slider
                value={[isMuted ? 0 : volume * 100]}
                onValueChange={(value) => setVolume(value[0] / 100)}
                max={100}
                step={1}
                aria-label="Volume"
                className="cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live status for screen readers — polite so it doesn't interrupt */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {liveRegionMessage}
      </span>
    </div>
  )
}
