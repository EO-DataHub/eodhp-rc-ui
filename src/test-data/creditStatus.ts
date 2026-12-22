import { vi } from 'vitest'

export type FixtureCreditStatus = 'in_credit' | 'in_allowance' | 'overdrawn'

export const AS_OF = '2026-11-03T10:00:00Z'

/** The hub's default allowance, as `GET /accounting/allowance/default` returns it. */
export const DEFAULT_ALLOWANCE = '500'

export interface AllowanceSummary {
  workspace: string
  account: string | null
  category: string
  assigned_category: string | null
  balance: string
  as_of: string
  last_usage: string | null
  total_granted: string
  allowance?: string | null
  allowance_source?: 'default' | 'override'
  status?: string
  status_since?: string | null
}

const summary = (
  workspace: string,
  account: string | null,
  balance: string,
  allowance: string | null,
  allowance_source: 'default' | 'override',
  status: FixtureCreditStatus,
  status_since: string | null,
): AllowanceSummary => ({
  workspace,
  account,
  category: 'standard',
  assigned_category: null,
  balance,
  as_of: AS_OF,
  last_usage: null,
  total_granted: '1000',
  allowance,
  allowance_source,
  status,
  status_since,
})

/**
 * Every workspace with the credit status fields, as `GET /accounting/workspaces` lists them.
 *
 * - alpha, epsilon, zeta are in credit (3). Alpha has a 1,000 override.
 * - beta uses the default 500 allowance: -120.456, so 379.54 credits of allowance are left.
 * - delta has an unlimited override and is using it (2 using allowance with beta).
 * - gamma is past its 250 override (1 overdrawn).
 *
 * Default order (status, then balance ascending): gamma, delta, beta, zeta, epsilon, alpha.
 */
export const allowanceSummaries: AllowanceSummary[] = [
  summary('ws-alpha', 'acc-a1', '1250.5', '1000', 'override', 'in_credit', null),
  summary(
    'ws-beta',
    'acc-b2',
    '-120.456',
    '500',
    'default',
    'in_allowance',
    '2026-10-20T09:00:00Z',
  ),
  summary('ws-gamma', 'acc-c3', '-900', '250', 'override', 'overdrawn', '2026-10-25T09:00:00Z'),
  summary('ws-delta', null, '-300', null, 'override', 'in_allowance', '2026-10-28T09:00:00Z'),
  summary('ws-epsilon', 'acc-e5', '100', '500', 'default', 'in_credit', '2026-09-01T09:00:00Z'),
  summary('ws-zeta', 'acc-f6', '40', '500', 'default', 'in_credit', null),
]

export const ALLOWANCE_WORKSPACES = allowanceSummaries.map((row) => row.workspace)

export const DEFAULT_ORDER = [
  'ws-gamma',
  'ws-delta',
  'ws-beta',
  'ws-zeta',
  'ws-epsilon',
  'ws-alpha',
]

/** The same workspaces as an accounting-service without the credit status fields lists them. */
export const withoutCreditStatus = (rows: AllowanceSummary[]): AllowanceSummary[] =>
  rows.map((row) => {
    const copy = { ...row }
    delete copy.allowance
    delete copy.allowance_source
    delete copy.status
    delete copy.status_since
    return copy
  })

/** `rows` with the row for `workspace` changed. */
export const withRow = (
  rows: AllowanceSummary[],
  workspace: string,
  changes: Partial<AllowanceSummary>,
): AllowanceSummary[] =>
  rows.map((row) => (row.workspace === workspace ? { ...row, ...changes } : row))

const statusOf = (balance: string, allowance: string | null): FixtureCreditStatus => {
  const value = Number(balance)
  if (value >= 0) return 'in_credit'
  if (allowance === null || value >= -Number(allowance)) return 'in_allowance'
  return 'overdrawn'
}

export interface RecordedCall {
  method: string
  path: string
  params: URLSearchParams
  headers: Record<string, string>
  body: unknown
}

interface FakeResponse {
  ok: boolean
  status: number
  statusText: string
  json: () => Promise<unknown>
}

const respond = (status: number, body: unknown): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
  json: () => Promise.resolve(body),
})

export interface CreditApiOptions {
  /** Workspaces to serve instead of `allowanceSummaries`. */
  summaries?: AllowanceSummary[]
  /** Leave balance requests unanswered until `releaseBalance()` is called. */
  holdBalance?: boolean
}

const pricingPolicy = {
  version: 1,
  valid_from: '2026-01-01T00:00:00Z',
  configured_at: '2026-01-01T00:00:00Z',
  default_category: 'standard',
  rates: [],
  category_multipliers: [],
}

/**
 * A fake accounting API on `fetch` that keeps its own state: setting the default or an
 * override changes the listed allowances, and each status is worked out again from the
 * balance, as the service does.
 */
