import {
  getDefaultCollectionRender,
  getItemRenderOptions,
  resolveTilesUrl,
} from './collectionRenderingConfig'
import type { Item, StacRender } from '@/types'

/**
 * The workflow run a workflow output item belongs to, from its catalogue self link:
 * `.../processing-results/.../collections/{run}/items/{id}`. Runs on the same input make outputs
 * with the same item id, so the run tells them apart.
 */
const workflowRunOf = (item: Item) => {
  const self = item.links?.find((link) => link.rel === 'self')?.href
  return self?.match(/\/processing-results\/(?:.+\/)?collections\/([^/]+)\/items\/[^/]+\/?$/)?.[1]
}

/**
 * Whether `pin`, pinned from the finder, holds the workflow output `output`: the same item from
 * the same run, in any render. The run panel counts such a pin as the output's pin, without
 * changing it.
 */
export const isFinderPinOf = (pin: Item, output: Item) =>
  !pin.runOutputKey && pin.id === output.id && workflowRunOf(pin) === workflowRunOf(output)

/**
 * A pinned item's id: the item and the render it is shown with, and for a workflow output, the
 * run it came from.
 */
export const getPinnedItemId = (item: Item, collectionRender: StacRender) => {
  const id = [item.id, collectionRender.id].join('-')
  const run = workflowRunOf(item)
  return run ? `${id}@${run}` : id
}

/**
 * Brings pinned items saved by an earlier version of the application up to date with the
 * current render configuration.
 *
 * A pinned item is saved with its render and its tiles URL. If the configuration changes,
 * the saved render can be out of date or gone. For example, items pinned before a collection
 * had any renders keep the placeholder render, whose tiles TiTiler refuses. Each item gets the
 * current definition of its render, by id. Without a match it gets the collection's first
 * render, as in a permalink. Then its tiles URL and pin id are worked out again.
 *
 * Two pins can end up with the same render. Only the first of them is kept.
 */
export function refreshPinnedItems(items: Item[]): Item[] {
  const seen = new Set<string>()
  const refreshed: Item[] = []
  for (const item of items) {
    const isUserCollection = item.isUserCollection ?? false
    const collection = item.collectionRef ?? { id: item.collection }
    const savedId = item.render?.id
    const fromCollection = getDefaultCollectionRender(collection, isUserCollection, savedId)
    // A collection with no renders offers its items' own renders, so a pin can be saved with one
    const fromItem =
      savedId && fromCollection.id !== savedId
        ? getItemRenderOptions(item).find((option) => option.id === savedId)
        : undefined
    const render = fromItem ?? fromCollection
    const pinId = getPinnedItemId(item, render)
    if (seen.has(pinId)) continue
    seen.add(pinId)
    refreshed.push({
      ...item,
      pinId,
      render,
      tilesUrl: resolveTilesUrl(item, render) ?? '',
    })
  }
  return refreshed
}
