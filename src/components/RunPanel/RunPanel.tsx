import React, { useContext, useEffect, useRef, useState } from 'react'
import { Box, Button, Flex, Heading, IconButton, Tabs, Text } from '@radix-ui/themes'
import { ArrowLeftIcon, Cross1Icon, MixerHorizontalIcon } from '@radix-ui/react-icons'
import { useSelector } from '@xstate/store/react'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import type { ProcessRecord } from '@/types'
import { ProcessList } from './ProcessList'
import { useRunPanelJobs } from '@/hooks/useRunPanelJobs'
import { WorkflowRunForm } from './WorkflowRunForm'
import { WorkflowOutputsTab } from './WorkflowOutputsTab'
import { NotebookLaunchForm } from './NotebookLaunchForm'
import { ProcessTypeBadge } from './ProcessTypeBadge'
import { runPanelBadgeText } from './runPanelText'
import { processAppliesTo, processRunsOnOpenDataset } from '@/library/integrationTools'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import styles from './RunPanel.module.scss'

const ChosenProcess = ({
  process,
  headingRef,
  showDescription,
}: {
  process: ProcessRecord
  headingRef: React.Ref<HTMLHeadingElement>
  /** A workflow's description is on the first step of its run form instead */
  showDescription: boolean
}) => (
  <Flex direction="column" gap="2">
    <Box>
      <Button
        size="1"
        variant="soft"
        color="gray"
        onClick={() => dataFinderStore.send({ type: 'clearProcess' })}
      >
        <ArrowLeftIcon aria-hidden="true" />
        Back to processes list
      </Button>
    </Box>
    <Flex direction="column" gap="1">
      <Heading as="h2" size="4" tabIndex={-1} ref={headingRef}>
        {process.properties.title}
      </Heading>
      <Box>
        <ProcessTypeBadge process={process} />
      </Box>
    </Flex>
    {showDescription && process.properties.description && (
      <Text size="2" color="gray">
        {process.properties.description}
      </Text>
    )}
  </Flex>
)

type PanelTab = 'processes' | 'outputs'

