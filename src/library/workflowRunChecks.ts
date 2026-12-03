import { CONFIRM_JOBS_ABOVE, MAX_JOBS_PER_RUN } from '@/constants/workflowRunLimits'

/**
 * A reason the run cannot start. Every rule that stops a run is one of these, so the Run
 * workflow button and the messages that explain it come from the same list.
 */
export type RunBlocker =
  | { kind: 'noWorkspace' }
  | { kind: 'loadingItems' }
  | { kind: 'noItems' }
  | { kind: 'itemsWithoutLink'; itemIds: string[] }
  | { kind: 'aboveCeiling' }
  | { kind: 'needsConfirmation' }
  | { kind: 'privateItems'; count: number }
  | { kind: 'halfFilledRange' }
  | { kind: 'missingInputs'; labels: string[] }

export type RunBlockerKind = RunBlocker['kind']

/** What the checks need to know about the run. */
export interface RunFacts {
  hasWorkspace: boolean
  /** The number of items, one job each. Undefined while the items load. */
  jobCount: number | undefined
  isSingleItem: boolean
  /** The user confirmed a run above the confirmation threshold. */
  confirmed: boolean
  /** Items the Hub cannot fill the item inputs for, because they have no self link. */
  itemIdsWithoutLink: string[]
  /** Items the workflow cannot read, because they are private and read by link. */
  privateItemCount: number
  /** A date range input has only one of its dates set. */
  halfFilledRange: boolean
  /** The labels of required inputs that have no value. */
  missingInputs: string[]
}

/** The job limits for a run of this size. A run on one item never needs confirming. */
export const runLimits = (jobCount: number, isSingleItem: boolean) => ({
  needsConfirmation: !isSingleItem && jobCount > CONFIRM_JOBS_ABOVE,
  aboveCeiling: jobCount > MAX_JOBS_PER_RUN,
})

/** Every reason the run cannot start, in the order the review shows them. Empty when it can. */
export const runBlockers = (facts: RunFacts): RunBlocker[] => {
  const blockers: RunBlocker[] = []
  const { jobCount } = facts

  if (!facts.hasWorkspace) blockers.push({ kind: 'noWorkspace' })
  if (jobCount === undefined) blockers.push({ kind: 'loadingItems' })
  if (facts.itemIdsWithoutLink.length > 0) {
    blockers.push({ kind: 'itemsWithoutLink', itemIds: facts.itemIdsWithoutLink })
  }
  if (jobCount !== undefined) {
    const { needsConfirmation, aboveCeiling } = runLimits(jobCount, facts.isSingleItem)
    if (aboveCeiling) blockers.push({ kind: 'aboveCeiling' })
    if (needsConfirmation && !facts.confirmed) blockers.push({ kind: 'needsConfirmation' })
  }
  if (facts.privateItemCount > 0) {
    blockers.push({ kind: 'privateItems', count: facts.privateItemCount })
  }
  if (facts.halfFilledRange) blockers.push({ kind: 'halfFilledRange' })
  if (facts.missingInputs.length > 0) {
    blockers.push({ kind: 'missingInputs', labels: facts.missingInputs })
  }
  if (jobCount === 0) blockers.push({ kind: 'noItems' })

  return blockers
}

/** The blocker of this kind, if the run has one. */
export const findBlocker = <K extends RunBlockerKind>(
  blockers: readonly RunBlocker[],
  kind: K,
): Extract<RunBlocker, { kind: K }> | undefined =>
  blockers.find((blocker): blocker is Extract<RunBlocker, { kind: K }> => blocker.kind === kind)
