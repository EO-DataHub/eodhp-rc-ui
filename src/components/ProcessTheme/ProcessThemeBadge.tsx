import React from 'react'
import { Badge, type BadgeProps } from '@radix-ui/themes'
import type { ProcessRecord } from '@/types'
import { processThemeOf } from '@/library/processThemes'

/** Shows a process's theme, or nothing if it has none. */
export const ProcessThemeBadge: React.FC<{
  process: ProcessRecord
  variant?: BadgeProps['variant']
}> = ({ process, variant = 'soft' }) => {
  const theme = processThemeOf(process)
  if (!theme) return null
  const { Icon } = theme
  return (
    <Badge size="1" variant={variant} color={theme.color}>
      <Icon width="12" height="12" fill="currentColor" aria-hidden="true" />
      {theme.label}
    </Badge>
  )
}
