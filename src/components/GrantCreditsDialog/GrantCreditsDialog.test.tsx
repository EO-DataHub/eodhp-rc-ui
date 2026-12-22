import React, { useState } from 'react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Theme } from '@radix-ui/themes'
import { toast } from 'react-toastify'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { AuthValue, authValue } from '@/test-data/auth'
import {
  amountInput,
  dialog,
  expectWorkspaceFixed,
  fillGrant,
  queryDialog,
  grantButton,
  optionNames,
  reasonInput,
  searchWorkspaces,
  workspaceField,
} from '@/test-data/grantCredits'
import { HubApi, installHubApi, stubRadixBrowserApis } from '@/test-data/hubUsage'
import { WorkspaceSummary } from '@/services/accountingService'
import { GrantCreditsDialog, LARGE_GRANT_THRESHOLD } from './GrantCreditsDialog'

vi.mock('react-toastify', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-toastify')>()
  const toastMock = Object.assign(vi.fn(), {
    ...actual.toast,
    success: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  })
  return { ...actual, toast: toastMock }
})

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let api: HubApi

beforeAll(() => {
  stubRadixBrowserApis()
})

beforeEach(() => {
  vi.mocked(toast).mockClear()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.info).mockClear()
  api = installHubApi()
})

afterEach(() => {
  vi.unstubAllGlobals()
  stubRadixBrowserApis()
})

/** The dialog opens straight away; "Open grant dialog" opens it again after it closes. */
const Harness: React.FC<{ workspace?: string }> = ({ workspace }) => {
  const [open, setOpen] = useState(true)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open grant dialog</button>
      <GrantCreditsDialog open={open} onOpenChange={setOpen} workspace={workspace} />
    </>
  )
}

const renderDialog = (workspace?: string, auth: Partial<AuthValue> = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const user = userEvent.setup()
  render(
    <Theme>
      <QueryClientProvider client={queryClient}>
        <AuthenticationContext.Provider value={authValue({ isHubAdmin: true, ...auth })}>
          <Harness workspace={workspace} />
        </AuthenticationContext.Provider>
      </QueryClientProvider>
    </Theme>,
  )
  return { user, queryClient }
}

/** Every message shown as a notification so far. */
const notifications = () =>
  [vi.mocked(toast), vi.mocked(toast.success), vi.mocked(toast.info)]
    .flatMap((fn) => fn.mock.calls)
    .map((call) => String(call[0]))

const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

/** Fills a valid grant and clicks Grant if the dialog lets it be clicked. */
const tryGrant = async (user: ReturnType<typeof userEvent.setup>) => {
  await fillGrant(user, { amount: '49.5', reason: 'Top up' })
  if (!grantButton().hasAttribute('disabled')) await user.click(grantButton())
  await settle()
}

