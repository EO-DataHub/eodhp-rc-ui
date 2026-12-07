import React from 'react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import type { Collection, Item } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { toItemIdPath, useItemsQuery } from './useItemsQuery'
import { fetchItem, fetchItems, fetchUserItems, ItemNotFoundError } from '@/services/itemService'
import { fetchWorkspaceTokens } from '@/services/workspaceTokenService'

vi.mock('@/services/itemService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/itemService')>()
  return {
    ...actual,
    fetchItem: vi.fn(),
    fetchItems: vi.fn(),
    fetchUserItems: vi.fn(),
  }
})

vi.mock('@/services/workspaceTokenService', () => ({
  fetchWorkspaceTokens: vi.fn(),
}))

const COLLECTION_URL =
  'https://hub.example/api/catalogue/stac/catalogs/public/collections/sentinel2_ard'

const collection = {
  id: 'sentinel2_ard',
  links: [
    { rel: 'self', href: COLLECTION_URL },
    { rel: 'parent', href: 'https://hub.example/api/catalogue/stac/catalogs/public' },
  ],
} as unknown as Collection

const userCollection = {
  id: 'my-collection',
  links: [{ rel: 'self', href: 'https://hub.example/workspaces/ws/collections/my-collection' }],
} as unknown as Collection

const item = { id: 'S2A_scene_1', geometry: null, properties: {} } as unknown as Item
const bboxItems = [
  { id: 'in-view-1', properties: {} },
  { id: 'in-view-2', properties: {} },
] as unknown as Item[]

type AuthValue = React.ContextType<typeof AuthenticationContext>

const renderUseItemsQuery = (auth: Partial<AuthValue> = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const value = {
    isAuthenticated: false,
    isAuthenticating: false,
    isAuthenticationServiceError: false,
    login: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    token: undefined,
    updateCurrentWorkspace: () => undefined,
    clearCurrentWorkspace: () => undefined,
    ...auth,
  } as AuthValue
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthenticationContext.Provider value={value}>{children}</AuthenticationContext.Provider>
    </QueryClientProvider>
  )
  return renderHook(() => useItemsQuery(), { wrapper })
}

