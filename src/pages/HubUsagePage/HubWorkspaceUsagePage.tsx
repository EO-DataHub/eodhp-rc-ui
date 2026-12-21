import React, { useCallback, useContext, useMemo, useState } from 'react'
import { Button, DataList, Flex, SegmentedControl, Table, Text } from '@radix-ui/themes'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import {
  fetchAllAggregatedWorkspaceUsageData,
  fetchSkus,
  fetchWorkspaceSummaries,
} from '@/services/accountingService'
import { Callout } from '@/components/Callout/Callout'
import { GrantCreditsDialog } from '@/components/GrantCreditsDialog/GrantCreditsDialog'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { PageHeading } from '@/components/PageHeading/PageHeading'
import { HUB_QUERY_CACHE } from './hubQueryOptions'
import { ChangeText } from './ChangeText'
import { PeriodControls } from './PeriodControls'
import {
  buildSkuUsage,
  formatChange,
  formatCredits,
  formatQuantity,
  formatQuantityChange,
  parseCredits,
  quantityScale,
} from './hubRanking'
import { useHubUsageSearchParams } from './useHubUsageSearchParams'
import styles from './HubUsagePage.module.scss'

type ValueMode = 'credits' | 'raw'

// The ranking's own state, carried back by the back link.
const RANKING_PARAMS = ['type', 'start', 'name']

export const HubWorkspaceUsagePage: React.FC = () => {
  const { token, userInfo } = useContext(AuthenticationContext)
  const user = userInfo?.sub
  // Queries are keyed on the user, so reading before the user is known would read twice.
  const ready = Boolean(token) && Boolean(user)
  const { workspace = '' } = useParams<{ workspace: string }>()
  const state = useHubUsageSearchParams()
  const { periodType, period, previousPeriod, inProgress } = state
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<ValueMode>('credits')
  const [grantOpen, setGrantOpen] = useState(false)

  const summariesQuery = useQuery({
    queryKey: ['hubWorkspaceSummaries', user],
    queryFn: () => fetchWorkspaceSummaries(token!),
    enabled: ready,
    ...HUB_QUERY_CACHE,
  })

  const skusQuery = useQuery({
    queryKey: ['skus', user],
    queryFn: () => fetchSkus(token!),
    enabled: ready,
    ...HUB_QUERY_CACHE,
    retry: 1,
  })

  const skuInfo = useCallback(
    (code: string) => skusQuery.data?.find((item) => item.sku === code),
    [skusQuery.data],
  )

  const rangeStart = previousPeriod.start.toISOString()
  const rangeEnd = period.end.toISOString()
  const usageQuery = useQuery({
    queryKey: ['hubWorkspaceUsage', user, workspace, periodType, rangeStart, rangeEnd],
    queryFn: () =>
      fetchAllAggregatedWorkspaceUsageData(workspace, token!, {
        start: rangeStart,
        end: rangeEnd,
        timeAggregation: periodType,
        groupBy: ['sku'],
      }),
    enabled: ready && Boolean(workspace) && !skusQuery.isPending,
    ...HUB_QUERY_CACHE,
  })

  const rows = useMemo(
    () => buildSkuUsage(usageQuery.data ?? [], period.start),
    [usageQuery.data, period],
  )

  const summary = summariesQuery.data?.find((ws) => ws.workspace === workspace)
  const balance = summary ? parseCredits(summary.balance) : undefined

  const backSearch = useMemo(() => {
    const next = new URLSearchParams()
    RANKING_PARAMS.forEach((key) => {
      const value = searchParams.get(key)
      if (value) next.set(key, value)
    })
    const text = next.toString()
    return text ? `?${text}` : ''
  }, [searchParams])

  // The balance, account and category fill in when they arrive; only usage holds the table back.
  const error = usageQuery.error
  const isLoading = usageQuery.isPending
  const raw = mode === 'raw'

  return (
    <Flex direction="column" gap="4" p="4">
      <Link to={{ pathname: '/accounting/hub', search: backSearch }}>← Back to all workspaces</Link>
      <Flex align="center" justify="between" gap="3" wrap="wrap">
        <PageHeading title={workspace} badge="none" />
        <Button onClick={() => setGrantOpen(true)}>Grant credits</Button>
      </Flex>
      <GrantCreditsDialog open={grantOpen} onOpenChange={setGrantOpen} workspace={workspace} />

      {summary && (
        <DataList.Root>
          <DataList.Item>
            <DataList.Label>Balance now</DataList.Label>
            <DataList.Value>{balance === undefined ? '' : formatCredits(balance)}</DataList.Value>
          </DataList.Item>
          <DataList.Item>
            <DataList.Label>Account</DataList.Label>
            <DataList.Value>{summary.account ?? 'No account'}</DataList.Value>
          </DataList.Item>
          <DataList.Item>
            <DataList.Label>Category</DataList.Label>
            <DataList.Value>{summary.category}</DataList.Value>
          </DataList.Item>
        </DataList.Root>
      )}

      <PeriodControls
        periodType={periodType}
        period={period}
        inProgress={inProgress}
        onPeriodTypeChange={state.setPeriodType}
        onStep={state.stepPeriod}
        onSelectPeriod={state.selectPeriod}
      />

      <SegmentedControl.Root value={mode} onValueChange={(value) => setMode(value as ValueMode)}>
        <SegmentedControl.Item value="credits">Credits</SegmentedControl.Item>
        <SegmentedControl.Item value="raw">Raw usage</SegmentedControl.Item>
      </SegmentedControl.Root>

      {isLoading && <LoadingIndicator />}
      {error && <Callout type="error" message={error.message} />}
      {skusQuery.error && !error && (
        <Callout type="warning" message={`SKU names are unavailable: ${skusQuery.error.message}`} />
      )}
      {summariesQuery.error && !error && (
        <Callout
          type="warning"
          message={`Balance and account could not be loaded: ${summariesQuery.error.message}`}
        />
      )}

      {!isLoading && !error && (
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeaderCell>SKU</Table.ColumnHeaderCell>
              <Table.ColumnHeaderCell align="right">
                {raw ? 'Usage' : 'Credits'}
              </Table.ColumnHeaderCell>
              {!inProgress && <Table.ColumnHeaderCell align="right">Change</Table.ColumnHeaderCell>}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.length === 0 && (
              <Table.Row>
                <Table.Cell colSpan={inProgress ? 2 : 3}>
                  <Text color="gray">No usage in this period</Text>
                </Table.Cell>
              </Table.Row>
            )}
            {rows.map((row) => {
              const info = skuInfo(row.sku)
              const scale = quantityScale(row.quantity, info?.unit ?? '')
              const withUnit = (value: string) => (scale.unit ? `${value} ${scale.unit}` : value)
              return (
                <Table.Row key={row.sku}>
                  <Table.Cell>{info?.name ?? row.sku}</Table.Cell>
                  <Table.Cell align="right" className={styles.number}>
                    {raw
                      ? withUnit(formatQuantity(row.quantity / scale.divisor))
                      : formatCredits(row.credits)}
                  </Table.Cell>
                  {!inProgress && (
                    <Table.Cell align="right" className={styles.number}>
                      <ChangeText
                        text={
                          raw
                            ? row.quantityChange === undefined
                              ? formatQuantityChange(undefined)
                              : withUnit(formatQuantityChange(row.quantityChange / scale.divisor))
                            : formatChange(row.creditChange)
                        }
                      />
                    </Table.Cell>
                  )}
                </Table.Row>
              )
            })}
          </Table.Body>
        </Table.Root>
      )}
    </Flex>
  )
}
