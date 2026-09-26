'use client'

import {
  READINESS_FIELDS,
  type OptionOverviewDto,
  type ReadinessDto,
  type ReadinessField,
} from '@/application/dtos/scenario-overview'
import {
  BOUNDARY_STATUS_LABELS,
  COMPONENT_LABELS,
  COPY,
  DATA_ENVIRONMENT_LABELS,
  PRICING_CONDITION_LABELS,
} from '@/presentation/copy'
import { formatSpeed, groupDigits } from '@/presentation/view-models/format'
import styles from './option-conditions-drawer.module.css'
import { SideDrawer } from './side-drawer'

interface OptionConditionsDrawerProps {
  readonly option: OptionOverviewDto
  readonly onClose: () => void
}

/** 비용 포함 범위를 표시하는 순서다. 산정 요소, 가격 포함 요소, 미포함 요소 순서로 나열한다. */
const BOUNDARY_ORDER = ['calculated', 'bundled', 'excluded'] as const

/**
 * 대안의 운영 준비 조건이다. 필요 인력, 도입 기간, 약정 기간, 최대 응답 속도를 원본 위치와 함께 표시하고, 값이
 * 없는 항목은 미확인으로 표시한다. 비교에 필요한 모델 목록, 처리 환경, 비용 포함 범위도 함께 보여준다.
 */
export function OptionConditionsDrawer({ option, onClose }: OptionConditionsDrawerProps) {
  const copy = COPY.readiness
  return (
    <SideDrawer title={copy.title(option.name)} onClose={onClose}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{copy.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{copy.itemColumn}</th>
            <th scope="col">{copy.valueColumn}</th>
            <th scope="col">{copy.sourceColumn}</th>
          </tr>
        </thead>
        <tbody>
          {READINESS_FIELDS.map((field) => (
            <ConditionRow
              key={field}
              label={copy.fields[field]}
              item={option.readiness[field]}
              format={(value) => readinessValue(field, value)}
              notes={field === 'commitmentMonths' ? pricingNote(option) : []}
            />
          ))}
          <ConditionRow
            label={copy.responseSpeed}
            item={option.responseSpeed}
            format={(value) => copy.speedValue(formatSpeed(value))}
            unknownNotes={option.kind === 'gpu' ? [copy.noCurve] : []}
          />
          <tr>
            <th scope="row">{copy.model}</th>
            <td colSpan={2}>{option.model}</td>
          </tr>
          <tr>
            <th scope="row">{copy.environment}</th>
            <td colSpan={2}>
              {DATA_ENVIRONMENT_LABELS[option.dataEnvironment] ?? option.dataEnvironment}
            </td>
          </tr>
          <tr>
            <th scope="row">{copy.boundary}</th>
            <td colSpan={2}>
              <ul className={styles.boundary}>
                {boundaryGroups(option).map((group) => (
                  <li key={group}>{group}</li>
                ))}
              </ul>
            </td>
          </tr>
        </tbody>
      </table>
      <p className={styles.note}>{copy.note}</p>
    </SideDrawer>
  )
}

interface ConditionRowProps {
  readonly label: string
  readonly item: ReadinessDto
  readonly format: (value: string) => string
  /** 값이 있을 때 원본 위치와 설명 다음에 표시하는 설명이다. */
  readonly notes?: readonly string[]
  /** 값이 없을 때 원본 위치와 설명 다음에 표시하는 설명이다. */
  readonly unknownNotes?: readonly string[]
}

/** 조건 한 행이다. 값이 있으면 원본 위치를, 값이 없으면 미확인과 관련 자료의 위치를 표시한다. */
function ConditionRow({ label, item, format, notes = [], unknownNotes = [] }: ConditionRowProps) {
  const copy = COPY.readiness
  const known = item.status === 'known'
  const details = [
    ...(item.sourceRef === undefined
      ? []
      : [known ? item.sourceRef : copy.related(item.sourceRef)]),
    ...(item.note === undefined ? [] : [item.note]),
    ...(known ? notes : unknownNotes),
  ]
  return (
    <tr>
      <th scope="row">{label}</th>
      <td className={known ? styles.value : styles.unknown}>
        {known ? format(item.value) : copy.unknown}
      </td>
      <td className={styles.source}>
        {details.map((detail) => (
          <span key={detail} className={styles.detail}>
            {detail}
          </span>
        ))}
      </td>
    </tr>
  )
}

function readinessValue(field: ReadinessField, value: string): string {
  if (field === 'commitmentMonths' && Number(value) === 0) {
    return COPY.readiness.noCommitment
  }
  return COPY.readiness.values[field](groupDigits(value))
}

/** 임대 대안의 약정 기간은 시나리오의 단가 조건으로 정하므로 단가 조건을 함께 표시한다. */
function pricingNote(option: OptionOverviewDto): string[] {
  const condition = option.pricingCondition
  return condition === undefined || condition === 'purchase'
    ? []
    : [COPY.readiness.byPricing(PRICING_CONDITION_LABELS[condition] ?? condition)]
}

function boundaryGroups(option: OptionOverviewDto): string[] {
  return BOUNDARY_ORDER.flatMap((status) => {
    const components = Object.entries(option.boundary)
      .filter(([, value]) => value === status)
      .map(([component]) => COMPONENT_LABELS[component] ?? component)
    return components.length === 0
      ? []
      : [
          COPY.readiness.boundaryGroup(
            BOUNDARY_STATUS_LABELS[status] ?? status,
            components.join(', '),
          ),
        ]
  })
}
