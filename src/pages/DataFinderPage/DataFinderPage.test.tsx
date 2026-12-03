import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Theme } from '@radix-ui/themes'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fetchItemById, fetchItems } from '@/services/processCatalogueService'
import {
  fetchProcessByIdFromFixtures,
  fetchProcessesFromFixtures,
  listRecord,
  ndviWorkflow,
  pinSetNotebook,
  stubBrowserGlobals,
} from '@/test-data/runWorkflow'
import { hideRunPanel, queryRunPanel, runPanel } from '@/test-data/runPanel'
import dataFinderStore from './useFinderStore'
import { DataFinderPage } from './DataFinderPage'

vi.mock('@/services/processCatalogueService', () => ({
  fetchItems: vi.fn(),
  fetchItemById: vi.fn(),
}))
// The map and the sidebar have their own tests; this file checks the page's URL handling
vi.mock('@/components/Map/Map', () => ({ Map: () => null }))
vi.mock('@/components/SidePanel/SidePanel', () => ({ SidePanel: () => null }))
vi.mock('@/hooks/useCollectionFromPath', () => ({
  useCollectionFromPath: (collectionPath: string) => ({
    status: 'loading',
    parsedPath: { type: 'public', collectionId: collectionPath },
    isUserCollection: false,
    collectionQueries: { isFetched: false, data: [] },
    userCollectionQuery: { isFetched: false, data: [] },
    workspaceTokensData: undefined,
  }),
}))

const chosenProcess = () => dataFinderStore.getSnapshot().context.chosenProcess

let navigateTo: (to: string) => void = () => undefined

/** Shows the current query string and lets a test move to another route. */
const LocationProbe = () => {
  const location = useLocation()
  navigateTo = useNavigate()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

const processParam = () => {
  const location = screen.getByTestId('location').textContent ?? ''
  return new URLSearchParams(location.split('?')[1] ?? '').get('process')
}

const renderFinder = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <Theme>
          <Routes>
            <Route
              path="/finder/*"
              element={
                <>
                  <DataFinderPage />
                  <LocationProbe />
                </>
              }
            />
            <Route path="/" element={<LocationProbe />} />
          </Routes>
        </Theme>
      </QueryClientProvider>
    </MemoryRouter>,
  )

beforeEach(() => {
  stubBrowserGlobals()
  hideRunPanel()
  dataFinderStore.send({ type: 'clearProcess' })
  vi.mocked(fetchItems).mockImplementation(fetchProcessesFromFixtures)
  vi.mocked(fetchItemById).mockImplementation(fetchProcessByIdFromFixtures)
})

afterEach(() => {
  dataFinderStore.send({ type: 'clearProcess' })
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('DataFinderPage process parameter', () => {
  it('chooses the process named in the URL', async () => {
    renderFinder('/finder/sentinel2_ard?process=ndvi')
    await waitFor(() => expect(chosenProcess()?.id).toBe('ndvi'))
    expect(chosenProcess()?.properties.title).toBe('NDVI')
  })

  it('ignores an unknown process id', async () => {
    renderFinder('/finder/sentinel2_ard?process=no-such-process')
    // Let the lookup finish before checking nothing was chosen
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(chosenProcess()).toBeUndefined()
  })

  it('treats a pin-set notebook id as unknown', async () => {
    renderFinder(`/finder/sentinel2_ard?process=${pinSetNotebook.id}`)
    await waitFor(() => expect(processParam()).toBeNull())
    expect(chosenProcess()).toBeUndefined()
  })

  it('chooses no process when the URL names none', async () => {
    renderFinder('/finder/sentinel2_ard')
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(chosenProcess()).toBeUndefined()
  })

  it('writes the chosen process to the URL', async () => {
    renderFinder('/finder/sentinel2_ard')
    act(() => dataFinderStore.send({ type: 'chooseProcess', process: listRecord(ndviWorkflow) }))
    await waitFor(() => expect(processParam()).toBe('ndvi'))
    expect(screen.getByTestId('location')).toHaveTextContent('/finder/sentinel2_ard')
  })

  it('removes the process from the URL when it is cleared', async () => {
    renderFinder('/finder/sentinel2_ard?process=ndvi')
    await waitFor(() => expect(chosenProcess()?.id).toBe('ndvi'))
    act(() => dataFinderStore.send({ type: 'clearProcess' }))
    await waitFor(() => expect(processParam()).toBeNull())
  })

  it('keeps the chosen process when the user opens another dataset', async () => {
    renderFinder('/finder/sentinel2_ard?process=ndvi')
    await waitFor(() => expect(chosenProcess()?.id).toBe('ndvi'))
    act(() => navigateTo('/finder/landsat_c2l2'))
    await waitFor(() => expect(processParam()).toBe('ndvi'))
    expect(screen.getByTestId('location')).toHaveTextContent('/finder/landsat_c2l2')
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('clears the chosen process when the user leaves the Data Finder', async () => {
    renderFinder('/finder/sentinel2_ard?process=ndvi')
    await waitFor(() => expect(chosenProcess()?.id).toBe('ndvi'))
    act(() => navigateTo('/'))
    expect(chosenProcess()).toBeUndefined()
  })

  it('clears the chosen process when the Data Finder unmounts', async () => {
    const { unmount } = renderFinder('/finder/sentinel2_ard?process=ndvi')
    await waitFor(() => expect(chosenProcess()?.id).toBe('ndvi'))
    unmount()
    expect(chosenProcess()).toBeUndefined()
  })
})

describe('DataFinderPage process parameter and the run panel', () => {
  it('opens the run panel on the process named in the URL', async () => {
    renderFinder('/finder/sentinel2_ard?process=ndvi')
    const panel = await runPanel()
    await waitFor(() => expect(panel).toHaveTextContent('NDVI'))
    expect(chosenProcess()?.id).toBe('ndvi')
  })

  it('leaves the run panel hidden for an unknown process id', async () => {
    renderFinder('/finder/sentinel2_ard?process=no-such-process')
    await waitFor(() => expect(processParam()).toBeNull())
    expect(queryRunPanel()).toBeNull()
    expect(screen.getByRole('button', { name: 'Processes' })).toBeInTheDocument()
  })
})