describe('useItemsQuery', () => {
  beforeEach(() => {
    vi.mocked(fetchItem).mockReset().mockResolvedValue(item)
    vi.mocked(fetchItems).mockReset().mockResolvedValue(bboxItems)
    vi.mocked(fetchUserItems).mockReset().mockResolvedValue(bboxItems)
    vi.mocked(fetchWorkspaceTokens).mockReset()
    dataFinderStore.send({ type: 'setCollection', collection, isUserCollection: false })
    // Map bounds come from the map instance, so a query filter stands in for the normal search inputs
    dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { filter: 'cloud < 50' } })
  })

  afterEach(() => {
    dataFinderStore.send({ type: 'clearItemIdSearch' })
    dataFinderStore.send({ type: 'queryFilterChange', queryFilter: undefined })
  })

  it('runs the normal search when there is no item ID search', async () => {
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(result.current.allItems).toEqual(bboxItems))
    expect(result.current.isItemIdSearch).toBe(false)
    expect(fetchItem).not.toHaveBeenCalled()
  })

  it('fetches the item by ID from the collection, ignoring the map view', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: '  S2A_scene_1 ' })
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(result.current.allItems).toEqual([item]))
    expect(result.current.isItemIdSearch).toBe(true)
    expect(result.current.itemIdSearch).toBe('S2A_scene_1')
    expect(fetchItem).toHaveBeenCalledWith({
      collectionUrl: COLLECTION_URL,
      itemId: 'S2A_scene_1',
      workspaceToken: undefined,
    })
    expect(fetchItems).not.toHaveBeenCalled()
  })

  it('does not refetch when the filters change during an item ID search', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    const { result } = renderUseItemsQuery()
    await waitFor(() => expect(result.current.allItems).toEqual([item]))

    act(() => {
      dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { filter: 'cloud < 10' } })
    })

    expect(result.current.isFetching).toBe(false)
    expect(fetchItem).toHaveBeenCalledTimes(1)
    expect(fetchItems).not.toHaveBeenCalled()
  })

  it('returns no items, not an error, when the ID is not in the collection', async () => {
    vi.mocked(fetchItem).mockRejectedValue(new ItemNotFoundError('missing'))
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'missing' })
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(fetchItem).toHaveBeenCalled())
    await waitFor(() => expect(result.current.isFetching).toBe(false))
    expect(result.current.allItems).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('reports other failures as an error', async () => {
    vi.mocked(fetchItem).mockRejectedValue(new Error('Failed to fetch Item'))
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(result.current.error).toBeTruthy())
  })

  it('goes back to the normal search when the ID search is cleared', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    const { result } = renderUseItemsQuery()
    await waitFor(() => expect(result.current.allItems).toEqual([item]))

    act(() => {
      dataFinderStore.send({ type: 'clearItemIdSearch' })
    })

    await waitFor(() => expect(result.current.allItems).toEqual(bboxItems))
    expect(result.current.isItemIdSearch).toBe(false)
  })

  it('encodes characters that would change the URL', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'scene#1?v=2' })
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(result.current.allItems).toEqual([item]))
    expect(fetchItem).toHaveBeenCalledWith(expect.objectContaining({ itemId: 'scene%231%3Fv%3D2' }))
  })

  it('does not fetch an ID with relative path segments', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: '../../search' })
    const { result } = renderUseItemsQuery()

    await waitFor(() => expect(result.current.isFetched).toBe(true))
    expect(result.current.allItems).toEqual([])
    expect(result.current.error).toBeNull()
    expect(fetchItem).not.toHaveBeenCalled()
  })

  it('does not show the previous results while an ID search loads', async () => {
    const { result } = renderUseItemsQuery()
    await waitFor(() => expect(result.current.allItems).toEqual(bboxItems))

    let resolveItem: (value: Item) => void = () => undefined
    vi.mocked(fetchItem).mockReturnValue(new Promise((resolve) => (resolveItem = resolve)))
    act(() => {
      dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    })

    await waitFor(() => expect(result.current.isFetching).toBe(true))
    expect(result.current.allItems).toEqual([])

    act(() => resolveItem(item))
    await waitFor(() => expect(result.current.allItems).toEqual([item]))
  })

  it('does not show the found item while the normal search reloads', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    const { result } = renderUseItemsQuery()
    await waitFor(() => expect(result.current.allItems).toEqual([item]))

    let resolveItems: (value: Item[]) => void = () => undefined
    vi.mocked(fetchItems).mockReturnValue(new Promise((resolve) => (resolveItems = resolve)))
    act(() => {
      dataFinderStore.send({ type: 'clearItemIdSearch' })
    })

    await waitFor(() => expect(result.current.isFetching).toBe(true))
    expect(result.current.allItems).toEqual([])

    act(() => resolveItems(bboxItems))
    await waitFor(() => expect(result.current.allItems).toEqual(bboxItems))
  })

  it('sends the workspace token when searching a user collection by ID', async () => {
    vi.mocked(fetchWorkspaceTokens).mockResolvedValue({ access: 'ws-access' } as never)
    dataFinderStore.send({
      type: 'setCollection',
      collection: userCollection,
      isUserCollection: true,
    })
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    const { result } = renderUseItemsQuery({
      isAuthenticated: true,
      token: 'user-token',
      userInfo: { sub: 'user-1' },
      currentWorkspace: 'ws',
    } as Partial<AuthValue>)

    await waitFor(() => expect(result.current.allItems).toEqual([item]))
    expect(fetchItem).toHaveBeenCalledWith({
      collectionUrl: 'https://hub.example/workspaces/ws/collections/my-collection',
      itemId: 'S2A_scene_1',
      workspaceToken: 'ws-access',
    })
    dataFinderStore.send({ type: 'setIsUserCollection', isUserCollection: false })
  })
})

describe('item ID search store events', () => {
  it('keeps the current page when closing the box without a search', () => {
    dataFinderStore.send({ type: 'pageChange', page: 3 })
    dataFinderStore.send({ type: 'clearItemIdSearch' })
    expect(dataFinderStore.getSnapshot().context.page).toBe(3)
    dataFinderStore.send({ type: 'pageChange', page: 0 })
  })

  it('goes back to the first page when an active search is cleared', () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    dataFinderStore.send({ type: 'pageChange', page: 3 })
    dataFinderStore.send({ type: 'clearItemIdSearch' })
    expect(dataFinderStore.getSnapshot().context.page).toBe(0)
  })

  it('treats a blank ID as no search', () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: '   ' })
    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
  })

  it('clears the ID search when the collection changes', () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    dataFinderStore.send({ type: 'setCollection', collection })
    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
  })
})

describe('toItemIdPath', () => {
  it('leaves plain IDs alone', () => {
    expect(toItemIdPath('neodc.sentinel_ard.S2A_20261204_T30VVJ')).toBe(
      'neodc.sentinel_ard.S2A_20261204_T30VVJ',
    )
  })

  it('keeps "/" so IDs containing it still work', () => {
    expect(toItemIdPath('folder/scene 1')).toBe('folder/scene%201')
  })

  it('encodes "#", "?" and "%"', () => {
    expect(toItemIdPath('a#b?c%d')).toBe('a%23b%3Fc%25d')
  })

  it('refuses "." and ".." segments', () => {
    expect(toItemIdPath('../search')).toBeUndefined()
    expect(toItemIdPath('a/./b')).toBeUndefined()
    expect(toItemIdPath('..')).toBeUndefined()
  })
})
