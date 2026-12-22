import { ExclamationTriangleIcon } from '@radix-ui/react-icons'
import { Box, Callout, Link as RadixLink } from '@radix-ui/themes'
import { Link } from 'react-router-dom'
import { useLayoutEffect, useRef } from 'react'
import { useWorkspaceBalance } from '@/hooks/useWorkspaceBalance'
import { creditStatusMessage } from '@/services/accountingService'

const BANNER_HEIGHT_VAR = '--credit-banner-height'

// Tells workspace members when the current workspace has run out of credits or is past its
// allowance. Shows nothing otherwise, including while loading or on an error.
export const CreditStatusBanner = () => {
  const { data: balance } = useWorkspaceBalance()
  const status = balance ? creditStatusMessage(balance) : null
  const isShown = status !== null
  const bannerRef = useRef<HTMLDivElement>(null)

  // Pages sized to the viewport (the Finder's map and side panel) take --content-height, so
  // the banner's height is taken off it. Otherwise those pages would overflow the window.
  useLayoutEffect(() => {
    const root = document.documentElement
    const banner = bannerRef.current
    if (!banner) return
    const update = () =>
      root.style.setProperty(BANNER_HEIGHT_VAR, `${banner.getBoundingClientRect().height}px`)
    update()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(banner)
    return () => {
      observer?.disconnect()
      root.style.removeProperty(BANNER_HEIGHT_VAR)
    }
  }, [isShown])

  if (!status) return null

  return (
    <Box px="4" py="2" ref={bannerRef}>
      <Callout.Root color={status.type === 'error' ? 'red' : 'orange'} size="1" role="status">
        <Callout.Icon>
          <ExclamationTriangleIcon />
        </Callout.Icon>
        <Callout.Text>
          {status.message}{' '}
          <RadixLink asChild>
            <Link to="/accounting/credits">View credits</Link>
          </RadixLink>
        </Callout.Text>
      </Callout.Root>
    </Box>
  )
}
