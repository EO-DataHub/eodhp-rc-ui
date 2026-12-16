import type { Item } from '@/types'

/** A file of a job's result item. */
export interface ResultAsset {
  key: string
  href: string
  title?: string
  type?: string
  roles?: string[]
}

const isDataAsset = ({ roles, type }: ResultAsset) =>
  !!roles?.includes('data') || /geotiff|cloud-optimized/i.test(type ?? '')

/** A result item's files, data files first. */
export const itemAssets = (item: Item): ResultAsset[] => {
  const assets = Object.entries(item.assets ?? {}).map(
    ([key, asset]) => ({ key, ...(asset as Omit<ResultAsset, 'key'>) }) as ResultAsset,
  )
  return [...assets.filter(isDataAsset), ...assets.filter((asset) => !isDataAsset(asset))]
}

/** "01/12/2026, 14:02", in the user's time zone. */
export const formatJobStart = (started: string) =>
  new Date(started).toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/** "2 min" or "1 h 5 min"; "under a minute" below one minute. */
const durationText = (milliseconds: number) => {
  const minutes = Math.round(Math.max(0, milliseconds) / 60_000)
  if (minutes < 1) return 'under a minute'
  const hours = Math.floor(minutes / 60)
  if (hours === 0) return `${minutes} min`
  const rest = minutes % 60
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/**
 * How long a job ran, such as "took 3 min", or "running for 3 min" until it finishes. A running
 * job is timed to `now`, so the text is as of the last time it was shown.
 */
export const runTimeText = (
  started: string,
  finished: string | null | undefined,
  now = new Date(),
) => {
  const end = finished ? new Date(finished) : now
  const duration = durationText(end.getTime() - new Date(started).getTime())
  return finished ? `took ${duration}` : `running for ${duration}`
}
