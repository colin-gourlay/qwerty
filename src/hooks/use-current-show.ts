import { useState, useEffect } from 'react'
import { getCurrentShow } from '@/lib/schedule-utils'
import type { Show, ScheduleSlot } from '@/types'

export function useCurrentShow() {
  const [currentShow, setCurrentShow] = useState<Show | null>(null)
  const [currentSlot, setCurrentSlot] = useState<ScheduleSlot | null>(null)

  useEffect(() => {
    // Resolve the on-air programme from the authoritative schedule utility
    // rather than duplicating time-range maths here. It returns nulls when
    // nothing is scheduled, so a missing programme clears the previous one
    // instead of leaving stale state behind.
    const updateCurrentShow = () => {
      const { show, slot } = getCurrentShow()
      setCurrentShow(show)
      setCurrentSlot(slot)
    }

    updateCurrentShow()
    const interval = setInterval(updateCurrentShow, 60000)

    return () => clearInterval(interval)
  }, [])

  return { currentShow, currentSlot }
}