/** The Data Finder's panel for choosing and running a process, docked on the right of the map. */
export const RunPanel: React.FC = () => {
  const isOpen = useSelector(dataFinderStore, (state) => state.context.isRunPanelOpen)
  const isOnTop = useSelector(dataFinderStore, (state) => state.context.topPanel === 'run')
  const chosenProcess = useSelector(dataFinderStore, (state) => state.context.chosenProcess)
  const collection = useSelector(dataFinderStore, (state) => state.context.collection)
  const runSource = useSelector(dataFinderStore, (state) => state.context.runSource)
  const runItem = useSelector(dataFinderStore, (state) => state.context.runItem)
  const pinnedItems = useSelector(dataFinderStore, (state) => state.context.pinnedItems)
  // The pinned items a run would use: those from datasets the chosen process runs on
  const pinnedCount = chosenProcess
    ? pinnedItems.filter((pinned) => processAppliesTo(chosenProcess, pinned.collection)).length
    : pinnedItems.length
  const [tab, setTab] = useState<PanelTab>('processes')

  const { sharedQuery, userQuery, allJobs, sharedJobs, visitJobs } = useRunPanelJobs(
    isOpen && tab === 'outputs',
  )
  const retryJobs = () => {
    void userQuery.refetch()
    if (sharedQuery.isError) void sharedQuery.refetch()
  }
  const refreshJobs = () => {
    void userQuery.refetch()
    void sharedQuery.refetch()
  }

  // Outputs shown from another workspace's jobs lose their rows, and so their controls, when the
  // user changes workspace, so they go too
  const { currentWorkspace } = useContext(AuthenticationContext)
  const shownWorkspaceRef = useRef(currentWorkspace)
  useEffect(() => {
    if (shownWorkspaceRef.current === currentWorkspace) return
    shownWorkspaceRef.current = currentWorkspace
    dataFinderStore.send({ type: 'clearShownOutputs' })
  }, [currentWorkspace])

  // The selected process, what it runs on and the jobs of this visit are forgotten on leaving the Data Finder
  useEffect(() => () => dataFinderStore.send({ type: 'resetRunPanel' }), [])

  const headingRef = useRef<HTMLHeadingElement>(null)
  const openButtonRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(isOpen)
  const shownProcessRef = useRef(chosenProcess?.id)

  // Move focus into the panel when it opens, and back to its button when it is hidden
  useEffect(() => {
    if (isOpen === wasOpenRef.current) return
    wasOpenRef.current = isOpen
    if (isOpen) {
      headingRef.current?.focus()
    } else {
      openButtonRef.current?.focus()
    }
  }, [isOpen])

  // Choosing or clearing a process replaces the focused button, so focus the new heading
  useEffect(() => {
    if (shownProcessRef.current === chosenProcess?.id) return
    shownProcessRef.current = chosenProcess?.id
    if (isOpen) headingRef.current?.focus()
  }, [chosenProcess, isOpen])

  // A hidden panel keeps a workflow's form, so the run is as the user left it when it opens again
  const [hasOpened, setHasOpened] = useState(isOpen)
  if (isOpen && !hasOpened) setHasOpened(true)

  const chooseProcess = (process: ProcessRecord) => {
    dataFinderStore.send({ type: 'chooseProcess', process })
    // A process for other datasets opens the dataset list, filtered to the datasets it runs on
    if (!processRunsOnOpenDataset(process, collection)) {
      dataFinderStore.send({ type: 'openDatasetList' })
    }
  }

  const isWorkflow = chosenProcess?.properties.type === 'workflow'
  const open = () => dataFinderStore.send({ type: 'openRunPanel' })

  const badgeText = runPanelBadgeText({
    process: chosenProcess,
    source: runSource,
    item: runItem,
    pinnedCount,
    visitJobs,
    jobs: sharedJobs,
  })

  return (
    <>
      {!isOpen && (
        <Box className={styles.openButton}>
          <Button ref={openButtonRef} variant="solid" onClick={open}>
            {badgeText ?? (
              <>
                <MixerHorizontalIcon aria-hidden />
                Processes
              </>
            )}
          </Button>
        </Box>
      )}
      {(isOpen || (hasOpened && isWorkflow)) && (
        <aside
          aria-label="Processes"
          className={styles.panel}
          hidden={!isOpen}
          data-on-top={isOnTop}
          onPointerDownCapture={() =>
            dataFinderStore.send({ type: 'bringPanelToTop', panel: 'run' })
          }
        >
          <Tabs.Root
            value={tab}
            onValueChange={(value) => setTab(value as PanelTab)}
            className={styles.tabs}
          >
            <Flex align="center" justify="between" pr="3" className={styles.header}>
              <Tabs.List>
                {/* Radix Themes repeats a trigger's text inside it, so name each tab once */}
                <Tabs.Trigger value="processes" aria-label="Processes">
                  Processes
                </Tabs.Trigger>
                <Tabs.Trigger value="outputs" aria-label="Workflow outputs">
                  Workflow outputs
                </Tabs.Trigger>
              </Tabs.List>
              <IconButton
                size="1"
                variant="ghost"
                color="gray"
                aria-label="Hide processes panel"
                onClick={() => dataFinderStore.send({ type: 'hideRunPanel' })}
              >
                <Cross1Icon />
              </IconButton>
            </Flex>
            {/* Kept mounted while Workflow outputs shows, so the run form keeps its step and inputs */}
            <Tabs.Content
              value="processes"
              forceMount
              hidden={tab !== 'processes'}
              className={styles.content}
            >
              {chosenProcess ? (
                <Flex direction="column" gap="5">
                  <ChosenProcess
                    process={chosenProcess}
                    headingRef={headingRef}
                    showDescription={!isWorkflow}
                  />
                  {isWorkflow && (
                    <WorkflowRunForm
                      key={chosenProcess.id}
                      process={chosenProcess}
                      onViewOutputs={(jobId) => {
                        dataFinderStore.send(
                          jobId ? { type: 'openJob', jobId } : { type: 'closeJob' },
                        )
                        setTab('outputs')
                      }}
                    />
                  )}
                  {chosenProcess.properties.type === 'notebook' && (
                    <NotebookLaunchForm process={chosenProcess} />
                  )}
                </Flex>
              ) : (
                <ProcessList
                  collection={collection}
                  onChooseProcess={chooseProcess}
                  headingRef={headingRef}
                />
              )}
            </Tabs.Content>
            <Tabs.Content value="outputs" className={styles.content}>
              <WorkflowOutputsTab
                jobs={allJobs}
                isLoading={userQuery.isLoading || sharedQuery.isLoading}
                error={userQuery.error ?? sharedQuery.error ?? undefined}
                onRetry={retryJobs}
                onRefresh={refreshJobs}
                isRefreshing={userQuery.isFetching || sharedQuery.isFetching}
                visitJobs={visitJobs}
              />
            </Tabs.Content>
          </Tabs.Root>
        </aside>
      )}
    </>
  )
}
