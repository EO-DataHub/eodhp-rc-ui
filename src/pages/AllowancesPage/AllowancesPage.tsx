import React, { useContext, useMemo, useState } from 'react'
import { MagnifyingGlassIcon } from '@radix-ui/react-icons'
import { Button, Code, Flex, SegmentedControl, Text, TextField } from '@radix-ui/themes'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import {
  clearAllowanceOverride,
  fetchDefaultAllowance,
  fetchWorkspaceSummaries,
  setAllowanceOverride,
  setDefaultAllowance,
} from '@/services/accountingService'
import { Callout } from '@/components/Callout/Callout'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { PageHeading } from '@/components/PageHeading/PageHeading'
import { HUB_QUERY_CACHE } from '@/pages/HubUsagePage/hubQueryOptions'
import {
  AllowanceSortColumn,
  countByStatus,
  filterAllowances,
  formatBalance,
  isKnownStatus,
  MISSING,
  SortDirection,
  sortAllowances,
  STATUS_FILTER_LABELS,
  STATUS_FILTERS,
  STATUS_LABELS,
  STATUS_ORDER,
  StatusFilter,
} from './allowanceRows'
import { AllowanceChange, AllowanceDialog } from './AllowanceDialog'
import { AllowancesTable } from './AllowancesTable'
import { useAllowancesSearchParams } from './useAllowancesSearchParams'

const SUMMARIES_KEY = 'hubWorkspaceSummaries'
const DEFAULT_KEY = 'hubDefaultAllowance'

type OpenDialog =
  | { kind: 'default' }
  | { kind: 'override'; workspace: string }
  | { kind: 'remove'; workspace: string }

