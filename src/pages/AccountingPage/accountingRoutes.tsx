import { lazy, Suspense } from 'react'
import { HubAdminRoute } from '@/pages/HubUsagePage/HubAdminRoute'

const CreditsPage = lazy(() =>
  import('@/pages/CreditsPage/CreditsPage').then((m) => ({ default: m.CreditsPage })),
)
const HubUsagePage = lazy(() =>
  import('@/pages/HubUsagePage/HubUsagePage').then((m) => ({ default: m.HubUsagePage })),
)
const HubWorkspaceUsagePage = lazy(() =>
  import('@/pages/HubUsagePage/HubWorkspaceUsagePage').then((m) => ({
    default: m.HubWorkspaceUsagePage,
  })),
)
const AllowancesPage = lazy(() =>
  import('@/pages/AllowancesPage/AllowancesPage').then((m) => ({ default: m.AllowancesPage })),
)
const UsagePage = lazy(() =>
  import('@/pages/UsagePage/UsagePage').then((m) => ({ default: m.UsagePage })),
)

export const accountingRoutes = [
  {
    to: 'credits',
    label: 'Credits',
    element: (
      <Suspense fallback={<div>Loading…</div>}>
        <CreditsPage />
      </Suspense>
    ),
  },
  {
    to: 'usage',
    label: 'Usage',
    element: (
      <Suspense fallback={<div>Loading…</div>}>
        <UsagePage />
      </Suspense>
    ),
  },
]

export const HUB_USAGE_PATH = 'hub'
export const ALLOWANCES_PATH = 'allowances'

// Hub-admin pages across all workspaces. The sidebar links to the ranking and the allowances
// list; the drill-down is reached from the ranking's rows.
export const hubAdminRoutes = [
  {
    to: HUB_USAGE_PATH,
    label: 'All workspaces',
    element: (
      <HubAdminRoute>
        <Suspense fallback={<div>Loading…</div>}>
          <HubUsagePage />
        </Suspense>
      </HubAdminRoute>
    ),
  },
  {
    to: `${HUB_USAGE_PATH}/:workspace`,
    element: (
      <HubAdminRoute>
        <Suspense fallback={<div>Loading…</div>}>
          <HubWorkspaceUsagePage />
        </Suspense>
      </HubAdminRoute>
    ),
  },
  {
    to: ALLOWANCES_PATH,
    label: 'Workspace allowances',
    element: (
      <HubAdminRoute description="You need the hub admin role to see and change workspace allowances.">
        <Suspense fallback={<div>Loading…</div>}>
          <AllowancesPage />
        </Suspense>
      </HubAdminRoute>
    ),
  },
]
