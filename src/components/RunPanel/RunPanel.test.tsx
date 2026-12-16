import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient } from '@tanstack/react-query'
import type { Collection, Item, ProcessDetail, WorkflowJob } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { fetchItemById, fetchItems as fetchCatalogue } from '@/services/processCatalogueService'
import { fetchItemByUrl, fetchItems as searchItems } from '@/services/itemService'
import { launchWorkflow } from '@/services/workflowLaunchService'
import { fetchWorkspaceTokens } from '@/services/workspaceTokenService'
import { fetchSavedSet, fetchSavedSets } from '@/services/savedSetsService'
import {
  fetchJobResults,
  fetchCalledJobs,
  fetchJobsForWorkspace,
} from '@/services/workflowJobService'
import { useNotebookLaunch } from '@/hooks/useNotebookLaunch'
import { getRememberedJobInputs, rememberJobInputs } from '@/library/rememberedJobInputs'
import { runOutputTileErrorKey } from '@/library/pinnedLayerOrder'
import { MAX_TOTAL_ITEMS, PAGE_SIZE } from '@/hooks/useItemsQuery'
import {
  aoi,
  anyDatasetWorkflow,
  allProcesses,
  fetchProcessesFromFixtures,
  listRecord,
  item,
  ITEM_SELF_HREF,
  itemNotebook,
  itemWithoutLink,
  legacyWorkflow,
  ndviWorkflow,
  stubBrowserGlobals,
} from '@/test-data/runWorkflow'
import {
  clearPins,
  datesWorkflow,
  fanOutItem,
  fanOutItemHref,
  fanOutItems,
  pinItems,
  privateSetItem,
  requiredInputsWorkflow,
  savedSet,
  sentinelCollection,
  sentItemLinks,
  setItem,
  stubPointerApis,
  summaryOf,
  workspaceCollection,
} from '@/test-data/runWorkflowFanOut'
import { signedInAuth, withProviders, type ProviderOptions } from '@/test-data/runWorkflowRender'
import { RunPanel } from './RunPanel'
import {
  chooseProcess,
  currentRunStep,
  fetchAnyProcessById,
  goToRunStep,
  assetHref,
  DATA_ASSET_TITLES,
  fetchResultItem,
  hideRunPanel,
  jobLinks,
  jobResultsHref,
  jobRow,
  jobRowsIn,
  jobsResponse,
  listedJob,
  OTHER_ASSET_TITLES,
  resultCollection,
  resultItem,
  resultItemHref,
  openRunPanel,
  queryRunPanel,
  renderWithRunPanel,
  runPanel,
  runWorkflowButton,
  type RunStep,
  shownRunStep,
  sourceRadio,
  viewedJob,
} from '@/test-data/runPanel'

// Small limits, so the tests need few items and show the panel reads them from the config module
const limits = vi.hoisted(() => ({ CONFIRM_JOBS_ABOVE: 12, MAX_JOBS_PER_RUN: 20 }))
vi.mock('@/constants/workflowRunLimits', () => limits)
const { CONFIRM_JOBS_ABOVE, MAX_JOBS_PER_RUN } = limits

vi.mock('@/services/processCatalogueService', () => ({
  fetchItems: vi.fn(),
  fetchItemById: vi.fn(),
}))
vi.mock('@/services/workflowLaunchService', () => ({ launchWorkflow: vi.fn() }))
vi.mock('@/services/workspaceTokenService', () => ({
  fetchWorkspaceTokens: vi.fn(),
  fetchWorkspaces: vi.fn(),
}))
vi.mock('@/services/itemService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/itemService')>()),
  fetchItems: vi.fn(),
  fetchItemByUrl: vi.fn(),
}))
vi.mock('@/services/savedSetsService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/savedSetsService')>()),
  fetchSavedSets: vi.fn(),
  fetchSavedSet: vi.fn(),
}))
vi.mock('@/services/workflowJobService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/workflowJobService')>()),
  fetchJobsForWorkspace: vi.fn(),
  fetchCalledJobs: vi.fn(),
  fetchJobById: vi.fn(),
  fetchJobResults: vi.fn(),
  fetchJobLog: vi.fn(),
}))
vi.mock('@/hooks/useNotebookLaunch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useNotebookLaunch')>()),
  useNotebookLaunch: vi.fn(),
}))

type User = ReturnType<typeof userEvent.setup>

const landsat = {
  id: 'landsat_c2l2',
  title: 'Landsat C2 L2',
  description: '',
  links: [],
  extent: {},
} as unknown as Collection

const results = fanOutItems(PAGE_SIZE + 1, 'S2A_RESULT')
const set = savedSet([setItem('S2A_SET_1'), setItem('S2A_SET_2'), setItem('S2A_SET_3')])
const launchNotebook = vi.fn()

/** The list entry for a process, found by its exact title. */
const processEntry = async (panel: HTMLElement, title: string) => {
  const titleText = await within(panel).findByText(title, { exact: true })
  const entry = titleText.closest('button, a, [role="button"]')
  expect(entry).not.toBeNull()
  return entry as HTMLElement
}

const isBefore = (first: HTMLElement, second: HTMLElement) =>
  !!(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING)

const otherDatasetsHeading = (panel: HTMLElement) =>
  within(panel).findByRole('heading', { name: /^processes for other datasets$/i })

/** The smallest element whose whole text matches. */
const textElement = (container: HTMLElement, pattern: RegExp) =>
  within(container).getAllByText(
    (_, element) =>
      !!element &&
      pattern.test(element.textContent ?? '') &&
      Array.from(element.children).every((child) => !pattern.test(child.textContent ?? '')),
  )[0]

/** The review line with the job count and the items' dates. */
const reviewLine = (panel: HTMLElement) => textElement(panel, /\bjobs?\b.*·/i)

const nextButton = (panel: HTMLElement) => within(panel).getByRole('button', { name: 'Next' })

const hideButton = (panel: HTMLElement) =>
  within(panel).getByRole('button', { name: /^(hide|close)/i })

/**
 * Chooses a workflow, opens the panel on a source and waits for the form, which opens on About.
 * With a step, moves the form on to it.
 */
const openForm = async (
  source: 'item' | 'pinned' | 'set' | 'results',
  {
    process = ndviWorkflow,
    item,
    setId,
    step,
  }: { process?: ProcessDetail; item?: Item; setId?: string; step?: RunStep } = {},
  providerOptions: ProviderOptions = {},
) => {
  chooseProcess(process)
  openRunPanel({ source, item, setId })
  await renderWithRunPanel(null, providerOptions)
  const panel = await runPanel()
  await shownRunStep(panel)
  if (step) await goToRunStep(panel, step)
  return panel
}

/** Goes to the Review step, starts the run and waits for it to start. */
const runAndWait = async (user: User, panel: HTMLElement) => {
  await goToRunStep(panel, 'Review')
  await user.click(runWorkflowButton(panel))
  return within(panel).findByText(/\bjobs? started\b/i)
}

const outputsTab = (panel: HTMLElement) =>
  within(panel).getByRole('tab', { name: 'Workflow outputs' })

const processesTab = (panel: HTMLElement) => within(panel).getByRole('tab', { name: 'Processes' })

const sharedListCalls = () => vi.mocked(fetchCalledJobs).mock.calls.length
const userListCalls = () => vi.mocked(fetchJobsForWorkspace).mock.calls.length

beforeAll(() => {
  // setupTests.ts stubs URL; item links need the real one
  vi.unstubAllGlobals()
})

beforeEach(() => {
  stubBrowserGlobals()
  stubPointerApis()
  vi.stubEnv('VITE_HUB_BASE_URL', 'https://hub.example')
  vi.stubEnv('VITE_WORKFLOW_RESULTS_WORKSPACE_NAME', 'wf-ws')
  hideRunPanel()
  clearPins()
  dataFinderStore.send({ type: 'clearProcess' })
  dataFinderStore.send({ type: 'storeAoi', aoi: undefined })
  dataFinderStore.send({ type: 'setCollection', collection: sentinelCollection })
  dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { limit: 100 } })

  vi.mocked(fetchCatalogue).mockImplementation(fetchProcessesFromFixtures)
  vi.mocked(fetchItemById).mockImplementation(fetchAnyProcessById)
  vi.mocked(searchItems).mockResolvedValue(results)
  vi.mocked(fetchSavedSets).mockResolvedValue([summaryOf(set)])
  vi.mocked(fetchSavedSet).mockResolvedValue(set)
  vi.mocked(fetchWorkspaceTokens).mockResolvedValue({ access: 'ws-token' } as never)
  vi.mocked(fetchJobsForWorkspace).mockResolvedValue(jobsResponse([]))
  vi.mocked(fetchCalledJobs).mockResolvedValue(jobsResponse([]))
  let jobNumber = 0
  vi.mocked(launchWorkflow).mockImplementation(() => {
    jobNumber += 1
    return Promise.resolve({
      workflowId: `job-${jobNumber}`,
      status: 'accepted',
      submittedAt: '2026-11-02T10:00:00Z',
    })
  })
  vi.mocked(useNotebookLaunch).mockImplementation((params) => ({
    notebooks: [],
    selectedNotebook: params.notebook ?? null,
    setSelectedNotebook: vi.fn(),
    launch: launchNotebook,
    isLoadingNotebooks: false,
    isLaunching: false,
    notebooksError: null,
    launchError: null,
    retry: vi.fn(),
  }))
})

afterEach(() => {
  hideRunPanel()
  clearPins()
  dataFinderStore.send({ type: 'clearProcess' })
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Run panel and process list', () => {
  it('opens from the Processes button as a landmark, and × hides it again', async () => {
    const user = userEvent.setup()
    await renderWithRunPanel()
    expect(queryRunPanel()).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Processes' }))
    const panel = await runPanel()
    expect(panel.tagName).toBe('ASIDE')
    expect(screen.queryByRole('dialog')).toBeNull()

    await user.click(hideButton(panel))
    expect(queryRunPanel()).toBeNull()
    expect(screen.getByRole('button', { name: 'Processes' })).toBeInTheDocument()
  })

  it('lists the processes for the open dataset, then Processes for other datasets, without set notebooks', async () => {
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    const title = await within(panel).findByRole('heading', {
      name: 'Processes for Sentinel-2 ARD',
    })
    const other = await otherDatasetsHeading(panel)
    for (const name of ['NDVI', 'Clip', 'Footprint', 'Area mask', 'Change detection']) {
      const entry = await processEntry(panel, name)
      expect(isBefore(title, entry) && isBefore(entry, other)).toBe(true)
    }
    const notebook = await processEntry(panel, 'NDVI notebook')
    expect(isBefore(notebook, other)).toBe(true)
    expect(isBefore(other, await processEntry(panel, 'Landsat surface temperature'))).toBe(true)
    expect(within(panel).queryByText('Set statistics')).toBeNull()

    const workflow = await processEntry(panel, 'NDVI')
    expect(workflow).toHaveTextContent(/workflow/i)
    expect(workflow).toHaveTextContent('Maps vegetation health from one Sentinel-2 item.')
    expect(notebook).toHaveTextContent(/notebook/i)
    expect(notebook).toHaveTextContent('Explore NDVI for one item in Jupyter.')
  })

  it("lists each process's summary, not its full description, and the description when it has no summary", async () => {
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    const withSummary = await processEntry(panel, 'NDVI')
    expect(withSummary).toHaveTextContent(ndviWorkflow.properties.summary!)
    expect(withSummary).not.toHaveTextContent(ndviWorkflow.properties.description!)

    const withoutSummary = await processEntry(panel, 'Clip')
    expect(legacyWorkflow.properties.summary).toBeUndefined()
    expect(withoutSummary).toHaveTextContent(legacyWorkflow.properties.description!)
  })

  it('changes the list and its title when the dataset changes', async () => {
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await within(panel).findByRole('heading', { name: 'Processes for Sentinel-2 ARD' })

    act(() => {
      dataFinderStore.send({ type: 'setCollection', collection: landsat })
    })

    expect(
      await within(panel).findByRole('heading', { name: 'Processes for Landsat C2 L2' }),
    ).toBeInTheDocument()
    const other = await otherDatasetsHeading(panel)
    expect(isBefore(await processEntry(panel, 'Landsat surface temperature'), other)).toBe(true)
    expect(isBefore(other, await processEntry(panel, 'NDVI'))).toBe(true)
  })

  it('says when no process runs on the open dataset, above the processes for other datasets', async () => {
    // Only processes tied to datasets, as one with none runs on every dataset
    vi.mocked(fetchCatalogue).mockImplementation((params: { type?: string } = {}) =>
      Promise.resolve({
        data: {
          items: allProcesses
            .filter((record) => !params.type || record.properties.type === params.type)
            .filter((record) => record.properties.applicableCollections?.length)
            .map(listRecord),
        } as never,
        error: null,
      }),
    )
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    act(() => {
      dataFinderStore.send({
        type: 'setCollection',
        collection: { ...landsat, id: 'no_processes', title: 'No processes' } as Collection,
      })
    })

    const none = await within(panel).findByText('No processes for this dataset.')
    expect(isBefore(none, await otherDatasetsHeading(panel))).toBe(true)
  })

  it('chooses a process from the list, and Back to processes list shows the list again', async () => {
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(await processEntry(panel, 'NDVI'))
    expect(dataFinderStore.getSnapshot().context.chosenProcess?.id).toBe('ndvi')
    await waitFor(() =>
      expect(within(panel).queryByRole('heading', { name: /^processes for /i })).toBeNull(),
    )

    await user.click(within(panel).getByRole('button', { name: 'Back to processes list' }))
    expect(dataFinderStore.getSnapshot().context.chosenProcess).toBeUndefined()
    expect(
      await within(panel).findByRole('heading', { name: 'Processes for Sentinel-2 ARD' }),
    ).toBeInTheDocument()
  })

  it('shows a badge with the selected process and its source when hidden, which opens the panel again', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(3))
    chooseProcess(ndviWorkflow)
    openRunPanel({ source: 'pinned' })
    await renderWithRunPanel()

    await user.click(hideButton(await runPanel()))
    const badge = screen.getByRole('button', { name: /NDVI selected · 3 pinned items/i })

    await user.click(badge)
    const panel = await runPanel()
    expect(dataFinderStore.getSnapshot().context.chosenProcess?.id).toBe('ndvi')
    expect(panel).toHaveTextContent('NDVI')
  })

  it('says "process", not "tool", in the open panel, with or without a process selected', async () => {
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    const words = () =>
      [
        panel.textContent ?? '',
        ...Array.from(panel.querySelectorAll('[aria-label], [title]')).flatMap((element) => [
          element.getAttribute('aria-label') ?? '',
          element.getAttribute('title') ?? '',
        ]),
      ]
        .join(' ')
        .replace(/Integration Tools/g, '')

    await within(panel).findByRole('heading', { name: 'Processes for Sentinel-2 ARD' })
    expect(words()).not.toMatch(/\btools?\b/i)

    // The run form opens on About, and Run on is as far as it goes with no item picked
    await user.click(await processEntry(panel, 'NDVI'))
    expect(await shownRunStep(panel)).toBe('About')
    expect(words()).not.toMatch(/\btools?\b/i)
    await goToRunStep(panel, 'Run on')
    expect(words()).not.toMatch(/\btools?\b/i)
  })
})

