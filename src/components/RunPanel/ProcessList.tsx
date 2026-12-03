import React from 'react'
import { Card, Flex, Heading, Spinner, Text } from '@radix-ui/themes'
import { useQuery } from '@tanstack/react-query'
import { fetchItems } from '@/services/processCatalogueService'
import { isDataFinderProcess } from '@/services/notebookVariableResolvers'
import { Callout } from '@/components/Callout/Callout'
import type { Collection, ProcessRecord } from '@/types'
import { processRunsOnOpenDataset } from '@/library/integrationTools'
import { ProcessTypeBadge } from './ProcessTypeBadge'
import styles from './RunPanel.module.scss'

// Fetches only the first page: up to 100 workflows and 100 notebooks
const fetchProcesses = async (type: 'workflow' | 'notebook') => {
  const { data, error } = await fetchItems({ type, page: 1, pageSize: 100 })
  if (error) throw new Error(error)
  return data?.items ?? []
}

const ProcessEntry = ({ process, onChoose }: { process: ProcessRecord; onChoose: () => void }) => (
  <Card asChild variant="surface">
    <button type="button" className={styles.processEntry} onClick={onChoose}>
      <Flex as="span" direction="column" gap="1">
        <Flex as="span" align="center" justify="between" gap="2">
          <Text size="2" weight="bold">
            {process.properties.title}
          </Text>
          <ProcessTypeBadge process={process} />
        </Flex>
        {process.properties.description && (
          <Text size="1" color="gray">
            {process.properties.description}
          </Text>
        )}
      </Flex>
    </button>
  </Card>
)

interface ProcessListProps {
  collection?: Collection
  onChooseProcess: (process: ProcessRecord) => void
  headingRef?: React.Ref<HTMLHeadingElement>
}

/** Lists the workflows and item notebooks for the open dataset, then those for other datasets. */
export const ProcessList: React.FC<ProcessListProps> = ({
  collection,
  onChooseProcess,
  headingRef,
}) => {
  const workflows = useQuery({
    queryKey: ['DataFinderProcesses', 'workflow'],
    queryFn: () => fetchProcesses('workflow'),
  })
  const notebooks = useQuery({
    queryKey: ['DataFinderProcesses', 'notebook'],
    queryFn: () => fetchProcesses('notebook'),
  })

  // With no dataset open, every process is listed together
  const title = collection ? `Processes for ${collection.title ?? collection.id}` : 'All processes'
  const heading = (
    <Heading as="h2" size="4" tabIndex={-1} ref={headingRef}>
      {title}
    </Heading>
  )

  if (workflows.isPending || notebooks.isPending) {
    return (
      <Flex direction="column" gap="3">
        {heading}
        <Flex justify="center" p="4">
          <Spinner />
        </Flex>
      </Flex>
    )
  }

  const processes = [...(workflows.data ?? []), ...(notebooks.data ?? [])].filter(
    isDataFinderProcess,
  )
  const forThisDataset = processes.filter((process) =>
    processRunsOnOpenDataset(process, collection),
  )
  const forOtherDatasets = processes.filter(
    (process) => !processRunsOnOpenDataset(process, collection),
  )
  const error = workflows.error ?? notebooks.error

  const renderProcesses = (list: ProcessRecord[]) =>
    list.map((process) => (
      <ProcessEntry key={process.id} process={process} onChoose={() => onChooseProcess(process)} />
    ))

  return (
    <Flex direction="column" gap="3">
      {heading}
      {error && <Callout type="error" message={error.message} />}
      {!error && processes.length === 0 && (
        <Callout type="info" message="No workflows or notebooks found." />
      )}
      {renderProcesses(forThisDataset)}
      {forOtherDatasets.length > 0 && (
        <>
          <Heading as="h3" size="3" mt="3">
            Processes for other datasets
          </Heading>
          {renderProcesses(forOtherDatasets)}
        </>
      )}
    </Flex>
  )
}
