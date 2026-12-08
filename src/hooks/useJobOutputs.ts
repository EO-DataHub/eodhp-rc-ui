import { useContext } from 'react'
import type { WorkflowJob } from '@/types'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { useWorkflowJobDetails } from '@/hooks/useWorkflowJobDetails'
import { getSourceItemId } from '@/library/workflowOutputPin'

const urlOrigin = (href: string | undefined) => {
  try {
    return href ? new URL(href).origin : undefined
  } catch {
    return undefined
  }
}

const NO_WORKSPACE_TOKEN = new Error(
  'Could not get a workspace token to read them. Try signing in again.',
)

/**
 * A successful job's results and every result item, read with the workspace token. For other
 * jobs, without a job, or while not `enabled`, nothing is read.
 */
export const useJobOutputs = (job: WorkflowJob | undefined, { enabled = true } = {}) => {
  const { isAuthenticating } = useContext(AuthenticationContext)
  const isReadable = enabled && job?.status === 'successful'
  const details = useWorkflowJobDetails({
    job: isReadable ? job : null,
    allItems: true,
  })
  const needsResults =
    isReadable && !!details.resultsLink && !details.resultsBlockedByWorkspaceContext
  // For example when the token reply has no access token, or the user has no ID, so the results
  // can never be read. Not while signing in: the token query waits for the user's ID, which
  // arrives after the sign-in token.
  const hasNoToken =
    needsResults &&
    !isAuthenticating &&
    !details.isLoadingWorkspaceToken &&
    !details.workspaceTokenError &&
    !details.hasWorkspaceToken
  const error =
    details.workspaceTokenError ??
    (hasNoToken ? NO_WORKSPACE_TOKEN : null) ??
    details.resultsError ??
    details.itemsError ??
    null
  const isLoading =
    !error &&
    isReadable &&
    (details.isLoadingWorkspaceToken ||
      details.isLoadingResults ||
      details.isLoadingItems ||
      (needsResults && details.resultsData === undefined))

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
