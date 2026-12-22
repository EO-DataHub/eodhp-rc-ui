import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect } from 'vitest'

type User = ReturnType<typeof userEvent.setup>

// Queries and steps for the Grant credits dialog, shared by the dialog and page tests.

export const queryDialog = () => screen.queryByRole('dialog', { name: /grant credits/i })
export const dialog = () => screen.getByRole('dialog', { name: /grant credits/i })
export const workspaceField = () => within(dialog()).getByRole('combobox', { name: /workspace/i })
export const amountInput = () => within(dialog()).getByLabelText(/amount/i)
export const reasonInput = () => within(dialog()).getByRole('textbox', { name: /reason/i })
export const grantButton = () => within(dialog()).getByRole('button', { name: /^grant/i })

/** A workspace field, if the dialog shows one, cannot be changed. */
export const expectWorkspaceFixed = () => {
  const field = within(dialog()).queryByRole('combobox', { name: /workspace/i })
  if (!field) return
  const fixed =
    field.hasAttribute('disabled') ||
    field.hasAttribute('readonly') ||
    field.getAttribute('aria-disabled') === 'true' ||
    field.getAttribute('aria-readonly') === 'true'
  expect(fixed).toBe(true)
}

export const optionNames = () =>
  screen.queryAllByRole('option').map((option) => option.textContent?.trim())

export const searchWorkspaces = async (user: User, text: string) => {
  await user.click(workspaceField())
  await user.type(workspaceField(), text)
}

export const chooseWorkspace = async (user: User, name: string) => {
  await searchWorkspaces(user, name)
  await user.click(await screen.findByRole('option', { name }))
}

export const fillGrant = async (
  user: User,
  { workspace, amount, reason }: { workspace?: string; amount?: string; reason?: string },
) => {
  if (workspace) await chooseWorkspace(user, workspace)
  if (amount !== undefined) {
    await user.clear(amountInput())
    if (amount) await user.type(amountInput(), amount)
  }
  if (reason !== undefined) {
    await user.clear(reasonInput())
    if (reason) await user.type(reasonInput(), reason)
  }
}
