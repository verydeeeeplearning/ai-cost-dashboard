'use client'

import { useId, type ReactNode } from 'react'
import type {
  CalculationRecordDto,
  CostValueDto,
  EvidenceDto,
  EvidenceInputDto,
  MoneyDto,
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
import { formatMoneyFull, groupDigits } from '@/presentation/view-models/format'
import { ratioToPercent } from '@/presentation/view-models/percent'
import {
  evidenceSubjectName,
  type EvidenceSubjectNames,
} from '@/presentation/view-models/evidence-subject-names'
import { CostValueCell } from './cost-value-cell'
import styles from './evidence-drawer.module.css'
import { RecordLine } from './record-line'
import { SideDrawer } from './side-drawer'

/** 비율 단위의 입력값은 입력 패널과 같게 백분율로 표시한다. */
const RATIO_UNIT = 'ratio'

export interface EvidenceSection {
  readonly heading: string
  readonly cost: CostValueDto
  readonly evidence: readonly EvidenceDto[]
}

interface EvidenceDrawerProps {
  readonly names?: EvidenceSubjectNames
  readonly title: string
  /** 제목 아래에 표시하는 산식이다. 예를 들어 합계 차이의 계산식이다. */
  readonly note?: string
  readonly sections: readonly EvidenceSection[]
  readonly record: CalculationRecordDto
  readonly onClose: () => void
  /** 근거 다음에 표시하는 추가 내용이다. 예를 들어 측정과 가격의 출처다. */
  readonly children?: React.ReactNode
}

/**
 * 금액의 근거 보기다. 기간마다 금액을 계산한 산식, 입력값, 원본 위치, 계산 가정을 계산 순서대로 표시한다. 금액을
 * 표시 통화로 환산했으면 마지막 단계로 적용 환율과 항목별 환산 전 금액을 표시한다. 금액이 여러 개이면 금액마다
 * 반올림하므로, 표시 금액의 합이 합계와 최소 단위만큼 다를 수 있다고 안내한다.
 */
export function EvidenceDrawer({
  title,
  note,
  sections,
  record,
  onClose,
  names,
  children,
}: EvidenceDrawerProps) {
  return (
    <SideDrawer title={title} onClose={onClose}>
      {note === undefined ? null : <p className={styles.note}>{note}</p>}
      {sections.map((section) => (
        <Section key={section.heading} section={section} names={names} />
      ))}
      {record.conversion === undefined ? null : (
        <ConversionStep conversion={record.conversion} sections={sections} names={names} />
      )}
      {sections.length > 1 ? <p className={styles.rounding}>{COPY.evidence.roundingNote}</p> : null}
      {children}
      <RecordLine record={record} />
    </SideDrawer>
  )
}

function Section({
  section,
  names,
}: {
  readonly section: EvidenceSection
  readonly names?: EvidenceSubjectNames
}) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h3 id={headingId} className={styles.sectionHeading}>
        <span>{section.heading}</span>
        <CostValueCell cost={section.cost} />
      </h3>
      {section.evidence.map((evidence, index) => (
        <Evidence key={`${evidence.formulaId}-${index}`} evidence={evidence} names={names} />
      ))}
    </section>
  )
}

/**
 * 표시 통화 환산 단계다. 결과 금액은 기준정보 통화로 계산한 뒤 표시할 때 환산하므로, 적용 환율의 근거와 항목별
 * 환산 전 금액을 함께 보여준다.
 */
function ConversionStep({
  conversion,
  sections,
  names,
}: {
  readonly conversion: EvidenceDto
  readonly sections: readonly EvidenceSection[]
  readonly names?: EvidenceSubjectNames
}) {
  const headingId = useId()
  const copy = COPY.evidence
  const rows = sections.flatMap(({ heading, cost }) => {
    const shown = shownMoneyOf(cost)
    return shown?.original === undefined ? [] : [{ heading, shown, original: shown.original }]
  })
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h3 id={headingId} className={styles.sectionHeading}>
        <span>{copy.conversionHeading}</span>
      </h3>
      <Evidence evidence={conversion} names={names} />
      {rows.length === 0 ? null : (
        <table className={styles.inputs}>
          <caption className={styles.srOnly}>{copy.conversionAmounts}</caption>
          <thead>
            <tr>
              <th scope="col">{copy.nameColumn}</th>
              <th scope="col">{copy.originalColumn}</th>
              <th scope="col">{copy.shownColumn}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.heading}>
                <th scope="row">{row.heading}</th>
                <td className={styles.value}>{formatMoneyFull(row.original)}</td>
                <td className={styles.value}>{formatMoneyFull(row.shown)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** 화면에 표시한 금액이다. 산정 값은 금액이고, 미산정 값은 산정 부분 금액이다. */
function shownMoneyOf(cost: CostValueDto): MoneyDto | undefined {
  if (cost.status === 'calculated') {
    return cost.value
  }
  return cost.status === 'unknown' ? cost.knownPartial : undefined
}

function Evidence({
  evidence,
  names,
}: {
  readonly evidence: EvidenceDto
  readonly names?: EvidenceSubjectNames
}) {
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
              <th scope="row">{inputLabel(evidence.formulaId, input.name, names)}</th>
              <td className={styles.value} data-wrap="unit">
                {inputValue(input)}
              </td>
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

/** 대상이 있는 입력값은 산식 항목 이름과 기준정보의 대상 이름을 함께 표시한다. */
function inputLabel(formulaId: string, name: string, names?: EvidenceSubjectNames): string {
  const [base = name, subject] = name.split(':')
  const label = FORMULA_INPUT_LABELS[formulaId]?.[base] ?? EVIDENCE_INPUT_LABELS[base] ?? base
  return subject === undefined
    ? label
    : `${label} (${names ? evidenceSubjectName(names, subject) : subject})`
}

/**
 * 입력값과 단위다. 좁은 창에서는 숫자와 단위 사이에서만 줄을 바꾼다. 숫자와 단위를 한 줄로 고정하면 값 칸이 넓어져
 * 출처 칸의 셀 위치('Infra TCO!AE36' 등)가 중간에서 나뉘기 때문이다.
 */
function inputValue(input: EvidenceInputDto): ReactNode {
  const nowrap = (text: string) => <span className={styles.nowrap}>{text}</span>
  if (input.value === null) {
    return nowrap(COPY.evidence.missingValue)
  }
  if (input.unit === RATIO_UNIT) {
    return nowrap(`${ratioToPercent(input.value)}%`)
  }
  const digits = groupDigits(input.value)
  if (input.unit === undefined) {
    return nowrap(digits)
  }
  return (
    <>
      {nowrap(digits)}
      <wbr />
      {nowrap(UNIT_LABELS[input.unit] ?? ` ${input.unit}`)}
    </>
  )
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
