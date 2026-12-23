import { useEffect, useRef, useState } from 'react'
import { Button, Flex, Grid, IconButton, Select, Text, TextField, Tooltip } from '@radix-ui/themes'
import { Cross1Icon, MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import FilterAltOutlined from '@/assets/icons/filter-alt-outlined.svg?react'
import { PageSelector } from '@/components/Pagination/PageSelector/PageSelector'
import { useSelector } from '@xstate/store/react'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { useItemsQuery, MAX_TOTAL_ITEMS, PAGE_SIZE } from '@/hooks/useItemsQuery'
import ItemList from '../ItemList'
import ItemCard from '../../ItemCard/ItemCard'

const PaginationContainer = ({ children }: { children: React.ReactNode }) => {
  return (
    <Flex justify="center" mt="auto">
      {children}
    </Flex>
  )
}

const PageIndicator = ({ page, totalItemsCount }: { page: number; totalItemsCount: number }) => {
  const totalCountLabel =
    totalItemsCount >= MAX_TOTAL_ITEMS ? `${MAX_TOTAL_ITEMS}+` : totalItemsCount
  const startItem = page * PAGE_SIZE + 1
  const endItem = Math.min((page + 1) * PAGE_SIZE, totalItemsCount)
  return (
    <Text size="2" weight="bold">
      {`${startItem}-${endItem} of ${totalCountLabel}`}
    </Text>
  )
}

const RenderSelectionButton = () => {
  const collectionRenderOptions = useSelector(
    dataFinderStore,
    ({ context }) => context.collectionRenderOptions,
  )
  const collectionRender = useSelector(dataFinderStore, ({ context }) => context.collectionRender)

  const collection = useSelector(dataFinderStore, ({ context }) => context.collection)

  // If the collection is a time variable collection, don't render the render selection button
  // the render is set at the item level
  if (collection?.['eodhrc:time-variable-items']) {
    return null
  }

  if (!collectionRenderOptions.length || !collectionRender) {
    return null
  }

  return (
    <Flex direction="column" gap="1">
      <Select.Root
        value={collectionRender.id}
        onValueChange={(renderId) =>
          dataFinderStore.send({
            type: 'setCollectionRender',
            collectionRender: collectionRenderOptions.find((r) => r.id === renderId),
          })
        }
      >
        <Select.Trigger
          style={{
            width: '100%',
          }}
        />
        <Select.Content>
          <Select.Group>
            {collectionRenderOptions.map((option) => (
              <Select.Item key={option.id} value={option.id}>
                {option.title ?? option.id}
              </Select.Item>
            ))}
          </Select.Group>
        </Select.Content>
      </Select.Root>
      {collectionRender.isFallback && (
        <Text size="1" color="gray">
          No render is defined for this collection, so items use default styling.
        </Text>
      )}
    </Flex>
  )
}

const ItemIdSearchField = ({ onClose }: { onClose: () => void }) => {
  const itemIdSearch = useSelector(dataFinderStore, ({ context }) => context.itemIdSearch)
  const [value, setValue] = useState(itemIdSearch ?? '')

  // Follow the store when the search is cleared or replaced elsewhere (e.g. changing collection)
  useEffect(() => {
    setValue(itemIdSearch ?? '')
  }, [itemIdSearch])

  // Clearing ends the ID search, so the box closes and the normal results come back
  const clear = () => {
    setValue('')
    dataFinderStore.send({ type: 'clearItemIdSearch' })
    onClose()
  }

  return (
    <form
      role="search"
      aria-label="Search by item ID"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim()) {
          dataFinderStore.send({ type: 'setItemIdSearch', itemId: value })
        } else {
          clear()
        }
      }}
    >
      <TextField.Root
        placeholder="Search by item ID"
        aria-label="Item ID"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') clear()
        }}
        size="2"
        // Only mounted when the user opens it (or a search is active), so focus is expected
        autoFocus
      >
        <TextField.Slot>
          <MagnifyingGlassIcon />
        </TextField.Slot>
        {value && (
          <TextField.Slot>
            <IconButton
              type="button"
              size="1"
              variant="ghost"
              color="gray"
              aria-label="Clear item ID search"
              onClick={clear}
            >
              <Cross1Icon />
            </IconButton>
          </TextField.Slot>
        )}
      </TextField.Root>
    </form>
  )
}