export const installCreditApi = (options: CreditApiOptions = {}) => {
  const calls: RecordedCall[] = []
  let rows = (options.summaries ?? allowanceSummaries).map((row) => ({ ...row }))
  let defaultAllowance = DEFAULT_ALLOWANCE
  const failures: { method: string; prefix: string; status: number; body: unknown }[] = []
  let releaseHeldBalance: (() => void) | undefined
  const balanceHeld = options.holdBalance
    ? new Promise<void>((resolve) => {
        releaseHeldBalance = resolve
      })
    : Promise.resolve()

  const restatus = (row: AllowanceSummary) => ({
    ...row,
    status: statusOf(row.balance, row.allowance ?? null),
  })

  const handle = (call: RecordedCall): Promise<FakeResponse> => {
    const { method, path, params } = call
    const body = (call.body ?? {}) as { allowance?: string | number | null; reason?: string }
    const failure = failures.find((f) => f.method === method && path.startsWith(f.prefix))
    if (failure) return Promise.resolve(respond(failure.status, failure.body))

    const invalid = (reason: string | null | undefined, allowance?: unknown) =>
      !reason || (allowance !== undefined && allowance !== null && Number(allowance) < 0)

    if (path === '/api/workspaces') return Promise.resolve(respond(200, []))
    if (path === '/api/accounting/workspaces') return Promise.resolve(respond(200, rows))
    if (path === '/api/accounting/skus') return Promise.resolve(respond(200, []))
    if (path === '/api/accounting/pricing-policy') {
      return Promise.resolve(respond(200, pricingPolicy))
    }
    if (path === '/api/accounting/allowance/default') {
      if (method === 'PUT') {
        if (invalid(body.reason, body.allowance) || body.allowance === null) {
          return Promise.resolve(respond(422, { detail: 'Invalid allowance' }))
        }
        defaultAllowance = String(body.allowance)
        rows = rows.map((row) =>
          row.allowance_source === 'default'
            ? restatus({ ...row, allowance: defaultAllowance })
            : row,
        )
      }
      return Promise.resolve(respond(200, { allowance: defaultAllowance }))
    }

    const workspacePath = path.match(/^\/api\/workspaces\/([^/]+)\/accounting\/(.+)$/)
    if (workspacePath) {
      const workspace = decodeURIComponent(workspacePath[1])
      const row = rows.find((r) => r.workspace === workspace)
      const resource = workspacePath[2]
      if (resource === 'ledger') return Promise.resolve(respond(200, []))
      if (!row) return Promise.resolve(respond(404, { detail: `No workspace ${workspace}` }))
      if (resource === 'balance') {
        const response: Record<string, unknown> = {
          workspace,
          balance: row.balance,
          as_of: row.as_of,
        }
        for (const key of ['allowance', 'allowance_source', 'status', 'status_since'] as const) {
          if (key in row) response[key] = row[key]
        }
        return balanceHeld.then(() => respond(200, response))
      }
      if (resource === 'allowance' && method === 'PUT') {
        if (invalid(body.reason, body.allowance)) {
          return Promise.resolve(respond(422, { detail: 'Invalid allowance' }))
        }
        const allowance = body.allowance === null ? null : String(body.allowance)
        rows = rows.map((r) =>
          r.workspace === workspace
            ? restatus({ ...r, allowance, allowance_source: 'override' })
            : r,
        )
        return Promise.resolve(
          respond(
            200,
            rows.find((r) => r.workspace === workspace),
          ),
        )
      }
      if (resource === 'allowance' && method === 'DELETE') {
        if (invalid(params.get('reason'))) {
          return Promise.resolve(respond(422, { detail: 'A reason is required' }))
        }
        rows = rows.map((r) =>
          r.workspace === workspace
            ? restatus({ ...r, allowance: defaultAllowance, allowance_source: 'default' })
            : r,
        )
        return Promise.resolve(
          respond(
            200,
            rows.find((r) => r.workspace === workspace),
          ),
        )
      }
    }
    return Promise.resolve(respond(404, { detail: `No fixture for ${method} ${path}` }))
  }

  const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
    const url = String(input)
    const [pathPart, query = ''] = url.split('?')
    const path = pathPart.replace(/^.*?\/api\//, '/api/')
    const rawBody = init?.body
    const call: RecordedCall = {
      method: (init?.method ?? 'GET').toUpperCase(),
      path,
      params: new URLSearchParams(query),
      headers: { ...((init?.headers as Record<string, string>) ?? {}) },
      body: typeof rawBody === 'string' && rawBody ? JSON.parse(rawBody) : undefined,
    }
    calls.push(call)
    return handle(call)
  })

  vi.stubGlobal('fetch', fetchMock)

  return {
    fetchMock,
    calls,
    /** The calls with this method whose path is exactly `path`. */
    callsTo: (method: string, path: string) =>
      calls.filter((call) => call.method === method && call.path === path),
    /** Make every `method` request whose path starts with `prefix` fail with this status and body. */
    fail: (method: string, prefix: string, status: number, body: unknown) => {
      failures.push({ method, prefix, status, body })
    },
    /** Answers the held balance requests. */
    releaseBalance: () => releaseHeldBalance?.(),
  }
}

export type CreditApi = ReturnType<typeof installCreditApi>

export const balancePath = (workspace: string) => `/api/workspaces/${workspace}/accounting/balance`
