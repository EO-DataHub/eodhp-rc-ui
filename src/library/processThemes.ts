import type React from 'react'
import type { BadgeProps } from '@radix-ui/themes'
import VegetationIcon from '@material-design-icons/svg/outlined/grass.svg?react'
import WaterIcon from '@material-design-icons/svg/outlined/water_drop.svg?react'
import FireIcon from '@material-design-icons/svg/outlined/local_fire_department.svg?react'
import LandCoverIcon from '@material-design-icons/svg/outlined/layers.svg?react'
import UtilityIcon from '@material-design-icons/svg/outlined/build.svg?react'
import type { ProcessRecord } from '@/types'

export interface ProcessTheme {
  /** The keyword stored on catalogue records. The API matches it exactly. */
  tag: string
  /** The name users see. */
  label: string
  /**
   * The Radix colour for the theme's badge and button. These avoid red, green and amber, which
   * the app uses for errors, success and warnings.
   */
  color: NonNullable<BadgeProps['color']>
  Icon: React.FC<React.SVGProps<SVGSVGElement>>
}

/**
 * The theme tags recommended for processes catalogue records. Each record's first keyword should
 * be one of these. Keep this list the same as the one in the workflow-catalogue repo's
 * docs/guides/adding-records.md.
 */
export const PROCESS_THEMES: ProcessTheme[] = [
  { tag: 'vegetation', label: 'Vegetation', color: 'grass', Icon: VegetationIcon },
  { tag: 'water', label: 'Water', color: 'cyan', Icon: WaterIcon },
  { tag: 'fire', label: 'Fire', color: 'tomato', Icon: FireIcon },
  { tag: 'land-cover', label: 'Land cover', color: 'brown', Icon: LandCoverIcon },
  { tag: 'utility', label: 'Utilities', color: 'gray', Icon: UtilityIcon },
]

/**
 * A process's theme: the first of its keywords that is a recommended theme, if any. Keyword order
 * decides, so a record tagged ['water', 'vegetation'] is a water process.
 */
export const processThemeOf = (process: ProcessRecord): ProcessTheme | undefined => {
  for (const keyword of process.properties?.keywords ?? []) {
    const theme = PROCESS_THEMES.find(({ tag }) => tag === keyword)
    if (theme) return theme
  }
  return undefined
}

/** The recommended themes that at least one of the processes has, in list order. */
export const themesOf = (processes: ProcessRecord[]): ProcessTheme[] => {
  const tags = new Set(processes.map((process) => processThemeOf(process)?.tag))
  return PROCESS_THEMES.filter((theme) => tags.has(theme.tag))
}
