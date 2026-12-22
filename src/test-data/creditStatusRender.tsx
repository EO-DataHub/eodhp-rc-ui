import React from 'react'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Theme } from '@radix-ui/themes'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { authValue, AuthValue } from './auth'

/**
 * Renders `ui` signed in, with a real query client, inside a router at `/accounting/credits`.
 * `setAuth` rerenders in place with these auth values merged over the current ones.
 */
export const renderWithAuth = (ui: React.ReactElement, auth: Partial<AuthValue> = {}) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const tree = (overrides: Partial<AuthValue>) => (
    <Theme>
      <QueryClientProvider client={queryClient}>
        <AuthenticationContext.Provider value={authValue(overrides)}>
          <MemoryRouter initialEntries={['/accounting/credits']}>{ui}</MemoryRouter>
        </AuthenticationContext.Provider>
      </QueryClientProvider>
    </Theme>
  )
  let current = auth
  const utils = render(tree(current))
  const setAuth = (overrides: Partial<AuthValue>) => {
    current = { ...current, ...overrides }
    utils.rerender(tree(current))
  }
  return { ...utils, queryClient, setAuth }
}

/**
 * The innermost elements whose text matches `pattern`: an element is left out when one of its
 * children matches too, so a line is found once, however deeply it is wrapped.
 */
export const linesMatching = (pattern: RegExp, root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll<HTMLElement>('*')).filter(
    (element) =>
      pattern.test(element.textContent ?? '') &&
      !Array.from(element.children).some((child) => pattern.test(child.textContent ?? '')),
  )

/** Any credit status message, from the banner or the Credits page. */
export const ANY_STATUS_MESSAGE =
  /run out of credits|past its credit allowance|using its allowance/i

/** Waits long enough for any pending query to settle and render. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 50))

/** The colour of the callout an element is in, from Radix's accent colour attribute. */
export const accentColorOf = (element: Element) =>
  element.closest('[data-accent-color]')?.getAttribute('data-accent-color') ?? ''
