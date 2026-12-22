import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { stubRadixBrowserApis } from '@/test-data/hubUsage'
import {
  cellText,
  clickColumnHeader,
  columnHeader,
  parseCredits,
  renderHub,
  rowFor,
  table,
  User,
} from '@/test-data/hubUsagePage'
import {
  ALLOWANCE_WORKSPACES,
  allowanceSummaries,
  AllowanceSummary,
  CreditApi,
  CreditApiOptions,
  DEFAULT_ORDER,
  installCreditApi,
  withoutCreditStatus,
} from '@/test-data/creditStatus'
import { linesMatching, settle } from '@/test-data/creditStatusRender'

const PAGE = '/accounting/allowances'
const WORKSPACES = '/api/accounting/workspaces'
const DEFAULT = '/api/accounting/allowance/default'
const OVERRIDE = '/api/workspaces/ws-gamma/accounting/allowance'

const COLUMN = {
  name: /^(workspace|name)\b/i,
  account: /^account/i,
  balance: /^balance/i,
  allowance: /^allowance/i,
  status: /^status(?!\s*since)/i,
  since: /since/i,
}

beforeAll(() => {
  stubRadixBrowserApis()
})

afterEach(() => {
  vi.unstubAllGlobals()
  stubRadixBrowserApis()
})

/** The fixture workspaces listed in the table, in row order. */
const listedNames = () =>
  within(table())
    .getAllByRole('row')
    .map((row) =>
      ALLOWANCE_WORKSPACES.find((name) =>
        Array.from(row.querySelectorAll('th, td')).some(
          (cell) => cell.textContent?.trim() === name,
        ),
      ),
    )
    .filter((name): name is string => Boolean(name))

const openAllowances = async (entry: string = PAGE, options: CreditApiOptions = {}) => {
  const api = installCreditApi(options)
  const user = userEvent.setup()
  const view = renderHub(entry)
  await waitFor(() => expect(listedNames().length).toBeGreaterThan(0))
  return { api, user, ...view }
}

const nameFilter = () => screen.getByRole('textbox', { name: /name|search|workspace/i })

/** Chooses a status filter, whether it is a radio group, tabs or a select. */
const chooseStatus = async (user: User, label: string) => {
  const direct =
    screen.queryByRole('radio', { name: label }) ?? screen.queryByRole('tab', { name: label })
  if (direct) {
    await user.click(direct)
    return
  }
  await user.click(screen.getByRole('combobox', { name: /status/i }))
  await user.click(await screen.findByRole('option', { name: label }))
}

describe('Stage 2: workspace allowances access', () => {
  it('tells a user who is not a hub admin that the page is for hub admins only, and sends no request', async () => {
    const api = installCreditApi()
    renderHub(PAGE, { isHubAdmin: false })
    expect(await screen.findByText('Hub admins only')).toBeInTheDocument()
    await settle()
    expect(api.fetchMock).not.toHaveBeenCalled()
  })
})

