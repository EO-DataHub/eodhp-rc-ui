import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getRememberedJobInputs,
  MAX_REMEMBERED_JOBS,
  rememberJobInputs,
} from './rememberedJobInputs'

const STORAGE_KEY = 'eodh.runPanel.jobInputs'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  })
})

describe('remembered job inputs', () => {
  it('gives nothing for a job not remembered', () => {
    expect(getRememberedJobInputs('job-1')).toEqual([])
  })

  it("remembers a job's inputs", () => {
    rememberJobInputs('job-1', ['S2A_1', 'S2A_2'])
    expect(getRememberedJobInputs('job-1')).toEqual(['S2A_1', 'S2A_2'])
  })

  it('saves nothing for an empty list', () => {
    rememberJobInputs('job-1', [])
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('forgets the oldest jobs beyond the limit', () => {
    for (let i = 0; i <= MAX_REMEMBERED_JOBS; i += 1) rememberJobInputs(`job-${i}`, [`in-${i}`])
    expect(getRememberedJobInputs('job-0')).toEqual([])
    expect(getRememberedJobInputs('job-1')).toEqual(['in-1'])
    expect(getRememberedJobInputs(`job-${MAX_REMEMBERED_JOBS}`)).toEqual([
      `in-${MAX_REMEMBERED_JOBS}`,
    ])
  })

  it('treats a job remembered again as the newest', () => {
    for (let i = 0; i < MAX_REMEMBERED_JOBS; i += 1) rememberJobInputs(`job-${i}`, [`in-${i}`])
    rememberJobInputs('job-0', ['in-0-again'])
    rememberJobInputs('job-new', ['in-new'])
    expect(getRememberedJobInputs('job-0')).toEqual(['in-0-again'])
    expect(getRememberedJobInputs('job-1')).toEqual([])
  })

  it('ignores storage that is not available', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(getRememberedJobInputs('job-1')).toEqual([])
    expect(() => rememberJobInputs('job-1', ['S2A_1'])).not.toThrow()
  })

  it('ignores unreadable storage', () => {
    localStorage.setItem(STORAGE_KEY, 'not json')
    expect(getRememberedJobInputs('job-1')).toEqual([])
    rememberJobInputs('job-1', ['S2A_1'])
    expect(getRememberedJobInputs('job-1')).toEqual(['S2A_1'])
  })
})
