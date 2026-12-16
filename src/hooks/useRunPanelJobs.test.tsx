import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient } from '@tanstack/react-query'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { fetchCalledJobs, fetchJobsForWorkspace } from '@/services/workflowJobService'
import { signedInAuth, withProviders } from '@/test-data/runWorkflowRender'
import type { VisitJob } from '@/library/runPanelJobs'
import { useRunPanelJobs } from './useRunPanelJobs'

vi.mock('@/services/workflowJobService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/services/workflowJobService')>()),
  fetchJobsForWorkspace: vi.fn(),
  fetchCalledJobs: vi.fn(),
}))

const emptyList = { jobs: [], links: [], numberTotal: 0 }

const visitJobs = (count: number): VisitJob[] =>
  Array.from({ length: count }, (_, i) => ({
    jobId: `job-${i + 1}`,
    itemId: `item-${i + 1}`,
    workflowId: 'ndvi',
    workflowTitle: 'NDVI',
    workspace: 'my-ws',
    startedAt: '2026-11-26T10:00:00Z',
  }))

const Probe = ({ wanted }: { wanted: boolean }) => {
  const { visitJobs } = useRunPanelJobs(wanted)
  return <p data-testid="visit-jobs">{visitJobs.map((job) => job.jobId).join(',')}</p>
}

const shownVisitJobs = () => screen.getByTestId('visit-jobs').textContent

beforeEach(() => {
  dataFinderStore.send({ type: 'resetRunPanel' })
  vi.mocked(fetchCalledJobs).mockResolvedValue(emptyList)
  vi.mocked(fetchJobsForWorkspace).mockResolvedValue(emptyList)
})

afterEach(() => {
  dataFinderStore.send({ type: 'resetRunPanel' })
  vi.clearAllMocks()
})

describe('useRunPanelJobs', () => {
  it("reads the newest page of each list under the user's workspace", async () => {
    render(withProviders(<Probe wanted />))

    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('my-ws', 'token', undefined, 20),
    )
    expect(fetchJobsForWorkspace).toHaveBeenCalledWith('my-ws', 'token', { limit: 20 })
  })

  it('asks for a page big enough for every job started in this visit', async () => {
    dataFinderStore.send({ type: 'addVisitJobs', jobs: visitJobs(37) })

    render(withProviders(<Probe wanted={false} />))

    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('my-ws', 'token', undefined, 37),
    )
  })

  it('asks for no more than the API allows', async () => {
    dataFinderStore.send({ type: 'addVisitJobs', jobs: visitJobs(130) })

    render(withProviders(<Probe wanted={false} />))

    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('my-ws', 'token', undefined, 100),
    )
  })

  it('gives only the jobs this visit started in the chosen workspace', async () => {
    const [first, second] = visitJobs(2)
    dataFinderStore.send({
      type: 'addVisitJobs',
      jobs: [first, { ...second, workspace: 'other-ws' }],
    })
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const inWorkspace = (workspace: string) =>
      withProviders(<Probe wanted={false} />, {
        auth: signedInAuth({ currentWorkspace: workspace }),
        queryClient,
      })

    const { rerender } = render(inWorkspace('my-ws'))
    expect(shownVisitJobs()).toBe('job-1')
    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('my-ws', 'token', undefined, 20),
    )

    rerender(inWorkspace('other-ws'))
    expect(shownVisitJobs()).toBe('job-2')
    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('other-ws', 'token', undefined, 20),
    )
  })

  it('sizes the page by the jobs started in the chosen workspace only', async () => {
    dataFinderStore.send({
      type: 'addVisitJobs',
      jobs: visitJobs(37).map((job) => ({ ...job, workspace: 'other-ws' })),
    })

    render(withProviders(<Probe wanted />))

    await waitFor(() =>
      expect(fetchCalledJobs).toHaveBeenCalledWith('my-ws', 'token', undefined, 20),
    )
    expect(shownVisitJobs()).toBe('')
  })
})
