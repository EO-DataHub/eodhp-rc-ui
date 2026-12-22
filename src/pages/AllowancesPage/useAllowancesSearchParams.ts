import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { parseStatusFilter, StatusFilter } from './allowanceRows'

// The status and name filters live in the query string, so a URL restores the view.
export const useAllowancesSearchParams = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = parseStatusFilter(searchParams.get('status'))
  const name = searchParams.get('name') ?? ''

  const update = useCallback(
    (key: string, value: string | undefined, replace: boolean) => {
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace },
      )
    },
    [setSearchParams],
  )

  const setStatus = useCallback(
    (value: StatusFilter) => update('status', value === 'all' ? undefined : value, false),
    [update],
  )

  // Typing replaces the history entry so each keystroke is not a step back.
  const setName = useCallback((value: string) => update('name', value, true), [update])

  return { status, name, setStatus, setName }
}
