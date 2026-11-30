import { describe, expect, it } from 'vitest'
import { CONFIRM_JOBS_ABOVE, MAX_JOBS_PER_RUN } from '@/constants/workflowRunLimits'
import { findBlocker, runBlockers, runLimits, type RunFacts } from './workflowRunChecks'

/** A run with nothing wrong with it: three items, a workspace, every input set. */
const OK_RUN: RunFacts = {
  hasWorkspace: true,
  jobCount: 3,
  isSingleItem: false,
  confirmed: false,
  itemIdsWithoutLink: [],
  privateItemCount: 0,
  halfFilledRange: false,
  missingInputs: [],
}

const kinds = (facts: Partial<RunFacts>) =>
  runBlockers({ ...OK_RUN, ...facts }).map((blocker) => blocker.kind)

describe('Job limits', () => {
  it('asks for confirmation above the threshold, not at it', () => {
    expect(runLimits(CONFIRM_JOBS_ABOVE, false).needsConfirmation).toBe(false)
    expect(runLimits(CONFIRM_JOBS_ABOVE + 1, false).needsConfirmation).toBe(true)
  })

  it('never asks for confirmation for a run on one item', () => {
    expect(runLimits(CONFIRM_JOBS_ABOVE + 1, true).needsConfirmation).toBe(false)
  })

  it('allows the ceiling and stops a run above it', () => {
    expect(runLimits(MAX_JOBS_PER_RUN, false).aboveCeiling).toBe(false)
    expect(runLimits(MAX_JOBS_PER_RUN + 1, false).aboveCeiling).toBe(true)
  })
})

describe('What stops a run', () => {
  it.each<[string, Partial<RunFacts>, string[]]>([
    ['nothing, for a run with nothing wrong', {}, []],
    ['no workspace', { hasWorkspace: false }, ['noWorkspace']],
    ['items still loading', { jobCount: undefined }, ['loadingItems']],
    ['no items', { jobCount: 0 }, ['noItems']],
    ['items with no link', { itemIdsWithoutLink: ['S2A_1'] }, ['itemsWithoutLink']],
    ['a large run not yet confirmed', { jobCount: CONFIRM_JOBS_ABOVE + 1 }, ['needsConfirmation']],
    [
      'nothing, for a large run once confirmed',
      { jobCount: CONFIRM_JOBS_ABOVE + 1, confirmed: true },
      [],
    ],
    [
      'a run above the ceiling, even once confirmed',
      { jobCount: MAX_JOBS_PER_RUN + 1, confirmed: true },
      ['aboveCeiling'],
    ],
    [
      'both limits, above the ceiling and not confirmed',
      { jobCount: MAX_JOBS_PER_RUN + 1 },
      ['aboveCeiling', 'needsConfirmation'],
    ],
    ['nothing, for one item', { jobCount: 1, isSingleItem: true }, []],
    ['private items', { privateItemCount: 2 }, ['privateItems']],
    ['a date range with one date set', { halfFilledRange: true }, ['halfFilledRange']],
    ['required inputs left empty', { missingInputs: ['Area of interest'] }, ['missingInputs']],
  ])('%s', (_, facts, expected) => {
    expect(kinds(facts)).toEqual(expected)
  })

  it('lists every reason at once, in the order the review shows them', () => {
    expect(
      kinds({
        hasWorkspace: false,
        jobCount: 0,
        itemIdsWithoutLink: ['S2A_1'],
        privateItemCount: 1,
        halfFilledRange: true,
        missingInputs: ['Baseline date range'],
      }),
    ).toEqual([
      'noWorkspace',
      'itemsWithoutLink',
      'privateItems',
      'halfFilledRange',
      'missingInputs',
      'noItems',
    ])
  })

  it('carries what the message needs to name', () => {
    const blockers = runBlockers({
      ...OK_RUN,
      itemIdsWithoutLink: ['S2A_1', 'S2A_2'],
      privateItemCount: 2,
      missingInputs: ['Baseline date range', 'Area of interest'],
    })
    expect(findBlocker(blockers, 'itemsWithoutLink')?.itemIds).toEqual(['S2A_1', 'S2A_2'])
    expect(findBlocker(blockers, 'privateItems')?.count).toBe(2)
    expect(findBlocker(blockers, 'missingInputs')?.labels).toEqual([
      'Baseline date range',
      'Area of interest',
    ])
    expect(findBlocker(blockers, 'noWorkspace')).toBeUndefined()
  })
})
