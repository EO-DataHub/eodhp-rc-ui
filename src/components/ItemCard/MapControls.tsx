import React from 'react'
import { EyeClosedIcon, EyeOpenIcon } from '@radix-ui/react-icons'
import { Flex, IconButton, Slider, Text, Tooltip } from '@radix-ui/themes'
import styles from './ItemCard.module.scss'

/** The round icon button of the item cards. */
export const ActionButton = React.forwardRef<
  HTMLButtonElement,
  {
    children: React.ReactNode
    onClick: () => void
    active?: boolean
    disabled?: boolean
    'aria-label'?: string
  } & Pick<
    React.ComponentPropsWithoutRef<'button'>,
    'onFocus' | 'onBlur' | 'onPointerMove' | 'onPointerLeave' | 'onPointerDown' | 'onPointerEnter'
  >
>(({ children, onClick, active, disabled, 'aria-label': ariaLabel, ...rest }, ref) => {
  return (
    <IconButton
      ref={ref}
      size="1"
      radius="full"
      variant="ghost"
      className={`${styles.iconButton} ${active ? styles.active : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      {...rest}
    >
      {children}
    </IconButton>
  )
})

ActionButton.displayName = 'ActionButton'

/** Shows or hides a layer on the map. */
export const VisibilityButton = ({
  visible,
  onToggle,
}: {
  visible: boolean
  onToggle: () => void
}) => (
  <ActionButton active={visible} onClick={onToggle} aria-label="Toggle visibility">
    <Tooltip content="Toggle visibility">{visible ? <EyeOpenIcon /> : <EyeClosedIcon />}</Tooltip>
  </ActionButton>
)

/** A labelled opacity slider from 0 to 1, as a group named "Opacity". */
export const OpacitySlider = ({
  value,
  defaultValue,
  onChange,
}: {
  /** Controlled value. Leave out and give defaultValue for an uncontrolled slider. */
  value?: number
  defaultValue?: number
  onChange: (opacity: number) => void
}) => (
  <Flex width="100%" gap="1" align="start" direction="column" role="group" aria-label="Opacity">
    <Text size="1" className={styles.text} aria-hidden>
      Opacity
    </Text>
    <Slider
      size="1"
      min={0}
      max={1}
      step={0.1}
      value={value === undefined ? undefined : [value]}
      defaultValue={defaultValue === undefined ? undefined : [defaultValue]}
      onValueChange={(next) => onChange(next[0])}
    />
  </Flex>
)

/** The tile error line of a layer, or nothing. */
export const TileErrorText = ({ message }: { message?: string }) =>
  message ? (
    <Text size="1" color="red">
      Map tiles failed to load: {message}
    </Text>
  ) : null
