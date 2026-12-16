import { useContext } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useWorkspaceToken } from '@/hooks/useWorkspaceToken'
import { fetchItem, fetchItems, fetchUserItems, ItemNotFoundError } from '@/services/itemService'
import { Item } from '@/types'
import { useSelector } from '@xstate/store/react'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { useEffect } from 'react'
import { extractWorkspaceFromCollection } from '@/library/catalogUtils'

export const MAX_TOTAL_ITEMS = 100
export const MAX_USER_COLLECTION_ITEMS = 10000
export const PAGE_SIZE = 10

/**
 * Makes a typed item ID safe to put in an item URL path. Characters such as "#", "?" and "%"
 * are encoded so they stay part of the ID. "/" is kept, because item IDs can contain it
 * (see utils/permalink). Returns undefined for IDs with "." or ".." segments, which the
 * browser would resolve as relative paths and so fetch some other resource.
 */
export const toItemIdPath = (itemId: string): string | undefined => {
  const segments = itemId.split('/')
  if (segments.some((segment) => segment === '.' || segment === '..')) return undefined
  return segments.map(encodeURIComponent).join('/')
}

/**
 * Every result of the Data Finder's current search, up to the result limit. Shares its cache with
 * the Items tab, so the results are fetched once. During an item ID search the only result is
 * the item with that ID, if there is one.
 *
 * With `reuseCached`, results already in the cache are used as they are. Turning the query on
 * then does not fetch them again; it fetches only when nothing is cached for the search.
 */
export const useSearchResultsQuery = (enabled = true, reuseCached = false) => {
  const { currentWorkspace, token, userInfo, isAuthenticated } = useContext(AuthenticationContext)
  const collection = useSelector(dataFinderStore, (state) => state.context.collection)
  const isUserCollection = useSelector(dataFinderStore, (state) => state.context.isUserCollection)
  const mapBounds = useSelector(dataFinderStore, (state) => state.context.mapBounds)
  const queryFilter = useSelector(dataFinderStore, (state) => state.context.queryFilter)
  const aoi = useSelector(dataFinderStore, (state) => state.context.aoi)
  const itemIdSearch = useSelector(dataFinderStore, (state) => state.context.itemIdSearch)
  const isItemIdSearch = !!itemIdSearch

  // Determine if this is a job collection that needs authenticated fetching
  const isJobCollection = collection?.isJobCollection ?? false
  // Extract workspace from collection for job collections
  const collectionWorkspace = isJobCollection ? extractWorkspaceFromCollection(collection!) : null

  // An ID search looks the item up directly, so the map view, AOI and filters don't apply:
  // leaving them out of the key stops panning the map (or zooming to the result) from refetching.
  const queryKey = JSON.stringify(
    isItemIdSearch
      ? {
          itemIdSearch,
          collectionId: collection?.id,
          isUserCollection,
          isJobCollection,
          collectionWorkspace,
        }
      : {
          queryFilter,
          aoi: aoi?.geometry,
          mapBounds,
          collectionId: collection?.id,
          isUserCollection,
          isJobCollection,
          collectionWorkspace,
        },
  )

  // Fetch workspace tokens for user collections (using currentWorkspace)
  const { data: workspaceTokensData } = useWorkspaceToken(
    currentWorkspace,
    token,
    userInfo?.sub,
    enabled && !!isUserCollection,
  )

  // Fetch workspace tokens for job collections (using collection's workspace)
  const { data: jobWorkspaceTokensData } = useWorkspaceToken(
    collectionWorkspace,
    token,
    userInfo?.sub,
    enabled && !!isJobCollection && isAuthenticated,
  )

  const fetchItemById = async (itemId: string): Promise<Item[]> => {
    const collectionUrl = collection?.links.find((l) => l.rel === 'self')?.href
    if (!collectionUrl) {
      throw new Error('Collection has no self link')
    }

    let workspaceToken: string | undefined
    if (isJobCollection) {
      workspaceToken = jobWorkspaceTokensData?.access
    } else if (isUserCollection) {
      workspaceToken = workspaceTokensData?.access
    }

    const itemIdPath = toItemIdPath(itemId)
    // No real item can be addressed by an ID like this
    if (!itemIdPath) return []

    try {
      return [await fetchItem({ collectionUrl, itemId: itemIdPath, workspaceToken })]
    } catch (error) {
      // A missing item is an empty result, not an error
      if (error instanceof ItemNotFoundError) return []
      throw error
    }
  }

  const fetchFunction = () => {
    if (itemIdSearch) {
      return fetchItemById(itemIdSearch)
    }

    // Job collections use authenticated fetching like user collections
    if (isJobCollection && collection && jobWorkspaceTokensData?.access) {
      return fetchUserItems(
        collection,
        jobWorkspaceTokensData.access,
        MAX_USER_COLLECTION_ITEMS,
        mapBounds,
        aoi,
      )
    }

    // User collections use authenticated fetching
    if (isUserCollection && collection && workspaceTokensData?.access) {
      return fetchUserItems(
        collection,
        workspaceTokensData.access,
        MAX_USER_COLLECTION_ITEMS,
        mapBounds,
        aoi,
      )
    }

    // Public collections use unauthenticated fetching
    return fetchItems({
      limit: MAX_TOTAL_ITEMS,
      mapBounds: mapBounds,
      aoi: aoi,
      selectedCollection: collection ?? undefined,
      queryFilter: queryFilter,
    })
  }

  return useQuery<Item[]>({
    queryKey: ['Items', queryKey],
    queryFn: fetchFunction,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    staleTime: reuseCached ? Infinity : 0,
    enabled:
      enabled &&
      !!collection &&
      (isItemIdSearch || !!queryFilter || !!aoi || !!mapBounds) &&
      // For job collections, wait for workspace tokens
      (!isJobCollection || !!jobWorkspaceTokensData) &&
      // For user collections, wait for workspace tokens
      (!isUserCollection || !!workspaceTokensData),
    // Keep showing the previous results while the map search refetches, but not when
    // switching into, out of or between ID searches: old results would look like matches
    placeholderData: (previousValue, previousQuery): Item[] => {
      const previousKey = previousQuery?.queryKey[1]
      const previousWasIdSearch =
        typeof previousKey === 'string' && previousKey.includes('"itemIdSearch"')
      if (isItemIdSearch || previousWasIdSearch) return []
      return previousValue ?? []
    },
  })
}

export const useItemsQuery = () => {
  const page = useSelector(dataFinderStore, (state) => state.context.page)
  const itemIdSearch = useSelector(dataFinderStore, (state) => state.context.itemIdSearch)
  const isItemIdSearch = !!itemIdSearch
  const { data: allItems = [], isFetching, isFetched, error } = useSearchResultsQuery()

  const pageCount = Math.ceil(allItems.length / PAGE_SIZE)

  // Reset page after refetch
  useEffect(() => {
    if (isFetched) {
      dataFinderStore.send({ type: 'onFetched' })
    }
  }, [isFetched])

  return {
    allItems,
    error,
    hasPages: !error && pageCount > 1,
    isItemIdSearch,
    itemIdSearch,
    isFetched,
    isFetching,
    page,
    pageCount: Math.ceil(allItems.length / PAGE_SIZE),
    pageItems: allItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
  }
}
