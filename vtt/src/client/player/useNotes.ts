import { useCallback, useEffect, useRef, useState } from 'react'

const SAVE_AFTER_MS = 1500

export function useNotes(initial: string, isConnected: boolean, save: (notes: string) => boolean) {
  const [notes, setNotes] = useState(initial)
  const [isSaved, setIsSaved] = useState(true)
  const unsaved = useRef<string | null>(null)
  const saveRef = useRef(save)
  useEffect(() => { saveRef.current = save }, [save])

  const flush = useCallback(() => {
    if (unsaved.current === null || !saveRef.current(unsaved.current)) return
    unsaved.current = null
    setIsSaved(true)
  }, [])

  useEffect(() => {
    if (!isConnected || isSaved) return
    const timer = setTimeout(flush, SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [notes, isConnected, isSaved, flush])

  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [flush])

  const write = (text: string) => {
    unsaved.current = text
    setNotes(text)
    setIsSaved(false)
  }

  return { notes, isSaved, write, flush }
}