describe('Theme filter in the process list', () => {
  const themeButton = (panel: HTMLElement, name: string) =>
    within(within(panel).getByRole('group', { name: 'Theme' })).getByRole('button', { name })

  it("offers only the themes the processes have, and shows each process's theme", async () => {
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await processEntry(panel, 'NDVI')

    const group = within(panel).getByRole('group', { name: 'Theme' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['All', 'Vegetation', 'Water', 'Utilities'])
    expect(themeButton(panel, 'All')).toHaveAttribute('aria-pressed', 'true')
    expect(await processEntry(panel, 'NDVI')).toHaveTextContent('Vegetation')
    expect(await processEntry(panel, 'Clip')).toHaveTextContent('Utilities')
  })

  it("lists only the chosen theme's processes in both groups, and All lists every process again", async () => {
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await processEntry(panel, 'NDVI')

    await user.click(themeButton(panel, 'Vegetation'))
    expect(themeButton(panel, 'Vegetation')).toHaveAttribute('aria-pressed', 'true')
    await processEntry(panel, 'NDVI')
    await processEntry(panel, 'NDVI notebook')
    for (const name of ['Clip', 'Footprint', 'Landsat surface temperature']) {
      expect(within(panel).queryByText(name, { exact: true })).toBeNull()
    }
    expect(within(panel).queryByRole('heading', { name: /other datasets/i })).toBeNull()

    await user.click(themeButton(panel, 'All'))
    await processEntry(panel, 'Clip')
    await processEntry(panel, 'Landsat surface temperature')
  })

  it('says when the chosen theme has no processes for the open dataset', async () => {
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await processEntry(panel, 'NDVI')

    await user.click(themeButton(panel, 'Water'))
    expect(within(panel).getByText('No water processes for this dataset.')).toBeInTheDocument()
    const other = await otherDatasetsHeading(panel)
    expect(isBefore(other, await processEntry(panel, 'Landsat surface temperature'))).toBe(true)
    expect(within(panel).queryByText('NDVI', { exact: true })).toBeNull()
  })
})

describe('Run form in the panel', () => {
  it('runs on this item, starting on Run on with the item shown, one step at a time', async () => {
    const user = userEvent.setup()
    const one = fanOutItem('S2A_ONE')
    const panel = await openForm('item', { item: one })

    // Opened with an item, the form starts on Run on and names the item
    expect(currentRunStep(panel)).toBe('Run on')
    expect(panel).toHaveTextContent('Step 2 of 4')
    expect(sourceRadio(panel, /single item/i)).toBeChecked()
    expect(panel).toHaveTextContent('S2A_ONE')

    await user.click(within(panel).getByRole('button', { name: 'Back' }))
    expect(currentRunStep(panel)).toBe('About')
    expect(panel).toHaveTextContent('Step 1 of 4')
    expect(within(panel).queryByRole('button', { name: 'Back' })).toBeNull()
    expect(within(panel).queryByRole('button', { name: 'Run workflow' })).toBeNull()

    await goToRunStep(panel, 'Review')
    expect(panel).toHaveTextContent('Step 4 of 4')
    expect(panel).toHaveTextContent('S2A_ONE')
    expect(reviewLine(panel)).toHaveTextContent(/\b1 job\b/i)
    expect(within(panel).queryByRole('button', { name: 'Next' })).toBeNull()
    expect(runWorkflowButton(panel)).toBeEnabled()
  })

  it('skips the Inputs step for a workflow with no inputs to set', async () => {
    const user = userEvent.setup()
    const panel = await openForm('item', {
      process: anyDatasetWorkflow,
      item: fanOutItem('S2A_NO_INPUTS'),
    })
    expect(currentRunStep(panel)).toBe('Run on')
    expect(panel).toHaveTextContent('Step 2 of 3')
    await user.click(within(panel).getByRole('button', { name: 'Next' }))
    expect(currentRunStep(panel)).toBe('Review')
    expect(panel).toHaveTextContent('Step 3 of 3')
    expect(within(panel).queryByRole('heading', { name: 'Inputs' })).toBeNull()

    await user.click(within(panel).getByRole('button', { name: 'Back' }))
    expect(currentRunStep(panel)).toBe('Run on')
  })

  it('moves to Run on when an item is picked from outside the form while it shows About', async () => {
    const panel = await openForm('item')
    expect(currentRunStep(panel)).toBe('About')

    act(() => {
      dataFinderStore.send({ type: 'openRunPanel', item: fanOutItem('S2A_FROM_CARD') })
    })
    await waitFor(() => expect(currentRunStep(panel)).toBe('Run on'))
    expect(sourceRadio(panel, /single item/i)).toBeChecked()
    await goToRunStep(panel, 'Review')
    expect(panel).toHaveTextContent('S2A_FROM_CARD')
  })

  it("shows the workflow's description on the About step, not above the form", async () => {
    const description = ndviWorkflow.properties.description!
    // With no item the form starts on About
    const panel = await openForm('pinned')

    expect(currentRunStep(panel)).toBe('About')
    const shown = within(panel).getAllByText(description)
    expect(shown).toHaveLength(1)
    const step = within(panel).getByRole('region', { name: 'About' })
    expect(step).toContainElement(shown[0])

    await goToRunStep(panel, 'Run on')
    expect(within(panel).queryByText(description)).toBeNull()
  })

  it("shows the workflow's listed description when its details fail to load", async () => {
    const description = ndviWorkflow.properties.description!
    vi.mocked(fetchItemById).mockResolvedValue({ data: undefined, error: 'Boom' } as never)
    chooseProcess(ndviWorkflow)
    openRunPanel({ source: 'pinned' })
    await renderWithRunPanel()
    const panel = await runPanel()

    await within(panel).findByRole('button', { name: 'Retry' })
    expect(within(panel).getByText(description)).toBeInTheDocument()
  })

  it('keeps the step it was on when the user looks at Workflow outputs and comes back', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2, 'S2A_PIN'))
    const panel = await openForm('pinned', { step: 'Review' })

    await user.click(outputsTab(panel))
    expect(currentRunStep(panel)).toBeUndefined()
    await user.click(processesTab(panel))
    expect(currentRunStep(panel)).toBe('Review')
  })

  it('says why Next is disabled on Run on when there are no pinned items', async () => {
    const panel = await openForm('pinned', { step: 'Run on' })
    expect(panel).toHaveTextContent(/there are no items to run on/i)
    expect(nextButton(panel)).toBeDisabled()
  })

  it('asks for a saved set on Run on, and the note goes once one is picked', async () => {
    const user = userEvent.setup()
    const panel = await openForm('set', { step: 'Run on' })
    expect(panel).toHaveTextContent(/pick a saved set to continue/i)
    expect(nextButton(panel)).toBeDisabled()

    await user.click(await within(panel).findByRole('radio', { name: /coastal set/i }))
    await waitFor(() => expect(nextButton(panel)).toBeEnabled())
    expect(panel).not.toHaveTextContent(/pick a saved set to continue/i)
  })

  it('says the items are loading on Run on while All results loads', async () => {
    vi.mocked(searchItems).mockReturnValue(new Promise(() => undefined))
    const panel = await openForm('results', { step: 'Run on' })
    expect(panel).toHaveTextContent(/loading the items/i)
    expect(nextButton(panel)).toBeDisabled()
  })

  it('defaults to Single item, and says how to pick one until an item is picked', async () => {
    // Pinned items no longer win the default
    pinItems(fanOutItems(3, 'S2A_PIN'))
    chooseProcess(ndviWorkflow)
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await goToRunStep(panel, 'Run on')

    expect(sourceRadio(panel, /single item/i)).toBeChecked()
    expect(panel).toHaveTextContent(/pick an item: press run ndvi on a result card/i)
    // With no item there is nothing to run on, so the form cannot go on to its next step
    expect(within(panel).getByRole('button', { name: 'Next' })).toBeDisabled()
  })

  it('shows the badge as no item picked when Single item has no item', async () => {
    const user = userEvent.setup()
    chooseProcess(ndviWorkflow)
    openRunPanel()
    await renderWithRunPanel()

    await user.click(hideButton(await runPanel()))
    expect(
      screen.getByRole('button', { name: /NDVI selected · no item picked/i }),
    ).toBeInTheDocument()
  })

  it('runs on the pinned items, and the job count follows pins and unpins', async () => {
    const user = userEvent.setup()
    const pinned = fanOutItems(3, 'S2A_PIN')
    pinItems(pinned)
    const panel = await openForm('pinned', { step: 'Run on' })
    expect(sourceRadio(panel, /pinned items/i)).toBeChecked()
    await goToRunStep(panel, 'Review')
    expect(reviewLine(panel)).toHaveTextContent(/\b3 jobs\b/i)

    const [first] = dataFinderStore.getSnapshot().context.pinnedItems
    act(() => {
      dataFinderStore.send({ type: 'removePinnedItem', item: first })
    })
    await waitFor(() => expect(reviewLine(panel)).toHaveTextContent(/\b2 jobs\b/i))

    await user.click(runWorkflowButton(panel))
    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(2))
    expect(new Set(sentItemLinks(vi.mocked(launchWorkflow).mock.calls))).toEqual(
      new Set(pinned.slice(1).map((entry) => fanOutItemHref(entry.id))),
    )
  })

  it('shows Starting… on the Run workflow button while the run is sent', async () => {
    const user = userEvent.setup()
    vi.mocked(launchWorkflow).mockImplementation(() => new Promise(() => undefined))
    const panel = await openForm('item', { item: fanOutItem('S2A_SENDING'), step: 'Review' })

    await user.click(runWorkflowButton(panel))
    expect(await within(panel).findByRole('button', { name: 'Starting…' })).toBeDisabled()
  })

  it('runs on a saved set', async () => {
    const user = userEvent.setup()
    const panel = await openForm('set', { step: 'Run on' })
    expect(sourceRadio(panel, /saved set/i)).toBeChecked()

    await user.click(await within(panel).findByRole('radio', { name: /coastal set/i }))
    await goToRunStep(panel, 'Review')
    await waitFor(() => expect(reviewLine(panel)).toHaveTextContent(/\b3 jobs\b/i))
  })

  it('runs on all results, and the job count follows the search filters', async () => {
    const panel = await openForm('results', { step: 'Run on' })
    expect(sourceRadio(panel, /all results/i)).toBeChecked()
    await goToRunStep(panel, 'Review')
    await waitFor(() =>
      expect(reviewLine(panel)).toHaveTextContent(new RegExp(`\\b${results.length} jobs\\b`, 'i')),
    )

    vi.mocked(searchItems).mockResolvedValue(fanOutItems(5, 'S2A_CLOUDLESS'))
    act(() => {
      dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { limit: 100, cloud: 10 } })
    })
    await waitFor(() => expect(reviewLine(panel)).toHaveTextContent(/\b5 jobs\b/i))
  })

  it('stays open on the same form and step while the search results reload', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const panel = await openForm('results', { step: 'Review' }, { queryClient })
    await waitFor(() =>
      expect(reviewLine(panel)).toHaveTextContent(new RegExp(`\\b${results.length} jobs\\b`, 'i')),
    )
    const callsBefore = vi.mocked(searchItems).mock.calls.length

    let finishReload: ((items: Item[]) => void) | undefined
    vi.mocked(searchItems).mockImplementation(
      () => new Promise<Item[]>((resolve) => (finishReload = resolve)),
    )
    act(() => {
      void queryClient.invalidateQueries({ queryKey: ['Items'] })
    })
    await waitFor(() => expect(finishReload).toBeDefined())

    // While the reload is in flight
    expect(await runPanel()).toBe(panel)
    expect(currentRunStep(panel)).toBe('Review')

    act(() => finishReload!(fanOutItems(4, 'S2A_RELOADED')))
    await waitFor(() => expect(reviewLine(panel)).toHaveTextContent(/\b4 jobs\b/i))
    expect(await runPanel()).toBe(panel)
    expect(currentRunStep(panel)).toBe('Review')
    expect(vi.mocked(searchItems).mock.calls.length).toBe(callsBefore + 1)

    await goToRunStep(panel, 'Run on')
    expect(sourceRadio(panel, /all results/i)).toBeChecked()
  })

  it('asks to confirm above the confirmation threshold and blocks above the ceiling as pins change', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(CONFIRM_JOBS_ABOVE + 1, 'S2A_A'))
    const panel = await openForm('pinned', { step: 'Review' })

    const confirm = within(panel).getByRole('checkbox', {
      name: new RegExp(`yes, start ${CONFIRM_JOBS_ABOVE + 1} jobs`, 'i'),
    })
    expect(runWorkflowButton(panel)).toBeDisabled()
    await user.click(confirm)
    expect(runWorkflowButton(panel)).toBeEnabled()

    act(() => pinItems(fanOutItems(MAX_JOBS_PER_RUN - CONFIRM_JOBS_ABOVE, 'S2A_B')))
    expect(
      await within(panel).findByText(new RegExp(`at most ${MAX_JOBS_PER_RUN} jobs`, 'i')),
    ).toBeInTheDocument()
    expect(runWorkflowButton(panel)).toBeDisabled()
  })

  it('blocks a run on private items for a workflow that reads items by link', async () => {
    pinItems([fanOutItem('PRIVATE_1', { collection: 'purchased_s2' })], {
      isUserCollection: true,
      collection: workspaceCollection,
    })
    const panel = await openForm('pinned', { process: anyDatasetWorkflow, step: 'Review' })

    expect(await within(panel).findByText(/cannot read private data/i)).toBeInTheDocument()
    expect(runWorkflowButton(panel)).toBeDisabled()
  })

  it('includes the area once one is drawn on the map', async () => {
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned', { step: 'Inputs' })
    expect(within(panel).getByText(/draw an area on the map/i)).toBeInTheDocument()

    act(() => {
      dataFinderStore.send({ type: 'storeAoi', aoi })
    })
    await waitFor(() =>
      expect(
        within(panel).getByRole('checkbox', { name: /only run on my area of interest/i }),
      ).toBeChecked(),
    )
  })

  it('shows the started and failed jobs with their errors, and Retry failed jobs sends only the failed items', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(3, 'S2A_RETRY'))
    vi.mocked(launchWorkflow).mockImplementation((_url, variables) =>
      String(variables.stac_item).endsWith('S2A_RETRY_2')
        ? Promise.reject(new Error('Service unavailable'))
        : Promise.resolve({ workflowId: 'job-ok', status: 'accepted', submittedAt: '' }),
    )
    const panel = await openForm('pinned')

    expect(await runAndWait(user, panel)).toHaveTextContent(/\b2 jobs started\b/i)
    expect(panel).toHaveTextContent(/\b1 failed to start\b/i)
    expect(panel).toHaveTextContent('S2A_RETRY_2')
    expect(panel).toHaveTextContent('Service unavailable')
    expect(within(panel).queryByRole('button', { name: 'Run workflow' })).toBeNull()

    vi.mocked(launchWorkflow).mockClear()
    vi.mocked(launchWorkflow).mockResolvedValue({
      workflowId: 'job-retried',
      status: 'accepted',
      submittedAt: '',
    })
    await user.click(within(panel).getByRole('button', { name: 'Retry failed jobs' }))

    await waitFor(() =>
      expect(within(panel).queryByRole('button', { name: 'Retry failed jobs' })).toBeNull(),
    )
    expect(sentItemLinks(vi.mocked(launchWorkflow).mock.calls)).toEqual([
      fanOutItemHref('S2A_RETRY_2'),
    ])
  })

  it('goes back to the form on Run on with the same process, source and inputs on Run again', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned', { step: 'Inputs' })
    const threshold = within(panel).getByLabelText('Threshold')
    await user.clear(threshold)
    await user.type(threshold, '0.5')

    await runAndWait(user, panel)
    await user.click(within(panel).getByRole('button', { name: 'Run again' }))

    expect(await within(panel).findByRole('heading', { name: 'Run on' })).toBeInTheDocument()
    expect(panel).toHaveTextContent('NDVI')
    expect(sourceRadio(panel, /pinned items/i)).toBeChecked()
    await goToRunStep(panel, 'Inputs')
    expect(within(panel).getByLabelText('Threshold')).toHaveValue(0.5)
  })
})

