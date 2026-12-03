import { Text } from '@radix-ui/themes'
import { formatArea } from '@/library/geoUtils'
import styles from './AreaTooltip.module.scss'

interface AreaTooltipProps {
  area: number | null
  position: { x: number; y: number } | null
  visible: boolean
  isDrawing?: boolean
}

export const AreaTooltip = ({ area, position, visible, isDrawing = false }: AreaTooltipProps) => {
  if (!visible || !position || area === null) {
    return null
  }

  return (
    <div
      className={styles.tooltip}
      data-drawing={isDrawing}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        transform: 'translate(-50%, -100%)',
      }}
    >
      <Text size="1" weight={isDrawing ? 'bold' : 'regular'}>
        {formatArea(area)}
      </Text>
    </div>
  )
}