const QueryItemsTab = () => {
  const isLoading = useSelector(dataFinderStore, ({ context }) => context.isLoading)
  const secondaryPanel = useSelector(dataFinderStore, ({ context }) => context.secondaryPanel)
  const isUserCollection = useSelector(dataFinderStore, ({ context }) => context.isUserCollection)

  const {
    allItems,
    pageItems,
    isFetching,
    hasPages,
    page,
    pageCount,
    error,
    isItemIdSearch,
    itemIdSearch,
  } = useItemsQuery()

  // The search box is hidden behind the magnifier button, but always shown while a search is
  // active so the user can see (and change) the ID the results are for
  const [isSearchOpen, setIsSearchOpen] = useState(isItemIdSearch)
  const showSearchField = isSearchOpen || isItemIdSearch

  const toggleSearch = () => {
    if (showSearchField) {
      dataFinderStore.send({ type: 'clearItemIdSearch' })
      setIsSearchOpen(false)
    } else {
      setIsSearchOpen(true)
    }
  }

  // Zoom to the item an ID search finds, once per search, so the user can see where it is
  const zoomedItemIdRef = useRef<string | undefined>(undefined)
  const foundItem = isItemIdSearch && !isFetching ? allItems[0] : undefined
  useEffect(() => {
    if (!isItemIdSearch) {
      zoomedItemIdRef.current = undefined
      return
    }
    if (foundItem && foundItem.id === itemIdSearch && zoomedItemIdRef.current !== foundItem.id) {
      zoomedItemIdRef.current = foundItem.id
      dataFinderStore.send({ type: 'zoomToItem', item: foundItem })
    }
  }, [isItemIdSearch, itemIdSearch, foundItem])

  const toggleQueryFiltersPanel = () => {
    dataFinderStore.send({
      type: 'setSecondaryPanel',
      panel: secondaryPanel === 'query-filters' ? undefined : 'query-filters',
    })
  }

  const setPage = (newPage: number) => {
    dataFinderStore.send({ type: 'pageChange', page: newPage })
  }

  return (
    <Grid
      style={{
        gridTemplateRows: 'auto auto 1fr auto',
        overflow: 'hidden',
        flexGrow: 1,
        gap: 'var(--space-3)',
        paddingTop: 'var(--space-3)',
      }}
    >
      {!isLoading && <RenderSelectionButton />}
      <Flex direction="column" gap="3">
        <Flex justify="between">
          {isLoading || isFetching ? (
            <Flex align="center" gap="2">
              <>
                <LoadingIndicator />
                <Text size="2">Loading...</Text>
              </>
            </Flex>
          ) : (
            <Flex width="100%" gap="2" align="center">
              {isItemIdSearch ? (
                <Flex gap="2" align="center">
                  <Text size="2" weight="bold">
                    Item ID search
                  </Text>
                  <Button
                    size="1"
                    variant="ghost"
                    onClick={() => {
                      dataFinderStore.send({ type: 'clearItemIdSearch' })
                      setIsSearchOpen(false)
                    }}
                  >
                    Show all items
                  </Button>
                </Flex>
              ) : (
                !error &&
                allItems.length > 0 && (
                  <PageIndicator page={page} totalItemsCount={allItems.length} />
                )
              )}
            </Flex>
          )}
          <Flex gap="4" align="center" flexShrink="0">
            <Tooltip content={showSearchField ? 'Close item ID search' : 'Search by item ID'}>
              {/* Same text + outlined icon pattern as Filter; the accent outline marks it as on */}
              <Flex gap="2" align="center" onClick={toggleSearch} style={{ cursor: 'pointer' }}>
                <Text size="2" wrap="nowrap">
                  Item ID
                </Text>
                <IconButton
                  size="2"
                  color={showSearchField ? undefined : 'gray'}
                  variant="outline"
                  aria-label={showSearchField ? 'Close item ID search' : 'Search by item ID'}
                  aria-expanded={showSearchField}
                >
                  <MagnifyingGlassIcon />
                </IconButton>
              </Flex>
            </Tooltip>
            {!isUserCollection && (
              <Tooltip content="Filter the current collection by its properties">
                <Flex
                  gap="2"
                  align="center"
                  onClick={toggleQueryFiltersPanel}
                  style={{ cursor: 'pointer' }}
                >
                  <Text size="2">Filter</Text>
                  <IconButton size="2" color="gray" variant="outline">
                    <FilterAltOutlined />
                  </IconButton>
                </Flex>
              </Tooltip>
            )}
          </Flex>
        </Flex>
        {showSearchField && <ItemIdSearchField onClose={() => setIsSearchOpen(false)} />}
      </Flex>

      <Flex direction="column" style={{ overflowY: 'auto', flexGrow: 1 }}>
        {!isLoading && (
          <ItemList
            cardType="query-item"
            items={pageItems}
            error={!!error}
            emptyMessage={
              isItemIdSearch
                ? `No item with ID "${itemIdSearch}" in this collection. Check the ID, or clear the search to show all items.`
                : undefined
            }
            renderItem={(item) => (
              <ItemCard key={`query-item-${item.id}`} item={item} type="query-item" />
            )}
          />
        )}
      </Flex>

      {hasPages && (
        <PaginationContainer>
          <PageSelector
            currentPageIndex={page}
            nextDisabled={page === pageCount - 1}
            onGoToPage={setPage}
            onNextClick={() => setPage(page + 1)}
            onPreviousClick={() => setPage(page - 1)}
            pageCount={pageCount}
            previousDisabled={page === 0}
          />
        </PaginationContainer>
      )}
    </Grid>
  )
}

export default QueryItemsTab
