import type { Collection, Item, StacRender } from '@/types'
import { getDefaultCollectionRender, getItemRenderOptions } from './collectionRenderingConfig'
import { getPinnedItemId } from './pinnedItemRenders'
import { getWorkflowOutputCatalogueItemUrl } from './catalogUtils'

/**
 * What the finder store's addPinnedItem needs to put a workflow output item on the map.
 *
 * The results collection is marked as a job collection, so its tiles are sent with the workspace
 * token. The render is the collection's first render. Output collections often have none, so
 * then it is the item's first render, as the finder offers for these collections. Without
 * either, the fallback render draws the item's first COG.
 *
 * The item's self link is set to its catalogue API URL, as for items listed in the finder.
 * TiTiler reads the item from that link, and cannot read the static file the results link to.
 */
export const workflowOutputPin = (
  resultItem: Item,
  resultsCollection: unknown,
  /** The hub API origin, for example from the job's results link. */
  apiOrigin?: string,
) => {
  const results = (resultsCollection ?? {}) as Partial<Collection>
  const resultsSelfHref = results.links?.find((link) => link.rel === 'self')?.href
  const catalogueUrl = getWorkflowOutputCatalogueItemUrl(resultItem, resultsSelfHref, apiOrigin)
  const item: Item = catalogueUrl
    ? {
        ...resultItem,
        links: [
          ...(resultItem.links ?? []).filter((link) => link.rel !== 'self'),
          { rel: 'self', href: catalogueUrl, type: 'application/geo+json' },
        ],
      }
    : resultItem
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
