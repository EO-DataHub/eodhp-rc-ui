import type { Collection, Item, StacRender } from '@/types'
import {
  getCollectionRenders,
  getDefaultCollectionRender,
  getItemRenderOptions,
} from './collectionRenderingConfig'
import { getPinnedItemId } from './pinnedItemRenders'
import { getWorkflowOutputCatalogueItemUrl } from './catalogUtils'
import { toMapItem } from './mapItem'

/** The property in which the index workflows record the ID of the item they were run on. */
export const SOURCE_ITEM_ID_PROPERTY = 'eodh:source_item_id'

/** The ID of the item a workflow output was made from, if the output records it. */
export const getSourceItemId = (item: Item): string | undefined => {
  const id = (item.properties as Record<string, unknown> | undefined)?.[SOURCE_ITEM_ID_PROPERTY]
  return typeof id === 'string' && id ? id : undefined
}

/**
 * The name of a workflow output in Pinned Items: the workflow and the item it was made from, for
 * example "NDVI · S2A_MSIL2A_…". Without a known input, the workflow alone.
 */
export const workflowOutputName = (workflowTitle: string, item: Item, inputItemId?: string) =>
  [workflowTitle, getSourceItemId(item) ?? inputItemId].filter(Boolean).join(' · ')

/**
 * The input item text of a job: the one input, or the first and how many more. Undefined when
 * no input is known.
 */
export const jobInputText = (inputItemIds: readonly string[]) => {
  if (inputItemIds.length === 0) return undefined
  const more = inputItemIds.length - 1
  return more > 0 ? `${inputItemIds[0]} and ${more} more` : inputItemIds[0]
}

/** The items' footprints as one item, for the hover outline and to zoom to them all. */
export const footprintItem = (id: string, items: Item[]): Item | undefined => {
  if (items.length === 0) return undefined
  if (items.length === 1) return items[0]
  return {
    ...items[0],
    id,
    geometry: {
      type: 'GeometryCollection',
      geometries: items.map((item) => item.geometry),
    },
  } as Item
}

const asCollection = (resultsCollection: unknown, item: Item) => {
  const results = (resultsCollection ?? {}) as Partial<Collection>
  return {
    ...results,
    id: results.id ?? item.collection,
    isJobCollection: true,
  } as Collection
}

/**
 * The renders a workflow output can be drawn with: the results collection's renders, then the
 * item's own renders that the collection does not have.
 */
export const getWorkflowOutputRenders = (item: Item, resultsCollection: unknown): StacRender[] => {
  const collection = asCollection(resultsCollection, item)
  const collectionRenders = Object.entries(getCollectionRenders(collection, false)).map(
    ([id, render]) => ({ ...render, id }) as StacRender,
  )
  const ids = new Set(collectionRenders.map((render) => render.id))
  return [
    ...collectionRenders,
    ...getItemRenderOptions(item).filter((render) => !ids.has(render.id)),
  ]
}

interface WorkflowOutputPinOptions {
  /** The hub API origin, for example from the job's results link. */
  apiOrigin?: string
  /** The render to draw with. Without it, or without a match, the default render. */
  renderId?: string
  /** The name shown above the item in Pinned Items. Defaults to the results collection's title. */
  name?: string
  /** The job that made the output, for the item's runOutputKey */
  jobId?: string
}

/** "{job id}/{item id}": a workflow output's key among the shown outputs and pins. */
export const runOutputKey = (jobId: string, itemId: string) => `${jobId}/${itemId}`

/**
 * A workflow output item ready for the map (`mapItem`, for the store's showOutputs and pinOutputs),
 * and what the finder store's addPinnedItem needs to pin it.
 *
 * The results collection is marked as a job collection, so its tiles are sent with the workspace
 * token. The render is the one asked for, or the collection's first render. Output collections
 * often have none, so then it is the item's first render, as the finder offers for these
 * collections. Without either, the fallback render draws the item's first COG.
 *
 * The item's self link is set to its catalogue API URL, as for items listed in the finder.
 * TiTiler reads the item from that link, and cannot read the static file the results link to.
 */
export const workflowOutputPin = (
  resultItem: Item,
  resultsCollection: unknown,
  { apiOrigin, renderId, name, jobId }: WorkflowOutputPinOptions = {},
) => {
  const collection = asCollection(resultsCollection, resultItem)
  const resultsSelfHref = collection.links?.find((link) => link.rel === 'self')?.href
  const catalogueUrl = getWorkflowOutputCatalogueItemUrl(resultItem, resultsSelfHref, apiOrigin)
  const withKey: Item = jobId
    ? { ...resultItem, runOutputKey: runOutputKey(jobId, resultItem.id) }
    : resultItem
  const item: Item = catalogueUrl
    ? {
        ...withKey,
        links: [
          ...(resultItem.links ?? []).filter((link) => link.rel !== 'self'),
          { rel: 'self', href: catalogueUrl, type: 'application/geo+json' },
        ],
      }
    : withKey
  const chosen = renderId
    ? getWorkflowOutputRenders(item, collection).find((render) => render.id === renderId)
    : undefined
  const collectionRender = getDefaultCollectionRender(collection, false)
  const render: StacRender =
    chosen ??
    (collectionRender.isFallback
      ? getItemRenderOptions(item)[0] ?? collectionRender
      : collectionRender)

  const collectionName = name ?? collection.title ?? collection.id ?? ''

  return {
    pinId: getPinnedItemId(item, render),
    mapItem: toMapItem(item, {
      render,
      collection,
      collectionName,
      isLicenseProprietary: false,
      isUserCollection: false,
    }),
    event: {
      type: 'addPinnedItem' as const,
      item,
      collection,
      collectionRender: render,
      collectionName,
      isLicenseProprietary: false,
      isUserCollection: false,
    },
  }
}