describe('Stage 2: workspace allowances list', () => {
  it('lists every workspace with its account, balance, allowance, status and status since', async () => {
    const { api } = await openAllowances()
    expect(api.callsTo('GET', WORKSPACES).length).toBeGreaterThan(0)
    expect([...listedNames()].sort()).toEqual([...ALLOWANCE_WORKSPACES].sort())
    for (const column of Object.values(COLUMN)) expect(columnHeader(column)).toBeDefined()

    expect(cellText('ws-gamma', COLUMN.account)).toContain('acc-c3')
    expect(parseCredits(cellText('ws-gamma', COLUMN.balance))).toBe(-900)
    expect(cellText('ws-gamma', COLUMN.allowance)).toMatch(/250.*override/i)
    expect(cellText('ws-gamma', COLUMN.status)).toMatch(/overdrawn/i)
    expect(cellText('ws-gamma', COLUMN.since)).toMatch(/2026/)

    expect(cellText('ws-beta', COLUMN.allowance)).toMatch(/500.*default/i)
    expect(cellText('ws-beta', COLUMN.status)).toMatch(/using allowance/i)
    expect(cellText('ws-delta', COLUMN.allowance)).toMatch(/unlimited.*override/i)
    expect(cellText('ws-alpha', COLUMN.status)).toMatch(/in credit/i)
    expect(cellText('ws-alpha', COLUMN.since)).toBe('—')
  })

  it('shows — in the new columns when the service does not send the new fields', async () => {
    const api = installCreditApi({ summaries: withoutCreditStatus(allowanceSummaries) })
    api.fail('GET', DEFAULT, 404, { detail: 'Not Found' })
    renderHub(PAGE)
    await waitFor(() => expect(listedNames()).toHaveLength(ALLOWANCE_WORKSPACES.length))
    for (const name of ALLOWANCE_WORKSPACES) {
      expect(cellText(name, COLUMN.allowance)).toBe('—')
      expect(cellText(name, COLUMN.status)).toBe('—')
      expect(cellText(name, COLUMN.since)).toBe('—')
    }
    expect(parseCredits(cellText('ws-gamma', COLUMN.balance))).toBe(-900)
  })

  it('sorts by status, overdrawn first, then by balance ascending, by default', async () => {
    await openAllowances()
    expect(listedNames()).toEqual(DEFAULT_ORDER)
  })

  it('counts the workspaces in each status in a summary line', async () => {
    await openAllowances()
    const count = (n: number, label: string) =>
      new RegExp(`\\b${n}\\b\\D{0,4}${label}|${label}\\D{0,4}\\b${n}\\b`, 'i')
    expect(linesMatching(count(3, 'in credit')).length).toBeGreaterThan(0)
    expect(linesMatching(count(2, 'using allowance')).length).toBeGreaterThan(0)
    expect(linesMatching(count(1, 'overdrawn')).length).toBeGreaterThan(0)
  })

  it('shows the default allowance', async () => {
    const { api } = await openAllowances()
    await waitFor(() => expect(linesMatching(/default allowance\D*500/i).length).toBeGreaterThan(0))
    expect(api.callsTo('GET', DEFAULT).length).toBeGreaterThan(0)
  })

  it.each([
    ['In credit', ['ws-zeta', 'ws-epsilon', 'ws-alpha']],
    ['Using allowance', ['ws-delta', 'ws-beta']],
    ['Overdrawn', ['ws-gamma']],
  ])('filters to %s and puts the filter in the URL', async (label, expected) => {
    const { user, location } = await openAllowances()
    await chooseStatus(user, label)
    await waitFor(() => expect(listedNames()).toEqual(expected))
    expect(location()).toMatch(/\?.+/)
  })

  it('shows every workspace again when the status filter goes back to All', async () => {
    const { user } = await openAllowances()
    await chooseStatus(user, 'Overdrawn')
    await waitFor(() => expect(listedNames()).toEqual(['ws-gamma']))
    await chooseStatus(user, 'All')
    await waitFor(() => expect(listedNames()).toEqual(DEFAULT_ORDER))
  })

  it('filters by name and puts the name in the URL', async () => {
    const { user, location } = await openAllowances()
    await user.type(nameFilter(), 'ta')
    await waitFor(() => expect(listedNames()).toEqual(['ws-delta', 'ws-beta', 'ws-zeta']))
    expect(location()).toMatch(/ta/)
  })

  it('restores the status and name filters from the URL', async () => {
    const { user, location, unmount } = await openAllowances()
    await chooseStatus(user, 'In credit')
    await user.type(nameFilter(), 'e')
    await waitFor(() => expect(listedNames()).toEqual(['ws-zeta', 'ws-epsilon']))
    const saved = location()
    unmount()
    vi.unstubAllGlobals()
    stubRadixBrowserApis()

    await openAllowances(saved)
    expect(listedNames()).toEqual(['ws-zeta', 'ws-epsilon'])
    expect(nameFilter()).toHaveValue('e')
  })

  const STATUS_RANK: Record<string, number> = { overdrawn: 0, in_allowance: 1, in_credit: 2 }
  type SortKey = (row: AllowanceSummary) => string | number | null
  const sortKeys: [keyof typeof COLUMN, SortKey][] = [
    ['name', (row) => row.workspace],
    ['account', (row) => row.account],
    ['balance', (row) => Number(row.balance)],
    ['allowance', (row) => (row.allowance == null ? null : Number(row.allowance))],
    ['status', (row) => STATUS_RANK[row.status ?? '']],
    ['since', (row) => (row.status_since ? Date.parse(row.status_since) : null)],
  ]

  // The direction of the listed rows' keys, ignoring rows with no value: 1 up, -1 down.
  const directionOf = (key: SortKey) => {
    const keys = listedNames()
      .map((name) => key(allowanceSummaries.find((row) => row.workspace === name)!))
      .filter((value): value is string | number => value !== null && value !== undefined)
    const pairs = keys
      .slice(1)
      .map((value, index) => (value > keys[index] ? 1 : value < keys[index] ? -1 : 0))
    if (pairs.every((step) => step >= 0)) return 1
    if (pairs.every((step) => step <= 0)) return -1
    return 0
  }

  it.each(sortKeys)('sorts by %s in both directions', async (column, key) => {
    const { user } = await openAllowances()
    await clickColumnHeader(user, COLUMN[column])
    let first = 0
    await waitFor(() => {
      first = directionOf(key)
      expect(first).not.toBe(0)
    })
    await clickColumnHeader(user, COLUMN[column])
    await waitFor(() => expect(directionOf(key)).toBe(-first))
  })
})

