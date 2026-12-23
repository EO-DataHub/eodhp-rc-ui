import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useSelector } from '@xstate/store/react'
import { ReloadIcon } from '@radix-ui/react-icons'
import { Button, Flex, IconButton, SegmentedControl, Text, Tooltip } from '@radix-ui/themes'
import type { Item, WorkflowJob } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { formatJobStart, runTimeText } from '@/library/jobOutputs'
import { footprintItem, jobInputText, workflowOutputName } from '@/library/workflowOutputPin'
import { useJobOutputs } from '@/hooks/useJobOutputs'
import { useHasBeenVisible } from '@/hooks/useHasBeenVisible'
import { getRememberedJobInputs, rememberJobInputs } from '@/library/rememberedJobInputs'
import { jobRows, type JobRow, type VisitJob } from '@/library/runPanelJobs'
import { JobStatus, JobView } from './JobView'
import { JobRowActions } from './JobRowActions'
import { OutputMapControls } from './OutputMapControls'
import styles from './RunPanel.module.scss'

type StatusFilter = 'all' | 'successful' | 'running' | 'failed'

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'successful', label: 'Successful' },
  { value: 'running', label: 'Running' },
  { value: 'failed', label: 'Failed' },
]

/**
 * Whether a row shows under the filter. As in the tab's badge, a dismissed (cancelled) job counts
 * as failed, and any other job that has not succeeded or failed counts as running: one just started
 * that has no status yet, and one the jobs API reports as queued ("accepted").
 */
const matchesStatus = ({ status }: JobRow, filter: StatusFilter) => {
  if (filter === 'all') return true
  if (filter === 'failed') return status === 'failed' || status === 'dismissed'
  if (filter === 'running')
    return status !== 'successful' && status !== 'failed' && status !== 'dismissed'
  return status === filter
}

/**
 * The input item IDs to show for a row: from this visit, from the outputs, or remembered. The
 * outputs' IDs are remembered only once every output has loaded, so a partial list never replaces
 * a full one.
 */
const useRowInputs = (row: JobRow, sourceItemIds: string[], outputsComplete: boolean) => {
  const known = row.itemId ? [row.itemId] : sourceItemIds
  const knownKey = known.join('\n')
  const canRemember = !!row.itemId || outputsComplete
  useEffect(() => {
    if (canRemember) rememberJobInputs(row.id, knownKey ? knownKey.split('\n') : [])
  }, [row.id, knownKey, canRemember])
  const remembered = useMemo(() => getRememberedJobInputs(row.id), [row.id])
  return known.length > 0 ? known : remembered
}

/** A row of the list. `job` is the listed job, missing for a job just started that is not listed yet. */
const JobRowEntry = ({ row, job }: { row: JobRow; job?: WorkflowJob }) => {
  // A row reads its results once it scrolls into view, so the rows on screen are not queued
  // behind the rest of the list
  const { ref, hasBeenVisible } = useHasBeenVisible<HTMLLIElement>()
  const outputs = useJobOutputs(job, { enabled: hasBeenVisible })
  const inputText = jobInputText(
    useRowInputs(row, outputs.sourceItemIds, !outputs.isLoading && !outputs.error),
  )
  const footprint = footprintItem(`job-${row.id}`, outputs.mapItems)
  // Whether the pointer is over the row, and whether the row put the outline on the map
  const isPointerOver = useRef(false)
  const isOutlined = useRef(false)

  const outline = (item: Item | undefined) => {
    if (!item && !isOutlined.current) return
    isOutlined.current = !!item
    dataFinderStore.send({ type: 'hoveredItemChange', item })
  }
  const latestFootprint = useRef(footprint)
  latestFootprint.current = footprint
  // Outline footprints that load while the pointer is already over the row
  const hasFootprint = !!footprint
  useEffect(() => {
    if (hasFootprint && isPointerOver.current) outline(latestFootprint.current)
  }, [hasFootprint])
  // Clear the outline if the row goes, for example when the job is opened
  useEffect(
    () => () => {
      if (isOutlined.current) dataFinderStore.send({ type: 'hoveredItemChange', item: undefined })
    },
    [],
  )

  return (
    <li
      ref={ref}
      className={styles.jobRow}
      onMouseEnter={() => {
        isPointerOver.current = true
        if (footprint) outline(footprint)
      }}
      onMouseLeave={() => {
        isPointerOver.current = false
        outline(undefined)
      }}
    >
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
        {inputText && (
          <Text size="1" className={styles.jobItem}>
            {inputText}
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
        {job?.status === 'successful' && hasBeenVisible && (
          <>
            <OutputMapControls
              items={outputs.mapItems}
              resultsCollection={outputs.details.resultsData}
              apiOrigin={outputs.apiOrigin}
              jobId={row.id}
              nameFor={(item) => workflowOutputName(row.workflowTitle, item, row.itemId)}
              isLoading={outputs.isLoading}
            />
            {outputs.error && (
              <Text size="1" color="red">
                Could not load the outputs. {outputs.error.message}
              </Text>
            )}
            {!outputs.isLoading && !outputs.error && outputs.mapItems.length === 0 && (
              <Text size="1" color="gray">
                No outputs to show on the map
              </Text>
            )}
          </>
        )}
      </Flex>
    </li>
  )
}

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