describe('Run form details', () => {
  const launches = () => vi.mocked(launchWorkflow).mock.calls
  const sentVariables = (index: number) => launches()[index][1] as Record<string, unknown>
  const areaCheckbox = (panel: HTMLElement) =>
    within(panel).getByRole('checkbox', { name: /only run on my area of interest/i })

  it('sends the Hub values, the drawn area and the user values, and leaves the area out once unticked', async () => {
    const user = userEvent.setup()
    act(() => {
      dataFinderStore.send({ type: 'storeAoi', aoi })
    })
    const panel = await openForm('item', { item, step: 'Inputs' })

    expect(panel).toHaveTextContent('STAC item')
    expect(panel).toHaveTextContent(item.id)
    expect(panel).toHaveTextContent(/the area drawn on the map/i)
    expect(within(panel).queryByRole('textbox', { name: 'STAC item' })).toBeNull()
    expect(within(panel).getByLabelText('Threshold')).toHaveValue(0.3)

    await goToRunStep(panel, 'Review')
    expect(panel).toHaveTextContent('my-ws')
    await user.click(runWorkflowButton(panel))
    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(1))
    expect(fetchWorkspaceTokens).toHaveBeenCalledWith('my-ws', 'token')
    expect(launches()[0][2]).toBe('ws-token')
    expect(sentVariables(0)).toMatchObject({ stac_item: ITEM_SELF_HREF, aoi: JSON.stringify(aoi) })
    expect(String(sentVariables(0).threshold)).toBe('0.3')

    await user.click(await within(panel).findByRole('button', { name: 'Run again' }))
    await goToRunStep(panel, 'Inputs')
    await user.click(areaCheckbox(panel))
    expect(areaCheckbox(panel)).not.toBeChecked()
    await goToRunStep(panel, 'Review')
    await user.click(runWorkflowButton(panel))
    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(2))
    expect(sentVariables(1)).not.toHaveProperty('aoi')
    expect(sentVariables(1)).toMatchObject({ stac_item: ITEM_SELF_HREF })
  })

  it('disables Run workflow and asks for a workspace when none is selected', async () => {
    const user = userEvent.setup()
    const panel = await openForm(
      'item',
      { item, step: 'Review' },
      { auth: signedInAuth({ currentWorkspace: undefined }) },
    )

    expect(panel).toHaveTextContent(/select a workspace to run/i)
    expect(runWorkflowButton(panel)).toBeDisabled()
    await user.click(runWorkflowButton(panel))
    expect(launchWorkflow).not.toHaveBeenCalled()
  })

  it('disables Run workflow and sends no job when the item has no self link', async () => {
    const user = userEvent.setup()
    const panel = await openForm('item', { item: itemWithoutLink, step: 'Review' })

    expect(within(panel).getByText(/this item has no link/i)).toBeInTheDocument()
    expect(runWorkflowButton(panel)).toBeDisabled()
    await user.click(runWorkflowButton(panel))
    expect(fetchWorkspaceTokens).not.toHaveBeenCalled()
    expect(launchWorkflow).not.toHaveBeenCalled()
  })

  const failWithCode = (code: string) => async () => {
    const { launchWorkflow: realLaunch } = await vi.importActual<
      typeof import('@/services/workflowLaunchService')
    >('@/services/workflowLaunchService')
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({ error: 'denied', code }, { status: 401 }))),
    )
    vi.mocked(launchWorkflow).mockImplementationOnce(realLaunch)
  }

  it.each([
    {
      reason: 'sign-in is needed',
      arrange: failWithCode('AUTH_ERROR'),
      message: 'Authentication required. Please sign in and try again.',
    },
    {
      reason: 'the user lacks permission',
      arrange: failWithCode('AUTHZ_ERROR'),
      message: "You don't have permission to run this workflow.",
    },
    {
      reason: 'the run fails without an Error',
      arrange: () => {
        vi.mocked(fetchWorkspaceTokens).mockRejectedValueOnce('boom')
        return Promise.resolve()
      },
      message: "Couldn't start the workflow. Please try again.",
    },
  ])(
    'shows the error when the only job fails to start because $reason, and keeps the form and its inputs',
    async ({ arrange, message }) => {
      const user = userEvent.setup()
      await arrange()
      const panel = await openForm('item', { item, step: 'Inputs' })
      const threshold = within(panel).getByLabelText('Threshold')
      await user.clear(threshold)
      await user.type(threshold, '0.5')
      await goToRunStep(panel, 'Review')
      await user.click(runWorkflowButton(panel))

      expect(await within(panel).findByText(message)).toBeInTheDocument()
      expect(runWorkflowButton(panel)).toBeInTheDocument()
      await goToRunStep(panel, 'Inputs')
      expect(within(panel).getByLabelText('Threshold')).toHaveValue(0.5)
    },
  )

  it('disables the Run on choices that cannot be used, with the reason', async () => {
    const panel = await openForm('results', { step: 'Run on' })

    expect(sourceRadio(panel, /single item/i)).toBeEnabled()
    expect(panel).toHaveTextContent(/pick an item: press run ndvi on a result card/i)
    expect(sourceRadio(panel, /pinned items/i)).toBeDisabled()
    expect(panel).toHaveTextContent(/pin some items on the map first/i)
    expect(sourceRadio(panel, /all results/i)).toBeEnabled()
  })

  it('runs All results on the first results a run can start, and says so', async () => {
    const capText = /uses the first/i
    const panel = await openForm('results', { step: 'Review' })
    await waitFor(() =>
      expect(reviewLine(panel)).toHaveTextContent(new RegExp(`\\b${results.length} jobs\\b`, 'i')),
    )
    await goToRunStep(panel, 'Run on')
    expect(panel).not.toHaveTextContent(capText)

    // More results than a run can start
    const overCeiling = MAX_JOBS_PER_RUN + 5
    vi.mocked(searchItems).mockResolvedValue(fanOutItems(overCeiling, 'S2A_OVER'))
    act(() => {
      dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { limit: 100, cloud: 5 } })
    })
    await waitFor(() =>
      expect(panel).toHaveTextContent(
        new RegExp(`uses the first ${MAX_JOBS_PER_RUN} of ${overCeiling} results`, 'i'),
      ),
    )
    await goToRunStep(panel, 'Review')
    expect(reviewLine(panel)).toHaveTextContent(new RegExp(`\\b${MAX_JOBS_PER_RUN} jobs\\b`, 'i'))
    expect(panel).not.toHaveTextContent(new RegExp(`at most ${MAX_JOBS_PER_RUN} jobs`, 'i'))
    await goToRunStep(panel, 'Run on')

    // At the Items tab's cap, the search may have more results than were loaded
    vi.mocked(searchItems).mockResolvedValue(fanOutItems(MAX_TOTAL_ITEMS, 'S2A_CAP'))
    act(() => {
      dataFinderStore.send({ type: 'queryFilterChange', queryFilter: { limit: 100, cloud: 10 } })
    })
    await waitFor(() =>
      expect(panel).toHaveTextContent(
        new RegExp(`uses the first ${MAX_JOBS_PER_RUN} of ${MAX_TOTAL_ITEMS}\\+ results`, 'i'),
      ),
    )
  })

  it('submits 4 jobs at once, and the next as each one returns', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(6))
    let inFlight = 0
    let maxInFlight = 0
    const pending: (() => void)[] = []
    vi.mocked(launchWorkflow).mockImplementation(
      () =>
        new Promise((resolve) => {
          inFlight += 1
          maxInFlight = Math.max(maxInFlight, inFlight)
          pending.push(() => {
            inFlight -= 1
            resolve({ workflowId: `job-${launches().length}`, status: 'accepted', submittedAt: '' })
          })
        }),
    )
    const panel = await openForm('pinned', { process: anyDatasetWorkflow, step: 'Review' })
    await user.click(runWorkflowButton(panel))

    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(4))
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(launchWorkflow).toHaveBeenCalledTimes(4)

    await act(() => Promise.resolve(pending.shift()!()))
    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(5))

    for (let round = 0; round < 20 && (pending.length > 0 || launches().length < 6); round++) {
      await act(() => Promise.resolve(pending.shift()?.()))
    }
    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(6))
    expect(maxInFlight).toBe(4)
    expect(await within(panel).findByText(/\b6 jobs started\b/i)).toBeInTheDocument()
  })

  it('shows date fields for date inputs, blocks a half-filled date range and sends the dates', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned', { process: datesWorkflow, step: 'Inputs' })
    const dateFields = () => {
      const start = within(panel).getByLabelText('Start date')
      const [periodStart, periodEnd] = Array.from(
        panel.querySelectorAll<HTMLInputElement>('input[type="date"]'),
      ).filter((field) => field !== start)
      return { start, periodStart, periodEnd }
    }

    const { start, periodStart, periodEnd } = dateFields()
    expect(start).toHaveAttribute('type', 'date')
    expect(periodEnd).toBeDefined()

    fireEvent.change(start, { target: { value: '2025-06-01' } })
    fireEvent.change(periodStart, { target: { value: '2025-06-01' } })
    // A date range with one end set keeps the form on Inputs
    expect(nextButton(panel)).toBeDisabled()

    fireEvent.change(dateFields().periodEnd, { target: { value: '2025-06-30' } })
    expect(nextButton(panel)).toBeEnabled()
    await goToRunStep(panel, 'Review')
    expect(runWorkflowButton(panel)).toBeEnabled()
    await user.click(runWorkflowButton(panel))

    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(2))
    expect(sentVariables(0).start).toBe('2025-06-01')
    expect(String(sentVariables(0).period)).toContain('2025-06-01')
    expect(String(sentVariables(0).period)).toContain('2025-06-30')
  })

  it('keeps the form on Inputs until the required inputs are set, and names them', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned', { process: requiredInputsWorkflow, step: 'Inputs' })

    expect(nextButton(panel)).toBeDisabled()
    expect(panel).toHaveTextContent('Set Baseline date range, Area of interest to continue.')

    const [rangeStart, rangeEnd] = Array.from(
      panel.querySelectorAll<HTMLInputElement>('input[type="date"]'),
    )
    fireEvent.change(rangeStart, { target: { value: '2023-05-01' } })
    expect(within(panel).getByText('Set both dates.')).toBeInTheDocument()
    expect(nextButton(panel)).toBeDisabled()
    fireEvent.change(rangeEnd, { target: { value: '2023-05-31' } })
    expect(panel).toHaveTextContent('Set Area of interest to continue.')
    expect(nextButton(panel)).toBeDisabled()

    act(() => {
      dataFinderStore.send({ type: 'storeAoi', aoi })
    })
    await waitFor(() => expect(nextButton(panel)).toBeEnabled())
    expect(panel).not.toHaveTextContent(/to continue\./)

    await goToRunStep(panel, 'Review')
    expect(within(panel).queryByText(/Burn change needs/)).not.toBeInTheDocument()
    await user.click(runWorkflowButton(panel))

    await waitFor(() => expect(launchWorkflow).toHaveBeenCalledTimes(2))
    expect(sentVariables(0).baseline).toBe('2023-05-01/2023-05-31')
    expect(sentVariables(0).aoi).toBeDefined()
  })
})

