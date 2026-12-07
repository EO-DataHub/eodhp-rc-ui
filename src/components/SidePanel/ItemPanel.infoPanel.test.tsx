import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import type { Collection, Item } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { fetchItem, fetchItemByUrl } from '@/services/itemService'
import { fetchWorkspaceTokens } from '@/services/workspaceTokenService'
import { stubBrowserGlobals } from '@/test-data/runWorkflow'
import { sentinelCollection } from '@/test-data/runWorkflowFanOut'
import { withProviders } from '@/test-data/runWorkflowRender'
import { ItemPanel } from './ItemPanel'

vi.mock('@/services/itemService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/itemService')>()),
  fetchItem: vi.fn(),
  fetchItemByUrl: vi.fn(),
}))
vi.mock('@/services/workspaceTokenService', () => ({
  fetchWorkspaceTokens: vi.fn(),
  fetchWorkspaces: vi.fn(),
}))
vi.mock('@/hooks/useGoogleAnalyticsActions', () => ({
  useAnalyticsActions: () => ({ trackViewItemDownloads: vi.fn() }),
}))
// The item lists have their own tests; this file checks the item info panel
vi.mock('@/components/SidePanel/Tabs/Tabs', () => ({ default: () => null }))
vi.mock('@/components/ItemDownloads/ItemDownloads', () => ({ ItemDownloads: () => null }))

const SELF_HREF =
  'https://hub.example/api/catalogue/stac/catalogs/user/catalogs/wf-ws/catalogs/processing-results/catalogs/ndwi/collections/run-1/items/S2B_OUT'

const resultsCollection = {
  id: 'run-1',
  title: 'NDWI results',
  description: '',
  extent: {},
  isJobCollection: true,
  links: [
    {
      rel: 'self',
      href: 'https://wf-ws.ws.example/files/store/processing-results/ndwi/run-1.json',
    },
  ],
} as unknown as Collection

/** A workflow output pinned from the run panel: it holds the whole item and its own collection. */
const pinnedOutput = {
  id: 'S2B_OUT',
  type: 'Feature',
  collection: 'run-1',
  pinId: 'S2B_OUT-ndwi@run-1',
  runOutputKey: 'job-1/S2B_OUT',
  geometry: { type: 'Point', coordinates: [0, 0] },
  bbox: [0, 0, 0, 0],
  properties: { datetime: '2026-07-08T11:43:49Z', gsd: 10 },
  assets: {},
  links: [
    { rel: 'self', href: SELF_HREF, type: 'application/geo+json' },
    {
      rel: 'parent',
      href: 'https://wf-ws.ws.example/files/store/processing-results/ndwi.json',
      type: 'application/json',
    },
  ],
  collectionRef: resultsCollection,
  isUserCollection: false,
} as unknown as Item

const openInfo = (item: Item = pinnedOutput) =>
  act(() => {
    dataFinderStore.send({ type: 'toggleItemInfoPanel', item })
  })

beforeAll(() => {
  // setupTests.ts stubs URL; item links need the real one
  vi.unstubAllGlobals()
})

beforeEach(() => {
  stubBrowserGlobals()
  dataFinderStore.send({ type: 'closeSecondaryPanel' })
  dataFinderStore.send({ type: 'setCollection', collection: sentinelCollection })
  vi.mocked(fetchWorkspaceTokens).mockResolvedValue({ access: 'ws-token' } as never)
})

afterEach(() => {
  dataFinderStore.send({ type: 'closeSecondaryPanel' })
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('item info for a workflow output pinned while another collection is open', () => {
  it('reads the item from its catalogue self link with its workspace token', async () => {
    vi.mocked(fetchItemByUrl).mockResolvedValue(pinnedOutput)
    render(withProviders(<ItemPanel collection={sentinelCollection} />))
    openInfo()

    await waitFor(() =>
      expect(fetchItemByUrl).toHaveBeenCalledWith({
        itemUrl: SELF_HREF,
        workspaceToken: 'ws-token',
      }),
    )
    expect(fetchWorkspaceTokens).toHaveBeenCalledWith('wf-ws', 'token')
    expect(fetchItem).not.toHaveBeenCalled()
    expect(await screen.findByText('GSD')).toBeInTheDocument()
    expect(screen.queryByText('Error loading items!')).not.toBeInTheDocument()
  })

  it('shows the pinned item while the catalogue is read, and if reading it fails', async () => {
    let fail: (error: Error) => void = vi.fn()
    vi.mocked(fetchItemByUrl).mockReturnValue(
      new Promise((_, reject) => {
        fail = reject
      }),
    )
    render(withProviders(<ItemPanel collection={sentinelCollection} />))
    openInfo()

    expect(await screen.findByText('GSD')).toBeInTheDocument()
    expect(screen.queryByText('Loading data...')).not.toBeInTheDocument()
    await waitFor(() => expect(fetchItemByUrl).toHaveBeenCalled())

    act(() => fail(new Error('Unauthorized')))
    await waitFor(() => expect(screen.getByText('GSD')).toBeInTheDocument())
    expect(screen.queryByText('Error loading items!')).not.toBeInTheDocument()
  })

  it('shows the error for an item pinned from a job collection search, which holds only some of the item', async () => {
    vi.mocked(fetchItemByUrl).mockRejectedValue(new Error('Unauthorized'))
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { runOutputKey: _key, ...searchPin } = pinnedOutput
    render(withProviders(<ItemPanel collection={sentinelCollection} />))
    openInfo(searchPin as Item)

    expect(await screen.findByText('Error loading items!')).toBeInTheDocument()
  })
})
