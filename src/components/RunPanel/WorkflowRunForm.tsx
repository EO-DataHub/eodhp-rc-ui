import React, { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSelector } from '@xstate/store/react'
import { Button, Flex, Heading, Text } from '@radix-ui/themes'
import type { ProcessRecord } from '@/types'
import dataFinderStore from '@/pages/DataFinderPage/useFinderStore'
import { useWorkflowRun } from '@/hooks/useWorkflowRun'
import { RUN_PANEL_SHARED_JOBS_KEY } from '@/hooks/useRunPanelJobs'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'
import { RunSourceChoices } from '@/components/WorkflowRun/RunSourceChoices'
import { RunInputs } from '@/components/WorkflowRun/RunInputs'
import { RunReview } from '@/components/WorkflowRun/RunReview'
import { RunStarted } from '@/components/WorkflowRun/RunStarted'

type StepId = 'about' | 'source' | 'inputs' | 'review'

const STEP_TITLES: Record<StepId, string> = {
  about: 'About',
  source: 'Run on',
  inputs: 'Inputs',
  review: 'Review',
}

/**
 * Sets up and starts a workflow in the run panel, one step at a time: about the workflow, what it
 * runs on, its inputs (skipped when it has none to set) and a review. What it runs on is kept in
 * the store, so it stays while the panel is hidden and item cards can set it.
 */
