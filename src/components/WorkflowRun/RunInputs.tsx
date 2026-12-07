import React, { useId } from 'react'
import { Checkbox, DataList, Flex, Text, TextField } from '@radix-ui/themes'
import type { WorkflowRun } from '@/hooks/useWorkflowRun'
import {
  getHubInputs,
  getUserInputs,
  hasAreaInput,
  inputLabel,
  isAreaRequired,
  isDateInput,
  isDateRangeInput,
  isRequiredInput,
  joinDateRange,
  splitDateRange,
} from '@/library/workflowRunInputs'
import { AreaPreview } from './AreaPreview'
import styles from './WorkflowRun.module.scss'

/** The inputs of a run: what is set automatically, the area of interest and the fields the user sets. */
export const RunInputs: React.FC<{ run: WorkflowRun }> = ({ run }) => {
  const idPrefix = useId()
  const { inputs, values, setValue, hubValueText, aoi: area, includeAoi, setIncludeAoi } = run
  const hubInputs = getHubInputs(inputs)
  const userInputs = getUserInputs(inputs)
  const areaRequired = isAreaRequired(inputs)

  return (
    <Flex direction="column" gap="4">
      {hubInputs.length > 0 && (
        <Flex direction="column" gap="2">
          <Flex direction="column" gap="1">
            <Text size="2" weight="medium">
              Set automatically
            </Text>
            <Text size="1" color="gray">
              The site fills these in for you.
            </Text>
          </Flex>
          <DataList.Root>
            {hubInputs.map(([key, def]) => (
              <DataList.Item key={key}>
                <DataList.Label>{inputLabel(key, def)}</DataList.Label>
                <DataList.Value>{hubValueText(key, def)}</DataList.Value>
              </DataList.Item>
            ))}
          </DataList.Root>
        </Flex>
      )}

      {hasAreaInput(inputs) && (
        <Flex direction="column" gap="2">
          <Text as="label" size="2">
            <Flex gap="2" align="center">
              <Checkbox
                checked={!!area && includeAoi}
                disabled={!area}
                onCheckedChange={(checked) => setIncludeAoi(checked === true)}
              />
              Only run on my area of interest
            </Flex>
          </Text>
          {area ? (
            <>
              {!includeAoi && (
                <Text size="1" color="gray">
                  {areaRequired
                    ? 'This workflow needs an area. Tick the box to include yours.'
                    : 'Runs on the full scene.'}
                </Text>
              )}
              <AreaPreview area={area} />
            </>
          ) : (
            <Text size="1" color="gray">
              {areaRequired
                ? 'This workflow needs an area. Draw one on the map to continue.'
                : 'Draw an area on the map to run on just that area. Without one, it runs on the full scene.'}
            </Text>
          )}
        </Flex>
      )}

      {userInputs.map(([key, def]) => {
        const id = `${idPrefix}-${key}`
        if (isDateRangeInput(def)) {
          const [start, end] = splitDateRange(values[key] ?? '')
          return (
            <fieldset key={key} className={styles.dateRange}>
              <Text size="2" weight="medium" asChild>
                <legend>{inputLabel(key, def)}</legend>
              </Text>
              {def.description && (
                <Text size="1" color="gray">
                  {def.description}
                </Text>
              )}
              <Flex gap="3" align="end">
                <div className={styles.formField}>
                  <Text as="label" htmlFor={`${id}-start`} size="1" color="gray">
                    From
                  </Text>
                  <TextField.Root
                    id={`${id}-start`}
                    type="date"
                    value={start}
                    max={end || undefined}
                    onChange={(e) => setValue(key, joinDateRange(e.target.value, end))}
                    size="2"
                  />
                </div>
                <div className={styles.formField}>
                  <Text as="label" htmlFor={`${id}-end`} size="1" color="gray">
                    To
                  </Text>
                  <TextField.Root
                    id={`${id}-end`}
                    type="date"
                    value={end}
                    min={start || undefined}
                    onChange={(e) => setValue(key, joinDateRange(start, e.target.value))}
                    size="2"
                  />
                </div>
              </Flex>
              {!!start !== !!end && (
                <Text size="1" color="red">
                  {isRequiredInput(def) ? 'Set both dates.' : 'Set both dates, or neither.'}
                </Text>
              )}
            </fieldset>
          )
        }
        return (
          <div key={key} className={styles.formField}>
            <Text as="label" htmlFor={id} size="2" weight="medium">
              {inputLabel(key, def)}
            </Text>
            {def.description && (
              <Text size="1" color="gray">
                {def.description}
              </Text>
            )}
            <TextField.Root
              id={id}
              type={def.type === 'number' ? 'number' : isDateInput(def) ? 'date' : 'text'}
              value={values[key] ?? ''}
              onChange={(e) => setValue(key, e.target.value)}
              size="2"
            />
          </div>
        )
      })}
    </Flex>
  )
}
