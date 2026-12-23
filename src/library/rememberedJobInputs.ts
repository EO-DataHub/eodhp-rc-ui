/**
 * The input item IDs of workflow jobs, remembered in this browser so the run panel can name a
 * job's input before its results load. The jobs list does not say what a job ran on: it is only
 * known when the job is started here, or from the job's outputs. A job's input never changes,
 * so a remembered value stays correct.
 */
const STORAGE_KEY = 'eodh.runPanel.jobInputs'

/** The most jobs to remember. The oldest remembered are dropped first. */
export const MAX_REMEMBERED_JOBS = 500

type Remembered = Record<string, string[]>

const read = (): Remembered => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Remembered) : {}
  } catch {
    return {}
  }
}

/** The remembered input item IDs of a job, or an empty list. */
export const getRememberedJobInputs = (jobId: string): string[] => {
  const ids = read()[jobId]
  return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
}

/** Remembers a job's input item IDs. Nothing is saved for an empty list. */
export const rememberJobInputs = (jobId: string, inputIds: readonly string[]) => {
  if (inputIds.length === 0) return
  const remembered = read()
  const current = remembered[jobId]
  if (current?.length === inputIds.length && current.every((id, i) => id === inputIds[i])) return
  // Re-added last, so it is the newest
  delete remembered[jobId]
  remembered[jobId] = [...inputIds]
  const jobIds = Object.keys(remembered)
  for (const old of jobIds.slice(0, Math.max(0, jobIds.length - MAX_REMEMBERED_JOBS))) {
    delete remembered[old]
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(remembered))
  } catch {
    // Storage is full or blocked; the inputs load from the outputs instead
  }
}