// Dialogs

/** Opens the dialog to change the default allowance, from the button outside the table. */
const openDefaultDialog = async (user: User) => {
  const button = screen
    .getAllByRole('button', { name: /default/i })
    .find((element) => !table().contains(element))
  if (!button) throw new Error('No button to change the default allowance')
  await user.click(button)
  return screen.findByRole('dialog')
}

/** The names of a row's actions, whether they are buttons in the row or items in a row menu. */
const rowMenuTrigger = (workspace: string) =>
  within(rowFor(workspace)!).queryByRole('button', { name: /actions|more|menu/i })

const rowActionNames = async (user: User, workspace: string) => {
  const row = rowFor(workspace)!
  const trigger = rowMenuTrigger(workspace)
  if (!trigger) {
    return within(row)
      .queryAllByRole('button')
      .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
  }
  await user.click(trigger)
  const items = (await screen.findAllByRole('menuitem')).map(
    (item) => item.textContent?.trim() ?? '',
  )
  await user.keyboard('{Escape}')
  return items
}

const openRowAction = async (user: User, workspace: string, action: RegExp) => {
  const trigger = rowMenuTrigger(workspace)
  if (trigger) {
    await user.click(trigger)
    await user.click(await screen.findByRole('menuitem', { name: action }))
  } else {
    await user.click(within(rowFor(workspace)!).getByRole('button', { name: action }))
  }
  return screen.findByRole('dialog')
}

const valueInput = (dialog: HTMLElement) =>
  within(dialog).queryByRole('spinbutton') ??
  within(dialog).getByRole('textbox', { name: /allowance|amount|value|credits/i })

const saveButton = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: /^(save|confirm|remove|apply|set|update|change)\b/i })

/** Types the value (when given) and the reason (when not empty), then clicks save. */
const fillAndSave = async (
  user: User,
  dialog: HTMLElement,
  value: string | undefined,
  reason: string,
) => {
  if (value !== undefined) {
    await user.clear(valueInput(dialog))
    if (value) await user.type(valueInput(dialog), value)
  }
  if (reason) await user.type(within(dialog).getByRole('textbox', { name: /reason/i }), reason)
  await user.click(saveButton(dialog))
}

interface DialogCase {
  open: (user: User) => Promise<HTMLElement>
  method: string
  path: string
  /** The value to type, or undefined when the dialog has none. */
  value?: string
}

const DIALOGS: Record<string, DialogCase> = {
  'change default': { open: openDefaultDialog, method: 'PUT', path: DEFAULT, value: '750' },
  'set override': {
    open: (user) => openRowAction(user, 'ws-gamma', /set override/i),
    method: 'PUT',
    path: OVERRIDE,
    value: '1000',
  },
  'remove override': {
    open: (user) => openRowAction(user, 'ws-gamma', /remove override/i),
    method: 'DELETE',
    path: OVERRIDE,
  },
}

const mutations = (api: CreditApi) => api.calls.filter((call) => call.method !== 'GET')

