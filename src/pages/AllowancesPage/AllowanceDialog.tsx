import React, { useEffect, useId, useState } from 'react'
import { Button, Checkbox, Dialog, Flex, Text, TextArea, TextField } from '@radix-ui/themes'
import { useMutation } from '@tanstack/react-query'
import { isValidAllowance } from './allowanceRows'

/** What a dialog sends: `allowance` is a decimal string, `null` for unlimited. */
export interface AllowanceChange {
  allowance: string | null
  reason: string
}

/**
 * - `amount`: a value is required.
 * - `amountOrUnlimited`: a value, or the Unlimited box ticked.
 * - `none`: only a reason is asked for.
 */
export type AllowanceValueKind = 'amount' | 'amountOrUnlimited' | 'none'

interface AllowanceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: React.ReactNode
  valueKind: AllowanceValueKind
  /** The value the field starts with when the dialog opens. */
  initialValue?: string
  saveLabel: string
  /** Sends the change; a rejection is shown in the dialog, which stays open. */
  onSave: (change: AllowanceChange) => Promise<void>
}

export const AllowanceDialog: React.FC<AllowanceDialogProps> = ({
  open,
  onOpenChange,
  title,
  description,
  valueKind,
  initialValue = '',
  saveLabel,
  onSave,
}) => {
  const id = useId()
  const [value, setValue] = useState(initialValue)
  const [unlimited, setUnlimited] = useState(false)
  const [reason, setReason] = useState('')
  const mutation = useMutation({ mutationFn: onSave })

  useEffect(() => {
    if (!open) return
    setValue(initialValue)
    setUnlimited(false)
    setReason('')
    mutation.reset()
    // Only reset when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const asksValue = valueKind !== 'none'
  const valueOk =
    valueKind === 'none' ||
    (valueKind === 'amountOrUnlimited' && unlimited) ||
    isValidAllowance(value)
  const reasonOk = reason.trim().length > 0
  const canSave = valueOk && reasonOk && !mutation.isPending
  const showValueError = asksValue && !unlimited && value.trim() !== '' && !valueOk

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    const allowance = valueKind === 'none' || unlimited ? null : value.trim()
    mutation.mutate({ allowance, reason: reason.trim() }, { onSuccess: () => onOpenChange(false) })
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Content maxWidth="440px">
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          {description}
        </Dialog.Description>

        <form onSubmit={submit}>
          <Flex direction="column" gap="4">
            {asksValue && (
              <Flex direction="column" gap="1">
                <Text as="label" size="2" weight="medium" htmlFor={`${id}-value`}>
                  Allowance (credits)
                </Text>
                <TextField.Root
                  id={`${id}-value`}
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  value={value}
                  disabled={unlimited}
                  aria-invalid={showValueError || undefined}
                  onChange={(event) => setValue(event.target.value)}
                />
                {showValueError && (
                  <Text size="1" color="red">
                    Enter a number of credits, 0 or more.
                  </Text>
                )}
                {valueKind === 'amountOrUnlimited' && (
                  <Text as="label" size="2">
                    <Flex gap="2" align="center">
                      <Checkbox
                        checked={unlimited}
                        onCheckedChange={(checked) => setUnlimited(checked === true)}
                      />
                      Unlimited
                    </Flex>
                  </Text>
                )}
              </Flex>
            )}

            <Flex direction="column" gap="1">
              <Text as="label" size="2" weight="medium" htmlFor={`${id}-reason`}>
                Reason
              </Text>
              <TextArea
                id={`${id}-reason`}
                value={reason}
                placeholder="Why the allowance is changing"
                onChange={(event) => setReason(event.target.value)}
              />
            </Flex>

            {mutation.isError && (
              <Text size="2" color="red" role="alert">
                {mutation.error instanceof Error
                  ? mutation.error.message
                  : 'Something went wrong. Please try again.'}
              </Text>
            )}

            <Flex gap="3" justify="end">
              <Dialog.Close>
                <Button type="button" variant="soft" color="gray">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button type="submit" disabled={!canSave} loading={mutation.isPending}>
                {saveLabel}
              </Button>
            </Flex>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  )
}
