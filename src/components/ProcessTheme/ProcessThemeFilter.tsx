import React from 'react'
import { Button, Flex } from '@radix-ui/themes'
import type { ProcessTheme } from '@/library/processThemes'

interface ProcessThemeFilterProps {
  themes: ProcessTheme[]
  /** The chosen theme's tag, or null for all themes. */
  value: string | null
  onChange: (tag: string | null) => void
}

/** A row of buttons that filter processes by theme. Only one theme can be chosen at a time. */
export const ProcessThemeFilter: React.FC<ProcessThemeFilterProps> = ({
  themes,
  value,
  onChange,
}) => {
  const chip = (theme: ProcessTheme | null) => {
    const tag = theme?.tag ?? null
    const isActive = value === tag
    const Icon = theme?.Icon
    return (
      <Button
        key={tag ?? 'all'}
        type="button"
        size="1"
        radius="full"
        color={theme?.color ?? 'gray'}
        variant={isActive ? 'solid' : 'soft'}
        aria-pressed={isActive}
        onClick={() => onChange(tag)}
      >
        {Icon && <Icon width="14" height="14" fill="currentColor" aria-hidden="true" />}
        {theme?.label ?? 'All'}
      </Button>
    )
  }

  return (
    <Flex role="group" aria-label="Theme" gap="2" wrap="wrap">
      {chip(null)}
      {themes.map(chip)}
    </Flex>
  )
}
