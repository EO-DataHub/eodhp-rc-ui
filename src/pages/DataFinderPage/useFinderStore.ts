import MapboxDraw, { DrawCreateEvent, DrawMode, DrawModeChangeEvent } from '@mapbox/mapbox-gl-draw'
import { createStore } from '@xstate/store'
import { MapInstance } from 'react-map-gl/maplibre'
import { Collection, StacRender, Item, ProcessRecord } from '@/types'
import {
  collectionRenderingConfig,
  getCollectionConfigKey,
  getCollectionRenders,
  getItemRenderOptions,
  FALLBACK_RENDER,
} from '@/library/collectionRenderingConfig'
import { movePinnedItem, runOutputTileErrorKey } from '@/library/pinnedLayerOrder'
import type { RunSource } from '@/hooks/useWorkflowRun'
import type { VisitJob } from '@/library/runPanelJobs'
import { getPinnedItemId, isFinderPinOf, refreshPinnedItems } from '@/library/pinnedItemRenders'
import { toMapItem } from '@/library/mapItem'
import * as turf from '@turf/turf'

const LOCAL_STORAGE_CONTEXT_KEY = 'dataFinderStoreContext'
const PERSISTED_CONTEXT_KEYS = ['pinnedItems']

export const DrawModes = {
  DRAW_POLYGON: 'draw_polygon',
  SIMPLE_SELECT: 'simple_select',
} as const

export type MapBounds = [number, number, number, number]

export type SecondaryPanel =
  | 'query-filters'
  | 'item-info'
  | 'collection-info'
  | 'integration-tools'
  | undefined

/** Which of the run panel and the secondary panel is drawn above the other where they overlap */
type TopPanel = 'run' | 'secondary'

export type InfoPanelTab = 'metadata' | 'assets' | 'resources' | 'download'

export type CollectionInfoTab =
  | 'metadata'
  | 'assets'
  | 'providers'
  | 'resources'
  | 'qa_documentation'
  | 'qa_validation'

interface AppContext {
  isContextHydrated: boolean
  isLoading: boolean
  secondaryPanel: SecondaryPanel
  collectionInfoTab: CollectionInfoTab
  infoPanelItem?: Item
  infoPanelTab: InfoPanelTab
  mapInstance?: MapInstance
  drawInstance?: MapboxDraw
  drawMode?: DrawMode
  aoi?: GeoJSON.Feature
  mapBounds?: MapBounds
  initialBounds?: MapBounds
  queryFilter?: object
  /** When set, the Items tab shows only the item with this exact ID in the current collection. */
  itemIdSearch?: string
  page: number
  pinnedItems: Item[]
  /**
   * Workflow outputs drawn from the run panel without pinning them, below the pins. Each has a
   * runOutputKey. They are not remembered, and go when the run panel closes.
   */
  shownOutputs: Item[]
  // Latest tile error message per map layer: a pin id, or runOutputTileErrorKey for a shown output
  tileErrors: Record<string, string>
  hoveredItem?: Item
  collection?: Collection
  collectionRenderOptions: StacRender[]
  collectionRender?: StacRender
  isUserCollection: boolean
  chosenProcess?: ProcessRecord
  isRunPanelOpen: boolean
  topPanel: TopPanel
  /** What a workflow runs on, kept while the run panel is hidden or no workflow is chosen */
  runSource?: RunSource
  /** The item for the "Single item" source */
  runItem?: Item
  /** The saved set for the "Saved set" source */
  runSetId?: string
  /** Jobs started from the run panel in this visit, for the badge and the Workflow outputs tab */
  visitJobs: VisitJob[]
  /** The job shown in place of the list in the Workflow outputs tab */
  openJobId?: string
  /** The sidebar shows the dataset list in place of the items */
  isDatasetListOpen: boolean
}

export { getPinnedItemId }

/**
 * Whether `item` is the pinned item: the same pin id, or for an item without one, the same item
 * and render.
 */
const isSamePin = (pinnedItem: Item, item: Item) =>
  item.pinId
    ? pinnedItem.pinId === item.pinId
    : pinnedItem.id === item.id && pinnedItem.render?.id === item.render?.id

