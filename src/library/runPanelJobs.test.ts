import { describe, expect, it } from 'vitest'
import { listedJob } from '@/test-data/runPanel'
import { countStartedJobs, shouldRefreshJobs, UNLISTED_JOB_GRACE_MS } from './runPanelJobs'

const NOW = Date.parse('2026-12-07T12:00:00Z')

const jobs = [
  listedJob('job-1', 'ndvi', 'running'),
  listedJob('job-2', 'ndvi', 'successful'),
  listedJob('job-3', 'ndvi', 'successful'),
  listedJob('job-4', 'ndvi', 'failed'),
  listedJob('job-5', 'ndvi', 'accepted'),
  listedJob('job-6', 'ndvi', 'dismissed'),
  listedJob('colleague-1', 'ndvi', 'running'),
]

/** Jobs started in this visit, a minute ago unless given. */
const started = (ids: string[], msAgo = 60_000) =>
  ids.map((jobId) => ({ jobId, startedAt: new Date(NOW - msAgo).toISOString() }))

describe('Badge job counts', () => {
  it('counts only the jobs started in this visit, by status', () => {
    expect(countStartedJobs(jobs, started(['job-1', 'job-2', 'job-3', 'job-4']), NOW)).toEqual({
      running: 1,
      finished: 2,
      failed: 1,
    })
  })

  it('counts a started job that is not in the list yet as running', () => {
    expect(countStartedJobs(jobs, started(['job-2', 'job-new']), NOW)).toEqual({
      running: 1,
      finished: 1,
      failed: 0,
    })
  })

  it('stops counting a started job the list has not shown for a while', () => {
    const lost = started(['job-lost'], UNLISTED_JOB_GRACE_MS + 1)
    expect(countStartedJobs(jobs, [...started(['job-2']), ...lost], NOW)).toEqual({
      running: 0,
      finished: 1,
      failed: 0,
    })
  })

  it('counts a queued job as running and a dismissed job as failed', () => {
    expect(countStartedJobs(jobs, started(['job-5', 'job-6']), NOW)).toEqual({
      running: 1,
      finished: 0,
      failed: 1,
    })
  })
})

describe('When the job list refreshes', () => {
  it('refreshes while a job started in this visit is running or not listed yet', () => {
    expect(shouldRefreshJobs(jobs, started(['job-1', 'job-2']), NOW)).toBe(true)
    expect(shouldRefreshJobs(jobs, started(['job-2', 'job-new']), NOW)).toBe(true)
  })

  it('stops when every job started in this visit has finished or failed', () => {
    expect(shouldRefreshJobs(jobs, started(['job-2', 'job-3', 'job-4', 'job-6']), NOW)).toBe(false)
  })

  it('stops when a started job has not been listed for a while', () => {
    expect(shouldRefreshJobs(jobs, started(['job-lost'], UNLISTED_JOB_GRACE_MS + 1), NOW)).toBe(
      false,
    )
  })

  it('does not refresh for running jobs from outside this visit', () => {
    expect(shouldRefreshJobs(jobs, [], NOW)).toBe(false)
  })
})
