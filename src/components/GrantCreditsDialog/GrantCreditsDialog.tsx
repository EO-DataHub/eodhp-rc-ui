import React, { useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button, DataList, Dialog, Flex, Text, TextField } from '@radix-ui/themes'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-toastify'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { Callout } from '@/components/Callout/Callout'
import {
  CreditGrant,
  fetchWorkspaceSummaries,
  grantCredits,
  WorkspaceSummary,
} from '@/services/accountingService'
import { formatCredits, parseCredits } from '@/pages/HubUsagePage/hubRanking'
import { HUB_QUERY_CACHE } from '@/pages/HubUsagePage/hubQueryOptions'
import styles from './GrantCreditsDialog.module.scss'

/** Grants of this many credits or more need a second confirmation. */
export const LARGE_GRANT_THRESHOLD = 10000

const WELCOME_REASON = 'Welcome credits'
const POSITIVE_DECIMAL = /^(\d+\.?\d*|\.\d+)$/
const MAX_OPTIONS = 50

interface GrantCreditsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Grant to this workspace only; the workspace field is then fixed. */
  workspace?: string
}

/** The amount as credits when it is a positive decimal, else undefined. */
const validAmount = (amount: string) => {
  const text = amount.trim()
  if (!POSITIVE_DECIMAL.test(text)) return undefined
  const credits = parseCredits(text)
  return credits !== undefined && credits > 0n ? credits : undefined
}

/** Holds a function that closes the open workspace list, or undefined when it is closed. */
type CloseListRef = React.MutableRefObject<(() => void) | undefined>

/** True while a grant is being sent, so the dialog does not close under it. */
type GrantPendingRef = React.MutableRefObject<boolean>