export const WorkflowRunForm: React.FC<{
  process: ProcessRecord
  /** Shows the Workflow outputs tab, on the job's view when the run started one job. */
  onViewOutputs: (jobId?: string) => void
}> = ({ process, onViewOutputs }) => {
  const queryClient = useQueryClient()
  const runSource = useSelector(dataFinderStore, (state) => state.context.runSource)
  const runItem = useSelector(dataFinderStore, (state) => state.context.runItem)
  const runSetId = useSelector(dataFinderStore, (state) => state.context.runSetId)

  const run = useWorkflowRun({
    workflow: process,
    item: runItem,
    source: runSource ?? 'item',
    onSourceChange: (source) => dataFinderStore.send({ type: 'setRunSource', source }),
    setId: runSetId,
    onSetIdChange: (setId) => dataFinderStore.send({ type: 'setRunSetId', setId }),
    // Jobs started here, including retries, are followed on the badge and the Workflow outputs tab
    onJobsStarted: (started, workspace) => {
      const startedAt = new Date().toISOString()
      const jobs = started.flatMap(({ item, jobId }) =>
        jobId
          ? [
              {
                jobId,
                itemId: item.id,
                workflowId: process.id,
                workflowTitle: run.workflowTitle,
                workspace,
                startedAt,
              },
            ]
          : [],
      )
      if (!jobs.length) return
      dataFinderStore.send({ type: 'addVisitJobs', jobs })
      void queryClient.refetchQueries(
        { queryKey: [RUN_PANEL_SHARED_JOBS_KEY] },
        { cancelRefetch: false },
      )
    },
  })

  // Opened with an item, such as from an item card, the form starts on Run on to show it
  const [stepId, setStepId] = useState<StepId>(runItem ? 'source' : 'about')
  const stepHeadingRef = useRef<HTMLHeadingElement>(null)
  // Focus moves to the new step's heading, but not when the form first shows
  const movedStep = useRef(false)
  useEffect(() => {
    if (movedStep.current) stepHeadingRef.current?.focus()
  }, [stepId])
  const goToStep = (step: StepId) => {
    movedStep.current = true
    setStepId(step)
  }

  // A new item or source from outside the form, such as an item card, shows the Run on step for it
  const [showStarted, setShowStarted] = useState(false)
  const [startedFor, setStartedFor] = useState({ runSource, runItem })
  if (startedFor.runSource !== runSource || startedFor.runItem !== runItem) {
    setStartedFor({ runSource, runItem })
    setShowStarted(false)
    setStepId('source')
  }

  // The Workflow outputs tab shows only the chosen workspace's jobs, so a run started in another
  // workspace is left, as Run again does
  const [shownWorkspace, setShownWorkspace] = useState(run.workspace)
  if (shownWorkspace !== run.workspace) {
    setShownWorkspace(run.workspace)
    if (showStarted) {
      setShowStarted(false)
      setStepId('source')
    }
  }

  if (!run.detail) {
    // The About step needs the detail, so the listed description shows until it loads
    const listedDescription = process.properties.description && (
      <Text size="2" color="gray">
        {process.properties.description}
      </Text>
    )
    if (!run.detailError) {
      return (
        <Flex direction="column" gap="3" align="start">
          {listedDescription}
          <LoadingIndicator size="2" />
        </Flex>
      )
    }
    return (
      <Flex direction="column" gap="2" align="start">
        {listedDescription}
        <Text size="2" color="red">
          {run.detailError}
        </Text>
        <Button variant="soft" size="2" onClick={run.reloadWorkflow}>
          Retry
        </Button>
      </Flex>
    )
  }

  if (showStarted) {
    return (
      <RunStarted
        run={run}
        actions={
          <>
            <Button
              variant="soft"
              color="gray"
              onClick={() =>
                onViewOutputs(
                  run.startedJobs.length === 1 ? run.startedJobs[0].jobId ?? undefined : undefined,
                )
              }
            >
              View in Workflow outputs
            </Button>
            <Button
              onClick={() => {
                run.clearLaunchError()
                setShowStarted(false)
                goToStep('source')
              }}
            >
              Run again
            </Button>
          </>
        }
      />
    )
  }

  const startRun = async () => {
    if (await run.run()) setShowStarted(true)
  }

  const steps: StepId[] = [
    'about',
    'source',
    ...(run.hasInputsToSet ? ['inputs' as const] : []),
    'review',
  ]
  // The Inputs step goes when the workflow has none to set
  const step = steps.includes(stepId) ? stepId : 'review'
  const stepIndex = steps.indexOf(step)
  const previousStep = steps[stepIndex - 1]
  const nextStep = steps[stepIndex + 1]
  // Every source but a single item lists its items, so this waits for them
  const hasItems = !!run.items?.length
  // Required inputs left empty, and a date range with one end set, keep the user on Inputs
  const missingInputs = run.blockers.flatMap((blocker) =>
    blocker.kind === 'missingInputs' ? blocker.labels : [],
  )
  const inputsReady =
    missingInputs.length === 0 && !run.blockers.some(({ kind }) => kind === 'halfFilledRange')
  const canGoNext = step === 'source' ? hasItems : step === 'inputs' ? inputsReady : true
  const description = run.detail.properties.description ?? process.properties.description
  // Why Next is disabled on Run on. A single item says so under its choice.
  const sourceStatus =
    step !== 'source' || hasItems || run.source === 'item' ? null : run.source === 'set' &&
      !run.setId ? (
      <Text size="1" color="gray">
        Pick a saved set to continue.
      </Text>
    ) : run.items === undefined ? (
      <Flex gap="2" align="center">
        <LoadingIndicator size="1" />
        <Text size="1" color="gray">
          Loading the items…
        </Text>
      </Flex>
    ) : (
      <Text size="1" color="gray">
        There are no items to run on. Choose another source to continue.
      </Text>
    )

  return (
    <Flex direction="column" gap="4">
      <Flex asChild direction="column" gap="3">
        <section aria-labelledby={`${process.id}-run-step`}>
          <Flex direction="column" gap="1">
            <Text size="1" color="gray">
              Step {stepIndex + 1} of {steps.length}
            </Text>
            <Heading
              as="h3"
              size="3"
              id={`${process.id}-run-step`}
              tabIndex={-1}
              ref={stepHeadingRef}
            >
              {STEP_TITLES[step]}
            </Heading>
          </Flex>
          {step === 'about' && (
            <Flex direction="column" gap="2">
              <Text size="2">
                {description ? description : 'This workflow has no description.'}
              </Text>
              <Text size="2" color="gray">
                Next, choose what to run it on
                {run.hasInputsToSet ? ', set its inputs' : ''} and check the run before it starts.
              </Text>
            </Flex>
          )}
          {step === 'source' && (
            <>
              <RunSourceChoices run={run} />
              {sourceStatus}
            </>
          )}
          {step === 'inputs' && (
            <>
              <RunInputs run={run} />
              {missingInputs.length > 0 && (
                <Text size="1" color="gray">
                  Set {missingInputs.join(', ')} to continue.
                </Text>
              )}
            </>
          )}
          {step === 'review' && <RunReview run={run} />}
        </section>
      </Flex>
      <Flex justify="between" align="center" gap="2">
        {previousStep ? (
          <Button variant="soft" color="gray" onClick={() => goToStep(previousStep)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {nextStep ? (
          <Button disabled={!canGoNext} onClick={() => goToStep(nextStep)}>
            Next
          </Button>
        ) : (
          <Button disabled={!run.canRun} onClick={() => void startRun()}>
            {run.isLaunching ? 'Starting…' : 'Run workflow'}
          </Button>
        )}
      </Flex>
    </Flex>
  )
}
