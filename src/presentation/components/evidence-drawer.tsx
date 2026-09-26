'use client'

import { useEffect, useId, useRef } from 'react'
import type {
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  EvidenceInputDto,
} from '@/application/dtos/common'
import { USER_INPUT_SOURCE } from '@/application/dtos/common'
import {
  ASSUMPTION_LABELS,
  ASSUMPTION_VALUE_LABELS,
  COPY,
  EVIDENCE_INPUT_LABELS,
  FORMULA_INPUT_LABELS,
  FORMULA_LABELS,
  PRICING_CONDITION_LABELS,
  UNIT_LABELS,
} from '@/presentation/copy'
import { groupDigits } from '@/presentation/view-models/format'
import { ratioToPercent } from '@/presentation/view-models/percent'
import { CostValueCell } from './cost-value-cell'
import styles from './evidence-drawer.module.css'
import { RecordLine } from './record-line'

/** 비율 단위의 입력값은 입력 패널과 같게 백분율로 표시한다. */
const RATIO_UNIT = 'ratio'

export interface EvidenceSection {
  readonly heading: string
  readonly cost: CostValueDto
  readonly evidence: readonly EvidenceDto[]
}

interface EvidenceDrawerProps {
  readonly title: string
  /** 제목 아래에 표시하는 산식이다. 예를 들어 합계 차이의 계산식이다. */
  readonly note?: string
  readonly sections: readonly EvidenceSection[]
  readonly record: CalculationRecordDto
  readonly onClose: () => void
}

/**
 * 금액의 근거 보기다. 기간마다 금액을 계산한 산식, 입력값, 원본 위치, 계산 가정을 계산 순서대로 표시한다.
 * 열리면 닫기 버튼에 초점을 두고, 닫히면 열기 전에 초점이 있던 요소로 초점을 돌려준다.
 */
export function EvidenceDrawer({ title, note, sections, record, onClose }: EvidenceDrawerProps) {
  const titleId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const previous = document.activeElement
    closeRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previous instanceof HTMLElement) {
        previous.focus()
      }
    }
  }, [onClose])
  return (
    <div className={styles.backdrop}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.drawer}>
        <header className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button ref={closeRef} type="button" className={styles.close} onClick={onClose}>
            {COPY.evidence.close}
          </button>
        </header>
        {note === undefined ? null : <p className={styles.note}>{note}</p>}
        {sections.map((section) => (
          <Section key={section.heading} section={section} />
        ))}
        <RecordLine record={record} />
      </div>
    </div>
  )
}

function Section({ section }: { readonly section: EvidenceSection }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h3 id={headingId} className={styles.sectionHeading}>
        <span>{section.heading}</span>
        <CostValueCell cost={section.cost} />
      </h3>
      {section.evidence.map((evidence, index) => (
        <Evidence key={`${evidence.formulaId}-${index}`} evidence={evidence} />
      ))}
    </section>
  )
}

function Evidence({ evidence }: { readonly evidence: EvidenceDto }) {
  const formula = FORMULA_LABELS[evidence.formulaId]
  return (
    <article className={styles.evidence}>
      <h4 className={styles.formulaTitle}>{formula?.title ?? evidence.formulaId}</h4>
      {formula === undefined ? null : <p className={styles.formula}>{formula.formula}</p>}
      <table className={styles.inputs}>
        <caption className={styles.srOnly}>{COPY.evidence.inputs}</caption>
        <thead>
          <tr>
            <th scope="col">{COPY.evidence.nameColumn}</th>
            <th scope="col">{COPY.evidence.valueColumn}</th>
            <th scope="col">{COPY.evidence.sourceColumn}</th>
          </tr>
        </thead>
        <tbody>
          {evidence.inputs.map((input) => (
            <tr key={input.name}>
              <th scope="row">{inputLabel(evidence.formulaId, input.name)}</th>
              <td className={styles.value}>{inputValue(input)}</td>
              <td className={styles.source}>{sourceText(input.sourceRef)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {evidence.assumptions.length === 0 ? null : (
        <ul className={styles.assumptions} aria-label={COPY.evidence.assumptions}>
          {evidence.assumptions.map((assumption) => (
            <li key={assumption.code}>
              {ASSUMPTION_LABELS[assumption.code] ?? assumption.code}:{' '}
              {assumptionValue(assumption.value)}
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}

/** 'tokens:chat'처럼 대상 ID가 붙은 입력값은 이름과 대상 ID를 함께 표시한다. */
function inputLabel(formulaId: string, name: string): string {
  const [base = name, subject] = name.split(':')
  const label = FORMULA_INPUT_LABELS[formulaId]?.[base] ?? EVIDENCE_INPUT_LABELS[base] ?? base
  return subject === undefined ? label : `${label} (${subject})`
}

function inputValue(input: EvidenceInputDto): string {
  if (input.value === null) {
    return COPY.evidence.missingValue
  }
  if (input.unit === RATIO_UNIT) {
    return `${ratioToPercent(input.value)}%`
  }
  const unit = input.unit === undefined ? '' : (UNIT_LABELS[input.unit] ?? ` ${input.unit}`)
  return `${groupDigits(input.value)}${unit}`
}

function sourceText(sourceRef: string | undefined): string {
  if (sourceRef === undefined) {
    return COPY.evidence.computed
  }
  return sourceRef === USER_INPUT_SOURCE ? COPY.evidence.userInput : sourceRef
}

function assumptionValue(value: string): string {
  return PRICING_CONDITION_LABELS[value] ?? ASSUMPTION_VALUE_LABELS[value] ?? value
}
