import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { useWorkspaceToken } from '@/hooks/useWorkspaceToken'
import { fetchJobResults, fetchJobLog } from '@/services/workflowJobService'
import { fetchItemByUrl } from '@/services/itemService'
import { resolveApiUrl } from '@/services/apiUrlUtils'
import type { WorkflowJob, JobLink, Item } from '@/types'

interface UseWorkflowJobDetailsParams {
  job: WorkflowJob | null
  workspaceName?: string
  /** Fetch every result item, not only the first. */
  allItems?: boolean
}

interface JobResultsCollection {
  type?: string
  id?: string
  links?: {
    rel: string
    href: string
    type?: string
    title?: string
  }[]
  // allow additional fields without caring about their exact typing
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any
}

const isJobResultsCollection = (value: unknown): value is JobResultsCollection => {
  if (!value || typeof value !== 'object') return false
  const v = value as { links?: unknown }
  return Array.isArray(v.links)
}

export const useWorkflowJobDetails = ({
  job,
  workspaceName,
  allItems = false,
}: UseWorkflowJobDetailsParams) => {
  const { token, currentWorkspace, userInfo } = useContext(AuthenticationContext)

  const effectiveWorkspace = workspaceName ?? currentWorkspace ?? ''

  const {
    data: workspaceTokens,
    isLoading: isLoadingWorkspaceToken,
    error: workspaceTokenError,
  } = useWorkspaceToken(effectiveWorkspace, token, userInfo?.sub, !!job)

  const isFinished = job?.status === 'successful' || job?.status === 'failed'

  const resultsLink = useMemo(
    () =>
      job?.links.find((link) => link.rel === 'http://www.opengis.net/def/rel/ogc/1.0/results') ??
      null,
    [job],
  )

  const logLinks = useMemo(
    () =>
      (job?.links ?? []).filter((link) => {
        const hrefLower = link.href.toLowerCase()
        return hrefLower.endsWith('.log')
      }),
    [job],
  )

  const {
    data: resultsData,
    isLoading: isLoadingResults,
    error: resultsError,
  } = useQuery({
    // Not keyed by the token: a new workspace token, fetched whenever another part of the page
    // asks for one, must not read every job's results again
    queryKey: ['WorkflowJobResults', job?.id, resultsLink?.href],
    queryFn: () => fetchJobResults(resultsLink!.href, workspaceTokens!.access),
    enabled: !!job && !!resultsLink?.href && !!workspaceTokens?.access,
    // A finished job's results do not change, so they are not read again
    staleTime: isFinished ? Infinity : 0,
  })

  const hasWorkspaceContext = !!effectiveWorkspace && !!token
  const resultsBlockedByWorkspaceContext = !!resultsLink && !hasWorkspaceContext

  const [selectedLog, setSelectedLog] = useState<JobLink | null>(null)
  const [logContent, setLogContent] = useState<string>('')
  const [isLoadingLog, setIsLoadingLog] = useState(false)
  const [logError, setLogError] = useState<Error | null>(null)
  const [assetError, setAssetError] = useState<Error | null>(null)

  const itemLinks = useMemo(
    () =>
      isJobResultsCollection(resultsData)
        ? (resultsData.links ?? []).filter((link) => link.rel === 'item')
        : [],
    [resultsData],
  )

  const firstItemLink = itemLinks[0] ?? null

  const itemQueries = useQueries({
    queries: (allItems ? itemLinks : itemLinks.slice(0, 1)).map((link) => ({
      queryKey: ['WorkflowJobResultItem', job?.id, link.href],
      queryFn: (): Promise<Item> => {
        if (!workspaceTokens?.access) throw new Error('Missing workspace token.')
        return fetchItemByUrl({ itemUrl: link.href, workspaceToken: workspaceTokens.access })
      },
      enabled: !!job && !!workspaceTokens?.access,
      staleTime: isFinished ? Infinity : 0,
    })),
  })

  // The reads are not keyed by the token, so when a new token arrives, read again those that
  // failed, for example with an expired token
  const queryClient = useQueryClient()
  const access = workspaceTokens?.access
  const previousAccess = useRef(access)
  const jobId = job?.id
  useEffect(() => {
    const hadToken = !!previousAccess.current
    if (previousAccess.current === access) return
    previousAccess.current = access
    if (!hadToken || !access || !jobId) return
    void queryClient.refetchQueries({
      predicate: (query) =>
        query.state.status === 'error' &&
        ['WorkflowJobResults', 'WorkflowJobResultItem'].includes(query.queryKey[0] as string) &&
        query.queryKey[1] === jobId,
    })
  }, [access, jobId, queryClient])

  const resultItem = itemQueries[0]?.data
  const isLoadingItem = itemQueries[0]?.isLoading ?? false
  const itemError = itemQueries[0]?.error ?? null
  const resultItems = itemQueries.flatMap((query) => (query.data ? [query.data] : []))
  const isLoadingItems = itemQueries.some((query) => query.isLoading)
  const itemsError = itemQueries.find((query) => query.error)?.error ?? null

  const handleViewLog = async (link: JobLink) => {
    if (!workspaceTokens?.access) return
    setSelectedLog(link)
    setIsLoadingLog(true)
    setLogError(null)
    setLogContent('')

    try {
      const content = await fetchJobLog(link.href, workspaceTokens.access)
      setLogContent(content)
    } catch (error) {
      if (error instanceof Error) {
        setLogError(error)
      } else {
        setLogError(new Error('Failed to fetch log'))
      }
    } finally {
      setIsLoadingLog(false)
    }
  }

  /** Downloads an asset, and resolves to whether it did, so a caller can report a failure itself. */
  const handleDownloadAsset = async (href: string): Promise<boolean> => {
    if (!workspaceTokens?.access) return false

    setAssetError(null)

    try {
      const url = resolveApiUrl(href)

      const headers: HeadersInit = {}
      // Always attach Authorization for HTTPS URLs when a workspace token is present
      if (url.protocol === 'https:' && workspaceTokens.access) {
        headers.Authorization = `Bearer ${workspaceTokens.access}`
      }

      const response = await fetch(url, {
        method: 'GET',
        headers,
      })

      if (!response.ok) {
        throw new Error('Failed to download asset')
      }

      const blob = await response.blob()
      const objectUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      const fileName = href.split('/').pop() ?? 'download'
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      URL.revokeObjectURL(objectUrl)
      return true
    } catch (error) {
      if (error instanceof Error) {
        setAssetError(error)
      } else {
        setAssetError(new Error('Failed to download asset'))
      }
      return false
    }
  }

  return {
    isLoadingWorkspaceToken,
    workspaceTokenError,
    hasWorkspaceToken: !!workspaceTokens?.access,
    // results
    resultsLink,
    resultsData,
    isLoadingResults,
    resultsError,
    resultsBlockedByWorkspaceContext,
    // result item
    firstItemLink,
    resultItem,
    isLoadingItem,
    itemError,
    // every result item, when allItems is set
    resultItems,
    isLoadingItems,
    itemsError,
    // logs
    logLinks,
    selectedLog,
    logContent,
    isLoadingLog,
    logError,
    // asset downloads
    assetError,
    // actions
    handleViewLog,
    handleDownloadAsset,
  }
}