describe('Saved set in the run panel', () => {
  /** Text in one element that says how many items are private. */
  const privateCountMessage = (panel: HTMLElement, count: number) =>
    within(panel).queryAllByText(
      (_, element) =>
        !!element &&
        /private/i.test(element.textContent ?? '') &&
        new RegExp(`\\b${count}\\b`).test(element.textContent ?? '') &&
        Array.from(element.children).every((child) => !/private/i.test(child.textContent ?? '')),
    )

  it('opens on the saved set chosen in the store and runs one job per item with its saved link', async () => {
    const user = userEvent.setup()
    const panel = await openForm('set', {
      process: anyDatasetWorkflow,
      setId: set.id,
      step: 'Run on',
    })

    expect(sourceRadio(panel, /saved set/i)).toBeChecked()
    expect(await within(panel).findByRole('radio', { name: /coastal set/i })).toBeChecked()
    await goToRunStep(panel, 'Review')
    await waitFor(() => expect(reviewLine(panel)).toHaveTextContent(/\b3 jobs\b/i))

    expect(await runAndWait(user, panel)).toHaveTextContent(/\b3 jobs started\b/i)
    expect(new Set(sentItemLinks(vi.mocked(launchWorkflow).mock.calls))).toEqual(
      new Set(set.items.map((entry) => entry.selfHref)),
    )
  })

  it('blocks private set items for a workflow that reads items by link, not one that stages them in', async () => {
    const mixedSet = savedSet([
      setItem('S2A_SET_1'),
      privateSetItem('PURCHASED_1'),
      privateSetItem('PURCHASED_2'),
    ])
    vi.mocked(fetchSavedSets).mockResolvedValue([summaryOf(mixedSet)])
    vi.mocked(fetchSavedSet).mockResolvedValue(mixedSet)
    const panel = await openForm('set', {
      process: anyDatasetWorkflow,
      setId: mixedSet.id,
      step: 'Review',
    })

    await waitFor(() => expect(privateCountMessage(panel, 2).length).toBeGreaterThan(0))
    expect(runWorkflowButton(panel)).toBeDisabled()

    // Another workflow opens its own form, on About
    chooseProcess(ndviWorkflow)
    await waitFor(() => expect(currentRunStep(panel)).toBe('About'))
    await goToRunStep(panel, 'Review')
    await waitFor(() => expect(runWorkflowButton(panel)).toBeEnabled())
    expect(privateCountMessage(panel, 2)).toHaveLength(0)
  })
})

describe('Dataset list from the process list', () => {
  it('opens the dataset list for a process for other datasets, not for a process for this dataset', async () => {
    const user = userEvent.setup()
    const isDatasetListOpen = () => dataFinderStore.getSnapshot().context.isDatasetListOpen
    act(() => {
      dataFinderStore.send({ type: 'closeDatasetList' })
    })
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(await processEntry(panel, 'NDVI'))
    expect(isDatasetListOpen()).toBe(false)

    await user.click(within(panel).getByRole('button', { name: 'Back to processes list' }))
    await user.click(await processEntry(panel, 'Landsat surface temperature'))
    expect(isDatasetListOpen()).toBe(true)
  })
})

describe('Review date span', () => {
  const dated = (id: string, datetime: string) => fanOutItem(id, { properties: { datetime } })

  it('shows the date span of several items', async () => {
    pinItems([
      dated('S2A_MAY', '2026-05-25T11:00:00Z'),
      dated('S2A_AUG', '2026-08-13T11:00:00Z'),
      dated('S2A_JUL', '2026-07-01T11:00:00Z'),
    ])
    const panel = await openForm('pinned', { step: 'Review' })
    expect(reviewLine(panel)).toHaveTextContent(/3 jobs · items from 25 May to 13 Aug 2026/i)
  })

  it('shows the date of one item', async () => {
    const panel = await openForm('item', {
      item: dated('S2A_ONE', '2025-06-01T11:00:00Z'),
      step: 'Review',
    })
    expect(reviewLine(panel)).toHaveTextContent(/1 job\b.*1 Jun 2025/i)
    expect(reviewLine(panel)).not.toHaveTextContent(/\bto\b/i)
  })

  it('shows one date for items from the same day', async () => {
    pinItems([dated('S2A_AM', '2025-06-01T09:00:00Z'), dated('S2A_PM', '2025-06-01T15:00:00Z')])
    const panel = await openForm('pinned', { step: 'Review' })
    expect(reviewLine(panel)).toHaveTextContent(/2 jobs\b.*1 Jun 2025/i)
    expect(reviewLine(panel)).not.toHaveTextContent(/\bto\b/i)
  })

  it('has no date fields for a workflow with no date input', async () => {
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned', { step: 'Inputs' })
    expect(within(panel).getByLabelText('Threshold')).toBeInTheDocument()
    expect(panel.querySelector('input[type="date"]')).toBeNull()
  })
})

describe('Workflow outputs tab', () => {
  it('lists the jobs from both lists with the jobs from this visit at the top, newest first', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2, 'S2A_VISIT'))
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([
        listedJob('job-1', 'ndvi', 'running', '2026-11-02T10:00:01Z'),
        listedJob('colleague-1', 'clip', 'failed', '2026-11-02T12:00:00Z'),
        listedJob('job-2', 'ndvi', 'running', '2026-11-02T10:00:02Z'),
      ]),
    )
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([listedJob('old-1', 'clip', 'successful', '2026-11-01T08:00:00Z')]),
    )
    const panel = await openForm('pinned')
    await runAndWait(user, panel)

    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(4))
    const [first, second, third, fourth] = jobRowsIn(panel)
    expect(first).toHaveTextContent('S2A_VISIT_2')
    expect(second).toHaveTextContent('NDVI')
    expect(second).toHaveTextContent('S2A_VISIT_1')
    expect(second).toHaveTextContent(/running/i)
    expect(third).toHaveTextContent(/clip.*failed/i)
    expect(fourth).toHaveTextContent(/clip.*successful/i)
  })

  it('filters the jobs by status, with jobs just started counted as running', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(1, 'S2A_NEW'))
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([
        listedJob('ran-1', 'clip', 'successful', '2026-11-02T08:00:00Z'),
        listedJob('runs-1', 'clip', 'running', '2026-11-02T09:00:00Z'),
        listedJob('failed-1', 'clip', 'failed', '2026-11-02T10:00:00Z'),
      ]),
    )
    const panel = await openForm('pinned')
    // Started in this visit and not listed yet, so it has no status
    await runAndWait(user, panel)

    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(4))
    const statusFilter = (name: string) => within(panel).getByRole('radio', { name })
    expect(statusFilter('All')).toBeChecked()

    await user.click(statusFilter('Successful'))
    expect(jobRowsIn(panel)).toHaveLength(1)
    expect(jobRowsIn(panel)[0]).toHaveTextContent(/successful/i)

    await user.click(statusFilter('Running'))
    expect(jobRowsIn(panel)).toHaveLength(2)
    expect(jobRowsIn(panel)[0]).toHaveTextContent('S2A_NEW')
    expect(jobRowsIn(panel)[1]).toHaveTextContent(/running/i)

    await user.click(statusFilter('Failed'))
    expect(jobRowsIn(panel)).toHaveLength(1)
    expect(jobRowsIn(panel)[0]).toHaveTextContent(/failed/i)

    await user.click(statusFilter('All'))
    expect(jobRowsIn(panel)).toHaveLength(4)
  })

  it('counts a queued job as running', async () => {
    const user = userEvent.setup()
    // The jobs API can report "accepted" for a queued job, outside the statuses the type lists
    const queued = {
      ...listedJob('queued-1', 'clip', 'running'),
      status: 'accepted',
    } as unknown as WorkflowJob
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([queued, listedJob('ran-1', 'clip', 'successful')]),
    )
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    await user.click(within(panel).getByRole('radio', { name: 'Running' }))
    expect(jobRowsIn(panel)).toHaveLength(1)
    expect(jobRowsIn(panel)[0]).toHaveTextContent(/accepted/i)
  })

  it('says when no job has the chosen status', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([listedJob('mine-1', 'clip', 'successful')]),
    )
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(1))
    await user.click(within(panel).getByRole('radio', { name: 'Failed' }))
    expect(jobRowsIn(panel)).toHaveLength(0)
    expect(panel).toHaveTextContent('No failed jobs.')
  })

  it("lists a job that is only in the user's own list", async () => {
    const user = userEvent.setup()
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([listedJob('mine-1', 'clip', 'successful')]),
    )
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(1))
    expect(jobRowsIn(panel)[0]).toHaveTextContent(/clip/)
    expect(fetchJobsForWorkspace).toHaveBeenCalledWith('my-ws', 'token', { limit: 20 })
  })

  it('opens the list in the Workflow outputs tab from View in Workflow outputs after a run of several jobs', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2))
    const panel = await openForm('pinned')
    await runAndWait(user, panel)

    await user.click(within(panel).getByRole('button', { name: 'View in Workflow outputs' }))
    expect(outputsTab(panel)).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    expect(within(panel).queryByRole('button', { name: /^back/i })).not.toBeInTheDocument()
  })

  it('shows the running and finished jobs of the run on the badge', async () => {
    const user = userEvent.setup()
    pinItems(fanOutItems(2))
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([
        listedJob('job-1', 'ndvi', 'running'),
        listedJob('job-2', 'ndvi', 'successful'),
      ]),
    )
    const panel = await openForm('pinned')
    await runAndWait(user, panel)
    await user.click(hideButton(panel))

    expect(
      await screen.findByRole('button', { name: /NDVI · 1 running, 1 finished/i }),
    ).toBeInTheDocument()
  })

  it('reads both jobs lists again on Refresh', async () => {
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(outputsTab(panel))
    const refresh = await within(panel).findByRole('button', { name: 'Refresh' })
    await waitFor(() => expect(refresh).toBeEnabled())
    const userCallsBefore = vi.mocked(fetchJobsForWorkspace).mock.calls.length
    const sharedCallsBefore = vi.mocked(fetchCalledJobs).mock.calls.length
    await user.click(refresh)
    await waitFor(() => {
      expect(vi.mocked(fetchJobsForWorkspace).mock.calls.length).toBe(userCallsBefore + 1)
      expect(vi.mocked(fetchCalledJobs).mock.calls.length).toBe(sharedCallsBefore + 1)
    })
  })

  it('shows an error with Try again when the jobs do not load, and the Processes tab still works', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchJobsForWorkspace).mockRejectedValue(new Error('Jobs service unavailable'))
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    await user.click(outputsTab(panel))
    const tryAgain = await within(panel).findByRole('button', { name: 'Try again' })
    expect(panel).toHaveTextContent(/could not|couldn't|unable|failed|error|unavailable/i)
    const callsBefore = vi.mocked(fetchJobsForWorkspace).mock.calls.length
    await user.click(tryAgain)
    await waitFor(() =>
      expect(vi.mocked(fetchJobsForWorkspace).mock.calls.length).toBe(callsBefore + 1),
    )

    await user.click(processesTab(panel))
    expect(
      await within(panel).findByRole('heading', { name: 'Processes for Sentinel-2 ARD' }),
    ).toBeInTheDocument()
  })
})