describe('Stage 3: changing allowances', () => {
  it.each<[string, string | undefined, string]>([
    ['change default', '-5', 'More headroom'],
    ['change default', '', 'More headroom'],
    ['change default', '750', ''],
    ['set override', '-5', 'Trial'],
    ['set override', '', 'Trial'],
    ['set override', '1000', ''],
    ['remove override', undefined, ''],
  ])(
    'does not let the %s dialog save the value "%s" with the reason "%s"',
    async (dialogName, value, reason) => {
      const { api, user } = await openAllowances()
      const dialog = await DIALOGS[dialogName].open(user)
      await fillAndSave(user, dialog, value, reason)
      await settle()
      expect(mutations(api)).toHaveLength(0)
      expect(dialog).toBeInTheDocument()
    },
  )

  it.each(Object.keys(DIALOGS))(
    "shows the API's error in the %s dialog and keeps it open",
    async (dialogName) => {
      const { method, open, path, value } = DIALOGS[dialogName]
      const { api, user } = await openAllowances()
      api.fail(method, path, 422, { detail: 'Allowance rejected by the service' })
      const dialog = await open(user)
      await fillAndSave(user, dialog, value, 'A reason')
      expect(
        await within(dialog).findByText(/Allowance rejected by the service/),
      ).toBeInTheDocument()
      expect(dialog).toBeInTheDocument()
    },
  )

  it('offers Remove override only for a workspace with an override', async () => {
    const { user } = await openAllowances()
    expect((await rowActionNames(user, 'ws-gamma')).join('|')).toMatch(/set override/i)
    expect((await rowActionNames(user, 'ws-gamma')).join('|')).toMatch(/remove override/i)
    expect((await rowActionNames(user, 'ws-beta')).join('|')).toMatch(/set override/i)
    expect((await rowActionNames(user, 'ws-beta')).join('|')).not.toMatch(/remove override/i)
  })

  it('changes the default allowance with a reason, then reloads the list and the default', async () => {
    const { api, user } = await openAllowances()
    const listReads = api.callsTo('GET', WORKSPACES).length
    const defaultReads = api.callsTo('GET', DEFAULT).length
    const dialog = await openDefaultDialog(user)
    await fillAndSave(user, dialog, '750', 'More headroom')

    await waitFor(() => expect(api.callsTo('PUT', DEFAULT)).toHaveLength(1))
    const [put] = api.callsTo('PUT', DEFAULT)
    expect(Number((put.body as { allowance: unknown }).allowance)).toBe(750)
    expect(put.body).toMatchObject({ reason: 'More headroom' })
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    await waitFor(() => expect(api.callsTo('GET', WORKSPACES).length).toBeGreaterThan(listReads))
    expect(api.callsTo('GET', DEFAULT).length).toBeGreaterThan(defaultReads)
    await waitFor(() => expect(cellText('ws-beta', COLUMN.allowance)).toMatch(/750.*default/i))
    expect(linesMatching(/default allowance\D*750/i).length).toBeGreaterThan(0)
  })

  it('sets an override amount with a reason and shows the status the service gives back', async () => {
    const { api, user } = await openAllowances()
    const listReads = api.callsTo('GET', WORKSPACES).length
    const dialog = await openRowAction(user, 'ws-gamma', /set override/i)
    await fillAndSave(user, dialog, '1000', 'Trial')

    await waitFor(() => expect(api.callsTo('PUT', OVERRIDE)).toHaveLength(1))
    const [put] = api.callsTo('PUT', OVERRIDE)
    expect(Number((put.body as { allowance: unknown }).allowance)).toBe(1000)
    expect(put.body).toMatchObject({ reason: 'Trial' })
    await waitFor(() => expect(api.callsTo('GET', WORKSPACES).length).toBeGreaterThan(listReads))
    await waitFor(() => expect(cellText('ws-gamma', COLUMN.status)).toMatch(/using allowance/i))
    expect(cellText('ws-gamma', COLUMN.allowance)).toMatch(/1,?000.*override/i)
  })

  it('sets an unlimited override', async () => {
    const { api, user } = await openAllowances()
    const dialog = await openRowAction(user, 'ws-gamma', /set override/i)
    const unlimited = (['checkbox', 'radio', 'switch'] as const)
      .map((role) => within(dialog).queryByRole(role, { name: /unlimited/i }))
      .find(Boolean)
    if (!unlimited) throw new Error('No unlimited control in the dialog')
    await user.click(unlimited)
    await user.type(within(dialog).getByRole('textbox', { name: /reason/i }), 'Partner')
    await user.click(saveButton(dialog))

    await waitFor(() => expect(api.callsTo('PUT', OVERRIDE)).toHaveLength(1))
    expect(api.callsTo('PUT', OVERRIDE)[0].body).toEqual({ allowance: null, reason: 'Partner' })
    await waitFor(() => expect(cellText('ws-gamma', COLUMN.allowance)).toMatch(/unlimited/i))
    expect(cellText('ws-gamma', COLUMN.status)).toMatch(/using allowance/i)
  })

  it('removes an override with a reason and shows the default again', async () => {
    const { api, user } = await openAllowances()
    const listReads = api.callsTo('GET', WORKSPACES).length
    const dialog = await openRowAction(user, 'ws-gamma', /remove override/i)
    await fillAndSave(user, dialog, undefined, 'Back to default')

    await waitFor(() => expect(api.callsTo('DELETE', OVERRIDE)).toHaveLength(1))
    const [removal] = api.callsTo('DELETE', OVERRIDE)
    expect(removal.params.get('reason')).toBe('Back to default')
    await waitFor(() => expect(api.callsTo('GET', WORKSPACES).length).toBeGreaterThan(listReads))
    await waitFor(() => expect(cellText('ws-gamma', COLUMN.allowance)).toMatch(/500.*default/i))
    expect(cellText('ws-gamma', COLUMN.status)).toMatch(/overdrawn/i)
  })
})