const withoutTileError = (tileErrors: Record<string, string>, pinId: string | undefined) => {
  if (!pinId || !(pinId in tileErrors)) return tileErrors
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { [pinId]: _removed, ...rest } = tileErrors
  return rest
}

const withoutOutputTileErrors = (tileErrors: Record<string, string>, outputs: Item[]) =>
  outputs.reduce(
    (errors, output) => withoutTileError(errors, runOutputTileErrorKey(output.runOutputKey ?? '')),
    tileErrors,
  )

/** The context without its shown outputs and their tile errors. */
const withoutShownOutputs = <T extends AppContext>(context: T): T =>
  context.shownOutputs.length === 0
    ? context
    : {
        ...context,
        shownOutputs: [],
        tileErrors: withoutOutputTileErrors(context.tileErrors, context.shownOutputs),
      }

/** Applies `change` to the shown outputs with one of `keys`. */
const changeShownOutputs = <T extends AppContext>(
  context: T,
  keys: string[],
  change: (output: Item) => Item,
): T => {
  const chosen = new Set(keys)
  return {
    ...context,
    shownOutputs: context.shownOutputs.map((output) =>
      chosen.has(output.runOutputKey ?? '') ? change(output) : output,
    ),
  }
}

const dataFinderStore = createStore({
  // Initial context
  context: {
    isContextHydrated: false,
    isLoading: true, // flag to indicate if the initial data is loading (replacement to useQuery 'isLoading')
    secondaryPanel: undefined,
    collectionInfoTab: 'metadata',
    infoPanelItem: undefined,
    infoPanelTab: 'metadata',
    mapInstance: undefined,
    drawInstance: undefined,
    drawMode: undefined,
    aoi: undefined,
    mapBounds: undefined,
    initialBounds: undefined,
    queryFilter: undefined,
    itemIdSearch: undefined,
    page: 0,
    pinnedItems: [],
    shownOutputs: [],
    tileErrors: {},
    hoveredItem: undefined,
    collection: undefined,
    collectionRenderOptions: [],
    collectionRender: undefined,
    isUserCollection: false,
    chosenProcess: undefined,
    isRunPanelOpen: false,
    topPanel: 'run',
    runSource: undefined,
    runItem: undefined,
    runSetId: undefined,
    visitJobs: [],
    openJobId: undefined,
    isDatasetListOpen: false,
  } as AppContext,
  // Transitions
  on: {
    hydrateFromLocalStorage: (context) => {
      const contextJson = localStorage.getItem(LOCAL_STORAGE_CONTEXT_KEY)
      if (!context.isContextHydrated) {
        try {
          if (contextJson) {
            const contextFromLocalStorage = JSON.parse(contextJson) as Partial<AppContext>

            return {
              ...context,
              isContextHydrated: true,
              ...contextFromLocalStorage,
              // Saved renders can be out of date with this version's configuration.
              pinnedItems: refreshPinnedItems(contextFromLocalStorage.pinnedItems ?? []),
            }
          }
        } catch (error) {
          // eslint-disable-next-line no-console
          console.error('Failed to load context from local storage:', error)
        }
      }
      return context
    },

    onFetched: (context) => {
      return {
        ...context,
        isLoading: false,
        page: 0,
      }
    },
    setSecondaryPanel: (context, event: { panel: SecondaryPanel }): typeof context => {
      return {
        ...context,
        secondaryPanel: event.panel,
        topPanel: event.panel ? 'secondary' : context.topPanel,
        // Opening the collection info panel generically always starts on the first tab
        collectionInfoTab:
          event.panel === 'collection-info' ? 'metadata' : context.collectionInfoTab,
      }
    },
    toggleCollectionInfoTab: (context, event: { tab: CollectionInfoTab }): typeof context => {
      // Panel is already open on the requested tab, close it
      if (context.secondaryPanel === 'collection-info' && context.collectionInfoTab === event.tab) {
        return {
          ...context,
          secondaryPanel: undefined,
        }
      }

      return {
        ...context,
        secondaryPanel: 'collection-info',
        topPanel: 'secondary',
        collectionInfoTab: event.tab,
      }
    },
    setCollectionInfoTab: (context, event: { tab: CollectionInfoTab }) => {
      return {
        ...context,
        collectionInfoTab: event.tab,
      }
    },
    toggleItemInfoPanel: (context, event: { item: Item; tab?: InfoPanelTab }): typeof context => {
      const tab = event.tab ?? 'metadata'
      const isOpenForItem =
        context.infoPanelItem?.id === event.item.id && context.secondaryPanel === 'item-info'
      // The card's download button owns the Download tab and the info button owns the rest
      const isSameButton = (tab === 'download') === (context.infoPanelTab === 'download')

      // Panel is already open with the same item from the same button, close it
      if (isOpenForItem && isSameButton) {
        return {
          ...context,
          secondaryPanel: undefined,
          infoPanelItem: undefined,
        }
      }

      return {
        ...context,
        secondaryPanel: 'item-info',
        topPanel: 'secondary',
        infoPanelItem: event.item,
        infoPanelTab: tab,
      }
    },
    setInfoPanelTab: (context, event: { tab: InfoPanelTab }) => {
      return {
        ...context,
        infoPanelTab: event.tab,
      }
    },
    toggleIntegrationToolsPanel: (context, event: { item: Item }): typeof context => {
      // Panel is already open with the same item, close it
      if (
        context.infoPanelItem?.id === event.item.id &&
        context.secondaryPanel === 'integration-tools'
      ) {
        return {
          ...context,
          secondaryPanel: undefined,
          infoPanelItem: undefined,
        }
      }

      return {
        ...context,
        secondaryPanel: 'integration-tools',
        topPanel: 'secondary',
        infoPanelItem: event.item,
      }
    },
    closeSecondaryPanel: (context) => {
      return {
        ...context,
        secondaryPanel: undefined,
        infoPanelItem: undefined,
      }
    },
    pageChange: (context, event: { page: number }) => {
      return {
        ...context,
        page: event.page,
      }
    },
    queryFilterChange: (context, event: { queryFilter: object | undefined }) => {
      return {
        ...context,
        queryFilter: event.queryFilter,
      }
    },
    setItemIdSearch: (context, event: { itemId: string }) => {
      const itemId = event.itemId.trim()
      return {
        ...context,
        itemIdSearch: itemId || undefined,
        page: 0,
      }
    },
    clearItemIdSearch: (context) => {
      // Closing the search box without a search must not move the user off their page
      if (context.itemIdSearch === undefined) return context
      return {
        ...context,
        itemIdSearch: undefined,
        page: 0,
      }
    },
    mapLoad: (context, event: { mapInstance: MapInstance | undefined }) => {
      return {
        ...context,
        mapInstance: event.mapInstance,
      }
    },
    mapBoundsChange: (context) => {
      const { mapInstance } = context

      const bounds = mapInstance?.getBounds()

      if (!bounds) return { ...context }

      // Clip bounds to valid STAC filter range of [-180, -90, 180, 90]
      const clippedBounds: MapBounds = [
        Math.max(-180, bounds.getWest() ?? -180),
        Math.max(-90, bounds.getSouth() ?? -90),
        Math.min(180, bounds.getEast() ?? 180),
        Math.min(90, bounds.getNorth() ?? 90),
      ]

      return {
        ...context,
        mapBounds: clippedBounds,
      }
    },
    setInitialBounds: (context, event: { bounds: MapBounds }) => ({
      ...context,
      initialBounds: event.bounds,
    }),
    clearInitialBounds: (context) => ({
      ...context,
      initialBounds: undefined,
    }),

    drawControlLoad: (context, event: { drawInstance: MapboxDraw | undefined }) => {
      return {
        ...context,
        drawInstance: event.drawInstance,
      }
    },
    drawCreateOrUpdate: (
      context,
      event: { mapEvent: DrawCreateEvent | { features: GeoJSON.Feature[] } },
    ) => {
      const { features } = event.mapEvent
      const aoi = features[0]

      localStorage.setItem('aoiData', JSON.stringify(aoi))

      return {
        ...context,
        aoi,
      }
    },
    drawDelete: (context) => {
      localStorage.removeItem('aoiData')
      // Only call deleteAll if drawInstance exists (MapboxDraw)
      if (context.drawInstance) {
        context.drawInstance.deleteAll()
      }

      return {
        ...context,
        aoi: undefined,
      }
    },
    drawModeChange: (context, event: { mapEvent: DrawModeChangeEvent }) => {
      const { aoi: currentAoi, drawInstance, mapInstance } = context
      const { mode: nextDrawMode } = event.mapEvent

      // Ensure draw instance exists to avoid type errors
      if (!drawInstance) return context

      if (nextDrawMode === DrawModes.DRAW_POLYGON) {
        // User started drawing a new polygon, delete the current AOI if it exists
        if (currentAoi) {
          drawInstance.delete(currentAoi.id as string)
        }

        const handleDblClick = () => {
          // Wait a bit for draw to be register and then change selection
          setTimeout(() => {
            drawInstance.changeMode('simple_select')
          }, 100)
          mapInstance!.off('dblclick', handleDblClick)
        }
        mapInstance!.on('dblclick', handleDblClick)
      }

      return {
        ...context,
        drawMode: nextDrawMode,
      }
    },
    addPinnedItem: (
      context,
      event: {
        item: Item
        collectionRender: StacRender
        isLicenseProprietary: boolean
        isUserCollection: boolean
        collectionName: string
        collection?: Collection
      },
    ): typeof context => {
      const pinnedItemId = getPinnedItemId(event.item, event.collectionRender)
      const isAlreadyPinned = context.pinnedItems.some((i) => i.pinId === pinnedItemId)

      if (isAlreadyPinned) return context

      const pinnedItem = {
        ...toMapItem(event.item, {
          render: event.collectionRender,
          isLicenseProprietary: event.isLicenseProprietary,
          isUserCollection: event.isUserCollection,
          collectionName: event.collectionName,
          collection: event.collection,
        }),
        pinId: pinnedItemId,
      }

      return {
        ...context,
        pinnedItems: [...context.pinnedItems, pinnedItem],
      }
    },
    removePinnedItem: (context, event: { item: Item }) => {
      return {
        ...context,
        pinnedItems: context.pinnedItems.filter((i) => i.pinId !== event.item.pinId),
        tileErrors: withoutTileError(context.tileErrors, event.item.pinId),
      }
    },
    /** `key` is a pin id, or runOutputTileErrorKey for a shown output */
    setTileError: (context, event: { key: string; message: string }) => {
      if (context.tileErrors[event.key] === event.message) return context
      // A tile error is read after the tile fails, so its item may be unpinned or hidden by then
      const isOnMap =
        context.pinnedItems.some((item) => item.pinId === event.key) ||
        context.shownOutputs.some(
          (output) => runOutputTileErrorKey(output.runOutputKey ?? '') === event.key,
        )
      if (!isOnMap) return context
      return {
        ...context,
        tileErrors: { ...context.tileErrors, [event.key]: event.message },
      }
    },
    clearTileError: (context, event: { key: string }) => {
      const tileErrors = withoutTileError(context.tileErrors, event.key)
      return tileErrors === context.tileErrors ? context : { ...context, tileErrors }
    },
    /**
     * Draws workflow outputs from the run panel, without pinning them. `items` are map items with
     * a runOutputKey (see workflowOutputPin). Outputs already shown or pinned, from the run panel
     * or the finder, are left as they are.
     */
    showOutputs: (context, event: { items: Item[] }): typeof context => {
      const onMap = new Set(
        [...context.shownOutputs, ...context.pinnedItems].map((item) => item.runOutputKey),
      )
      const added = event.items.filter((item) => {
        if (!item.runOutputKey || onMap.has(item.runOutputKey)) return false
        if (context.pinnedItems.some((pin) => isFinderPinOf(pin, item))) return false
        onMap.add(item.runOutputKey)
        return true
      })
      return added.length === 0
        ? context
        : { ...context, shownOutputs: [...context.shownOutputs, ...added] }
    },
    hideOutputs: (context, event: { keys: string[] }): typeof context => {
      const keys = new Set(event.keys)
      const hidden = context.shownOutputs.filter((output) => keys.has(output.runOutputKey ?? ''))
      if (hidden.length === 0) return context
      return {
        ...context,
        shownOutputs: context.shownOutputs.filter((output) => !hidden.includes(output)),
        tileErrors: withoutOutputTileErrors(context.tileErrors, hidden),
      }
    },
    /** Draws shown outputs with new map items, for example in another render, keeping their map state */
    replaceShownOutputs: (context, event: { items: Item[] }): typeof context => {
      const byKey = new Map(event.items.map((item) => [item.runOutputKey, item]))
      const replaced = context.shownOutputs.filter((output) => byKey.has(output.runOutputKey))
      return {
        ...context,
        shownOutputs: context.shownOutputs.map((output) => {
          const item = byKey.get(output.runOutputKey)
          return item ? { ...item, mapRender: output.mapRender } : output
        }),
        tileErrors: withoutOutputTileErrors(context.tileErrors, replaced),
      }
    },
    changeOutputOpacity: (context, event: { keys: string[]; opacity: number }) =>
      changeShownOutputs(context, event.keys, (output) => ({
        ...output,
        mapRender: { visible: output.mapRender?.visible ?? true, opacity: event.opacity },
      })),
    setOutputVisibility: (context, event: { keys: string[]; visible: boolean }) =>
      changeShownOutputs(context, event.keys, (output) => ({
        ...output,
        mapRender: { visible: event.visible, opacity: output.mapRender?.opacity ?? 1 },
      })),
    /**
     * Pins workflow outputs. A shown output moves to the pins with its render and map state;
     * others are pinned as given. Outputs already pinned are left as they are. An output pinned
     * from the finder already has its pin, so it isn't pinned again and its finder pin isn't
     * changed; a shown copy of it is taken off, and the pin draws it.
     */
    pinOutputs: (context, event: { items: Item[] }): typeof context => {
      const pinnedKeys = new Set(context.pinnedItems.map((item) => item.runOutputKey))
      const pinnedIds = new Set(context.pinnedItems.map((item) => item.pinId))
      const moved: Item[] = []
      const pins: Item[] = []
      for (const item of event.items) {
        if (!item.runOutputKey || pinnedKeys.has(item.runOutputKey) || !item.render) continue
        const shown = context.shownOutputs.find(
          (output) => output.runOutputKey === item.runOutputKey,
        )
        const source = shown ?? item
        const pinId = getPinnedItemId(source, source.render!)
        const hasFinderPin = context.pinnedItems.some((pin) => isFinderPinOf(pin, item))
        if (!hasFinderPin && pinnedIds.has(pinId)) continue
        if (shown) moved.push(shown)
        pinnedKeys.add(item.runOutputKey)
        if (hasFinderPin) continue
        pinnedIds.add(pinId)
        pins.push({ ...source, pinId })
      }
      if (pins.length === 0 && moved.length === 0) return context
      return {
        ...context,
        pinnedItems: [...context.pinnedItems, ...pins],
        shownOutputs: context.shownOutputs.filter((output) => !moved.includes(output)),
        tileErrors: withoutOutputTileErrors(context.tileErrors, moved),
      }
    },
    /** Unpins outputs pinned from the run panel. Pins made in the finder are left alone. */
    unpinOutputs: (context, event: { keys: string[] }): typeof context => {
      const keys = new Set(event.keys)
      const removed = context.pinnedItems.filter((item) => keys.has(item.runOutputKey ?? ''))
      if (removed.length === 0) return context
      return {
        ...context,
        pinnedItems: context.pinnedItems.filter((item) => !removed.includes(item)),
        tileErrors: removed.reduce(
          (errors, item) => withoutTileError(errors, item.pinId),
          context.tileErrors,
        ),
      }
    },
    movePinnedItem: (context, event: { fromPinId: string; toPinId: string }) => {
      return {
        ...context,
        pinnedItems: movePinnedItem(context.pinnedItems, event.fromPinId, event.toPinId),
      }
    },
    addPinnedItems: (
      context,
      event: {
        items: Item[]
        collectionRender: StacRender
        isLicenseProprietary: boolean
        isUserCollection: boolean
        collectionName: string
        collection?: Collection
        /** Map state per item id, e.g. when opening a saved set. Defaults to visible at full opacity. */
        mapRenderByItemId?: Record<string, { visible: boolean; opacity: number }>
      },
    ): typeof context => {
      const existingIds = new Set(context.pinnedItems.map((i) => i.pinId))
      const newPinnedItems = event.items
        .filter((item) => {
          const pinId = getPinnedItemId(item, event.collectionRender)
          if (existingIds.has(pinId)) return false
          existingIds.add(pinId)
          return true
        })
        .map((item) => ({
          ...toMapItem(item, {
            render: event.collectionRender,
            isLicenseProprietary: event.isLicenseProprietary,
            isUserCollection: event.isUserCollection,
            collectionName: event.collectionName,
            collection: event.collection,
            mapRender: event.mapRenderByItemId?.[item.id],
          }),
          pinId: getPinnedItemId(item, event.collectionRender),
        }))
      return {
        ...context,
        pinnedItems: [...context.pinnedItems, ...newPinnedItems],
      }
    },
    clearAllPinnedItems: (context) => ({
      ...context,
      pinnedItems: [],
      // Keep the shown outputs' tile errors: they stay on the map
      tileErrors: Object.fromEntries(
        context.shownOutputs
          .map((output) => runOutputTileErrorKey(output.runOutputKey ?? ''))
          .filter((key) => key in context.tileErrors)
          .map((key) => [key, context.tileErrors[key]]),
      ),
    }),
    hoveredItemChange: (context, event: { item: Item | undefined }) => {
      return {
        ...context,
        hoveredItem: event.item,
      }
    },
    toggleItemVisibility: (context, event: { item: Item }) => {
      return {
        ...context,
        pinnedItems: context.pinnedItems.map((pinnedItem) => {
          if (isSamePin(pinnedItem, event.item)) {
            return {
              ...pinnedItem,
              mapRender: {
                ...pinnedItem.mapRender,
                visible: !pinnedItem.mapRender?.visible,
                opacity: pinnedItem.mapRender?.opacity ?? 1,
              },
            }
          }
          return pinnedItem
        }),
      }
    },
    changeItemOpacity: (context, event: { item: Item; opacity: number }) => {
      return {
        ...context,
        pinnedItems: context.pinnedItems.map((pinnedItem) => {
          if (isSamePin(pinnedItem, event.item)) {
            return {
              ...pinnedItem,
              mapRender: {
                ...pinnedItem.mapRender,
                opacity: event.opacity,
                visible: pinnedItem.mapRender?.visible ?? true,
              },
            }
          }
          return pinnedItem
        }),
      }
    },
    zoomToItem: (context, event: { item: Item }) => {
      const { mapInstance } = context
      if (!mapInstance) return context

      const { geometry } = event.item
      if (!geometry) return context

      try {
        const [minX, minY, maxX, maxY] = turf.bbox(geometry)

        mapInstance.fitBounds([minX, minY, maxX, maxY], {
          padding: 20,
          duration: 100,
        })
      } catch (error) {
        // Silently fail if zoom fails
      }
      return context
    },
    setCollection: (
      context: AppContext,
      event: { collection: Collection; isUserCollection?: boolean },
    ) => {
      const collection = event.collection
      const isUserCollection = event.isUserCollection ?? context.isUserCollection
      const collectionConfig =
        collectionRenderingConfig[getCollectionConfigKey(collection.id, isUserCollection)]

      const renders = getCollectionRenders(collection, isUserCollection)

      let collectionRenderOptions = Object.entries(renders).map(([id, render]) => ({
        ...render,
        id,
      }))

      // If no renders are available, create a placeholder render option
      if (collectionRenderOptions.length === 0) {
        collectionRenderOptions = [FALLBACK_RENDER]
      }

      // Merge in the collection configuration
      const mergedCollection = {
        ...collection,
        'eodhrc:time-variable-items':
          collectionConfig?.['eodhrc:time-variable-items'] ??
          collection['eodhrc:time-variable-items'],
        'eodhrc:render-key-properties':
          collectionConfig?.['eodhrc:render-key-properties'] ??
          collection['eodhrc:render-key-properties'],
      }

      return {
        ...context,
        collection: mergedCollection,
        collectionRenderOptions,
        collectionRender: collectionRenderOptions[0] ?? undefined,
        isUserCollection: event.isUserCollection ?? context.isUserCollection,
        // Close info panel and clear infoPanelItem when switching collections
        secondaryPanel: undefined,
        infoPanelItem: undefined,
        // An item ID only makes sense within the collection it was searched in
        itemIdSearch: undefined,
      }
    },
    // Collections with no renders of their own (such as workflow output stubs) can still have
    // item renders, so offer those once the first item is known.
    setItemRenderOptions: (context, event: { item: Item }) => {
      if (!context.collectionRender?.isFallback) return context
      const collectionRenderOptions = getItemRenderOptions(event.item)
      if (collectionRenderOptions.length === 0) return context
      return {
        ...context,
        collectionRenderOptions,
        collectionRender: collectionRenderOptions[0],
      }
    },
    setCollectionRender: (_, event: { collectionRender: StacRender | undefined }) => ({
      collectionRender: event.collectionRender,
    }),
    setIsUserCollection: (context, event: { isUserCollection: boolean }) => {
      return {
        ...context,
        isUserCollection: event.isUserCollection,
      }
    },
    storeAoi: (context, event: { aoi: GeoJSON.Feature | undefined }) => {
      if (event.aoi) {
        localStorage.setItem('aoiData', JSON.stringify(event.aoi))
      } else {
        localStorage.removeItem('aoiData')
      }
      return { ...context, aoi: event.aoi }
    },
    chooseProcess: (context, event: { process: ProcessRecord }) => ({
      ...context,
      chosenProcess: event.process,
    }),
    /** Clears the process and the item chosen for it, so the next process does not open on a stale item */
    clearProcess: (context) => ({
      ...context,
      chosenProcess: undefined,
      runItem: undefined,
      runSource: context.runSource === 'item' ? undefined : context.runSource,
    }),
    /** Opens the run panel. An item makes it run on that item. */
    openRunPanel: (context, event: { item?: Item }): typeof context => ({
      ...context,
      isRunPanelOpen: true,
      topPanel: 'run',
      ...(event.item && { runSource: 'item', runItem: event.item }),
    }),
    /** Takes every shown output off the map, for example when the user changes workspace */
    clearShownOutputs: (context) => withoutShownOutputs(context),
    // Shown outputs are controlled from the run panel only, so they go with it
    hideRunPanel: (context) => ({ ...withoutShownOutputs(context), isRunPanelOpen: false }),
    /** A press inside a panel brings it above the other */
    bringPanelToTop: (context, event: { panel: TopPanel }): typeof context =>
      context.topPanel === event.panel ? context : { ...context, topPanel: event.panel },
    setRunSource: (context, event: { source: RunSource }) => ({
      ...context,
      runSource: event.source,
    }),
    setRunSetId: (context, event: { setId: string }) => ({ ...context, runSetId: event.setId }),
    /** Forgets the process, what it runs on and the jobs of this visit, for example on leaving the page */
    resetRunPanel: (context): typeof context => ({
      ...withoutShownOutputs(context),
      chosenProcess: undefined,
      isRunPanelOpen: false,
      topPanel: 'run',
      runSource: undefined,
      runItem: undefined,
      runSetId: undefined,
      visitJobs: [],
      openJobId: undefined,
    }),
    addVisitJobs: (context, event: { jobs: VisitJob[] }) => ({
      ...context,
      visitJobs: [...context.visitJobs, ...event.jobs],
    }),
    openJob: (context, event: { jobId: string }) => ({ ...context, openJobId: event.jobId }),
    closeJob: (context) => ({ ...context, openJobId: undefined }),
    openDatasetList: (context) => ({ ...context, isDatasetListOpen: true }),
    closeDatasetList: (context) => ({ ...context, isDatasetListOpen: false }),
  },
})

// This inspector is used to persist some parts of the context to local storage
// on every state change but the initial state and onMount.
dataFinderStore.inspect((inspectEvent) => {
  if (inspectEvent.type === '@xstate.snapshot') {
    const { event } = inspectEvent

    // Do not save the context to local storage on initial state
    if (!['@xstate.init'].includes(event.type)) {
      // @ts-expect-error - snapshot is not typed correctly
      const context = inspectEvent.snapshot.context

      const persistedContext = Object.fromEntries(
        PERSISTED_CONTEXT_KEYS.map((key) => [key, context[key]]),
      )

      try {
        localStorage.setItem(LOCAL_STORAGE_CONTEXT_KEY, JSON.stringify(persistedContext))
      } catch (error) {
        // eslint-disable-next-line no-console
        console.error('Failed to save context to local storage:', error)
      }
    }
  }
})

export default dataFinderStore