describe('Job status refresh', () => {
  const REFRESH_MS = 30_000
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  const startRun = async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    pinItems(fanOutItems(2))
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([listedJob('job-1', 'ndvi', 'running'), listedJob('job-2', 'ndvi', 'running')]),
    )
    const panel = await openForm('pinned')
    await runAndWait(user, panel)
    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    // Let any fetch the run itself started finish before counting
    await wait(100)
    return panel
  }

  it('refreshes every 30 seconds while a job from this visit runs, and stops when they finish', async () => {
    const panel = await startRun()
    const before = sharedListCalls()

    await wait(REFRESH_MS - 1_000)
    expect(sharedListCalls()).toBe(before)
    await wait(1_000)
    expect(sharedListCalls()).toBe(before + 1)
    expect(await runPanel()).toBe(panel)
    expect(outputsTab(panel)).toHaveAttribute('aria-selected', 'true')

    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([
        listedJob('job-1', 'ndvi', 'successful'),
        listedJob('job-2', 'ndvi', 'failed'),
      ]),
    )
    await wait(REFRESH_MS)
    expect(sharedListCalls()).toBe(before + 2)

    await wait(REFRESH_MS * 3)
    expect(sharedListCalls()).toBe(before + 2)
  })

  it("reads the shared jobs list on each refresh, not the user's own list", async () => {
    await startRun()
    const sharedBefore = sharedListCalls()
    const userBefore = userListCalls()

    await wait(REFRESH_MS)
    expect(sharedListCalls()).toBe(sharedBefore + 1)
    // Jobs started on shared workflows are listed under the user's workspace, newest first
    expect(fetchCalledJobs).toHaveBeenLastCalledWith('my-ws', 'token', undefined, 20)
    await wait(REFRESH_MS)
    expect(sharedListCalls()).toBe(sharedBefore + 2)
    expect(userListCalls()).toBe(userBefore)
  })

  it('moves the badge from running to finished for a job listed only in the shared list, then stops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([listedJob('job-1', 'ndvi', 'running')]),
    )
    const panel = await openForm('item', { item: fanOutItem('S2A_SHARED'), step: 'Review' })
    await user.click(runWorkflowButton(panel))
    await within(panel).findByRole('button', { name: 'View in Workflow outputs' })
    await user.click(hideButton(panel))
    expect(await screen.findByRole('button', { name: /NDVI · 1 running/i })).toBeInTheDocument()

    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([listedJob('job-1', 'ndvi', 'successful')]),
    )
    await wait(REFRESH_MS)
    const badge = await screen.findByRole('button', { name: /NDVI · 1 finished/i })
    expect(badge).not.toHaveAccessibleName(/[1-9] running/i)

    const after = sharedListCalls()
    await wait(REFRESH_MS * 3)
    expect(sharedListCalls()).toBe(after)
  })

  it('stops refreshing when the user leaves the Data Finder', async () => {
    await startRun()
    const before = sharedListCalls()

    cleanup()
    await wait(REFRESH_MS * 3)
    expect(sharedListCalls()).toBe(before)
  })
})

