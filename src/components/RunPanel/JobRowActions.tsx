import React, { useState } from 'react'
import { DropdownMenu, Flex, IconButton, Spinner, Text, Tooltip } from '@radix-ui/themes'
import { DownloadIcon, InfoCircledIcon } from '@radix-ui/react-icons'
import type { WorkflowJob } from '@/types'
import { useWorkflowJobDetails } from '@/hooks/useWorkflowJobDetails'
import { JobDetailsModal } from '@/components/JobDetailsModal/JobDetailsModal'
import { itemAssets } from '@/library/jobOutputs'

interface DownloadMenuItemsProps {
  job: WorkflowJob
  /** The href of the file downloading, if one is. */
  downloading: string | null
  /** Starts a download. The row keeps its state, so it outlives the menu closing. */
  onDownload: (href: string, download: (href: string) => Promise<boolean>) => void
}

/**
 * The files of a job's outputs, to download one. It loads them when it first shows, that is
 * when the menu opens, so the rows of the list do not each read their results.
 */
const DownloadMenuItems = ({ job, downloading, onDownload }: DownloadMenuItemsProps) => {
  const details = useWorkflowJobDetails({ job, allItems: true })

  const isLoading =
    details.isLoadingWorkspaceToken || details.isLoadingResults || details.isLoadingItems
  const error = details.workspaceTokenError ?? details.resultsError ?? details.itemsError
  const items = details.resultItems.filter((item) => itemAssets(item).length > 0)

  if (details.resultsBlockedByWorkspaceContext) {
    return <DropdownMenu.Item disabled>Select a workspace to download outputs</DropdownMenu.Item>
  }

  if (isLoading) {
    return (
      <Flex align="center" gap="2" p="2">
        <Spinner size="1" />
        <Text size="2" color="gray">
          Loading outputs…
        </Text>
      </Flex>
    )
  }

  if (error) {
    return (
      <Text as="p" size="2" color="red" m="2">
        Could not load the outputs.{error instanceof Error ? ` ${error.message}` : ''}
      </Text>
    )
  }

  if (items.length === 0) {
    return <DropdownMenu.Item disabled>No outputs to download</DropdownMenu.Item>
  }

  return (
    <>
      {items.map((item, index) => (
        <React.Fragment key={item.id}>
          {index > 0 && <DropdownMenu.Separator />}
          {items.length > 1 && <DropdownMenu.Label>{item.id}</DropdownMenu.Label>}
          {itemAssets(item).map((asset) => (
            <DropdownMenu.Item
              key={asset.key}
              disabled={downloading !== null}
              // Stay open while the file downloads, so the user sees it is under way
              onSelect={(event) => {
                event.preventDefault()
                onDownload(asset.href, details.handleDownloadAsset)
              }}
            >
              {asset.title ?? asset.key}
              {downloading === asset.href && (
                <Flex align="center" gap="1" ml="auto" pl="3">
                  <Spinner size="1" />
                  Downloading…
                </Flex>
              )}
            </DropdownMenu.Item>
          ))}
        </React.Fragment>
      ))}
    </>
  )
}

/** A job row's icon buttons: its outputs to download, when it succeeded, and its technical details. */
export const JobRowActions: React.FC<{ job: WorkflowJob; title: string }> = ({ job, title }) => {
  const [detailsOpen, setDetailsOpen] = useState(false)
  // Held here, not in the menu, so a download that fails after the menu closes is still reported
  const [downloading, setDownloading] = useState<string | null>(null)
  const [downloadFailed, setDownloadFailed] = useState(false)

  const startDownload = (href: string, download: (href: string) => Promise<boolean>) => {
    setDownloading(href)
    setDownloadFailed(false)
    void download(href)
      .then((succeeded) => setDownloadFailed(!succeeded))
      .finally(() => setDownloading(null))
  }

  return (
    <Flex align="center" gap="3" flexShrink="0">
      {downloadFailed && (
        <Text size="1" color="red" role="alert">
          Download failed
        </Text>
      )}
      {job.status === 'successful' && (
        <DropdownMenu.Root>
          <Tooltip content="Download">
            <DropdownMenu.Trigger>
              <IconButton size="1" variant="ghost" color="gray" aria-label={`Download ${title}`}>
                <DownloadIcon />
              </IconButton>
            </DropdownMenu.Trigger>
          </Tooltip>
          <DropdownMenu.Content size="1" align="end">
            <DownloadMenuItems job={job} downloading={downloading} onDownload={startDownload} />
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      )}
      <Tooltip content="Technical details">
        <IconButton
          size="1"
          variant="ghost"
          color="gray"
          aria-label={`Technical details of ${title}`}
          onClick={() => setDetailsOpen(true)}
        >
          <InfoCircledIcon />
        </IconButton>
      </Tooltip>
      {/* The modal reads the job's results as soon as it mounts, so only while it is open */}
      {detailsOpen && <JobDetailsModal job={job} open onOpenChange={setDetailsOpen} />}
    </Flex>
  )
}