export const AllowancesPage: React.FC = () => {
  const { token, userInfo } = useContext(AuthenticationContext)
  const user = userInfo?.sub
  // Queries are keyed on the user, so reading before the user is known would read twice.
  const ready = Boolean(token) && Boolean(user)
  const { status, name, setStatus, setName } = useAllowancesSearchParams()
  const [sortColumn, setSortColumn] = useState<AllowanceSortColumn>('status')
  const [sortDirection, setSortDirection] = useState<SortDirection>('ascending')
  const [dialog, setDialog] = useState<OpenDialog | null>(null)
  // Kept after closing so the dialog keeps its text while it animates out.
  const [lastDialog, setLastDialog] = useState<OpenDialog>({ kind: 'default' })
  const queryClient = useQueryClient()

  // Shares its key with the usage ranking, which reads the same list for balances.
  const summariesQuery = useQuery({
    queryKey: [SUMMARIES_KEY, user],
    queryFn: () => fetchWorkspaceSummaries(token!),
    enabled: ready,
    ...HUB_QUERY_CACHE,
  })

  const defaultQuery = useQuery({
    queryKey: [DEFAULT_KEY, user],
    queryFn: () => fetchDefaultAllowance(token!),
    enabled: ready,
    ...HUB_QUERY_CACHE,
  })

  const summaries = useMemo(() => summariesQuery.data ?? [], [summariesQuery.data])

  const visibleRows = useMemo(
    () => sortAllowances(filterAllowances(summaries, status, name), sortColumn, sortDirection),
    [summaries, status, name, sortColumn, sortDirection],
  )

  const counts = useMemo(() => countByStatus(summaries), [summaries])
  const reportsStatus = summaries.some((row) => isKnownStatus(row.status))

  const handleSort = (column: AllowanceSortColumn) => {
    if (column === sortColumn) {
      setSortDirection(sortDirection === 'ascending' ? 'descending' : 'ascending')
    } else {
      setSortColumn(column)
      setSortDirection('ascending')
    }
  }

  const openDialog = (next: OpenDialog) => {
    setLastDialog(next)
    setDialog(next)
  }

  // Shows the service's allowances and statuses after a change, including the balance the
  // banner and the Credits page read.
  const reload = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [SUMMARIES_KEY] }),
      queryClient.invalidateQueries({ queryKey: [DEFAULT_KEY] }),
      queryClient.invalidateQueries({ queryKey: ['CreditBalance'] }),
    ])

  const save = async (change: AllowanceChange) => {
    const shown = lastDialog
    if (shown.kind === 'default') {
      if (change.allowance === null) throw new Error('The default allowance cannot be unlimited.')
      await setDefaultAllowance(token!, { allowance: change.allowance, reason: change.reason })
    } else if (shown.kind === 'override') {
      await setAllowanceOverride(shown.workspace, token!, change)
    } else {
      await clearAllowanceOverride(shown.workspace, token!, { reason: change.reason })
    }
    void reload()
  }

  const dialogProps = (() => {
    const shown = lastDialog
    if (shown.kind === 'default') {
      return {
        title: 'Change default allowance',
        description:
          'Every workspace without an override can go this many credits below zero before it is overdrawn.',
        valueKind: 'amount' as const,
        initialValue: defaultQuery.data?.allowance ?? '',
        saveLabel: 'Save',
      }
    }
    if (shown.kind === 'override') {
      const row = summaries.find((summary) => summary.workspace === shown.workspace)
      return {
        title: 'Set allowance override',
        description: (
          <>
            Sets the allowance for <Code>{shown.workspace}</Code> in place of the default.
          </>
        ),
        valueKind: 'amountOrUnlimited' as const,
        initialValue: row?.allowance_source === 'override' && row.allowance ? row.allowance : '',
        saveLabel: 'Save',
      }
    }
    return {
      title: 'Remove allowance override',
      description: (
        <>
          <Code>{shown.workspace}</Code> will use the default allowance again.
        </>
      ),
      valueKind: 'none' as const,
      saveLabel: 'Remove',
    }
  })()

  const emptyMessage = summaries.length > 0 ? 'No workspaces match' : 'No workspaces'

  return (
    <Flex direction="column" gap="4" p="4">
      <PageHeading title="Workspace allowances" badge="none" />

      <Flex direction="column" gap="1">
        <Flex gap="3" align="center">
          <Text size="2">
            Default allowance:{' '}
            {defaultQuery.data ? `${formatBalance(defaultQuery.data.allowance)} credits` : MISSING}
          </Text>
          <Button size="1" variant="soft" onClick={() => openDialog({ kind: 'default' })}>
            Change default
          </Button>
        </Flex>
        {defaultQuery.error && (
          <Text size="1" color="gray">
            The default allowance could not be loaded: {defaultQuery.error.message}
          </Text>
        )}
      </Flex>

      <Flex gap="3" align="center" justify="between" wrap="wrap">
        <SegmentedControl.Root
          aria-label="Status"
          value={status}
          onValueChange={(value) => setStatus(value as StatusFilter)}
        >
          {STATUS_FILTERS.map((filter) => (
            <SegmentedControl.Item key={filter} value={filter}>
              {STATUS_FILTER_LABELS[filter]}
            </SegmentedControl.Item>
          ))}
        </SegmentedControl.Root>
        <TextField.Root
          aria-label="Workspace name"
          placeholder="Filter by workspace name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        >
          <TextField.Slot>
            <MagnifyingGlassIcon height="16" width="16" />
          </TextField.Slot>
        </TextField.Root>
      </Flex>

      {summariesQuery.isPending && <LoadingIndicator />}
      {summariesQuery.error && <Callout type="error" message={summariesQuery.error.message} />}

      {summariesQuery.data && (
        <Flex direction="column" gap="2">
          {reportsStatus && (
            <Text size="2" color="gray">
              {STATUS_ORDER.map((key) => `${counts[key]} ${STATUS_LABELS[key].toLowerCase()}`).join(
                ' · ',
              )}
            </Text>
          )}
          <AllowancesTable
            rows={visibleRows}
            sortColumn={sortColumn}
            sortDirection={sortDirection}
            onSort={handleSort}
            emptyMessage={emptyMessage}
            onSetOverride={(workspace) => openDialog({ kind: 'override', workspace })}
            onRemoveOverride={(workspace) => openDialog({ kind: 'remove', workspace })}
          />
        </Flex>
      )}

      <AllowanceDialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null)
        }}
        onSave={save}
        {...dialogProps}
      />
    </Flex>
  )
}
