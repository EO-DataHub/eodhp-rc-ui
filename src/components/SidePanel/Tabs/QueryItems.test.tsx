import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Theme } from '@radix-ui/themes'
import { useSelector } from '@xstate/store/react'
import type { Item } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { useItemsQuery } from '@/hooks/useItemsQuery'
import QueryItemsTab from './QueryItems'

vi.mock('@/hooks/useItemsQuery', () => ({
  MAX_TOTAL_ITEMS: 100,
  PAGE_SIZE: 10,
  useItemsQuery: vi.fn(),
}))

vi.mock('../../ItemCard/ItemCard', () => ({
  default: ({ item }: { item: Item }) => <li>card {item.id}</li>,
}))

type ItemsQueryResult = ReturnType<typeof useItemsQuery>

// The ID search fields follow the real store, like the real hook, so the tab reacts to them
const mockItemsQuery = (overrides: Partial<ItemsQueryResult> = {}) => {
  vi.mocked(useItemsQuery).mockImplementation(() => {
    const itemIdSearch = useSelector(dataFinderStore, ({ context }) => context.itemIdSearch)
    return {
      ...baseResult,
      isItemIdSearch: !!itemIdSearch,
      itemIdSearch,
      ...overrides,
    } as ItemsQueryResult
  })
}

const baseResult: Partial<ItemsQueryResult> = {
  allItems: [],
  pageItems: [],
  error: null,
  hasPages: false,
  isFetched: true,
  isFetching: false,
  page: 0,
  pageCount: 0,
}

const renderTab = () =>
  render(
    <Theme>
      <QueryItemsTab />
    </Theme>,
  )

describe('QueryItemsTab item ID search', () => {
  beforeEach(() => {
    dataFinderStore.send({ type: 'onFetched' }) // isLoading: false
    mockItemsQuery()
  })

  afterEach(() => {
    dataFinderStore.send({ type: 'clearItemIdSearch' })
  })

  it('hides the search box until the magnifier is clicked', async () => {
    renderTab()

    expect(screen.queryByLabelText('Item ID')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Search by item ID' }))

    expect(screen.getByLabelText('Item ID')).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Close item ID search' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('also opens the search box from the "Item ID" label', async () => {
    renderTab()

    await userEvent.click(screen.getByText('Item ID'))

    expect(screen.getByLabelText('Item ID')).toHaveFocus()
  })

  it('starts an ID search when the user presses Enter', async () => {
    renderTab()

    await userEvent.click(screen.getByRole('button', { name: 'Search by item ID' }))
    await userEvent.keyboard('S2A_scene_1{Enter}')

    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBe('S2A_scene_1')
  })

  it('shows the search box with the ID while a search is active', () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    renderTab()

    expect(screen.getByLabelText('Item ID')).toHaveValue('S2A_scene_1')
  })

  it('clears the search and closes the box from the clear button', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    renderTab()

    await userEvent.click(screen.getByRole('button', { name: 'Clear item ID search' }))

    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
    expect(screen.queryByLabelText('Item ID')).not.toBeInTheDocument()
  })

  it('clears the search and closes the box on Escape', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    renderTab()

    await userEvent.click(screen.getByLabelText('Item ID'))
    await userEvent.keyboard('{Escape}')

    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
    expect(screen.queryByLabelText('Item ID')).not.toBeInTheDocument()
  })

  it('clears the search and closes the box from the magnifier', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    renderTab()

    await userEvent.click(screen.getByRole('button', { name: 'Close item ID search' }))

    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
    expect(screen.queryByLabelText('Item ID')).not.toBeInTheDocument()
  })

  it('shows the magnifier for user collections, which have no Filter button', () => {
    dataFinderStore.send({ type: 'setIsUserCollection', isUserCollection: true })
    renderTab()

    expect(screen.getByRole('button', { name: 'Search by item ID' })).toBeInTheDocument()
    expect(screen.queryByText('Filter')).not.toBeInTheDocument()
    dataFinderStore.send({ type: 'setIsUserCollection', isUserCollection: false })
  })

  it('shows the found item as a card', () => {
    const item = { id: 'S2A_scene_1', properties: {} } as unknown as Item
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'S2A_scene_1' })
    mockItemsQuery({ allItems: [item], pageItems: [item] })
    renderTab()

    expect(screen.getByText('card S2A_scene_1')).toBeInTheDocument()
    expect(screen.getByText('Item ID search')).toBeInTheDocument()
  })

  it('says when no item has that ID', () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'missing' })
    renderTab()

    expect(screen.getByText(/No item with ID "missing" in this collection/)).toBeInTheDocument()
  })

  it('goes back to all items from "Show all items"', async () => {
    dataFinderStore.send({ type: 'setItemIdSearch', itemId: 'missing' })
    renderTab()

    await userEvent.click(screen.getByRole('button', { name: 'Show all items' }))

    expect(dataFinderStore.getSnapshot().context.itemIdSearch).toBeUndefined()
    expect(screen.queryByLabelText('Item ID')).not.toBeInTheDocument()
  })
})