describe('GrantCreditsDialog', () => {
  it('lists every workspace from /accounting/workspaces, including ones with no usage, and filters them as you type', async () => {
    const { user } = renderDialog()
    await searchWorkspaces(user, 'ws-')
    await waitFor(() =>
      expect(optionNames()).toEqual(
        expect.arrayContaining(['ws-alpha', 'ws-beta', 'ws-gamma', 'ws-delta', 'ws-epsilon']),
      ),
    )
    await user.clear(workspaceField())
    await user.type(workspaceField(), 'eps')
    await waitFor(() => expect(optionNames()).toEqual(['ws-epsilon']))
  })

  it.each([
    ['no workspace is chosen', { amount: '50', reason: 'Top up' }],
    ['the amount is 0', { workspace: 'ws-alpha', amount: '0', reason: 'Top up' }],
    ['the amount is negative', { workspace: 'ws-alpha', amount: '-5', reason: 'Top up' }],
    ['the amount is not a number', { workspace: 'ws-alpha', amount: 'abc', reason: 'Top up' }],
    ['the amount is empty', { workspace: 'ws-alpha', amount: '', reason: 'Top up' }],
    ['the reason is blank', { workspace: 'ws-alpha', amount: '50', reason: '   ' }],
  ])('sends no grant when %s', async (_case, fields) => {
    const { user } = renderDialog()
    await fillGrant(user, fields)
    await user.click(grantButton())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.grantRequests()).toHaveLength(0)
    expect(dialog()).toBeInTheDocument()
  })

  it('previews the balance before and after the grant', async () => {
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5' })
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
    expect(dialog()).toHaveTextContent('1,300.00')
  })

  it('fills the reason with the Welcome credits preset and sends it with the amount as a decimal string', async () => {
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5' })
    await user.click(within(dialog()).getByRole('button', { name: /welcome credits/i }))
    expect(reasonInput()).toHaveValue('Welcome credits')
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    const [request] = api.grantRequests()
    expect(request.path).toMatch(/^\/api\/workspaces\/ws-alpha\/accounting\/grants\//)
    expect(api.grantIdOf(request)).toMatch(UUID)
    expect(request.body).toEqual({ credits: expect.any(String), reason: 'Welcome credits' })
    expect(Number((request.body as { credits: string }).credits)).toBe(49.5)
  })

  it('on success closes, shows the new balance in a notification and reads the workspace summaries again', async () => {
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    const readsBefore = api.summaryReads()
    await user.click(grantButton())
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    await waitFor(() =>
      expect(notifications().some((text) => text.includes('1,300.00'))).toBe(true),
    )
    await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(readsBefore))
  })

  it('keeps the dialog open with the error and sends the same grant id when retried', async () => {
    const { user, queryClient } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    api.failOnce('/api/workspaces/ws-alpha/accounting/grants', 500, {
      detail: 'Ledger unavailable',
    })
    await user.click(grantButton())
    expect(await within(dialog()).findByText(/Ledger unavailable/)).toBeInTheDocument()
    await queryClient.invalidateQueries()
    await user.click(grantButton())
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    const ids = api.grantRequests().map(api.grantIdOf)
    expect(ids).toHaveLength(2)
    expect(ids[1]).toBe(ids[0])
  })

  it.each([
    [403, { detail: 'Requires the hub_admin role' }, [/only hub admins can grant credits/i]],
    [
      409,
      { detail: 'Conflict' },
      [/may already have been made/i, /check the workspace's balance/i],
    ],
  ] as const)(
    'keeps the dialog open and explains a %s refusal of the grant',
    async (status, body, patterns) => {
      const { user } = renderDialog()
      await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
      api.failOnce('/api/workspaces/ws-alpha/accounting/grants', status, body)
      await user.click(grantButton())
      await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
      for (const pattern of patterns) {
        await waitFor(() => expect(dialog()).toHaveTextContent(pattern))
      }
      expect(dialog()).toBeInTheDocument()
    },
  )

  it('sends the same grant id for a double click on Grant', async () => {
    api = installHubApi({ holdGrants: true })
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    await user.dblClick(grantButton())
    api.releaseGrants()
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    const ids = api.grantRequests().map(api.grantIdOf)
    expect(ids.length).toBeGreaterThanOrEqual(1)
    expect(new Set(ids).size).toBe(1)
  })

  it('cannot be closed by Cancel, Escape or a click outside while a grant is being sent', async () => {
    api = installHubApi({ holdGrants: true })
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))

    const cancel = within(dialog()).getByRole('button', { name: 'Cancel' })
    expect(cancel).toBeDisabled()
    fireEvent.click(cancel)
    await user.keyboard('{Escape}')
    fireEvent.pointerDown(document.body)
    await settle()
    expect(dialog()).toBeInTheDocument()

    api.releaseGrants()
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    expect(api.grantRequests()).toHaveLength(1)
  })

  it('closes on Escape again once a failed grant has settled', async () => {
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    api.failOnce('/api/workspaces/ws-alpha/accounting/grants', 500, {
      detail: 'Ledger unavailable',
    })
    await user.click(grantButton())
    expect(await within(dialog()).findByText(/Ledger unavailable/)).toBeInTheDocument()
    expect(within(dialog()).getByRole('button', { name: 'Cancel' })).toBeEnabled()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
  })

  it("reads the granted workspace's balance again, so the credit status banner updates", async () => {
    const { user, queryClient } = renderDialog()
    const granted = ['CreditBalance', 'ws-alpha', 'user-sub']
    const other = ['CreditBalance', 'ws-beta', 'user-sub']
    queryClient.setQueryData(granted, { balance: '-600' })
    queryClient.setQueryData(other, { balance: '-600' })
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    await waitFor(() => expect(queryClient.getQueryState(granted)?.isInvalidated).toBe(true))
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false)
  })

  it('puts the granted balance in the cached summaries even when reading them again fails', async () => {
    const { user, queryClient } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
    const readsBefore = api.summaryReads()
    api.failOnce('/api/accounting/workspaces', 500, { detail: 'Summaries unavailable' })
    await user.click(grantButton())
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(readsBefore))
    await settle()
    const cached = queryClient.getQueriesData<WorkspaceSummary[]>({
      queryKey: ['hubWorkspaceSummaries'],
    })
    expect(cached.length).toBeGreaterThan(0)
    for (const [, summaries] of cached) {
      expect(summaries?.find((ws) => ws.workspace === 'ws-alpha')?.balance).toBe('1300')
    }
  })

  it('makes a new grant id when the dialog is closed and opened again', async () => {
    const { user } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '10', reason: 'First' })
    await user.click(grantButton())
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Open grant dialog' }))
    await fillGrant(user, { workspace: 'ws-alpha', amount: '10', reason: 'First' })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(2))
    const [first, second] = api.grantRequests().map(api.grantIdOf)
    expect(second).toMatch(UUID)
    expect(second).not.toBe(first)
  })

  it('sends a grant just below the threshold without a second confirmation', async () => {
    const { user } = renderDialog()
    await fillGrant(user, {
      workspace: 'ws-alpha',
      amount: String(LARGE_GRANT_THRESHOLD - 0.01),
      reason: 'Top up',
    })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    expect(screen.queryByRole('button', { name: /confirm/i })).not.toBeInTheDocument()
  })

  it('asks for a second confirmation naming the amount and workspace at the threshold before sending', async () => {
    expect(LARGE_GRANT_THRESHOLD).toBe(10000)
    const { user } = renderDialog()
    await fillGrant(user, {
      workspace: 'ws-gamma',
      amount: String(LARGE_GRANT_THRESHOLD),
      reason: 'Project award',
    })
    await user.click(grantButton())
    const confirm = await screen.findByRole('button', { name: /confirm/i })
    const confirmation = confirm.closest('[role="dialog"], [role="alertdialog"]') ?? document.body
    expect(confirmation).toHaveTextContent(/10,000/)
    expect(confirmation).toHaveTextContent('ws-gamma')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.grantRequests()).toHaveLength(0)
    await user.click(confirm)
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    expect(Number((api.grantRequests()[0].body as { credits: string }).credits)).toBe(10000)
  })

  it('keeps the dialog open and its fields filled when the workspace summaries are read again', async () => {
    const { user, queryClient } = renderDialog()
    await fillGrant(user, { workspace: 'ws-alpha', amount: '49.5', reason: 'Top up' })
    const readsBefore = api.summaryReads()
    await queryClient.invalidateQueries()
    await waitFor(() => expect(api.summaryReads()).toBe(readsBefore + 1))
    expect(dialog()).toBeInTheDocument()
    expect(String((amountInput() as HTMLInputElement).value)).toBe('49.5')
    expect(reasonInput()).toHaveValue('Top up')
    expect(dialog()).toHaveTextContent('ws-alpha')
  })

  it('shows the given workspace fixed, with its balance, when opened for one workspace', async () => {
    renderDialog('ws-alpha')
    expectWorkspaceFixed()
    expect(dialog()).toHaveTextContent('ws-alpha')
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
  })

  it('closes only the workspace list on Escape, keeping the typed text, reopens it with ArrowDown, and closes the dialog on Escape once the list is shut', async () => {
    const { user } = renderDialog()
    await searchWorkspaces(user, 'ws-')
    await waitFor(() => expect(optionNames().length).toBeGreaterThan(0))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(optionNames()).toEqual([]))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(queryDialog()).toBeInTheDocument()
    expect(workspaceField()).toHaveValue('ws-')
    await user.keyboard('{ArrowDown}')
    await waitFor(() => expect(optionNames()).toEqual(expect.arrayContaining(['ws-alpha'])))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(optionNames()).toEqual([]))
    expect(queryDialog()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(queryDialog()).not.toBeInTheDocument())
  })

  it('chooses a workspace when its exact name is typed without picking it from the list', async () => {
    const { user } = renderDialog()
    await searchWorkspaces(user, 'ws-alpha')
    await waitFor(() => expect(optionNames()).toContain('ws-alpha'))
    await fillGrant(user, { amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    expect(api.grantRequests()[0].path).toMatch(
      /^\/api\/workspaces\/ws-alpha\/accounting\/grants\//,
    )
    expect(screen.queryByText(/choose a workspace/i)).not.toBeInTheDocument()
  })

  it('does not choose a workspace when the typed name differs only in case', async () => {
    const { user } = renderDialog()
    await searchWorkspaces(user, 'WS-ALPHA')
    await waitFor(() => expect(optionNames()).toContain('ws-alpha'))
    await fillGrant(user, { amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.grantRequests()).toHaveLength(0)
    expect(dialog()).toBeInTheDocument()
  })

  it('previews the balance as Loading… while the workspace summaries load', async () => {
    api = installHubApi({ holdWorkspaces: true })
    renderDialog('ws-alpha')
    await waitFor(() => expect(dialog()).toHaveTextContent(/loading(…|\.\.\.)/i))
    api.releaseWorkspaces()
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
    expect(dialog()).not.toHaveTextContent(/loading/i)
  })

  it('previews the balance as Unknown for a workspace with no balance in the summaries', async () => {
    renderDialog('ws-unlisted')
    await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(0))
    await waitFor(() => expect(dialog()).toHaveTextContent(/unknown/i))
  })

  it('chooses a workspace whose exact name was typed before the workspace summaries arrived', async () => {
    api = installHubApi({ holdWorkspaces: true })
    const { user } = renderDialog()
    await searchWorkspaces(user, 'ws-alpha')
    api.releaseWorkspaces()
    await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(0))
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
    await fillGrant(user, { amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    expect(api.grantRequests()[0].path).toMatch(
      /^\/api\/workspaces\/ws-alpha\/accounting\/grants\//,
    )
  })

  it('does not preview the balance as Loading… when there is no signed-in user to fetch the summaries', async () => {
    renderDialog('ws-alpha', { isAuthenticated: false, token: undefined, userInfo: undefined })
    expect(dialog()).toHaveTextContent('ws-alpha')
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(api.summaryReads()).toBe(0)
    expect(dialog()).not.toHaveTextContent(/loading/i)
  })

  it('says a fixed workspace is not in the workspace list and sends no grant', async () => {
    const { user } = renderDialog('ws-unlisted')
    await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(0))
    await waitFor(() => expect(dialog()).toHaveTextContent(/not in the workspace list/i))
    await tryGrant(user)
    expect(api.grantRequests()).toHaveLength(0)
  })

  it.each([
    [
      'are still loading',
      () => {
        api = installHubApi({ holdWorkspaces: true })
      },
    ],
    [
      'fail to load',
      () => {
        api.fail('/api/accounting/workspaces', 500, { detail: 'Upstream timed out' })
      },
    ],
  ])(
    'sends no grant to a fixed workspace when the workspace summaries %s',
    async (_case, setup) => {
      setup()
      const { user } = renderDialog('ws-alpha')
      await waitFor(() => expect(api.summaryReads()).toBeGreaterThan(0))
      await settle()
      await tryGrant(user)
      expect(api.grantRequests()).toHaveLength(0)
    },
  )

  it('grants to a listed fixed workspace once the workspace summaries load', async () => {
    const { user } = renderDialog('ws-alpha')
    await waitFor(() => expect(dialog()).toHaveTextContent('1,250.50'))
    expect(dialog()).not.toHaveTextContent(/not in the workspace list/i)
    await fillGrant(user, { amount: '49.5', reason: 'Top up' })
    await user.click(grantButton())
    await waitFor(() => expect(api.grantRequests()).toHaveLength(1))
    expect(api.grantRequests()[0].path).toMatch(
      /^\/api\/workspaces\/ws-alpha\/accounting\/grants\//,
    )
  })
})
