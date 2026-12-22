import { useContext } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AuthenticationContext } from '@/context/AuthenticationContext'
import { fetchWorkspaceBalance } from '@/services/accountingService'

// The current workspace's credit balance. The Credits page and the credit status banner share
// this query, so showing both costs one request. The query is keyed on the user, so it waits
// for the user: reading before then would read twice and blank the banner in between.
// The banner stays on screen all session, so the balance is read again when the window regains
// focus and every few minutes: a top-up or a new charge then shows without a reload.
export const BALANCE_REFRESH_MS = 5 * 60 * 1000

export const useWorkspaceBalance = () => {
  const { token, currentWorkspace, userInfo, isAuthenticated } = useContext(AuthenticationContext)

  return useQuery({
    queryKey: ['CreditBalance', currentWorkspace, userInfo?.sub],
    queryFn: () => fetchWorkspaceBalance(currentWorkspace!, token!),
    refetchOnWindowFocus: true,
    refetchInterval: BALANCE_REFRESH_MS,
    enabled: Boolean(isAuthenticated && token && currentWorkspace && userInfo?.sub),
  })
}
