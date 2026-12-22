import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import {
  allowanceSummaries,
  AllowanceSummary,
  installCreditApi,
  withoutCreditStatus,
  withRow,
} from '@/test-data/creditStatus'
import {
  ANY_STATUS_MESSAGE,
  linesMatching,
  renderWithAuth,
  settle,
} from '@/test-data/creditStatusRender'
import { CreditsPage } from './CreditsPage'

const OLD_NEGATIVE_CALLOUT = /balance is negative/i

const openCredits = async (workspace: string, summaries?: AllowanceSummary[]) => {
  installCreditApi({ summaries })
  renderWithAuth(<CreditsPage />, { currentWorkspace: workspace })
  await screen.findByText(/As of/)
  await settle()
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CreditsPage allowance and status', () => {
  it.each([
    ['the default allowance', 'ws-beta', /allowance\D*500(\.00)?\b.*default/i],
    [
      'an allowance set for this workspace',
      'ws-gamma',
      /allowance\D*250(\.00)?\b.*(override|this workspace)/i,
    ],
    [
      'an unlimited allowance set for this workspace',
      'ws-delta',
      /allowance\W*unlimited.*(override|this workspace)/i,
    ],
  ])('shows %s', async (_case, workspace, line) => {
    await openCredits(workspace)
    expect(linesMatching(line)).toHaveLength(1)
  })

  it.each([
    [
      'the run-out-of-credits message',
      'ws-beta',
      /ws-beta has run out of credits\. It has 379\.54 credits of allowance left\. Top up to keep working\./,
    ],
    [
      'the past-its-allowance message',
      'ws-gamma',
      /ws-gamma is past its credit allowance\. Top up to keep working\./,
    ],
  ])(
    'shows %s chosen by status instead of the negative-balance callout',
    async (_case, workspace, message) => {
      await openCredits(workspace)
      expect(linesMatching(message)).toHaveLength(1)
      expect(screen.queryByText(OLD_NEGATIVE_CALLOUT)).not.toBeInTheDocument()
    },
  )

  it('shows no status message or negative-balance callout when the workspace is in credit', async () => {
    await openCredits('ws-alpha')
    expect(linesMatching(ANY_STATUS_MESSAGE)).toHaveLength(0)
    expect(screen.queryByText(OLD_NEGATIVE_CALLOUT)).not.toBeInTheDocument()
  })

  it.each([
    ['a missing status', withoutCreditStatus(allowanceSummaries)],
    [
      'a status this page does not know',
      withRow(allowanceSummaries, 'ws-gamma', { status: 'suspended' }),
    ],
    [
      'a null status',
      withRow(allowanceSummaries, 'ws-gamma', { status: null as unknown as undefined }),
    ],
  ])('falls back to the negative-balance callout for %s', async (_case, summaries) => {
    await openCredits('ws-gamma', summaries)
    await waitFor(() => expect(screen.getByText(OLD_NEGATIVE_CALLOUT)).toBeInTheDocument())
    expect(linesMatching(ANY_STATUS_MESSAGE)).toHaveLength(0)
  })
})
