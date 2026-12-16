import React, { useState } from 'react'
import { Card, Flex, Heading, Spinner, Text } from '@radix-ui/themes'
import { useQuery } from '@tanstack/react-query'
import { fetchItems } from '@/services/processCatalogueService'
import { isDataFinderProcess } from '@/services/notebookVariableResolvers'
import { Callout } from '@/components/Callout/Callout'
import type { Collection, ProcessRecord } from '@/types'
import { processRunsOnOpenDataset } from '@/library/integrationTools'
import { processThemeOf, themesOf } from '@/library/processThemes'
import { ProcessThemeFilter } from '@/components/ProcessTheme/ProcessThemeFilter'
import { ProcessThemeBadge } from '@/components/ProcessTheme/ProcessThemeBadge'
import { ProcessTypeBadge } from './ProcessTypeBadge'
import styles from './RunPanel.module.scss'

// Fetches only the first page: up to 100 workflows and 100 notebooks
const fetchProcesses = async (type: 'workflow' | 'notebook') => {
  const { data, error } = await fetchItems({ type, page: 1, pageSize: 100 })
  if (error) throw new Error(error)
  return data?.items ?? []
}

const ProcessEntry = ({ process, onChoose }: { process: ProcessRecord; onChoose: () => void }) => {
  // The full description is on the run form. Records without a summary show it here instead
  const blurb = process.properties.summary || process.properties.description
  return (
    <Card asChild variant="surface">
      <button type="button" className={styles.processEntry} onClick={onChoose}>
        <Flex as="span" direction="column" gap="1">
          <Flex as="span" align="center" justify="between" gap="2">
            <Text size="2" weight="bold">
              {process.properties.title}
            </Text>
            <Flex as="span" gap="1" flexShrink="0">
              <ProcessThemeBadge process={process} />
              <ProcessTypeBadge process={process} />
            </Flex>
          </Flex>
          {blurb && (
            <Text size="1" color="gray">
              {blurb}
            </Text>
          )}
        </Flex>
      </button>
    </Card>
  )
}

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
  const [themeFilter, setThemeFilter] = useState<string | null>(null)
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

  const allProcesses = [...(workflows.data ?? []), ...(notebooks.data ?? [])].filter(
    isDataFinderProcess,
  )
  const themes = themesOf(allProcesses)
  // A theme no process has any more shows every process
  const activeTheme = themes.find(({ tag }) => tag === themeFilter)
  // Match the theme each process's badge shows, so the list and the badges agree
  const processes = activeTheme
    ? allProcesses.filter((process) => processThemeOf(process)?.tag === activeTheme.tag)
    : allProcesses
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
      {themes.length > 0 && (
        <ProcessThemeFilter
          themes={themes}
          value={activeTheme?.tag ?? null}
          onChange={setThemeFilter}
        />
      )}
      {!error && processes.length === 0 && (
        <Callout type="info" message="No workflows or notebooks found." />
      )}
      {collection && processes.length > 0 && forThisDataset.length === 0 && (
        <Callout
          type="info"
          message={
            activeTheme
              ? `No ${activeTheme.label.toLowerCase()} processes for this dataset.`
              : 'No processes for this dataset.'
          }
        />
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
