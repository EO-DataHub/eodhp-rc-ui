import React, { useState } from 'react'
import { useSelector } from '@xstate/store/react'
import { ReloadIcon } from '@radix-ui/react-icons'
import { Button, Flex, IconButton, SegmentedControl, Text, Tooltip } from '@radix-ui/themes'
import type { WorkflowJob } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { formatJobStart, runTimeText } from '@/library/jobOutputs'
import { jobRows, type JobRow, type VisitJob } from '@/library/runPanelJobs'
import { JobMapButtons, JobStatus, JobView } from './JobView'
import { JobRowActions } from './JobRowActions'
import styles from './RunPanel.module.scss'

type StatusFilter = 'all' | 'successful' | 'running' | 'failed'

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'successful', label: 'Successful' },
  { value: 'running', label: 'Running' },
  { value: 'failed', label: 'Failed' },
]

/**
 * Whether a row shows under the filter. As in the tab's badge, any job that has not succeeded or
 * failed counts as running: one just started that has no status yet, and one the jobs API reports
 * as queued ("accepted"), paused or dismissed.
 */
const matchesStatus = ({ status }: JobRow, filter: StatusFilter) => {
  if (filter === 'all') return true
  if (filter === 'running') return status !== 'successful' && status !== 'failed'
  return status === filter
}

/** A row of the list. `job` is the listed job, missing for a job just started that is not listed yet. */
const JobRowEntry = ({ row, job }: { row: JobRow; job?: WorkflowJob }) => (
  <li className={styles.jobRow}>
    <Flex direction="column" gap="1">
      <Flex justify="between" align="center" gap="2">
        <Button
          variant="ghost"
          size="2"
          className={styles.jobOpen}
          onClick={() => dataFinderStore.send({ type: 'openJob', jobId: row.id })}
        >
          {row.workflowTitle}
        </Button>
        <JobStatus status={row.status} />
      </Flex>
      {row.itemId && (
        <Text size="1" className={styles.jobItem}>
          {row.itemId}
        </Text>
      )}
      <Flex justify="between" align="center" gap="2">
        <Text size="1" color="gray">
          Started {formatJobStart(job?.started ?? row.created)}
          {job && ` · ${runTimeText(job.started ?? row.created, job.finished)}`}
        </Text>
        {job && (
          <JobRowActions
            job={job}
            title={row.itemId ? `${row.workflowTitle} on ${row.itemId}` : row.workflowTitle}
          />
        )}
      </Flex>
      {job?.status === 'successful' && <JobMapButtons job={job} />}
    </Flex>
  </li>
)

interface WorkflowOutputsTabProps {
  /** The jobs of the shared results list and the user's own list. */
  jobs: WorkflowJob[]
  isLoading: boolean
  /** Why the jobs did not load, if they did not. */
  error?: unknown
  onRetry: () => void
  /** Reads both jobs lists again. */
  onRefresh: () => void
  /** A list is being read, so Refresh waits for it. */
  isRefreshing: boolean
  visitJobs: readonly VisitJob[]
}

/**
 * The run panel's list of the user's and the shared results jobs, with the jobs started in this
 * visit first. An opened job is shown in place of the list.
 */
export const WorkflowOutputsTab: React.FC<WorkflowOutputsTabProps> = ({
  jobs,
  isLoading,
  error,
  onRetry,
  onRefresh,
  isRefreshing,
  visitJobs,
}) => {
  const openJobId = useSelector(dataFinderStore, (state) => state.context.openJobId)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const rows = jobRows(jobs, visitJobs)
  const openRow = openJobId ? rows.find((row) => row.id === openJobId) : undefined
  const shownRows = rows.filter((row) => matchesStatus(row, statusFilter))
  const jobsById = new Map(jobs.map((job) => [job.id, job]))

  if (openRow) {
    return (
      <JobView
        row={openRow}
        job={jobs.find((job) => job.id === openRow.id)}
        onBack={() => dataFinderStore.send({ type: 'closeJob' })}
      />
    )
  }

  const list = () => {
    if (error) {
      return (
        <Flex direction="column" gap="2" align="start">
          <Text size="2" color="red">
            Could not load your workflow outputs. {error instanceof Error ? error.message : ''}
          </Text>
          <Button variant="soft" size="2" onClick={onRetry}>
            Try again
          </Button>
        </Flex>
      )
    }
    if (isLoading) return <LoadingIndicator size="2" />
    if (rows.length === 0) {
      return (
        <Text size="2" color="gray">
          No workflow outputs yet. Jobs you start appear here.
        </Text>
      )
    }
    if (shownRows.length === 0) {
      return (
        <Text size="2" color="gray">
          No {statusFilter} jobs.
        </Text>
      )
    }
    return (
      <ul className={styles.jobList}>
        {shownRows.map((row) => (
          <JobRowEntry key={row.id} row={row} job={jobsById.get(row.id)} />
        ))}
      </ul>
    )
  }

  return (
    <Flex direction="column" gap="4">
      {!error && !isLoading && (
        <Flex justify="between" align="center" gap="3">
          {rows.length > 0 ? (
            <SegmentedControl.Root
              size="1"
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as StatusFilter)}
              aria-label="Show jobs by status"
              style={{ flex: '1 1 auto', minWidth: 0 }}
            >
              {STATUS_FILTERS.map(({ value, label }) => (
                <SegmentedControl.Item key={value} value={value}>
                  {label}
                </SegmentedControl.Item>
              ))}
            </SegmentedControl.Root>
          ) : (
            <span />
          )}
          <Tooltip content="Refresh">
            <IconButton
              variant="soft"
              color="gray"
              size="1"
              aria-label="Refresh"
              onClick={onRefresh}
              loading={isRefreshing}
            >
              <ReloadIcon />
            </IconButton>
          </Tooltip>
        </Flex>
      )}
      {list()}
    </Flex>
  )
}
