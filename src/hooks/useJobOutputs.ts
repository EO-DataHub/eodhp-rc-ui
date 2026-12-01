import type { WorkflowJob } from '@/types'
import { useWorkflowJobDetails } from '@/hooks/useWorkflowJobDetails'
import { getSourceItemId } from '@/library/workflowOutputPin'

const urlOrigin = (href: string | undefined) => {
  try {
    return href ? new URL(href).origin : undefined
  } catch {
    return undefined
  }
}

/**
 * A successful job's results and every result item, read with the workspace token. For other
 * jobs, without a job, or while not `enabled`, nothing is read.
 */
export const useJobOutputs = (job: WorkflowJob | undefined, { enabled = true } = {}) => {
  const isReadable = enabled && job?.status === 'successful'
  const details = useWorkflowJobDetails({
    job: isReadable ? job : null,
    allItems: true,
  })
  const error = details.workspaceTokenError ?? details.resultsError ?? details.itemsError ?? null
  const isLoading =
    !error &&
    isReadable &&
    (details.isLoadingWorkspaceToken ||
      details.isLoadingResults ||
      details.isLoadingItems ||
      (!!details.resultsLink &&
        !details.resultsBlockedByWorkspaceContext &&
        details.resultsData === undefined))

  return {
    details,
    error: error instanceof Error ? error : null,
    isLoading,
    /** The result items that have a footprint, so can be drawn. */
    mapItems: details.resultItems.filter((item) => item.geometry),
    /** The IDs of the items the outputs were made from, where the outputs record them. */
    sourceItemIds: [...new Set(details.resultItems.flatMap((item) => getSourceItemId(item) ?? []))],
    // The job's results link is on the hub API, which TiTiler can reach. In development the
    // configured hub URL can be the local proxy, which it cannot.
    apiOrigin: urlOrigin(details.resultsLink?.href),
  }
}
