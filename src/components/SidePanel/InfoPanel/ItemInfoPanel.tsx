import React, { useMemo, useContext, useState } from 'react'
import { BookmarkIcon, Cross1Icon } from '@radix-ui/react-icons'
import { Flex, Text, IconButton, Tabs, Box, Tooltip } from '@radix-ui/themes'
import styles from './InfoPanel.module.scss'
import type { Item } from '@/types'
import { convertDateToUTCString } from '@/library/dateUtils'
import { MetadataSection } from './MetadataSection'
import { useQuery } from '@tanstack/react-query'
import { fetchItem, fetchItemByUrl } from '@/services/itemService'
import { AdditionalResourcesSection } from './AdditionalResourcesSection'
import { AssetSection } from './AssetSection'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { useWorkspaceToken } from '@/hooks/useWorkspaceToken'
import {
  extractWorkspaceFromCollection,
  extractWorkspaceFromHref,
  isPrivateItem,
} from '@/library/catalogUtils'
import { useSelector } from '@xstate/store/react'
import dataFinderStore, { InfoPanelTab } from '@/pages/DataFinderPage/useFinderStore'
import { SaveToSetDialog } from '@/components/SavedSets/SaveToSetDialog'
import { ItemDownloads } from '@/components/ItemDownloads/ItemDownloads'
import { useAnalyticsActions } from '@/hooks/useGoogleAnalyticsActions'

interface ItemInfoPanelProps {
  item: Item | null
  isUserItem?: boolean
  onClose: () => void
}