describe('Job view in the panel', () => {
  const backButton = (panel: HTMLElement) => within(panel).queryByRole('button', { name: /^back/i })

  const downloadButtons = (container: HTMLElement) =>
    within(container).queryAllByRole('button', { name: /download/i })

  /** The status badge with the given text, and its colour. */
  const statusColour = (panel: HTMLElement, status: string) =>
    textElement(panel, new RegExp(`^${status}$`, 'i'))
      .closest('[data-accent-color]')
      ?.getAttribute('data-accent-color')

  /** Adds jobs to this visit, as a run does, and lists them in the shared jobs list. */
  const startedJobs = (entries: [WorkflowJob, string][]) => {
    act(() => {
      dataFinderStore.send({
        type: 'addVisitJobs',
        jobs: entries.map(([job, itemId]) => ({
          jobId: job.id,
          itemId,
          workflowId: 'ndvi',
          workflowTitle: 'NDVI',
          workspace: 'my-ws',
          startedAt: job.created,
        })),
      })
    })
    vi.mocked(fetchCalledJobs).mockResolvedValue(jobsResponse(entries.map(([job]) => job)))
  }

  const openOutputs = async (user: User) => {
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()
    await user.click(outputsTab(panel))
    return panel
  }

  const openJob = async (user: User, panel: HTMLElement, itemId: string) => {
    const row = await waitFor(() => jobRow(panel, itemId))
    await user.click(within(row).getAllByRole('button')[0])
    await within(panel).findByRole('button', { name: /^back/i })
  }

  /** Opens the panel on the view of one job started in this visit. */
  const viewJob = async (user: User, job: WorkflowJob, itemId = 'S2A_IN_1') => {
    startedJobs([[job, itemId]])
    const panel = await openOutputs(user)
    await openJob(user, panel, itemId)
    return panel
  }

  beforeEach(() => {
    dataFinderStore.send({ type: 'resetRunPanel' })
    localStorage.removeItem('eodh.runPanel.jobInputs')
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1']))
    vi.mocked(fetchItemByUrl).mockImplementation(fetchResultItem)
  })

  it('opens a job in place of the list, with no link to the job page, and Back returns to the list', async () => {
    const user = userEvent.setup()
    startedJobs([
      [viewedJob('job-a', 'running'), 'S2A_IN_1'],
      [viewedJob('job-b', 'failed'), 'S2A_IN_2'],
    ])
    const panel = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    expect(jobLinks(panel)).toEqual([])

    await openJob(user, panel, 'S2A_IN_1')
    expect(panel).toHaveTextContent('S2A_IN_1')
    expect(panel).not.toHaveTextContent('S2A_IN_2')

    await user.click(backButton(panel)!)
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    expect(backButton(panel)).not.toBeInTheDocument()
  })

  it('keeps the open job after switching tabs and hiding the panel, and forgets it on leaving the Data Finder', async () => {
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-run', 'running'))
    expect(dataFinderStore.getSnapshot().context.openJobId).toBe('job-run')

    await user.click(processesTab(panel))
    await user.click(outputsTab(panel))
    expect(await within(panel).findByRole('button', { name: /^back/i })).toBeInTheDocument()
    expect(panel).toHaveTextContent('S2A_IN_1')

    await user.click(hideButton(panel))
    openRunPanel()
    const reopened = await runPanel()
    await user.click(outputsTab(reopened))
    expect(await within(reopened).findByRole('button', { name: /^back/i })).toBeInTheDocument()
    expect(reopened).toHaveTextContent('S2A_IN_1')

    cleanup()
    expect(dataFinderStore.getSnapshot().context.openJobId).toBeFalsy()
    const afterLeaving = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(afterLeaving)).toHaveLength(1))
    expect(backButton(afterLeaving)).not.toBeInTheDocument()
  })

  it('shows a running job with its title, item, status and run time, and a note in place of outputs', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-02T14:05:00Z'))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-run', 'running'))

    expect(panel).toHaveTextContent('NDVI')
    expect(panel).toHaveTextContent('S2A_IN_1')
    expect(statusColour(panel, 'running')).toBe('blue')
    expect(panel).toHaveTextContent(/Started \d{1,2}:\d{2}\s*·\s*running for 3 min/i)
    expect(panel).toHaveTextContent('Outputs appear here when the job finishes.')
    expect(panel).not.toHaveTextContent('job-run')
    expect(downloadButtons(panel)).toHaveLength(0)
  })

  it("shows a failed job's status message and how long it took, with no outputs", async () => {
    const user = userEvent.setup()
    const panel = await viewJob(
      user,
      viewedJob('job-fail', 'failed', { message: 'The input item could not be read' }),
    )

    expect(panel).toHaveTextContent('NDVI')
    expect(panel).toHaveTextContent('S2A_IN_1')
    expect(statusColour(panel, 'failed')).toBe('red')
    expect(panel).toHaveTextContent(/Started \d{1,2}:\d{2}\s*·\s*took 3 min/i)
    expect(panel).toHaveTextContent('The input item could not be read')
    expect(panel).not.toHaveTextContent('job-fail')
    expect(panel).not.toHaveTextContent('Outputs appear here when the job finishes.')
    expect(downloadButtons(panel)).toHaveLength(0)
  })

  it("lists one result item's assets flat, data assets first, each with Download", async () => {
    const download = vi.fn(() => Promise.resolve(new Response('data')))
    vi.stubGlobal('fetch', download)
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    await within(panel).findByText('NDVI GeoTIFF')
    expect(fetchJobResults).toHaveBeenCalledWith(jobResultsHref('job-ok'), 'ws-token')
    expect(panel).toHaveTextContent('S2A_IN_1')
    expect(statusColour(panel, 'successful')).toBe('green')
    expect(panel).toHaveTextContent(/Started \d{1,2}:\d{2}\s*·\s*took 3 min/i)
    expect(panel).not.toHaveTextContent('job-ok')

    for (const data of DATA_ASSET_TITLES) {
      for (const other of OTHER_ASSET_TITLES) {
        expect(isBefore(within(panel).getByText(data), within(panel).getByText(other))).toBe(true)
      }
    }
    expect(downloadButtons(panel)).toHaveLength(4)
    expect(within(panel).queryByRole('heading', { name: /S2A_OUT_1/ })).not.toBeInTheDocument()

    const cogRow = within(panel).getByText('NDVI GeoTIFF').closest('li')!
    await user.click(within(cogRow).getByRole('button', { name: /download/i }))
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(String((download.mock.calls[0] as unknown[])[0])).toBe(
      assetHref('S2A_OUT_1', 'ndvi.tif'),
    )
  })

  it('shows each of several result items under its own heading with its own asset list', async () => {
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    const first = await within(panel).findByRole('heading', { name: /S2A_OUT_1/ })
    const second = await within(panel).findByRole('heading', { name: /S2A_OUT_2/ })
    expect(fetchItemByUrl).toHaveBeenCalledWith(
      expect.objectContaining({ itemUrl: resultItemHref('S2A_OUT_2') }),
    )
    const assetLists = within(panel)
      .getAllByRole('list')
      .filter((list) => !list.querySelector('ul, ol, [role="list"]'))
      .filter((list) => downloadButtons(list).length > 0)
    expect(assetLists).toHaveLength(2)
    expect(isBefore(first, assetLists[0])).toBe(true)
    expect(isBefore(assetLists[0], second)).toBe(true)
    expect(isBefore(second, assetLists[1])).toBe(true)
    for (const list of assetLists) {
      expect(downloadButtons(list)).toHaveLength(4)
      expect(
        isBefore(within(list).getByText('Cloud mask'), within(list).getByText('Thumbnail')),
      ).toBe(true)
    }
  })

  it('shows a result item on the map as a job output, without pinning it, and takes it off again', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))
    const shown = () => dataFinderStore.getSnapshot().context.shownOutputs

    await user.click(await within(panel).findByRole('button', { name: 'Show on map' }))
    expect(shown()).toHaveLength(1)
    expect(shown()[0].id).toBe('S2A_OUT_1')
    expect(shown()[0].runOutputKey).toBe('job-ok/S2A_OUT_1')
    expect(shown()[0].collectionRef?.isJobCollection).toBe(true)
    expect(dataFinderStore.getSnapshot().context.pinnedItems).toHaveLength(0)
    // Named after the workflow and the item it ran on, for when it is pinned
    expect(shown()[0].collectionName).toBe('NDVI · S2A_IN_1')
    // TiTiler reads the item from the catalogue on the hub API, the origin of the results link
    expect(shown()[0].links.find((link) => link.rel === 'self')?.href).toMatch(
      /^https:\/\/hub\.example\/api\/catalogue\/stac\/catalogs\/user\/catalogs\/wf-ws\/catalogs\/processing-results\/.*\/items\/S2A_OUT_1$/,
    )

    // Clicking again zooms to it without showing it twice
    await user.click(within(panel).getByRole('button', { name: 'Zoom to on map' }))
    expect(shown()).toHaveLength(1)

    await user.click(within(panel).getByRole('button', { name: 'Remove from map' }))
    expect(shown()).toHaveLength(0)
    expect(within(panel).getByRole('button', { name: 'Show on map' })).toBeInTheDocument()
  })

  it('gives each of several result items its own Show on map', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    await within(panel).findByRole('heading', { name: /S2A_OUT_2/ })
    const buttons = await within(panel).findAllByRole('button', { name: 'Show on map' })
    expect(buttons).toHaveLength(2)
    await user.click(buttons[1])
    expect(dataFinderStore.getSnapshot().context.shownOutputs.map((item) => item.id)).toEqual([
      'S2A_OUT_2',
    ])
  })

  it('puts every result item of a job on the map from the jobs list, without opening the job', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    const user = userEvent.setup()
    startedJobs([
      [viewedJob('job-ok', 'successful'), 'S2A_IN_1'],
      [viewedJob('job-run', 'running'), 'S2A_IN_2'],
    ])
    const panel = await openOutputs(user)
    const shown = () => dataFinderStore.getSnapshot().context.shownOutputs

    const running = await waitFor(() => jobRow(panel, 'S2A_IN_2'))
    expect(within(running).queryByRole('button', { name: 'Show on map' })).not.toBeInTheDocument()
    const row = jobRow(panel, 'S2A_IN_1')
    // The results are read when the list shows, for the input item and footprint
    await waitFor(() =>
      expect(fetchJobResults).toHaveBeenCalledWith(jobResultsHref('job-ok'), 'ws-token'),
    )

    await user.click(await within(row).findByRole('button', { name: 'Show on map' }))
    await waitFor(() => expect(shown().map((item) => item.id)).toEqual(['S2A_OUT_1', 'S2A_OUT_2']))
    expect(shown().every((item) => item.collectionRef?.isJobCollection)).toBe(true)
    expect(backButton(panel)).not.toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: 'Zoom to on map' }))
    expect(shown()).toHaveLength(2)

    await user.click(within(row).getByRole('button', { name: 'Remove from map' }))
    expect(shown()).toHaveLength(0)
    expect(within(row).getByRole('button', { name: 'Show on map' })).toBeInTheDocument()
  })

  it('keeps Zoom to on map and Remove from map on a job row after opening the job and coming back', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-ok', 'successful'), 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = () => jobRow(panel, 'S2A_IN_1')

    await user.click(within(await waitFor(row)).getByRole('button', { name: 'Show on map' }))
    await within(row()).findByRole('button', { name: 'Zoom to on map' })

    await openJob(user, panel, 'S2A_IN_1')
    await user.click(backButton(panel)!)

    expect(
      await within(await waitFor(row)).findByRole('button', { name: 'Zoom to on map' }),
    ).toBeInTheDocument()
    expect(within(row()).getByRole('button', { name: 'Remove from map' })).toBeInTheDocument()
  })

  it('shows Zoom to on map on a job row for outputs put on the map from the job view', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    await user.click(await within(panel).findByRole('button', { name: 'Show on map' }))
    await user.click(backButton(panel)!)

    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))
    expect(await within(row).findByRole('button', { name: 'Zoom to on map' })).toBeInTheDocument()
  })

  /** Lists one successful job that was not started in this visit, so only its outputs know its input. */
  const listOlderJob = async (user: User) => {
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'ndvi'))
    await within(row).findByRole('button', { name: 'Show on map' }, { timeout: 3000 })
    await waitFor(() =>
      expect(within(row).getByRole('button', { name: 'Show on map' })).toBeEnabled(),
    )
    return { panel, row: () => jobRow(panel, 'ndvi') }
  }

  const fetchOutputOf = (inputId: string) => (args: { itemUrl?: string }) =>
    fetchResultItem(args).then((item) => ({
      ...item,
      properties: { ...item.properties, 'eodh:source_item_id': inputId },
    }))

  it("doesn't read the jobs' results again when a new workspace token arrives, for example after pinning an output", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel(null, { queryClient })
    const panel = await runPanel()
    await user.click(outputsTab(panel))
    const row = await waitFor(() => jobRow(panel, 'ndvi'))
    expect(await within(row).findByRole('button', { name: 'Show on map' })).toBeEnabled()
    expect(fetchJobResults).toHaveBeenCalledTimes(1)
    expect(fetchItemByUrl).toHaveBeenCalledTimes(1)

    // Pinning mounts more users of the workspace token, which fetch it again
    vi.mocked(fetchWorkspaceTokens).mockResolvedValue({ access: 'ws-token-2' } as never)
    await act(() => queryClient.invalidateQueries({ queryKey: ['WorkspaceTokens'] }))
    await waitFor(() =>
      expect(
        queryClient
          .getQueriesData<{ access: string }>({ queryKey: ['WorkspaceTokens'] })
          .some(([, data]) => data?.access === 'ws-token-2'),
      ).toBe(true),
    )

    expect(within(jobRow(panel, 'ndvi')).getByRole('button', { name: 'Show on map' })).toBeEnabled()
    expect(fetchJobResults).toHaveBeenCalledTimes(1)
    expect(fetchItemByUrl).toHaveBeenCalledTimes(1)
  })

  it('reads failed results again when a new workspace token arrives', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    vi.mocked(fetchJobResults).mockRejectedValueOnce(new Error('Unauthorized'))
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    const user = userEvent.setup()
    openRunPanel()
    await renderWithRunPanel(null, { queryClient })
    const panel = await runPanel()
    await user.click(outputsTab(panel))
    const row = () => jobRow(panel, 'ndvi')
    expect(await within(await waitFor(row)).findByText(/Unauthorized/)).toBeInTheDocument()

    vi.mocked(fetchWorkspaceTokens).mockResolvedValue({ access: 'ws-token-2' } as never)
    await act(() => queryClient.invalidateQueries({ queryKey: ['WorkspaceTokens'] }))

    await waitFor(() =>
      expect(fetchJobResults).toHaveBeenLastCalledWith(jobResultsHref('old-1'), 'ws-token-2'),
    )
    expect(await within(row()).findByRole('button', { name: 'Show on map' })).toBeEnabled()
    expect(row()).not.toHaveTextContent('Unauthorized')
  })

  it('says the outputs cannot be read when the workspace token has no access token', async () => {
    vi.mocked(fetchWorkspaceTokens).mockResolvedValue({} as never)
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'ndvi'))

    expect(await within(row).findByText(/Could not get a workspace token/)).toBeInTheDocument()
    expect(fetchJobResults).not.toHaveBeenCalled()
  })

  it("shows an older job's input item from its outputs, its start time, and names its outputs after it", async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchItemByUrl).mockImplementation(fetchOutputOf('S2B_SOURCE_7'))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)

    await waitFor(() => expect(row()).toHaveTextContent('S2B_SOURCE_7'))
    expect(row()).toHaveTextContent(/Started 02\/11\/2026, \d{2}:\d{2}/)

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    expect(dataFinderStore.getSnapshot().context.shownOutputs[0].collectionName).toBe(
      'ndvi · S2B_SOURCE_7',
    )
  })

  it("shows a job's remembered input before its results load, and remembers inputs read from outputs", async () => {
    rememberJobInputs('old-1', ['S2_REMEMBERED'])
    // Results that never arrive
    vi.mocked(fetchJobResults).mockReturnValue(new Promise(vi.fn()))
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful'), viewedJob('old-2', 'successful')]),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)

    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    expect(jobRowsIn(panel)[0]).toHaveTextContent('S2_REMEMBERED')
    expect(fetchJobResults).toHaveBeenCalled()

    cleanup()
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1']))
    vi.mocked(fetchItemByUrl).mockImplementation(fetchOutputOf('S2B_FROM_OUTPUT'))
    const again = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(again)[1]).toHaveTextContent('S2B_FROM_OUTPUT'))
    expect(getRememberedJobInputs('old-2')).toEqual(['S2B_FROM_OUTPUT'])
  })

  it("keeps a job's remembered inputs while only some of its outputs have loaded", async () => {
    rememberJobInputs('old-1', ['S2B_IN_1', 'S2B_IN_2'])
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    // The first output loads; the second never arrives
    vi.mocked(fetchItemByUrl).mockImplementation((args: { itemUrl?: string }) =>
      args.itemUrl?.endsWith('S2A_OUT_1') ? fetchOutputOf('S2B_IN_1')(args) : new Promise(vi.fn()),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)

    // The remembered inputs show first, then the one read from the loaded output
    expect(await within(panel).findByText(/S2B_IN_1 and 1 more/)).toBeInTheDocument()
    await waitFor(() => expect(jobRow(panel, 'ndvi')).not.toHaveTextContent('1 more'))
    expect(jobRow(panel, 'ndvi')).toHaveTextContent('S2B_IN_1')
    expect(getRememberedJobInputs('old-1')).toEqual(['S2B_IN_1', 'S2B_IN_2'])
  })

  it('reads the results of a job only once its row scrolls into view', async () => {
    const observed = new Map<Element, IntersectionObserverCallback>()
    class FakeIntersectionObserver {
      constructor(private callback: IntersectionObserverCallback) {}
      observe(element: Element) {
        observed.set(element, this.callback)
      }
      disconnect = vi.fn()
    }
    const original = window.IntersectionObserver
    window.IntersectionObserver = FakeIntersectionObserver as unknown as typeof IntersectionObserver
    try {
      vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
        jobsResponse([viewedJob('old-1', 'successful')]),
      )
      const user = userEvent.setup()
      const panel = await openOutputs(user)
      const row = await waitFor(() => jobRow(panel, 'ndvi'))
      expect(fetchJobResults).not.toHaveBeenCalled()
      expect(within(row).queryByRole('button', { name: 'Show on map' })).not.toBeInTheDocument()

      act(() =>
        observed.get(row)?.(
          [{ isIntersecting: true, target: row } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        ),
      )
      await waitFor(() =>
        expect(fetchJobResults).toHaveBeenCalledWith(jobResultsHref('old-1'), 'ws-token'),
      )
      expect(
        await within(jobRow(panel, 'ndvi')).findByRole('button', { name: 'Show on map' }),
      ).toBeInTheDocument()
    } finally {
      window.IntersectionObserver = original
    }
  })

  it('says how many more inputs a job had when its outputs came from several', async () => {
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    vi.mocked(fetchItemByUrl).mockImplementation((args) =>
      fetchOutputOf(`IN_FOR_${(args.itemUrl ?? '').split('/').pop()}`)(args),
    )
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)

    await waitFor(() => expect(row()).toHaveTextContent('IN_FOR_S2A_OUT_1 and 1 more'))
  })

  it("outlines a job's output footprints on the map while the row is hovered", async () => {
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection(['S2A_OUT_1', 'S2A_OUT_2']))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const hovered = () => dataFinderStore.getSnapshot().context.hoveredItem

    await user.hover(row())
    expect(hovered()?.geometry).toEqual({
      type: 'GeometryCollection',
      geometries: [resultItem('S2A_OUT_1').geometry, resultItem('S2A_OUT_2').geometry],
    })
    await user.unhover(row())
    expect(hovered()).toBeUndefined()
  })

  it("outlines a job's footprints that load while the pointer is already over the row", async () => {
    let resolveResults: (value: unknown) => void = vi.fn()
    vi.mocked(fetchJobResults).mockReturnValue(
      new Promise((resolve) => {
        resolveResults = resolve
      }) as never,
    )
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful')]),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)
    const row = () => jobRow(panel, 'ndvi')
    await user.hover(await waitFor(row))
    const hovered = () => dataFinderStore.getSnapshot().context.hoveredItem
    expect(hovered()).toBeUndefined()

    act(() => resolveResults(resultCollection(['S2A_OUT_1'])))
    await waitFor(() => expect(hovered()?.id).toBe('S2A_OUT_1'))
    await user.unhover(row())
    expect(hovered()).toBeUndefined()
  })

  it("changes the opacity of a job's outputs on the map from its row", async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    expect(within(row()).queryByRole('group', { name: 'Opacity' })).not.toBeInTheDocument()

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    const slider = within(within(row()).getByRole('group', { name: 'Opacity' })).getByRole('slider')
    act(() => slider.focus())
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    await waitFor(() =>
      expect(dataFinderStore.getSnapshot().context.shownOutputs[0].mapRender?.opacity).toBeCloseTo(
        0.8,
      ),
    )
  })

  it("redraws a job's outputs in the style chosen on its row, keeping their opacity", async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobResults).mockResolvedValue({
      ...resultCollection(['S2A_OUT_1']),
      renders: {
        ndvi: { title: 'NDVI', assets: ['ndvi'], colormap_name: 'rdylgn' },
        mask: { title: 'Cloud mask', assets: ['mask'] },
      },
    })
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const shown = () => dataFinderStore.getSnapshot().context.shownOutputs

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    expect(shown().map((item) => item.render?.id)).toEqual(['ndvi'])
    act(() =>
      dataFinderStore.send({
        type: 'changeOutputOpacity',
        keys: [shown()[0].runOutputKey!],
        opacity: 0.5,
      }),
    )

    await user.click(within(row()).getByRole('combobox', { name: 'Map style' }))
    await user.click(await screen.findByRole('option', { name: 'Cloud mask' }))
    expect(shown().map((item) => item.render?.id)).toEqual(['mask'])
    expect(shown()[0].mapRender?.opacity).toBe(0.5)
    expect(within(row()).getByRole('button', { name: 'Zoom to on map' })).toBeInTheDocument()
    expect(within(row()).getByRole('button', { name: 'Remove from map' })).toBeInTheDocument()
  })

  it('changes the style of only the outputs still on the map', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobResults).mockResolvedValue({
      ...resultCollection(['S2A_OUT_1', 'S2A_OUT_2']),
      renders: {
        ndvi: { title: 'NDVI', assets: ['ndvi'], colormap_name: 'rdylgn' },
        mask: { title: 'Cloud mask', assets: ['mask'] },
      },
    })
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const shown = () => dataFinderStore.getSnapshot().context.shownOutputs

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    await waitFor(() => expect(shown()).toHaveLength(2))
    act(() => dataFinderStore.send({ type: 'hideOutputs', keys: [shown()[1].runOutputKey!] }))

    await user.click(within(row()).getByRole('combobox', { name: 'Map style' }))
    await user.click(await screen.findByRole('option', { name: 'Cloud mask' }))
    expect(shown().map((item) => [item.id, item.render?.id])).toEqual([['S2A_OUT_1', 'mask']])
  })

  it('pins shown outputs with their style and opacity, and Unpin takes them off the map', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const context = () => dataFinderStore.getSnapshot().context

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    act(() =>
      dataFinderStore.send({
        type: 'changeOutputOpacity',
        keys: [context().shownOutputs[0].runOutputKey!],
        opacity: 0.4,
      }),
    )
    await user.click(within(row()).getByRole('button', { name: 'Pin' }))

    expect(context().shownOutputs).toHaveLength(0)
    expect(context().pinnedItems).toHaveLength(1)
    expect(context().pinnedItems[0].runOutputKey).toBe('old-1/S2A_OUT_1')
    expect(context().pinnedItems[0].mapRender?.opacity).toBe(0.4)
    expect(context().pinnedItems[0].pinId).toBeTruthy()
    expect(row()).toHaveTextContent('Pinned. Change its order, style and opacity in Pinned items.')
    expect(within(row()).queryByRole('button', { name: 'Pin' })).not.toBeInTheDocument()
    expect(within(row()).queryByRole('group', { name: 'Opacity' })).not.toBeInTheDocument()
    expect(within(row()).getByRole('button', { name: 'Zoom to on map' })).toBeInTheDocument()

    await user.click(within(row()).getByRole('button', { name: 'Unpin' }))
    expect(context().pinnedItems).toHaveLength(0)
    expect(context().shownOutputs).toHaveLength(0)
    expect(within(row()).getByRole('button', { name: 'Show on map' })).toBeInTheDocument()
  })

  it('counts an output pinned from the finder as pinned, without changing or unpinning it', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const context = () => dataFinderStore.getSnapshot().context
    // The same output, pinned from the job's results collection in the finder
    await user.click(within(row()).getByRole('button', { name: 'Pin' }))
    const { runOutputKey, ...finderItem } = context().pinnedItems[0]
    act(() => {
      dataFinderStore.send({ type: 'unpinOutputs', keys: [runOutputKey!] })
      dataFinderStore.send({
        type: 'addPinnedItem',
        item: finderItem,
        collectionRender: finderItem.render!,
        isLicenseProprietary: false,
        isUserCollection: false,
        collectionName: 'NDVI results',
      })
    })
    const finderPin = context().pinnedItems[0]

    expect(row()).toHaveTextContent('Pinned. Change its order, style and opacity in Pinned items.')
    expect(within(row()).queryByRole('button', { name: 'Pin' })).not.toBeInTheDocument()
    expect(within(row()).queryByRole('button', { name: 'Unpin' })).not.toBeInTheDocument()

    await user.click(within(row()).getByRole('button', { name: 'Zoom to on map' }))
    expect(context().shownOutputs).toEqual([])
    expect(context().pinnedItems).toEqual([finderPin])
  })

  it('pins outputs that are not shown', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)

    await user.click(within(row()).getByRole('button', { name: 'Pin' }))
    const { pinnedItems, shownOutputs } = dataFinderStore.getSnapshot().context
    expect(pinnedItems.map((item) => item.runOutputKey)).toEqual(['old-1/S2A_OUT_1'])
    expect(pinnedItems[0].collectionName).toBe('ndvi')
    expect(shownOutputs).toHaveLength(0)
  })

  it('hides and shows the outputs on the map from the row', async () => {
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)
    const visible = () => dataFinderStore.getSnapshot().context.shownOutputs[0].mapRender?.visible

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    await user.click(within(row()).getByRole('button', { name: 'Toggle visibility' }))
    expect(visible()).toBe(false)
    await user.click(within(row()).getByRole('button', { name: 'Toggle visibility' }))
    expect(visible()).toBe(true)
  })

  it('takes shown outputs off the map when the run panel closes, and keeps pinned ones', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful'), viewedJob('old-2', 'successful')]),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    const rows = () => jobRowsIn(panel)

    await user.click(await within(rows()[0]).findByRole('button', { name: 'Show on map' }))
    expect(await within(rows()[1]).findByRole('button', { name: 'Pin' })).toBeEnabled()
    await user.click(within(rows()[1]).getByRole('button', { name: 'Pin' }))
    expect(dataFinderStore.getSnapshot().context.shownOutputs).toHaveLength(1)

    await user.click(hideButton(panel))
    const { shownOutputs, pinnedItems } = dataFinderStore.getSnapshot().context
    expect(shownOutputs).toHaveLength(0)
    expect(pinnedItems.map((item) => item.runOutputKey)).toEqual(['old-2/S2A_OUT_1'])
  })

  it('takes shown outputs off the map when the user changes workspace, and keeps pinned ones', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('old-1', 'successful'), viewedJob('old-2', 'successful')]),
    )
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const user = userEvent.setup()
    openRunPanel()
    const { rerender } = await renderWithRunPanel(null, { queryClient })
    const panel = await runPanel()
    await user.click(outputsTab(panel))
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    const rows = () => jobRowsIn(panel)

    await user.click(await within(rows()[0]).findByRole('button', { name: 'Show on map' }))
    expect(await within(rows()[1]).findByRole('button', { name: 'Pin' })).toBeEnabled()
    await user.click(within(rows()[1]).getByRole('button', { name: 'Pin' }))
    expect(dataFinderStore.getSnapshot().context.shownOutputs).toHaveLength(1)

    rerender(
      withProviders(<RunPanel />, {
        queryClient,
        auth: signedInAuth({ currentWorkspace: 'other-ws' }),
      }),
    )
    const { shownOutputs, pinnedItems } = dataFinderStore.getSnapshot().context
    expect(shownOutputs).toHaveLength(0)
    expect(pinnedItems.map((item) => item.runOutputKey)).toEqual(['old-2/S2A_OUT_1'])
  })

  it('puts the outputs of two runs on the same input on the map apart, each with its own opacity', async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    // Both runs make an output with the same item id, in their own results collection
    vi.mocked(fetchJobResults).mockImplementation((href: string) => {
      const run = href.includes('run-a') ? 'run-a' : 'run-b'
      const results = resultCollection(['S2A_OUT_1'])
      return Promise.resolve({
        ...results,
        links: results.links.map((link) =>
          link.rel === 'item' ? { ...link, href: `${resultItemHref('S2A_OUT_1')}?${run}` } : link,
        ),
      })
    })
    vi.mocked(fetchItemByUrl).mockImplementation(({ itemUrl }: { itemUrl?: string }) => {
      const run = (itemUrl ?? '').split('?')[1]
      const item = resultItem('S2A_OUT_1')
      return Promise.resolve({
        ...item,
        links: [
          {
            rel: 'self',
            href: `https://hub.example/api/catalogue/stac/catalogs/user/catalogs/wf-ws/catalogs/processing-results/catalogs/ndvi/collections/${run}/items/S2A_OUT_1`,
            type: 'application/geo+json',
          },
        ],
      })
    })
    vi.mocked(fetchJobsForWorkspace).mockResolvedValue(
      jobsResponse([viewedJob('run-a', 'successful'), viewedJob('run-b', 'successful')]),
    )
    const user = userEvent.setup()
    const panel = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))
    const rows = () => jobRowsIn(panel)
    const shown = () => dataFinderStore.getSnapshot().context.shownOutputs

    await user.click(await within(rows()[0]).findByRole('button', { name: 'Show on map' }))
    expect(await within(rows()[1]).findByRole('button', { name: 'Show on map' })).toBeEnabled()
    await user.click(within(rows()[1]).getByRole('button', { name: 'Show on map' }))
    expect(shown()).toHaveLength(2)
    expect(new Set(shown().map((item) => item.runOutputKey)).size).toBe(2)

    act(() =>
      dataFinderStore.send({
        type: 'changeOutputOpacity',
        keys: [shown()[0].runOutputKey!],
        opacity: 0.3,
      }),
    )
    expect(shown().map((item) => item.mapRender?.opacity)).toEqual([0.3, 1])

    // Pinned, they are kept apart too
    await user.click(within(rows()[0]).getByRole('button', { name: 'Pin' }))
    await user.click(within(rows()[1]).getByRole('button', { name: 'Pin' }))
    const pinned = dataFinderStore.getSnapshot().context.pinnedItems
    expect(new Set(pinned.map((item) => item.pinId)).size).toBe(2)
  })

  it("shows a tile error for a job's outputs on its row", async () => {
    act(() => dataFinderStore.send({ type: 'clearAllPinnedItems' }))
    const user = userEvent.setup()
    const { row } = await listOlderJob(user)

    await user.click(within(row()).getByRole('button', { name: 'Show on map' }))
    act(() =>
      dataFinderStore.send({
        type: 'setTileError',
        key: runOutputTileErrorKey(
          dataFinderStore.getSnapshot().context.shownOutputs[0].runOutputKey!,
        ),
        message: 'Item not readable',
      }),
    )
    expect(row()).toHaveTextContent('Map tiles failed to load: Item not readable')

    // Once pinned, the pin's error shows
    await user.click(within(row()).getByRole('button', { name: 'Pin' }))
    expect(row()).not.toHaveTextContent('Map tiles failed to load')
    act(() =>
      dataFinderStore.send({
        type: 'setTileError',
        key: dataFinderStore.getSnapshot().context.pinnedItems[0].pinId!,
        message: 'Still not readable',
      }),
    )
    expect(row()).toHaveTextContent('Map tiles failed to load: Still not readable')
  })

  it('says why a job from the jobs list could not be shown on the map', async () => {
    vi.mocked(fetchJobResults).mockRejectedValue(new Error('Results unavailable'))
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-ok', 'successful'), 'S2A_IN_1']])
    const panel = await openOutputs(user)

    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))
    await user.click(within(row).getByRole('button', { name: 'Show on map' }))
    expect(await within(row).findByText(/Results unavailable/)).toBeInTheDocument()
  })

  it('shows No outputs for a successful job with no results link', async () => {
    const user = userEvent.setup()
    const panel = await viewJob(user, { ...viewedJob('job-ok', 'successful'), links: [] })

    expect(await within(panel).findByText(/no outputs/i)).toBeInTheDocument()
    expect(downloadButtons(panel)).toHaveLength(0)
    expect(panel).not.toHaveTextContent('Outputs appear here when the job finishes.')
  })

  it('shows No outputs for a successful job whose results have no items', async () => {
    vi.mocked(fetchJobResults).mockResolvedValue(resultCollection([]))
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    expect(await within(panel).findByText(/no outputs/i)).toBeInTheDocument()
    expect(fetchJobResults).toHaveBeenCalledWith(jobResultsHref('job-ok'), 'ws-token')
    expect(downloadButtons(panel)).toHaveLength(0)
  })

  it('shows when each row started, with the date and time, and how long it ran', async () => {
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-ok', 'successful'), 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))

    expect(row).toHaveTextContent(/Started \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}\s*·\s*took 3 min/)
  })

  it("opens a row's technical details from its icon", async () => {
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-fail', 'failed', { message: 'Broken' }), 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))

    await user.click(within(row).getByRole('button', { name: /^technical details/i }))
    expect(await screen.findByRole('dialog', { name: /job details/i })).toBeInTheDocument()
  })

  it("lists a row's outputs in its Download menu once opened, data files first, and downloads one", async () => {
    const download = vi.fn(() => Promise.resolve(new Response('data')))
    vi.stubGlobal('fetch', download)
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-ok', 'successful'), 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))

    await user.click(within(row).getByRole('button', { name: /^download/i }))
    const menu = await screen.findByRole('menu')
    const cog = await within(menu).findByRole('menuitem', { name: 'NDVI GeoTIFF' })
    expect(fetchJobResults).toHaveBeenCalledWith(jobResultsHref('job-ok'), 'ws-token')
    for (const data of DATA_ASSET_TITLES) {
      for (const other of OTHER_ASSET_TITLES) {
        expect(isBefore(within(menu).getByText(data), within(menu).getByText(other))).toBe(true)
      }
    }

    await user.click(cog)
    await waitFor(() => expect(download).toHaveBeenCalled())
    expect(String((download.mock.calls[0] as unknown[])[0])).toBe(
      assetHref('S2A_OUT_1', 'ndvi.tif'),
    )
  })

  it('reports a download that fails after its menu is closed', async () => {
    let failDownload: ((response: Response) => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (failDownload = resolve))),
    )
    const user = userEvent.setup()
    startedJobs([[viewedJob('job-ok', 'successful'), 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))

    await user.click(within(row).getByRole('button', { name: /^download/i }))
    const menu = await screen.findByRole('menu')
    await user.click(await within(menu).findByRole('menuitem', { name: 'NDVI GeoTIFF' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())

    act(() => failDownload?.(new Response('denied', { status: 403 })))
    expect(await within(row).findByRole('alert')).toHaveTextContent(/download failed/i)
  })

  it('times a queued job that has not started from when it was created', async () => {
    const user = userEvent.setup()
    const queued = { ...viewedJob('job-queued', 'running'), status: 'accepted', started: undefined }
    startedJobs([[queued as unknown as WorkflowJob, 'S2A_IN_1']])
    const panel = await openOutputs(user)
    const row = await waitFor(() => jobRow(panel, 'S2A_IN_1'))

    expect(row).toHaveTextContent(/running for/)
    expect(row).not.toHaveTextContent(/NaN/)
  })

  it('has no Download on a row of a job that has not succeeded', async () => {
    const user = userEvent.setup()
    startedJobs([
      [viewedJob('job-run', 'running'), 'S2A_IN_1'],
      [viewedJob('job-fail', 'failed'), 'S2A_IN_2'],
    ])
    const panel = await openOutputs(user)
    await waitFor(() => expect(jobRowsIn(panel)).toHaveLength(2))

    for (const row of jobRowsIn(panel)) {
      expect(within(row).queryByRole('button', { name: /^download/i })).toBeNull()
      expect(within(row).getByRole('button', { name: /^technical details/i })).toBeInTheDocument()
    }
  })

  it('opens the job details modal from Technical details', async () => {
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-fail', 'failed', { message: 'Broken' }))

    await user.click(within(panel).getByRole('button', { name: /technical details/i }))
    expect(await screen.findByRole('dialog', { name: /job details/i })).toBeInTheDocument()
  })

  it('closes the job details modal when Open on map is followed', async () => {
    const results = resultCollection(['S2A_OUT_1'])
    // Open on map is offered for results in a workspace's processing results
    vi.mocked(fetchJobResults).mockResolvedValue({
      ...results,
      links: results.links.map((link) =>
        link.rel === 'self'
          ? {
              ...link,
              href: 'https://wf-ws.ws.example/files/store/processing-results/ndvi/ndvi/job-ok.json',
            }
          : link,
      ),
    })
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-ok', 'successful'))

    await user.click(within(panel).getByRole('button', { name: /technical details/i }))
    const dialog = await screen.findByRole('dialog', { name: /job details/i })
    await user.click(await within(dialog).findByRole('link', { name: 'Open on map' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: /job details/i })).not.toBeInTheDocument(),
    )
  })

  it("opens the job's view from View in Workflow outputs after a run of one job", async () => {
    const user = userEvent.setup()
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([listedJob('job-1', 'ndvi', 'running')]),
    )
    const panel = await openForm('item', { item: fanOutItem('S2A_ONE'), step: 'Review' })
    await user.click(runWorkflowButton(panel))

    await user.click(await within(panel).findByRole('button', { name: 'View in Workflow outputs' }))
    expect(outputsTab(panel)).toHaveAttribute('aria-selected', 'true')
    expect(await within(panel).findByRole('button', { name: /^back/i })).toBeInTheDocument()
    expect(panel).toHaveTextContent('S2A_ONE')
    expect(jobRowsIn(panel)).toHaveLength(0)
  })

  it('leaves the run started in a workspace once the user chooses another', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchCalledJobs).mockResolvedValue(
      jobsResponse([listedJob('job-1', 'ndvi', 'running')]),
    )
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const inWorkspace = (currentWorkspace: string) =>
      withProviders(
        <>
          {null}
          <RunPanel />
        </>,
        { auth: signedInAuth({ currentWorkspace }), queryClient },
      )
    chooseProcess(ndviWorkflow)
    openRunPanel({ source: 'item', item: fanOutItem('S2A_ONE') })
    const { rerender } = await renderWithRunPanel(null, { queryClient })
    const panel = await runPanel()
    await goToRunStep(panel, 'Review')
    await user.click(runWorkflowButton(panel))
    await within(panel).findByRole('button', { name: 'View in Workflow outputs' })

    rerender(inWorkspace('other-ws'))

    await waitFor(() =>
      expect(
        within(panel).queryByRole('button', { name: 'View in Workflow outputs' }),
      ).not.toBeInTheDocument(),
    )
    expect(await shownRunStep(panel)).toBe('Run on')
  })

  it('stays open on the job and shows its outputs when the 30-second refresh finds it finished', async () => {
    const REFRESH_MS = 30_000
    const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const panel = await viewJob(user, viewedJob('job-1', 'running'))
    await wait(100)
    const back = backButton(panel)
    const before = sharedListCalls()

    vi.mocked(fetchCalledJobs).mockResolvedValue(jobsResponse([viewedJob('job-1', 'successful')]))
    await wait(REFRESH_MS)
    expect(sharedListCalls()).toBe(before + 1)
    expect(await within(panel).findByText('NDVI GeoTIFF')).toBeInTheDocument()
    expect(await runPanel()).toBe(panel)
    expect(backButton(panel)).toBe(back)
    expect(panel).not.toHaveTextContent('Outputs appear here when the job finishes.')
  })

  it('shows a queued job in grey, with a note in place of outputs', async () => {
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-queued', 'accepted'))

    expect(statusColour(panel, 'accepted')).toBe('gray')
    expect(panel).toHaveTextContent('Outputs appear here when the job finishes.')
    expect(panel).not.toHaveTextContent('No outputs')
    expect(fetchJobResults).not.toHaveBeenCalled()
  })

  it('says a cancelled job was cancelled, with no outputs', async () => {
    const user = userEvent.setup()
    const panel = await viewJob(user, viewedJob('job-cancelled', 'dismissed'))

    expect(statusColour(panel, 'dismissed')).toBe('gray')
    expect(panel).toHaveTextContent('The job was cancelled.')
    expect(panel).not.toHaveTextContent('Outputs appear here when the job finishes.')
    expect(fetchJobResults).not.toHaveBeenCalled()
  })
})

