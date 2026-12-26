'use client'

import { useEffect, useRef } from 'react'

const QUESTION = 'You have unsaved changes. Leave without saving?'

/**
 * Asks before the person leaves with unsaved changes (FA-A.39): closing or reloading the tab, a link, "Log
 * out", and the browser's Back. The router cannot hold Back, so an extra step of the history stands under
 * the screen while there is something to lose, and Back lands on it first.
 *
 * Returns `leave`, for a screen that goes elsewhere itself after a save: it takes the extra step away.
 */
export function useLeaveGuard(dirty: boolean): { leave: (go: () => void) => void } {
  const state = useRef({ dirty, step: false, going: null as (() => void) | null })
  useEffect(() => {
    state.current.dirty = dirty
    if (dirty && !state.current.step) {
      window.history.pushState(window.history.state, '', window.location.href)
      state.current.step = true
    }
  }, [dirty])

  useEffect(() => {
    const now = state.current
    const stop = (event: Event) => { event.preventDefault(); event.stopPropagation() }
    const closing = (event: BeforeUnloadEvent) => { if (now.dirty) event.preventDefault() }
    const followed = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null
      if (!now.dirty || !(link instanceof HTMLAnchorElement) || link.target === '_blank') return
      // A link to the same screen (its tabs) goes nowhere.
      if (link.origin === window.location.origin && link.pathname === window.location.pathname) return
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (window.confirm(QUESTION)) now.dirty = false
      else stop(event)
    }
    const sent = (event: SubmitEvent) => {
      if (!now.dirty) return
      if (window.confirm(QUESTION)) now.dirty = false
      else stop(event)
    }
    const back = () => {
      if (!now.step) return
      now.step = false
      if (now.going != null) return now.going()
      if (!now.dirty || window.confirm(QUESTION)) {
        now.dirty = false
        window.history.back()
        return
      }
      window.history.pushState(window.history.state, '', window.location.href)
      now.step = true
    }
    window.addEventListener('beforeunload', closing)
    window.addEventListener('popstate', back)
    document.addEventListener('click', followed, true)
    document.addEventListener('submit', sent, true)
    return () => {
      window.removeEventListener('beforeunload', closing)
      window.removeEventListener('popstate', back)
      document.removeEventListener('click', followed, true)
      document.removeEventListener('submit', sent, true)
    }
  }, [])

  return {
    leave: go => {
      const now = state.current
      now.dirty = false
      if (!now.step) return go()
      now.going = go
      window.history.back()
    },
  }
}