export const ItemInfoPanel: React.FC<ItemInfoPanelProps> = ({ item, isUserItem, onClose }) => {
  const { currentWorkspace, token, userInfo, isAuthenticated } = useContext(AuthenticationContext)
  const collection = useSelector(dataFinderStore, (state) => state.context.collection)
  const collectionRender = useSelector(dataFinderStore, (state) => state.context.collectionRender)
  const activeTab = useSelector(dataFinderStore, (state) => state.context.infoPanelTab)
  const [isSaveToSetOpen, setIsSaveToSetOpen] = useState(false)
  const { trackViewItemDownloads } = useAnalyticsActions()
  const collectionUrl = useMemo(() => {
    const url = item?.links.find((link) => link.rel === 'parent')?.href
    return url
  }, [item?.links])

  // A pinned item can come from another collection than the one open in the finder, such as a
  // workflow output pinned from the run panel, so its own collection decides first
  const itemCollection = item?.collectionRef ?? collection
  const isJobCollection = itemCollection?.isJobCollection ?? false
  // A workflow output is read from its catalogue self link, which names its workspace. Its
  // parent link can be the static job catalog on the workspace host instead.
  const catalogueSelfHref = useMemo(() => {
    const href = item?.links.find((link) => link.rel === 'self')?.href
    return isJobCollection && href && extractWorkspaceFromHref(href) ? href : undefined
  }, [item?.links, isJobCollection])
  const collectionWorkspace = isJobCollection
    ? (catalogueSelfHref ? extractWorkspaceFromHref(catalogueSelfHref) : null) ??
      extractWorkspaceFromCollection(itemCollection!)
    : null
  // Use collection workspace for job collections, otherwise use currentWorkspace
  const targetWorkspace = collectionWorkspace ?? currentWorkspace

  // Fetch workspace token for user collections and job collections
  const { data: workspaceTokensData } = useWorkspaceToken(
    targetWorkspace,
    token,
    userInfo?.sub,
    (!!isUserItem || !!isJobCollection) && isAuthenticated,
  )

  // Always fetch the full item when viewing metadata (GET /items/{id} returns full properties)
  // POST search endpoint returns minimal properties for performance, but GET /items/{id} returns full
  const needsAuth = (isUserItem ?? false) || isJobCollection
  const workspaceToken = needsAuth ? workspaceTokensData?.access : undefined
  const { data, isLoading, error } = useQuery({
    queryKey: [
      'Items',
      item?.collection,
      item?.id,
      isUserItem,
      isJobCollection,
      catalogueSelfHref ?? collectionUrl,
    ],
    queryFn: () =>
      catalogueSelfHref
        ? fetchItemByUrl({ itemUrl: catalogueSelfHref, workspaceToken })
        : fetchItem({ collectionUrl: collectionUrl, itemId: item?.id, workspaceToken }),
    refetchOnWindowFocus: false,
    enabled:
      !!item &&
      (!!catalogueSelfHref || !!collectionUrl) &&
      (needsAuth ? !!workspaceTokensData : true),
  })

  // A workflow output put on the map from the run panel holds the whole item, read from its
  // results, so it is shown while the catalogue is read and if that fails. Items pinned from a
  // search hold only some of their properties, so they have no runOutputKey.
  const isWholeItem = !!item?.runOutputKey

  // Use fetched data if available, otherwise fallback to original item
  const dataResult = data ?? item
  const isLoadingResult = isLoading && !isWholeItem
  const errorResult = !!error && !data && !isWholeItem // Only show error if no fallback data available

  const itemWithCollectionContext = useMemo(() => {
    if (!dataResult) return dataResult
    // Keep existing collectionRef if present
    if (dataResult.collectionRef) {
      return dataResult
    }
    // Inherit collectionRef from the original item if available
    if (item?.collectionRef) {
      return {
        ...dataResult,
        collectionRef: item.collectionRef,
      }
    }
    return dataResult
  }, [dataResult, item])

  // Saved with the render it's shown with now, so opening the set looks the same.
  const itemToSave = useMemo(
    () =>
      itemWithCollectionContext && {
        ...itemWithCollectionContext,
        render: item?.render ?? collectionRender,
        mapRender: item?.mapRender,
        isUserCollection: item?.isUserCollection ?? isUserItem,
      },
    [itemWithCollectionContext, item, collectionRender, isUserItem],
  )

  // Pinned items can come from other collections than the one open in the finder
  const downloadCollection = itemWithCollectionContext?.collectionRef ?? collection
  // Collections under a workspace's catalog (purchased data, workflow outputs) are private
  const downloadWorkspace = downloadCollection
    ? extractWorkspaceFromCollection(downloadCollection)
    : null
  const isPrivate = isPrivateItem({
    isUserCollection: item?.isUserCollection ?? isUserItem,
    collection: downloadCollection,
  })

  const handleTabChange = (value: string) => {
    dataFinderStore.send({ type: 'setInfoPanelTab', tab: value as InfoPanelTab })
    if (value === 'download' && itemWithCollectionContext) {
      trackViewItemDownloads({
        item: itemWithCollectionContext,
        assetCount: Object.keys(itemWithCollectionContext.assets ?? {}).length,
        source: 'panel',
      })
    }
  }

  return (
    <>
      {item && (
        <>
          <Flex direction="column" gap="1">
            <Flex justify="between" align="center">
              <Text weight="medium" size="5" className={styles.title} title={item.id}>
                {item.id}
              </Text>
              <Flex direction="row" gap="5" justify="start">
                {isAuthenticated && currentWorkspace && itemToSave && (
                  <Tooltip content="Add this item to a saved set">
                    <IconButton
                      variant="ghost"
                      onClick={() => setIsSaveToSetOpen(true)}
                      aria-label="Add to set"
                    >
                      <BookmarkIcon width="20" height="20" color="#60646C" />
                    </IconButton>
                  </Tooltip>
                )}
                <IconButton variant="ghost" onClick={onClose} aria-label="Close">
                  <Cross1Icon width="20" height="20" color="#60646C" />
                </IconButton>
              </Flex>
            </Flex>
            <Text size="3" className={styles.subtitle}>
              {item.properties.datetime
                ? convertDateToUTCString(new Date(item.properties.datetime))
                : 'N/A'}
            </Text>
          </Flex>

          <Tabs.Root value={activeTab} onValueChange={handleTabChange}>
            <Tabs.List style={{ justifySelf: 'flex-start', fontSize: 16 }}>
              <Tabs.Trigger value="metadata">Metadata</Tabs.Trigger>
              <Tabs.Trigger value="assets">Assets</Tabs.Trigger>
              <Tabs.Trigger value="resources">Additional Resources</Tabs.Trigger>
              <Tabs.Trigger value="download">Download</Tabs.Trigger>
            </Tabs.List>

            <Box pt="6">
              <Tabs.Content value="metadata">
                <MetadataSection
                  stacElement={itemWithCollectionContext}
                  isLoading={isLoadingResult}
                  hasError={!!errorResult}
                  ignoredFields={['providers']}
                />
              </Tabs.Content>

              <Tabs.Content value="assets">
                <AssetSection
                  item={itemWithCollectionContext}
                  isLoading={isLoadingResult}
                  hasError={!!errorResult}
                />
              </Tabs.Content>

              <Tabs.Content value="resources">
                <AdditionalResourcesSection
                  links={itemWithCollectionContext?.links}
                  isLoading={isLoadingResult}
                  hasError={!!errorResult}
                />
              </Tabs.Content>

              <Tabs.Content value="download">
                {isLoadingResult ? (
                  <Text>Loading data...</Text>
                ) : itemWithCollectionContext ? (
                  <ItemDownloads
                    item={itemWithCollectionContext}
                    collection={downloadCollection}
                    isPrivate={isPrivate}
                    workspace={downloadWorkspace ?? currentWorkspace}
                  />
                ) : null}
              </Tabs.Content>
            </Box>
          </Tabs.Root>

          {itemToSave && (
            <SaveToSetDialog
              open={isSaveToSetOpen}
              onOpenChange={setIsSaveToSetOpen}
              items={[itemToSave]}
              initialMode="existing"
            />
          )}
        </>
      )}
    </>
  )
}