const WorkspaceCombobox: React.FC<{
  workspaces: string[]
  selected: string | undefined
  onSelect: (workspace: string | undefined) => void
  closeListRef: CloseListRef
}> = ({ workspaces, selected, onSelect, closeListRef }) => {
  const id = useId()
  const listId = `${id}-list`
  const [text, setText] = useState(selected ?? '')
  const [listOpen, setListOpen] = useState(false)
  const [active, setActive] = useState(0)

  const matches = useMemo(() => {
    const needle = text.trim().toLowerCase()
    if (!needle) return []
    return workspaces.filter((name) => name.toLowerCase().includes(needle)).slice(0, MAX_OPTIONS)
  }, [workspaces, text])
  const expanded = listOpen && matches.length > 0

  // The dialog handles Escape before the field sees it, so it asks here whether a list is open.
  useEffect(() => {
    closeListRef.current = expanded ? () => setListOpen(false) : undefined
    return () => {
      closeListRef.current = undefined
    }
  }, [expanded, closeListRef])

  // Workspaces can arrive after the user has typed an exact name; choose it then.
  useEffect(() => {
    if (!selected && workspaces.includes(text)) onSelect(text)
  }, [workspaces, text, selected, onSelect])

  const choose = (name: string) => {
    setText(name)
    setListOpen(false)
    onSelect(name)
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!expanded) {
      if (event.key === 'ArrowDown' && matches.length > 0) {
        event.preventDefault()
        setListOpen(true)
        setActive(0)
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((index) => Math.min(index + 1, matches.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(matches[active])
    } else if (event.key === 'Escape') {
      setListOpen(false)
    }
  }

  return (
    <div className={styles.combobox}>
      <TextField.Root
        id={id}
        role="combobox"
        aria-label="Workspace"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded ? `${listId}-${active}` : undefined}
        autoComplete="off"
        placeholder="Search workspaces"
        value={text}
        onChange={(event) => {
          const value = event.target.value
          setText(value)
          setListOpen(true)
          setActive(0)
          if (workspaces.includes(value)) onSelect(value)
          else if (selected) onSelect(undefined)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setListOpen(false)}
      />
      {expanded && (
        <ul id={listId} role="listbox" aria-label="Workspaces" className={styles.options}>
          {matches.map((name, index) => (
            <li
              key={name}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={styles.option}
              // Keep focus in the field so its blur does not close the list before the click.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(name)}
            >
              {name}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The dialog's contents. Mounted once per opening, so each opening has its own grant id. */
const GrantCreditsForm: React.FC<{
  fixedWorkspace?: string
  onClose: () => void
  closeListRef: CloseListRef
  pendingRef: GrantPendingRef
}> = ({ fixedWorkspace, onClose, closeListRef, pendingRef }) => {
  const { token, userInfo } = useContext(AuthenticationContext)
  const user = userInfo?.sub
  const queryClient = useQueryClient()
  const amountId = useId()
  const reasonId = useId()

  const [grantId] = useState(() => crypto.randomUUID())
  const [workspace, setWorkspace] = useState<string | undefined>(fixedWorkspace)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [triedSubmit, setTriedSubmit] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const inFlight = useRef(false)

  const summariesQuery = useQuery({
    queryKey: ['hubWorkspaceSummaries', user],
    queryFn: () => fetchWorkspaceSummaries(token!),
    enabled: Boolean(token) && Boolean(user),
    ...HUB_QUERY_CACHE,
  })

  const workspaceNames = useMemo(
    () => (summariesQuery.data ?? []).map((summary) => summary.workspace).sort(),
    [summariesQuery.data],
  )
  const summary = summariesQuery.data?.find((ws) => ws.workspace === workspace)
  const balanceBefore = summary ? parseCredits(summary.balance) : undefined
  const credits = validAmount(amount)
  const balanceAfter =
    balanceBefore !== undefined && credits !== undefined ? balanceBefore + credits : undefined
  const balanceMissing = summariesQuery.isLoading ? 'Loading…' : 'Unknown'
  // The grant endpoint accepts any name, so only grant to a workspace the summaries list.
  const summariesLoaded = summariesQuery.isSuccess
  const isListed = (name: string | undefined) =>
    summariesLoaded && name !== undefined && workspaceNames.includes(name)
  const unlisted = summariesLoaded && Boolean(workspace) && !isListed(workspace)

  const problems = [
    !workspace && 'Choose a workspace.',
    unlisted && 'This workspace is not in the workspace list.',
    credits === undefined && 'Enter an amount greater than 0.',
    !reason.trim() && 'Enter a reason.',
  ].filter((problem): problem is string => Boolean(problem))

  const mutation = useMutation({
    mutationFn: (request: { workspace: string; credits: string; reason: string }) => {
      if (!token) return Promise.reject(new Error('You must be signed in to grant credits.'))
      if (!isListed(request.workspace)) {
        return Promise.reject(new Error('This workspace is not in the workspace list.'))
      }
      return grantCredits(token, request.workspace, grantId, request.credits, request.reason)
    },
    onSuccess: async (grant: CreditGrant) => {
      const newBalance = parseCredits(grant.balance)
      toast.success(
        `Granted ${formatCredits(parseCredits(grant.credits) ?? 0n)} credits to ${grant.workspace}. ` +
          `New balance: ${newBalance === undefined ? grant.balance : formatCredits(newBalance)}.`,
      )
      // Show the new balance now, then read the summaries again for the rest.
      queryClient.setQueriesData<WorkspaceSummary[]>(
        { queryKey: ['hubWorkspaceSummaries'] },
        (summaries) =>
          summaries?.map((ws) =>
            ws.workspace === grant.workspace ? { ...ws, balance: grant.balance } : ws,
          ),
      )
      // Start the refresh before closing, while this query still has an observer.
      const refreshed = Promise.all([
        queryClient.invalidateQueries({ queryKey: ['hubWorkspaceSummaries'] }),
        // The credit status banner and the Credits page read this workspace's balance.
        queryClient.invalidateQueries({ queryKey: ['CreditBalance', grant.workspace] }),
      ])
      onClose()
      await refreshed
    },
    onSettled: () => {
      inFlight.current = false
    },
  })

  // A grant cannot be called back once sent, so the dialog stays open until it settles.
  useEffect(() => {
    pendingRef.current = mutation.isPending
    return () => {
      pendingRef.current = false
    }
  }, [mutation.isPending, pendingRef])

  const send = () => {
    if (inFlight.current || !workspace || !isListed(workspace)) return
    inFlight.current = true
    pendingRef.current = true
    setConfirming(false)
    mutation.mutate({ workspace, credits: amount.trim(), reason: reason.trim() })
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setTriedSubmit(true)
    if (problems.length > 0 || inFlight.current || credits === undefined) return
    if (!isListed(workspace)) return
    if (credits >= (parseCredits(LARGE_GRANT_THRESHOLD) ?? 0n)) {
      setConfirming(true)
      return
    }
    send()
  }

  if (confirming && workspace && credits !== undefined) {
    return (
      <>
        <Text as="p" size="2" mb="4">
          This is a large grant. Grant <strong>{formatCredits(credits)}</strong> credits to{' '}
          <strong>{workspace}</strong>?
        </Text>
        <Flex gap="2" justify="end">
          <Button color="gray" variant="soft" onClick={() => setConfirming(false)}>
            Back
          </Button>
          <Button onClick={send}>Confirm grant</Button>
        </Flex>
      </>
    )
  }

  return (
    <form onSubmit={submit} noValidate>
      <Flex direction="column" gap="3">
        <div className={styles.field}>
          <Text size="2" weight="medium">
            Workspace
          </Text>
          {fixedWorkspace ? (
            <Text size="2">{fixedWorkspace}</Text>
          ) : (
            <WorkspaceCombobox
              workspaces={workspaceNames}
              selected={workspace}
              onSelect={setWorkspace}
              closeListRef={closeListRef}
            />
          )}
        </div>

        <div className={styles.field}>
          <Text as="label" size="2" weight="medium" htmlFor={amountId}>
            Amount (credits)
          </Text>
          <TextField.Root
            id={amountId}
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>

        <div className={styles.field}>
          <Flex justify="between" align="center">
            <Text as="label" size="2" weight="medium" htmlFor={reasonId}>
              Reason
            </Text>
            <Button
              type="button"
              size="1"
              variant="ghost"
              onClick={() => setReason(WELCOME_REASON)}
            >
              {WELCOME_REASON}
            </Button>
          </Flex>
          <TextField.Root
            id={reasonId}
            autoComplete="off"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>

        {workspace && (
          <DataList.Root size="2">
            <DataList.Item>
              <DataList.Label>{workspace} balance now</DataList.Label>
              <DataList.Value>
                {balanceBefore === undefined ? balanceMissing : formatCredits(balanceBefore)}
              </DataList.Value>
            </DataList.Item>
            <DataList.Item>
              <DataList.Label>Balance after the grant</DataList.Label>
              <DataList.Value>
                {balanceBefore === undefined
                  ? balanceMissing
                  : balanceAfter === undefined
                    ? ''
                    : formatCredits(balanceAfter)}
              </DataList.Value>
            </DataList.Item>
          </DataList.Root>
        )}

        {unlisted && fixedWorkspace && !triedSubmit && (
          <Callout type="warning" message="This workspace is not in the workspace list." />
        )}
        {triedSubmit && problems.length > 0 && (
          <Callout type="warning" message={problems.join(' ')} />
        )}
        {summariesQuery.isError && (
          <Callout
            type="error"
            message={
              summariesQuery.error instanceof Error
                ? summariesQuery.error.message
                : 'Failed to load workspaces.'
            }
          />
        )}
        {mutation.isError && (
          <Callout
            type="error"
            message={
              mutation.error instanceof Error ? mutation.error.message : 'Failed to grant credits.'
            }
          />
        )}
      </Flex>

      <Flex gap="2" justify="end" mt="4">
        <Dialog.Close>
          <Button type="button" color="gray" variant="soft" disabled={mutation.isPending}>
            Cancel
          </Button>
        </Dialog.Close>
        <Button type="submit" disabled={mutation.isPending || !summariesLoaded}>
          {mutation.isPending ? 'Granting…' : 'Grant'}
        </Button>
      </Flex>
    </form>
  )
}

export const GrantCreditsDialog: React.FC<GrantCreditsDialogProps> = ({
  open,
  onOpenChange,
  workspace,
}) => {
  const closeListRef: CloseListRef = useRef(undefined)
  const pendingRef: GrantPendingRef = useRef(false)
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        // Escape, a click outside and Cancel all come here. None may close the dialog while a
        // grant is being sent; the form closes it itself when the grant succeeds.
        if (!next && pendingRef.current) return
        onOpenChange(next)
      }}
    >
      <Dialog.Content
        maxWidth="460px"
        onEscapeKeyDown={(event) => {
          // The first Escape closes an open workspace list; the next closes the dialog.
          const closeList = closeListRef.current
          if (closeList) {
            event.preventDefault()
            closeList()
          }
        }}
      >
        <Dialog.Title>Grant credits</Dialog.Title>
        <Dialog.Description size="2" mb="4">
          Add credits to a workspace&apos;s balance.
        </Dialog.Description>
        <GrantCreditsForm
          fixedWorkspace={workspace}
          onClose={() => onOpenChange(false)}
          closeListRef={closeListRef}
          pendingRef={pendingRef}
        />
      </Dialog.Content>
    </Dialog.Root>
  )
}
