import React, { useEffect, useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useSelector } from '@xstate/store/react'
import { ReloadIcon } from '@radix-ui/react-icons'
import { Button, Flex, Text } from '@radix-ui/themes'
import type { Item, WorkflowJob } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { footprintItem, jobInputText, workflowOutputName } from '@/library/workflowOutputPin'
import { useJobOutputs } from '@/hooks/useJobOutputs'
import { useHasBeenVisible } from '@/hooks/useHasBeenVisible'
import { getRememberedJobInputs, rememberJobInputs } from '@/library/rememberedJobInputs'
import { jobRows, type JobRow, type VisitJob } from '@/library/runPanelJobs'
import { JobStatus, JobView } from './JobView'
import { OutputMapControls } from './OutputMapControls'
import styles from './RunPanel.module.scss'

/** "01/12/2026, 14:02", in the user's time zone. */
const formatStarted = (created: string) =>
  new Date(created).toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/** The input item IDs to show for a row: from this visit, from the outputs, or remembered. */
const useRowInputs = (row: JobRow, sourceItemIds: string[]) => {
  const known = row.itemId ? [row.itemId] : sourceItemIds
  const knownKey = known.join('\n')
  useEffect(() => {
    rememberJobInputs(row.id, knownKey ? knownKey.split('\n') : [])
  }, [row.id, knownKey])
  const remembered = useMemo(() => getRememberedJobInputs(row.id), [row.id])
  return known.length > 0 ? known : remembered
}

const JobRowEntry = ({ row, job }: { row: JobRow; job?: WorkflowJob }) => {
  // A row reads its results once it scrolls into view, so the rows on screen are not queued
  // behind the rest of the list
  const { ref, hasBeenVisible } = useHasBeenVisible<HTMLLIElement>()
  const outputs = useJobOutputs(job, { enabled: hasBeenVisible })
  const inputText = jobInputText(useRowInputs(row, outputs.sourceItemIds))
  const footprint = footprintItem(`job-${row.id}`, outputs.mapItems)
  const isHovered = useRef(false)

  const hover = (item: Item | undefined) => {
    isHovered.current = !!item
    dataFinderStore.send({ type: 'hoveredItemChange', item })
  }
  // Clear the outline if the row goes, for example when the job is opened
  useEffect(
    () => () => {
      if (isHovered.current) dataFinderStore.send({ type: 'hoveredItemChange', item: undefined })
    },
    [],
  )

  return (
    <li
      ref={ref}
      className={styles.jobRow}
      onMouseEnter={footprint ? () => hover(footprint) : undefined}
      onMouseLeave={footprint ? () => hover(undefined) : undefined}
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
        <Text size="1" color="gray">
          Started {formatStarted(row.created)}
        </Text>
        {job?.status === 'successful' && hasBeenVisible && (
          <>
            <OutputMapControls
              items={outputs.mapItems}
              resultsCollection={outputs.details.resultsData}
              apiOrigin={outputs.apiOrigin}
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
  /** The chosen workflow, to filter the Workflow outputs page to. */
  workflowId?: string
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
  workflowId,
}) => {
  const openJobId = useSelector(dataFinderStore, (state) => state.context.openJobId)
  const pageLink = workflowId
    ? `/my-data/workflow-outputs?workflow=${encodeURIComponent(workflowId)}`
    : '/my-data/workflow-outputs'

  const rows = jobRows(jobs, visitJobs)
  const openRow = openJobId ? rows.find((row) => row.id === openJobId) : undefined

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
    return (
      <ul className={styles.jobList}>
        {rows.map((row) => (
          <JobRowEntry key={row.id} row={row} job={jobs.find((job) => job.id === row.id)} />
        ))}
      </ul>
    )
  }

  return (
    <Flex direction="column" gap="4">
      {!error && !isLoading && (
        <Flex justify="end">
          <Button variant="ghost" size="1" onClick={onRefresh} loading={isRefreshing}>
            <ReloadIcon />
            Refresh
          </Button>
        </Flex>
      )}
      {list()}
      <Button variant="soft" color="gray" asChild>
        <Link to={pageLink}>Open Workflow outputs</Link>
      </Button>
    </Flex>
  )
}
