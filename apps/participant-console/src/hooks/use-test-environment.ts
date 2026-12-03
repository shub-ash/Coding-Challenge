import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { getProblemAccessState, recordProblemAccessViolation } from '@/lib/api'
import { errorMessage, supabase } from '@/lib/supabase'

function createEventId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  // randomUUID is restricted to secure contexts in some browsers; local LAN URLs
  // can still count events by generating a UUID v4 from random bytes.
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function useTestEnvironment(
  rootRef: RefObject<HTMLDivElement | null>,
  problemId: string,
  userId: string,
  initialViolationCount: number,
  initiallyLocked: boolean,
) {
  const [incidentCount, setIncidentCount] = useState(initialViolationCount)
  const [isLocked, setIsLocked] = useState(initiallyLocked)
  const [isFullscreen, setIsFullscreen] = useState(() => document.fullscreenElement === document.documentElement)
  const [reportPending, setReportPending] = useState(false)
  const [pendingIncidentCount, setPendingIncidentCount] = useState(0)
  const [reportError, setReportError] = useState<string | null>(null)
  const [lastIncidentType, setLastIncidentType] = useState<'tab-switch' | 'fullscreen-exit' | null>(null)
  const [funnyGif, setFunnyGif] = useState<{ type: 'clipboard' | 'tab-switch'; id: number } | null>(null)
  const incidentIdsRef = useRef<string[]>([])
  const locallyReportedEventIdsRef = useRef(new Set<string>())
  const incidentCountRef = useRef(initialViolationCount)
  const isLockedRef = useRef(initiallyLocked)
  const isAwayRef = useRef(false)
  const lastFullscreenExitAtRef = useRef(0)
  const processingRef = useRef(false)
  const funnyGifIdRef = useRef(0)

  const showFunnyGif = useCallback((type: 'clipboard' | 'tab-switch') => {
    funnyGifIdRef.current += 1
    setFunnyGif({ type, id: funnyGifIdRef.current })
  }, [])

  const updateAccessState = useCallback((count: number, locked: boolean) => {
    incidentCountRef.current = count
    setIncidentCount(count)
    isLockedRef.current = locked || count >= 5
    setIsLocked(isLockedRef.current)
  }, [])

  const verifyAccessState = useCallback(async () => {
    try {
      const state = await getProblemAccessState(problemId, userId)
      updateAccessState(state.violationCount, state.isLocked)
      setReportError(null)
    } catch (error) {
      const message = errorMessage(error)
      setReportError(message)
      toast.error('Could not verify this test session. Submissions are paused; retry the integrity check.')
    }
  }, [problemId, updateAccessState, userId])

  const reportQueuedIncidents = useCallback(async () => {
    if (processingRef.current || isLockedRef.current || incidentIdsRef.current.length === 0) return
    processingRef.current = true
    setReportError(null)

    try {
      while (incidentIdsRef.current.length > 0 && !isLockedRef.current) {
        const eventId = incidentIdsRef.current[0]
        const state = await recordProblemAccessViolation(problemId, eventId)
        incidentIdsRef.current.shift()
        setPendingIncidentCount(incidentIdsRef.current.length)
        updateAccessState(state.violationCount, state.isLocked)
        if (state.isLocked) {
          incidentIdsRef.current = []
          setPendingIncidentCount(0)
        }
      }
    } catch (error) {
      const message = errorMessage(error)
      setReportError(message)
      toast.error('Could not verify this test session. Submissions are paused; retry the integrity check.')
    } finally {
      processingRef.current = false
      setPendingIncidentCount(incidentIdsRef.current.length)
      setReportPending(incidentIdsRef.current.length > 0)
    }
  }, [problemId, updateAccessState])

  const noteIncident = useCallback((type: 'tab-switch' | 'fullscreen-exit') => {
    if (isLockedRef.current) return
    const eventId = createEventId()
    incidentIdsRef.current.push(eventId)
    locallyReportedEventIdsRef.current.add(eventId)
    setPendingIncidentCount(incidentIdsRef.current.length)
    setLastIncidentType(type)
    if (type === 'tab-switch') showFunnyGif(type)
    setReportPending(true)
    void reportQueuedIncidents()
  }, [reportQueuedIncidents, showFunnyGif])

  useEffect(() => {
    if (!funnyGif) return
    const timeout = window.setTimeout(() => setFunnyGif(null), 5000)
    return () => window.clearTimeout(timeout)
  }, [funnyGif])

  useEffect(() => {
    function markAway() {
      if (isAwayRef.current) return
      isAwayRef.current = true
      if (Date.now() - lastFullscreenExitAtRef.current >= 750) noteIncident('tab-switch')
    }

    function markPresent() {
      isAwayRef.current = false
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') markAway()
      else markPresent()
    }

    function onFullscreenChange() {
      const enteredFullscreen =
        document.fullscreenElement === rootRef.current || document.fullscreenElement === document.documentElement
      setIsFullscreen(enteredFullscreen)
      if (!enteredFullscreen && wasFullscreen) {
        lastFullscreenExitAtRef.current = Date.now()
        if (!isAwayRef.current) noteIncident('fullscreen-exit')
      }
      wasFullscreen = enteredFullscreen
    }

    let wasFullscreen =
      document.fullscreenElement === rootRef.current || document.fullscreenElement === document.documentElement
    const blockClipboard = (event: Event) => {
      event.preventDefault()
      showFunnyGif('clipboard')
    }
    const blockClipboardShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const isCopyOrPaste = (event.ctrlKey || event.metaKey) && ['c', 'v', 'x'].includes(key)
      const isInsertShortcut = (event.ctrlKey && key === 'insert') || (event.shiftKey && key === 'insert')
      if (!isCopyOrPaste && !isInsertShortcut) return
      event.preventDefault()
      event.stopImmediatePropagation()
      showFunnyGif('clipboard')
    }

    document.addEventListener('copy', blockClipboard, true)
    document.addEventListener('cut', blockClipboard, true)
    document.addEventListener('paste', blockClipboard, true)
    window.addEventListener('keydown', blockClipboardShortcuts, true)
    window.addEventListener('blur', markAway)
    window.addEventListener('focus', markPresent)
    document.addEventListener('visibilitychange', onVisibilityChange)
    document.addEventListener('fullscreenchange', onFullscreenChange)

    const channel = supabase
      .channel(`problem-access-${problemId}-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'problem_access_violations',
          filter: `problem_id=eq.${problemId}`,
        },
        payload => {
          if (
            payload.new.user_id !== userId ||
            locallyReportedEventIdsRef.current.has(payload.new.event_id) ||
            isLockedRef.current
          ) {
            return
          }
          const nextCount = incidentCountRef.current + 1
          updateAccessState(nextCount, nextCount >= 5)
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'problem_access_violations',
        },
        () => void verifyAccessState(),
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED') void verifyAccessState()
      })

    return () => {
      document.removeEventListener('copy', blockClipboard, true)
      document.removeEventListener('cut', blockClipboard, true)
      document.removeEventListener('paste', blockClipboard, true)
      window.removeEventListener('keydown', blockClipboardShortcuts, true)
      window.removeEventListener('blur', markAway)
      window.removeEventListener('focus', markPresent)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      void supabase.removeChannel(channel)
    }
  }, [noteIncident, problemId, rootRef, showFunnyGif, updateAccessState, userId, verifyAccessState])

  const retryIntegrityCheck = useCallback(async () => {
    if (incidentIdsRef.current.length > 0) {
      await reportQueuedIncidents()
    } else {
      await verifyAccessState()
    }
  }, [reportQueuedIncidents, verifyAccessState])

  async function toggleFullscreen() {
    const root = rootRef.current
    if (!root) throw new Error('The test workspace is not available.')
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else {
      await root.requestFullscreen()
    }
  }

  return {
    incidentCount,
    isLocked,
    isFullscreen,
    reportPending,
    pendingIncidentCount,
    reportError,
    lastIncidentType,
    funnyGif,
    retryIntegrityCheck,
    toggleFullscreen,
  }
}
