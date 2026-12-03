import { Badge } from '@radix-ui/themes'
import type { ProcessRecord } from '@/types'

export const ProcessTypeBadge = ({ process }: { process: ProcessRecord }) =>
  process.properties.type === 'workflow' ? (
    <Badge color="blue">Workflow</Badge>
  ) : (
    <Badge color="orange">Notebook</Badge>
  )
