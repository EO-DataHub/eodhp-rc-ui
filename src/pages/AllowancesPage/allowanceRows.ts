import { CreditStatus, WorkspaceSummary } from '@/services/accountingService'
import { convertDateToLocalString } from '@/library/dateUtils'
import { formatCredits, parseCredits } from '@/pages/HubUsagePage/hubRanking'

export const MISSING = '—'

export const STATUS_LABELS: Record<CreditStatus, string> = {
  in_credit: 'In credit',
  in_allowance: 'Using allowance',
  overdrawn: 'Overdrawn',
}

/** Worst first: the default sort and the summary line list statuses in this order. */
export const STATUS_ORDER: CreditStatus[] = ['overdrawn', 'in_allowance', 'in_credit']

export type StatusFilter = 'all' | CreditStatus

export const STATUS_FILTERS: StatusFilter[] = ['all', 'in_credit', 'in_allowance', 'overdrawn']

export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: 'All',
  ...STATUS_LABELS,
}

export const isKnownStatus = (value: unknown): value is CreditStatus =>
  STATUS_ORDER.includes(value as CreditStatus)

export const parseStatusFilter = (value: string | null): StatusFilter =>
  isKnownStatus(value) ? value : 'all'

export type AllowanceSortColumn =
  | 'workspace'
  | 'account'
  | 'balance'
  | 'allowance'
  | 'status'
  | 'since'
export type SortDirection = 'ascending' | 'descending'

// Plain non-negative decimals only: the service takes the allowance as a decimal string.
const DECIMAL = /^\d+(\.\d+)?$/

export const isValidAllowance = (value: string) => DECIMAL.test(value.trim())

export const formatBalance = (balance: string) => {
  const credits = parseCredits(balance)
  return credits === undefined ? balance : formatCredits(credits)
}

export const formatAllowance = ({ allowance, allowance_source }: WorkspaceSummary) => {
  if (allowance === undefined) return MISSING
  let amount: string
  if (allowance === null) amount = 'Unlimited'
  else {
    const credits = parseCredits(allowance)
    amount = credits === undefined ? allowance : formatCredits(credits)
  }
  return allowance_source ? `${amount} (${allowance_source})` : amount
}

export const formatStatus = ({ status }: WorkspaceSummary) => {
  if (status === undefined || status === '') return MISSING
  return isKnownStatus(status) ? STATUS_LABELS[status] : status
}

export const formatSince = ({ status_since }: WorkspaceSummary) => {
  if (!status_since) return MISSING
  const date = new Date(status_since)
  return Number.isNaN(date.getTime()) ? status_since : convertDateToLocalString(date)
}

type SortKey = string | number | undefined

const numberOrUndefined = (value: string | null | undefined) => {
  if (value === null || value === undefined || value === '') return undefined
  const number = Number(value)
  return Number.isNaN(number) ? undefined : number
}

const sortKey = (row: WorkspaceSummary, column: AllowanceSortColumn): SortKey => {
  switch (column) {
    case 'workspace':
      return row.workspace.toLowerCase()
    case 'account':
      return row.account?.toLowerCase() ?? undefined
    case 'balance':
      return numberOrUndefined(row.balance)
    case 'allowance':
      // Unlimited is larger than any amount.
      if (row.allowance === null) return Number.POSITIVE_INFINITY
      return numberOrUndefined(row.allowance)
    case 'status':
      if (row.status === undefined || row.status === '') return undefined
      // A status this page does not know sorts after the known ones.
      return isKnownStatus(row.status) ? STATUS_ORDER.indexOf(row.status) : STATUS_ORDER.length
    case 'since': {
      if (!row.status_since) return undefined
      const time = Date.parse(row.status_since)
      return Number.isNaN(time) ? undefined : time
    }
  }
}

const compareKeys = (left: SortKey, right: SortKey) => {
  if (left === right) return 0
  if (typeof left === 'string' && typeof right === 'string') return left.localeCompare(right)
  return (left as number) < (right as number) ? -1 : 1
}

/**
 * Sorts by `column`, with rows that have no value for it last in either direction. Ties fall
 * back to balance ascending, then name.
 */
export const sortAllowances = (
  rows: WorkspaceSummary[],
  column: AllowanceSortColumn,
  direction: SortDirection,
): WorkspaceSummary[] => {
  const sign = direction === 'ascending' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = sortKey(a, column)
    const right = sortKey(b, column)
    if (left === undefined && right !== undefined) return 1
    if (right === undefined && left !== undefined) return -1
    const comparison = compareKeys(left, right) * sign
    if (comparison !== 0) return comparison
    const balance = compareKeys(sortKey(a, 'balance'), sortKey(b, 'balance'))
    return balance || a.workspace.localeCompare(b.workspace)
  })
}

export const filterAllowances = (
  rows: WorkspaceSummary[],
  status: StatusFilter,
  name: string,
): WorkspaceSummary[] => {
  const needle = name.trim().toLowerCase()
  return rows.filter(
    (row) =>
      (status === 'all' || row.status === status) && row.workspace.toLowerCase().includes(needle),
  )
}

/** How many workspaces are in each known status. */
export const countByStatus = (rows: WorkspaceSummary[]): Record<CreditStatus, number> => {
  const counts: Record<CreditStatus, number> = { in_credit: 0, in_allowance: 0, overdrawn: 0 }
  rows.forEach((row) => {
    if (isKnownStatus(row.status)) counts[row.status] += 1
  })
  return counts
}