describe('Notebooks in the run panel', () => {
  it('asks for an item when the notebook has none', async () => {
    chooseProcess(itemNotebook)
    openRunPanel()
    await renderWithRunPanel()
    const panel = await runPanel()

    expect(
      await within(panel).findByText(/NDVI notebook selected\. Open it from an item's card\./i),
    ).toBeInTheDocument()
    const open = within(panel).queryByRole('button', { name: 'Open in Jupyter' })
    expect(open === null || open.hasAttribute('disabled')).toBe(true)
  })

  it('opens the notebook in Jupyter with the item through useNotebookLaunch', async () => {
    const user = userEvent.setup()
    const one = fanOutItem('S2A_NOTEBOOK')
    chooseProcess(itemNotebook)
    openRunPanel({ item: one })
    await renderWithRunPanel()
    const panel = await runPanel()

    expect(panel).toHaveTextContent('S2A_NOTEBOOK')
    expect(vi.mocked(useNotebookLaunch)).toHaveBeenLastCalledWith(
      expect.objectContaining({
        notebook: expect.objectContaining({ id: 'ndvi_notebook' }),
        context: expect.objectContaining({ item: expect.objectContaining({ id: 'S2A_NOTEBOOK' }) }),
      }),
    )
    await user.click(within(panel).getByRole('button', { name: 'Open in Jupyter' }))
    expect(launchNotebook).toHaveBeenCalledTimes(1)
  })

  it('shows Opening… on the button while the notebook opens', async () => {
    const launching = vi.mocked(useNotebookLaunch).getMockImplementation()!
    vi.mocked(useNotebookLaunch).mockImplementation((params) => ({
      ...launching(params),
      isLaunching: true,
    }))
    chooseProcess(itemNotebook)
    openRunPanel({ item: fanOutItem('S2A_OPENING') })
    await renderWithRunPanel()
    const panel = await runPanel()

    expect(await within(panel).findByRole('button', { name: 'Opening…' })).toBeDisabled()
  })

  /** Run workflow on an item from Integration Tools with no process chosen, then the notebook from the list. */
  const chooseNotebookForItem = async (user: User, item: Item) => {
    dataFinderStore.send({ type: 'clearProcess' })
    openRunPanel({ source: 'item', item })
    await renderWithRunPanel()
    await user.click(await processEntry(await runPanel(), 'NDVI notebook'))
    return runPanel()
  }

  it('ignores an item the chosen notebook does not apply to, on the form and the badge', async () => {
    const user = userEvent.setup()
    act(() => {
      dataFinderStore.send({ type: 'setCollection', collection: landsat })
    })
    const panel = await chooseNotebookForItem(
      user,
      fanOutItem('LC09_OTHER', { collection: 'landsat_c2l2' }),
    )

    expect(
      await within(panel).findByText(/NDVI notebook selected\. Open it from an item's card\./i),
    ).toBeInTheDocument()
    expect(panel).not.toHaveTextContent('LC09_OTHER')
    const open = within(panel).queryByRole('button', { name: 'Open in Jupyter' })
    expect(open === null || open.hasAttribute('disabled')).toBe(true)

    await user.click(hideButton(panel))
    expect(screen.getByRole('button', { name: /^NDVI notebook selected$/i })).toBeInTheDocument()
  })

  it('keeps an item the chosen notebook applies to, on the form and the badge', async () => {
    const user = userEvent.setup()
    const panel = await chooseNotebookForItem(user, fanOutItem('S2A_FITS'))

    expect(await within(panel).findByText('S2A_FITS')).toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Open in Jupyter' })).toBeEnabled()

    await user.click(hideButton(panel))
    expect(
      screen.getByRole('button', { name: /^NDVI notebook selected · S2A_FITS$/i }),
    ).toBeInTheDocument()
  })
})
