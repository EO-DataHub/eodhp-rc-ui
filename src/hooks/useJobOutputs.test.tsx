import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import type { WorkflowJob } from '@/types'
import { useJobOutputs } from './useJobOutputs'

// The workspace token query has not run: it waits for the user's ID
vi.mock('@/hooks/useWorkflowJobDetails', () => ({
  useWorkflowJobDetails: () => ({
    resultsLink: { href: 'https://hub.example/api/jobs/job-1/results' },
    resultsBlockedByWorkspaceContext: false,
    isLoadingWorkspaceToken: false,
    workspaceTokenError: null,
    hasWorkspaceToken: false,
    resultsData: undefined,
    resultsError: null,
    itemsError: null,
    isLoadingResults: false,
    isLoadingItems: false,
    resultItems: [],
  }),
}))

const job = { id: 'job-1', status: 'successful', links: [] } as unknown as WorkflowJob

const renderWithAuth = (isAuthenticating: boolean) =>
  renderHook(() => useJobOutputs(job), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <AuthenticationContext.Provider
        value={{
          isAuthenticated: true,
          isAuthenticating,
          isAuthenticationServiceError: false,
          login: () => Promise.resolve(),
          logout: () => Promise.resolve(),
          token: 'keycloak-token',
          currentWorkspace: 'my-workspace',
          updateCurrentWorkspace: vi.fn(),
          clearCurrentWorkspace: vi.fn(),
        }}
      >
        {children}
      </AuthenticationContext.Provider>
    ),
  })

describe('useJobOutputs without a workspace token', () => {
  it('keeps loading while signing in, as the user ID is still to come', () => {
    const { result } = renderWithAuth(true)

    expect(result.current.error).toBeNull()
    expect(result.current.isLoading).toBe(true)
  })

  it('says the token is missing once signed in', () => {
    const { result } = renderWithAuth(false)

    expect(result.current.error?.message).toMatch(/Try signing in again/)
    expect(result.current.isLoading).toBe(false)
  })
})
