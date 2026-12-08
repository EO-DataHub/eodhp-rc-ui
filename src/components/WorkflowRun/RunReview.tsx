import React from 'react'
import { Callout, Checkbox, DataList, Flex, Text } from '@radix-ui/themes'
import { InfoCircledIcon } from '@radix-ui/react-icons'
import { SOURCE_LABELS, type WorkflowRun } from '@/hooks/useWorkflowRun'
import { findBlocker, type RunBlocker } from '@/library/workflowRunChecks'
import { inputLabel, plural } from '@/library/workflowRunInputs'
import { runSummaryText } from '@/library/itemDateSpan'
import { MAX_JOBS_PER_RUN } from '@/constants/workflowRunLimits'
import { LoadingIndicator } from '@/components/LoadingIndicator/LoadingIndicator'

/** What the run will do, the job count and the items' dates, and anything that stops the run. */
export const RunReview: React.FC<{ run: WorkflowRun }> = ({ run }) => {
  const {
    workflowTitle,
    isSingleItem,
    item,
    source,
    inputs,
    inputValueText,
    workspace,
    items,
    needsConfirmation,
    confirmed,
    setConfirmed,
    blockers,
    launchError,
  } = run

  return (
    <Flex direction="column" gap="4">
      <DataList.Root>
        <DataList.Item>
          <DataList.Label>Workflow</DataList.Label>
          <DataList.Value>{workflowTitle}</DataList.Value>
        </DataList.Item>
        {isSingleItem ? (
          <DataList.Item>
            <DataList.Label>Item</DataList.Label>
            <DataList.Value>{item?.id}</DataList.Value>
          </DataList.Item>
        ) : (
          <DataList.Item>
            <DataList.Label>Run on</DataList.Label>
            <DataList.Value>{SOURCE_LABELS[source]}</DataList.Value>
          </DataList.Item>
        )}
        {Object.entries(inputs).map(([key, def]) => (
          <DataList.Item key={key}>
            <DataList.Label>{inputLabel(key, def)}</DataList.Label>
            <DataList.Value>{inputValueText(key, def)}</DataList.Value>
          </DataList.Item>
        ))}
        <DataList.Item>
          <DataList.Label>Workspace</DataList.Label>
          <DataList.Value>
            {workspace
              ? `${workspace} (${isSingleItem ? 'the job runs' : 'the jobs run'} here)`
              : 'None'}
          </DataList.Value>
        </DataList.Item>
      </DataList.Root>

      {items ? (
        <Flex direction="column" gap="2">
          <Text size="2" weight="medium">
            {runSummaryText(items)}
          </Text>
          {needsConfirmation && !findBlocker(blockers, 'aboveCeiling') && (
            <Text as="label" size="2">
              <Flex gap="2" align="center">
                <Checkbox
                  checked={confirmed}
                  onCheckedChange={(checked) => setConfirmed(checked === true)}
                />
                {`Yes, start ${plural(items.length, 'job')}`}
              </Flex>
            </Text>
          )}
        </Flex>
      ) : (
        <Flex gap="2" align="center">
          <LoadingIndicator size="1" />
          <Text size="2">Loading the items…</Text>
        </Flex>
      )}

      {blockers.map((blocker) => (
        <BlockerMessage key={blocker.kind} blocker={blocker} run={run} />
      ))}
      {launchError && (
        <Callout.Root color="red" size="1">
          <Callout.Text>{launchError}</Callout.Text>
        </Callout.Root>
      )}
    </Flex>
  )
}

const BlockerCallout: React.FC<{ color: 'red' | 'amber'; children: React.ReactNode }> = ({
  color,
  children,
}) => (
  <Callout.Root color={color} size="1">
    <Callout.Icon>
      <InfoCircledIcon />
    </Callout.Icon>
    <Callout.Text>{children}</Callout.Text>
  </Callout.Root>
)

/**
 * The message for one reason the run cannot start. Every kind of blocker must be handled here, so
 * a new rule that stops the run cannot be added without saying why: the build fails until it is.
 */
const BlockerMessage: React.FC<{ blocker: RunBlocker; run: WorkflowRun }> = ({ blocker, run }) => {
  const { workflowTitle, isSingleItem, itemInputs } = run

  switch (blocker.kind) {
    case 'noWorkspace':
      return <BlockerCallout color="amber">Select a workspace to run this workflow.</BlockerCallout>
    case 'itemsWithoutLink': {
      const { itemIds } = blocker
      return (
        <BlockerCallout color="red">
          The Hub cannot fill in {itemInputs.map(([key, def]) => inputLabel(key, def)).join(', ')}{' '}
          because{' '}
          {isSingleItem
            ? `this item has no link. Choose a different item on the map.`
            : `${plural(itemIds.length, 'item')} ${itemIds.length === 1 ? 'has' : 'have'} no link: ${itemIds.join(', ')}.`}
        </BlockerCallout>
      )
    }
    case 'aboveCeiling':
      return (
        <BlockerCallout color="red">
          {`A run can start at most ${MAX_JOBS_PER_RUN} jobs. Choose fewer items to run on.`}
        </BlockerCallout>
      )
    case 'privateItems':
      return (
        <BlockerCallout color="red">
          {`${workflowTitle} cannot read private data, and ${
            blocker.count === 1 ? '1 item is private' : `${blocker.count} items are private`
          }. Choose public items only.`}
        </BlockerCallout>
      )
    case 'missingInputs':
      return (
        <BlockerCallout color="red">
          {`${workflowTitle} needs ${blocker.labels.join(', ')}. Set ${
            blocker.labels.length === 1 ? 'it' : 'them'
          } to run.`}
        </BlockerCallout>
      )
    case 'noItems':
      return (
        <Callout.Root color="amber" size="1">
          <Callout.Text>There are no items to run on.</Callout.Text>
        </Callout.Root>
      )
    // Shown elsewhere: the loading message and the confirmation checkbox above, and the
    // half-filled date range next to its fields in RunInputs
    case 'loadingItems':
    case 'needsConfirmation':
    case 'halfFilledRange':
      return null
    default: {
      const unhandled: never = blocker
      return unhandled
    }
  }
}
