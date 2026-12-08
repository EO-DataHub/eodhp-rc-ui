import React from 'react'
import { Badge } from '@radix-ui/themes'
import type { ProcessRecord } from '@/types'
import { processThemeOf } from '@/library/processThemes'

/** Shows a process's theme, or nothing if it has none. */
export const ProcessThemeBadge: React.FC<{ process: ProcessRecord }> = ({ process }) => {
  const theme = processThemeOf(process)
  if (!theme) return null
  const { Icon } = theme
  return (
    <Badge size="1" variant="soft" color={theme.color}>
      <Icon width="12" height="12" fill="currentColor" aria-hidden="true" />
      {theme.label}
    </Badge>
  )
}
