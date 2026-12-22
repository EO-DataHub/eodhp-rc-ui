import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { focusManager } from '@tanstack/react-query'
import { BALANCE_REFRESH_MS } from '@/hooks/useWorkspaceBalance'
import { AppLayout } from '@/components/Layout/AppLayout'
import { CreditsPage } from '@/pages/CreditsPage/CreditsPage'
import {
  allowanceSummaries,
  balancePath,
  CreditApi,
  CreditApiOptions,
  installCreditApi,
  withoutCreditStatus,
  withRow,
} from '@/test-data/creditStatus'
import {
  accentColorOf,
  ANY_STATUS_MESSAGE,
  linesMatching,
  renderWithAuth,
  settle,
} from '@/test-data/creditStatusRender'
import { AuthValue } from '@/test-data/auth'
import { CreditStatusBanner } from './CreditStatusBanner'

const BETA_MESSAGE =
  /ws-beta has run out of credits\. It has 379\.54 credits of allowance left\. Top up to keep working\./
const GAMMA_MESSAGE = /ws-gamma is past its credit allowance\. Top up to keep working\./

const renderBanner = (auth: Partial<AuthValue>, options: CreditApiOptions = {}) => {
  const api = installCreditApi(options)
  const view = renderWithAuth(<CreditStatusBanner />, auth)
  return { api, ...view }
}

const findLine = async (pattern: RegExp) => {
  await waitFor(() => expect(linesMatching(pattern)).toHaveLength(1))
  return linesMatching(pattern)[0]
}

const creditsLinks = () =>
  screen
    .queryAllByRole('link')
    .filter((link) => (link.getAttribute('href') ?? '').endsWith('/accounting/credits'))

afterEach(() => {
  vi.useRealTimers()
  focusManager.setFocused(undefined)
  vi.unstubAllGlobals()
})

describe('CreditStatusBanner', () => {
  it.each([
    ['has run out of credits', 'ws-beta', BETA_MESSAGE, /orange|amber|yellow/],
    ['is past its allowance', 'ws-gamma', GAMMA_MESSAGE, /red|tomato|ruby/],
  ])(
    'shows a coloured message with a link to Credits when the workspace %s',
    async (_case, workspace, message, colour) => {
      renderBanner({ currentWorkspace: workspace })
      const line = await findLine(message)
      expect(accentColorOf(line)).toMatch(colour)
      expect(creditsLinks()).toHaveLength(1)
    },
  )

  it('says the workspace is using its allowance, with no number, when the allowance is unlimited', async () => {
    renderBanner({ currentWorkspace: 'ws-delta' })
    const line = await findLine(/ws-delta.*is using its allowance/i)
    expect(line.textContent).not.toMatch(/\d/)
    expect(creditsLinks()).toHaveLength(1)
  })

  interface QuietCase {
    auth: Partial<AuthValue>
    options?: CreditApiOptions
    prepare?: (api: CreditApi) => void
    /** True when the banner should not even ask for the balance. */
    noRequest?: boolean
  }
  const signedOut = { isAuthenticated: false, token: undefined, userInfo: undefined }
  it.each<[string, QuietCase]>([
    ['the workspace is in credit', { auth: { currentWorkspace: 'ws-alpha' } }],
    [
      'the status is one the UI does not know',
      {
        auth: { currentWorkspace: 'ws-beta' },
        options: { summaries: withRow(allowanceSummaries, 'ws-beta', { status: 'suspended' }) },
      },
    ],
    [
      'the status field is missing',
      {
        auth: { currentWorkspace: 'ws-gamma' },
        options: { summaries: withoutCreditStatus(allowanceSummaries) },
      },
    ],
    [
      'the balance is still loading',
      { auth: { currentWorkspace: 'ws-gamma' }, options: { holdBalance: true } },
    ],
    [
      'the balance request fails',
      {
        auth: { currentWorkspace: 'ws-gamma' },
        prepare: (api) => api.fail('GET', balancePath('ws-gamma'), 500, { detail: 'boom' }),
      },
    ],
    [
      'the user is signed out',
      { auth: { currentWorkspace: 'ws-gamma', ...signedOut }, noRequest: true },
    ],
    ['no workspace is selected', { auth: { currentWorkspace: undefined }, noRequest: true }],
  ])('shows no banner when %s', async (_case, { auth, options, prepare, noRequest }) => {
    const api = installCreditApi(options)
    prepare?.(api)
    renderWithAuth(<CreditStatusBanner />, auth)
    await settle()
    expect(linesMatching(ANY_STATUS_MESSAGE)).toHaveLength(0)
    const balanceCalls = api.calls.filter((call) => call.path.endsWith('/accounting/balance'))
    expect(balanceCalls.length > 0).toBe(!noRequest)
  })

  it('updates when the user changes workspace', async () => {
    const { setAuth } = renderBanner({ currentWorkspace: 'ws-beta' })
    await findLine(BETA_MESSAGE)
    setAuth({ currentWorkspace: 'ws-gamma' })
    await findLine(GAMMA_MESSAGE)
    expect(linesMatching(BETA_MESSAGE)).toHaveLength(0)
    setAuth({ currentWorkspace: 'ws-alpha' })
    await waitFor(() => expect(linesMatching(ANY_STATUS_MESSAGE)).toHaveLength(0))
  })

  it('shows on every page, under the navigation bar and above the page', async () => {
    installCreditApi()
    renderWithAuth(
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/accounting/credits" element={<div>page content</div>} />
        </Route>
      </Routes>,
      { currentWorkspace: 'ws-gamma' },
    )
    const line = await findLine(GAMMA_MESSAGE)
    const navToggle = screen.getByRole('button', { name: /open menu/i })
    const page = screen.getByText('page content')
    expect(navToggle.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(line.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(linesMatching(ANY_STATUS_MESSAGE)).toHaveLength(1)
  })

  it('shares one balance request with the Credits page', async () => {
    const api = installCreditApi()
    renderWithAuth(
      <>
        <CreditStatusBanner />
        <CreditsPage />
      </>,
      { currentWorkspace: 'ws-gamma' },
    )
    await waitFor(() => expect(linesMatching(GAMMA_MESSAGE)).toHaveLength(2))
    await settle()
    expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(1)
  })

  it('stays shown and reads the balance once more when the balance query is refetched', async () => {
    const { api, queryClient } = renderBanner({ currentWorkspace: 'ws-gamma' })
    const line = await findLine(GAMMA_MESSAGE)
    expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(1)
    await act(() => queryClient.invalidateQueries())
    expect(line).toBeInTheDocument()
    await waitFor(() => expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(2))
    await settle()
    expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(2)
    expect(linesMatching(GAMMA_MESSAGE)).toHaveLength(1)
    expect(line).toBeInTheDocument()
  })
  it('reads the balance again when the window regains focus', async () => {
    const { api } = renderBanner({ currentWorkspace: 'ws-gamma' })
    await findLine(GAMMA_MESSAGE)
    expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(1)
    act(() => {
      focusManager.setFocused(false)
      focusManager.setFocused(true)
    })
    await waitFor(() => expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(2))
  })

  it('reads the balance again every few minutes while it stays on screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { api } = renderBanner({ currentWorkspace: 'ws-gamma' })
    await findLine(GAMMA_MESSAGE)
    expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(1)
    await act(() => vi.advanceTimersByTimeAsync(BALANCE_REFRESH_MS))
    await waitFor(() => expect(api.callsTo('GET', balancePath('ws-gamma'))).toHaveLength(2))
  })
})
