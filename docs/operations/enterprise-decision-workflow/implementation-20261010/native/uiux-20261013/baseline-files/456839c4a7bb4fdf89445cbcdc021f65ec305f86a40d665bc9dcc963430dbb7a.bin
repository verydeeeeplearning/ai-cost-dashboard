'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { PeriodDto } from '@/application/dtos/common'
import type { BudgetInput, BudgetMode } from '@/application/dtos/scenario-input'
import { COPY } from '@/presentation/copy'
import { compactDecimalText } from '@/presentation/view-models/decimal-text'
import styles from './budget-editor.module.css'

interface BudgetEditorProps {
  readonly budget?: BudgetInput
  readonly periods: readonly PeriodDto[]
  /** 예산 통화다. 기준정보 통화와 같다. */
  readonly currency: string
  /** 예산을 적용한다. undefined이면 예산을 삭제한다. */
  readonly onApply: (budget: BudgetInput | undefined) => void
  readonly onCancel: () => void
}

const AMOUNT_PATTERN = /^\d+(\.\d+)?$/

/** 예산 입력판이다. 누적 예산이나 기간별 예산을 입력하고, 0 이상의 숫자만 적용한다. */
export function BudgetEditor({ budget, periods, currency, onApply, onCancel }: BudgetEditorProps) {
  const copy = COPY.budgetEditor
  const [mode, setMode] = useState<BudgetMode>(budget?.mode ?? 'total')
  const [total, setTotal] = useState(budget?.mode === 'total' ? budget.total : '')
  const [amounts, setAmounts] = useState<Readonly<Record<string, string>>>(
    budget?.mode === 'periods' ? budget.periods : {},
  )
  const [submitted, setSubmitted] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  // 편집 영역은 핵심 지표 아래에 열리므로, 처음 열 때 첫 금액 칸으로 초점과 스크롤을 옮긴다.
  useEffect(() => {
    const first = form.current?.querySelector<HTMLInputElement>('input:not([type="radio"])')
    first?.focus()
    first?.scrollIntoView?.({ block: 'center' })
  }, [])

  const fields =
    mode === 'total'
      ? [{ key: 'total', label: copy.totalField(currency), value: total }]
      : periods.map((period) => ({
          key: period.periodId,
          label: copy.periodField(period.label, currency),
          value: amounts[period.periodId] ?? '',
        }))
  const invalid = new Set(
    fields.filter(({ value }) => normalize(value) === undefined).map(({ key }) => key),
  )

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    if (invalid.size > 0) {
      return
    }
    onApply(
      mode === 'total'
        ? { mode, currency, total: normalize(total) ?? '' }
        : {
            mode,
            currency,
            periods: Object.fromEntries(
              periods.map(({ periodId }) => [periodId, normalize(amounts[periodId] ?? '') ?? '']),
            ),
          },
    )
  }

  const change = (key: string, value: string) => {
    if (mode === 'total') {
      setTotal(value)
    } else {
      setAmounts((current) => ({ ...current, [key]: value }))
    }
  }

  return (
    <form ref={form} aria-label={copy.label} className={styles.editor} onSubmit={submit} noValidate>
      <fieldset className={styles.modes}>
        <legend className={styles.legend}>{copy.mode}</legend>
        {(['total', 'periods'] as const).map((item) => (
          <label key={item} className={styles.mode}>
            <input
              type="radio"
              name="budget-mode"
              value={item}
              checked={mode === item}
              onChange={() => setMode(item)}
            />
            {item === 'total' ? copy.total : copy.periods}
          </label>
        ))}
      </fieldset>
      <div className={styles.fields}>
        {fields.map((field) => (
          <AmountField
            key={`${mode}-${field.key}`}
            label={field.label}
            value={field.value}
            invalid={submitted && invalid.has(field.key)}
            onChange={(value) => change(field.key, value)}
          />
        ))}
      </div>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary}>
          {copy.apply}
        </button>
        {budget === undefined ? null : (
          <button type="button" className={styles.button} onClick={() => onApply(undefined)}>
            {copy.remove}
          </button>
        )}
        <button type="button" className={styles.button} onClick={onCancel}>
          {copy.cancel}
        </button>
      </div>
    </form>
  )
}

function AmountField({
  label,
  value,
  invalid,
  onChange,
}: {
  readonly label: string
  readonly value: string
  readonly invalid: boolean
  readonly onChange: (value: string) => void
}) {
  const id = useId()
  const errorId = `${id}-error`
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        className={styles.input}
        value={value}
        aria-invalid={invalid}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid ? (
        <span id={errorId} className={styles.error}>
          {COPY.budgetEditor.invalid}
        </span>
      ) : null}
    </div>
  )
}

/** 자릿수 구분 쉼표와 공백을 지운 10진 문자열이다. 0 이상의 숫자가 아니면 값이 없다. */
function normalize(text: string): string | undefined {
  const compact = compactDecimalText(text)
  return AMOUNT_PATTERN.test(compact) ? compact : undefined
}
