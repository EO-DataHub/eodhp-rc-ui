import { useEffect, useRef, useState } from 'react'

/**
 * Whether the element has come into view, or near it, at least once. It stays true afterwards.
 * Where IntersectionObserver is not available, everything counts as visible.
 */
export const useHasBeenVisible = <T extends Element>(rootMargin = '200px') => {
  const ref = useRef<T>(null)
  const [hasBeenVisible, setHasBeenVisible] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )

  useEffect(() => {
    const element = ref.current
    if (hasBeenVisible || !element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasBeenVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasBeenVisible, rootMargin])

  return { ref, hasBeenVisible }
}
