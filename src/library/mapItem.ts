import type { Collection, Item, StacRender } from '@/types'
import { resolveTilesUrl } from './collectionRenderingConfig'

interface MapItemOptions {
  render: StacRender
  isLicenseProprietary: boolean
  isUserCollection: boolean
  /** The name shown above the item, for example in Pinned Items */
  collectionName: string
  collection?: Collection
  /** Defaults to visible at full opacity */
  mapRender?: { visible: boolean; opacity: number }
}

/**
 * The item as the map draws it: with its tiles URL, render and map state. Pinned items and the
 * workflow outputs shown from the run panel are both built with this.
 */
export const toMapItem = (
  item: Item,
  {
    render,
    isLicenseProprietary,
    isUserCollection,
    collectionName,
    collection,
    mapRender,
  }: MapItemOptions,
): Item => ({
  ...item,
  tilesUrl: resolveTilesUrl(item, render) ?? '',
  isLicenseProprietary,
  isUserCollection,
  collectionName,
  collectionRef: collection,
  render,
  mapRender: mapRender ?? { visible: true, opacity: 1 },
})
