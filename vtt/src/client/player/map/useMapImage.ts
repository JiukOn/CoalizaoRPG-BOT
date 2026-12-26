import { useEffect, useState } from 'react'

const RETRY_MS = 1500
const MAX_TRIES = 6

export function useMapImage(address: string | null): HTMLImageElement | null {
  const [loaded, setLoaded] = useState<{ address: string, picture: HTMLImageElement } | null>(null)

  useEffect(() => {
    if (!address) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let isActive = true

    const load = (attempt: number) => {
      const picture = new Image()
      picture.onload = () => { if (isActive) setLoaded({ address, picture }) }
      picture.onerror = () => {
        if (isActive && attempt < MAX_TRIES) timer = setTimeout(() => load(attempt + 1), RETRY_MS * attempt)
      }
      picture.src = address
    }
    load(1)

    return () => {
      isActive = false
      clearTimeout(timer)
    }
  }, [address])

  return loaded?.address === address ? loaded.picture : null
}
