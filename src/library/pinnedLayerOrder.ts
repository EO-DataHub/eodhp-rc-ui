/**
 * Pinned items are stored bottom-to-top: the last item is drawn on top of the map.
 * The Pinned Items tab lists them in reverse so the top of the list is the top layer.
 */

export const pinnedLayerId = (pinId: string) => `pinned-item-${pinId}`

const PINNED_SOURCE_PREFIX = 'pinned-source-'

/** Source ids let map errors, which name the source, be matched back to the pinned item. */
export const pinnedSourceId = (pinId: string) => `${PINNED_SOURCE_PREFIX}${pinId}`

export const pinIdFromSourceId = (sourceId: string | undefined) =>
  sourceId?.startsWith(PINNED_SOURCE_PREFIX)
    ? sourceId.slice(PINNED_SOURCE_PREFIX.length)
    : undefined

/** Layers of the workflow outputs shown from the run panel, by their runOutputKey. */
export const runOutputLayerId = (key: string) => `run-output-${key}`

const RUN_OUTPUT_SOURCE_PREFIX = 'run-output-source-'

export const runOutputSourceId = (key: string) => `${RUN_OUTPUT_SOURCE_PREFIX}${key}`

/** The store's tile error key for a shown output, apart from the pin ids. */
export const runOutputTileErrorKey = (key: string) => `run-output:${key}`

/**
 * The store's tile error key for the map source: the pin id of a pinned item, or
 * runOutputTileErrorKey for a shown output. Undefined for other sources.
 */
export const tileErrorKeyFromSourceId = (sourceId: string | undefined) => {
  if (sourceId?.startsWith(RUN_OUTPUT_SOURCE_PREFIX)) {
    return runOutputTileErrorKey(sourceId.slice(RUN_OUTPUT_SOURCE_PREFIX.length))
  }
  return pinIdFromSourceId(sourceId)
}

/** Moves the item with `fromPinId` to where `toPinId` is. Works the same on the reversed list. */
export const movePinnedItem = <T extends { pinId?: string }>(
  items: T[],
  fromPinId: string,
  toPinId: string,
): T[] => {
  const fromIndex = items.findIndex((item) => item.pinId === fromPinId)
  const toIndex = items.findIndex((item) => item.pinId === toPinId)
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return items

  const reordered = [...items]
  const [moved] = reordered.splice(fromIndex, 1)
  reordered.splice(toIndex, 0, moved)
  return reordered
}

/**
 * An invisible layer added before the search footprints, hover outline and drawn area. Pinned layers
 * stack directly under it, so those overlays (added later, so above it) stay visible over imagery.
 */
export const PINNED_LAYERS_ANCHOR_ID = 'pinned-items-anchor'

/**
 * An invisible layer added before the pinned anchor. The shown run outputs stack directly under it,
 * so they are drawn below every pinned layer.
 */
export const RUN_OUTPUTS_ANCHOR_ID = 'run-outputs-anchor'

/**
 * Returns the moves needed to stack the map's pinned layers in `desiredIds` order (bottom-to-top),
 * directly under the anchor layer, as [layerId, beforeId] pairs for `map.moveLayer`.
 * Returns no moves when the layers are already in place, which stops a restack loop on `styledata`.
 */
export const getPinnedLayerMoves = (
  mapLayerOrder: string[],
  desiredIds: string[],
  anchorId: string = PINNED_LAYERS_ANCHOR_ID,
): [string, string][] => {
  const anchorIndex = mapLayerOrder.indexOf(anchorId)
  if (anchorIndex === -1) return []

  const present = desiredIds.filter((id) => mapLayerOrder.includes(id))
  const underAnchor = mapLayerOrder.slice(anchorIndex - present.length, anchorIndex)
  if (underAnchor.join('\n') === present.join('\n')) return []

  // Moving each layer to just under the anchor, bottom first, leaves them in order
  return present.map((id) => [id, anchorId])
}
