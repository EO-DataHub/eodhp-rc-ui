import React from 'react'
import { Badge, Button, Flex, Table, Text, VisuallyHidden } from '@radix-ui/themes'
import { CaretDownIcon, CaretSortIcon, CaretUpIcon } from '@radix-ui/react-icons'
import { CreditStatus, WorkspaceSummary } from '@/services/accountingService'
import {
  AllowanceSortColumn,
  formatAllowance,
  formatBalance,
  formatSince,
  formatStatus,
  isKnownStatus,
  MISSING,
  SortDirection,
} from './allowanceRows'
import styles from './AllowancesPage.module.scss'

interface Column {
  key: AllowanceSortColumn
  label: string
  align?: 'right'
}

const COLUMNS: Column[] = [
  { key: 'workspace', label: 'Workspace' },
  { key: 'account', label: 'Account' },
  { key: 'balance', label: 'Balance', align: 'right' },
  { key: 'allowance', label: 'Allowance', align: 'right' },
  { key: 'status', label: 'Status' },
  { key: 'since', label: 'Status since' },
]

const STATUS_COLORS: Record<CreditStatus, 'green' | 'orange' | 'red'> = {
  in_credit: 'green',
  in_allowance: 'orange',
  overdrawn: 'red',
}

interface AllowancesTableProps {
  rows: WorkspaceSummary[]
  sortColumn: AllowanceSortColumn
  sortDirection: SortDirection
  onSort: (column: AllowanceSortColumn) => void
  /** Shown in place of rows when there are none. */
  emptyMessage: string
  onSetOverride: (workspace: string) => void
  onRemoveOverride: (workspace: string) => void
}

export const AllowancesTable: React.FC<AllowancesTableProps> = ({
  rows,
  sortColumn,
  sortDirection,
  onSort,
  emptyMessage,
  onSetOverride,
  onRemoveOverride,
}) => {
  const sortIcon = (column: AllowanceSortColumn) => {
    if (column !== sortColumn) return <CaretSortIcon aria-hidden />
    return sortDirection === 'ascending' ? (
      <CaretUpIcon aria-hidden />
    ) : (
      <CaretDownIcon aria-hidden />
    )
  }

  return (
    <Table.Root>
      <Table.Header>
        <Table.Row>
          {COLUMNS.map((column) => (
            <Table.ColumnHeaderCell
              key={column.key}
              align={column.align}
              aria-sort={column.key === sortColumn ? sortDirection : undefined}
            >
              <button
                type="button"
                className={styles.sortButton}
                onClick={() => onSort(column.key)}
              >
                {column.label} {sortIcon(column.key)}
              </button>
            </Table.ColumnHeaderCell>
          ))}
          <Table.ColumnHeaderCell>
            <VisuallyHidden>Actions</VisuallyHidden>
          </Table.ColumnHeaderCell>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {rows.length === 0 && (
          <Table.Row>
            <Table.Cell colSpan={COLUMNS.length + 1}>
              <Text color="gray">{emptyMessage}</Text>
            </Table.Cell>
          </Table.Row>
        )}
        {rows.map((row) => (
          <Table.Row key={row.workspace}>
            <Table.RowHeaderCell>{row.workspace}</Table.RowHeaderCell>
            <Table.Cell>{row.account ?? MISSING}</Table.Cell>
            <Table.Cell align="right" className={styles.number}>
              {formatBalance(row.balance)}
            </Table.Cell>
            <Table.Cell align="right" className={styles.number}>
              {formatAllowance(row)}
            </Table.Cell>
            <Table.Cell>
              {isKnownStatus(row.status) ? (
                <Badge color={STATUS_COLORS[row.status]} variant="soft">
                  {formatStatus(row)}
                </Badge>
              ) : (
                formatStatus(row)
              )}
            </Table.Cell>
            <Table.Cell>{formatSince(row)}</Table.Cell>
            <Table.Cell>
              <Flex gap="2" justify="end" wrap="nowrap">
                <Button
                  size="1"
                  variant="soft"
                  aria-label={`Set override for ${row.workspace}`}
                  onClick={() => onSetOverride(row.workspace)}
                >
                  Set override
                </Button>
                {row.allowance_source === 'override' && (
                  <Button
                    size="1"
                    variant="soft"
                    color="gray"
                    aria-label={`Remove override for ${row.workspace}`}
                    onClick={() => onRemoveOverride(row.workspace)}
                  >
                    Remove override
                  </Button>
                )}
              </Flex>
            </Table.Cell>
          </Table.Row>
        ))}
      </Table.Body>
    </Table.Root>
  )
}
