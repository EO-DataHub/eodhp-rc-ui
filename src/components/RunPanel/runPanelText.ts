import type { Item, ProcessRecord, WorkflowJob } from '@/types'
import type { RunSource } from '@/hooks/useWorkflowRun'
import { plural } from '@/library/workflowRunInputs'
import { countStartedJobs, startedJobCountsText, type VisitJob } from '@/library/runPanelJobs'
import { processAppliesTo } from '@/library/integrationTools'

interface BadgeState {
  process?: ProcessRecord
  source?: RunSource
  item?: Item
  pinnedCount: number
  /** The jobs started in this visit, with the jobs list to read their status from. */
  visitJobs?: readonly VisitJob[]
  jobs?: WorkflowJob[]
}

const sourceText = (source: RunSource, pinnedCount: number, hasItem: boolean) => {
  switch (source) {
    case 'item':
      return hasItem ? '1 item' : 'no item picked'
    case 'pinned':
      return plural(pinnedCount, 'pinned item')
    case 'set':
      return 'saved set'
    case 'results':
      return 'all results'
  }
}

/**
 * The text of the badge that stands for the hidden run panel, for example "NDVI selected · 3 pinned items"
 * before a run or "NDVI · 1 running, 1 finished" after one. Undefined with no process selected and no
 * job from this visit running, when the panel's plain Processes button shows instead.
 */
export const runPanelBadgeText = ({
  process,
  source,
  item,
  pinnedCount,
  visitJobs = [],
  jobs = [],
}: BadgeState) => {
  const lastRun = visitJobs.at(-1)
  // After a run of the chosen workflow, or with jobs still running once the process is cleared
  if (lastRun && (!process || process.id === lastRun.workflowId)) {
    const counts = countStartedJobs(jobs, visitJobs)
    if (process !== undefined || counts.running > 0) {
      return `${process?.properties.title ?? lastRun.workflowTitle} · ${startedJobCountsText(counts)}`
    }
  }
  if (!process) return undefined
  const title = `${process.properties.title} selected`
  if (process.properties.type === 'notebook') {
    // An item from another dataset is not one the notebook opens
    return item && processAppliesTo(process, item.collection) ? `${title} · ${item.id}` : title
  }
  // The same default as the run form: a single item
  const runSource = source ?? 'item'
  // As in the run form, an item from a dataset the workflow does not run on is left out
  const hasItem = !!item && processAppliesTo(process, item.collection)
  return `${title} · ${sourceText(runSource, pinnedCount, hasItem)}`
}
