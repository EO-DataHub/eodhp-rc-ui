import type { Collection, Item, StacRender } from '@/types'
import { getDefaultCollectionRender, getItemRenderOptions } from './collectionRenderingConfig'
import { getPinnedItemId } from './pinnedItemRenders'

/**
 * What the finder store's addPinnedItem needs to put a workflow output item on the map.
 *
 * The results collection is marked as a job collection, so its tiles are sent with the workspace
 * token. The render is the collection's first render. Output collections often have none, so
 * then it is the item's first render, as the finder offers for these collections. Without
 * either, the fallback render draws the item's first COG.
 */
export const workflowOutputPin = (item: Item, resultsCollection: unknown) => {
  const results = (resultsCollection ?? {}) as Partial<Collection>
  const collection = {
    ...results,
    id: results.id ?? item.collection,
    isJobCollection: true,
  } as Collection
  const collectionRender = getDefaultCollectionRender(collection, false)
  const render: StacRender = collectionRender.isFallback
    ? getItemRenderOptions(item)[0] ?? collectionRender
    : collectionRender

  return {
    pinId: getPinnedItemId(item, render),
    event: {
      type: 'addPinnedItem' as const,
      item,
      collection,
      collectionRender: render,
      collectionName: collection.title ?? collection.id ?? '',
      isLicenseProprietary: false,
      isUserCollection: false,
    },
  }
}
