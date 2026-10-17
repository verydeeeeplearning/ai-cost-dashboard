'use client'

import type { SupplyChainFollowupDto } from '@/application/enterprise/dtos/supply-chain-followup'
import { ScreenPanel, ScreenTable } from './screen-primitives'
import { explainDecisionFollowupReason } from './decision-followup-reasons'
import {
  supplyChainCoverageLabels,
  supplyChainJointExplanation,
} from './supply-chain-display-labels'

type SupplyChainFollowupMetric = SupplyChainFollowupDto['result']['periodCost']

export function SupplyChainFollowupComparison({ view }: { readonly view: SupplyChainFollowupDto }) {
  const result = view.result
  const fixed = view.expectedEvaluation.document.result.rows.find(
    (row) => row.alternativeRevisionId === view.alternativeRevisionId,
  )
  const labor: SupplyChainFollowupMetric =
    result.labor.status === 'calculated'
      ? {
          status: 'calculated',
          expected: result.labor.baseline,
          actual: result.labor.actual,
          delta: result.labor.saved,
          unit: result.labor.unit,
        }
      : result.labor
  const rows: readonly (readonly [string, SupplyChainFollowupMetric])[] = [
    ['기간 제공 원가', result.periodCost],
    ['공동 충족 업무당 원가', result.unitCost],
    ['직접 관측한 공동 충족 업무 수', result.directJoint],
    ['공수 · 감소량', labor],
    ['현금 · 차이', result.cash],
  ]
  return (
    <ScreenPanel title="고정 예상과 실제 관측">
      <p>
        승인은 실제 적용이나 인과 효과를 보장하지 않습니다. 고정 예상과 같은 범위의 관측만
        비교합니다.
      </p>
      <p>
        관측 근거: {result.syntheticDependency ? '시연 입력 · 실제 고객 실측 아님' : '등록 자료'}.
      </p>
      <details>
        <summary>고정 평가의 기술 근거</summary>
        <p>
          고정 fingerprint: <code>{view.expectedEvaluation.document.fingerprint}</code>
        </p>
        <p>
          평가 ID: <code>{view.expectedEvaluation.id}</code>
        </p>
        <p>
          형식: <code>{view.expectedEvaluation.document.format}</code> · 버전{' '}
          {view.expectedEvaluation.document.version} · 엔진{' '}
          <code>{view.expectedEvaluation.document.engineVersion}</code>
        </p>
      </details>
      {fixed && (
        <p>
          고정 대안 원가 원값:{' '}
          {fixed.cost.status === 'calculated'
            ? `${fixed.cost.value.amount} ${fixed.cost.value.currency}`
            : '미확인'}{' '}
          · 범위 {supplyChainCoverageLabels[fixed.costCoverage]}
        </p>
      )}
      <p>{supplyChainJointExplanation}</p>
      <ScreenTable
        label="고정 예상과 실제 관측"
        headings={['항목', '고정 예상', '실제 관측', '차이', '확인 조건']}
      >
        {rows.map(([name, value]) => (
          <tr key={name}>
            <th scope="row">{name}</th>
            <td>{value.status === 'calculated' ? `${value.expected} ${value.unit}` : '미확인'}</td>
            <td>{value.status === 'calculated' ? `${value.actual} ${value.unit}` : '미확인'}</td>
            <td>{value.status === 'calculated' ? `${value.delta} ${value.unit}` : '미확인'}</td>
            <td>
              {value.status === 'unknown'
                ? explainDecisionFollowupReason(value.reasonCode)
                : '동일 범위 · 원값'}
            </td>
          </tr>
        ))}
      </ScreenTable>
      <p>
        평가 {result.actualCounts?.evaluated ?? '미확인'} · 직접 관측한 공동 충족{' '}
        {result.actualCounts?.jointPassed ?? '미확인'} · 누락{' '}
        {result.actualCounts?.missing ?? '미확인'}
      </p>
      {result.actual.providedCosts && (
        <p>
          제공 원가 원값: {result.actual.providedCosts.totalCost ?? '미확인'}{' '}
          {result.actual.providedCosts.currency} · 확인 부분합{' '}
          {result.actual.providedCosts.knownSubtotal ?? '미확인'} · 전체 TCA 보장 아님
        </p>
      )}
      {result.restrictionCodes.length > 0 && (
        <ul aria-label="관측 제한">
          {result.restrictionCodes.map((code) => (
            <li key={code}>{explainDecisionFollowupReason(code)}</li>
          ))}
        </ul>
      )}
      <p>
        공수 감소는 현금 절감과 별도로 표시합니다. 미래 지급 예상과 기간 배부액은 실제 현금으로
        전환하지 않습니다.
      </p>
    </ScreenPanel>
  )
}
