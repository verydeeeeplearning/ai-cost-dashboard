import { render, screen, within } from '@testing-library/react'
import { expect, it } from 'vitest'
import { SupplyChainFollowupComparison } from '@/presentation/enterprise/supply-chain-followup-comparison'
import type { SupplyChainFollowupDto } from '@/application/enterprise/dtos/supply-chain-followup'
import { supplyChainFollowupFixture } from '../../../support/supply-chain-followup-fixture'
import { decisionFollowupFixture } from '../../../support/decision-followup-fixture'

async function fixture(): Promise<SupplyChainFollowupDto> {
  const f = await supplyChainFollowupFixture(),
    legacy = decisionFollowupFixture()
  const result: SupplyChainFollowupDto['result'] = {
    format: 'ai-cost-dashboard/token-supply-chain-followup',
    version: 1,
    expected: { result: null, providedCosts: null },
    actual: {
      result: null,
      providedCosts: null,
      billing: { closed: null, allPaidAttemptsConfirmed: null, observedAt: null },
      appliedConfiguration: null,
    },
    application: {
      ...legacy.execution,
      observation: { ...legacy.execution.observation, outcome: 'applied' },
      coverage: { ...legacy.execution.coverage, appliedCount: '100' },
      appliedRatio: '1',
    },
    periodCost: { status: 'calculated', expected: '12', actual: '0', delta: '-12', unit: 'KRW' },
    unitCost: { status: 'unknown', reasonCode: 'ZERO_ACCEPTED_DENOMINATOR' },
    directJoint: { status: 'calculated', expected: '1', actual: '0', delta: '-1', unit: 'item' },
    actualCounts: { evaluated: '2', jointPassed: '0', missing: '0' },
    labor: { status: 'unknown', reasonCode: 'MEASUREMENT_DATASET_MISSING' },
    redeployment: { status: 'unknown', reasonCode: 'MEASUREMENT_DATASET_MISSING' },
    cash: { status: 'unknown', reasonCode: 'CASH_OBSERVATION_MISSING' },
    restrictionCodes: [],
    actualSourceRefs: [],
    syntheticDependency: true,
    requiresCurrentAccessCheck: true,
    claimEligibility: { causalEffect: false, realizedSavings: false, financeConfirmed: false },
  }
  return {
    format: 'ai-cost-dashboard/token-supply-chain-followup-view',
    version: 1,
    expectedEvaluation: f.stored,
    alternativeRevisionId: f.request.alternativeRevisionId,
    result,
    requiresCurrentAccessCheck: true,
  }
}
it('server 원값의 0과 미확인 단위원가·현금을 구분하고 인과 효과를 주장하지 않습니다', async () => {
  render(<SupplyChainFollowupComparison view={await fixture()} />)
  const table = screen.getByRole('table', { name: '고정 예상과 실제 관측' })
  const money = within(table).getByRole('row', { name: /기간 제공 원가/ })
  expect(money).toHaveTextContent('0')
  expect(within(table).getByRole('row', { name: /공동 충족 업무당 원가/ })).toHaveTextContent(
    '미확인',
  )
  expect(within(table).getByRole('row', { name: /현금/ })).toHaveTextContent('미확인')
  expect(screen.getByText(/승인은 실제 적용이나 인과 효과를 보장하지 않습니다/)).toBeInTheDocument()
})
it('고정 fingerprint·모드·부분 적용 제한과 평가·공동 충족·누락 수를 읽을 수 있습니다', async () => {
  const f = await fixture()
  render(
    <SupplyChainFollowupComparison
      view={{
        ...f,
        result: {
          ...f.result,
          restrictionCodes: ['PARTIAL_APPLICATION'],
          periodCost: { status: 'unknown', reasonCode: 'PARTIAL_APPLICATION' },
        },
      }}
    />,
  )
  expect(screen.getByText(f.expectedEvaluation.document.fingerprint)).toBeInTheDocument()
  expect(screen.getByText(/관측 근거: 시연 입력.*실제 고객 실측 아님/)).toBeInTheDocument()
  expect(screen.getAllByText('대상 일부에만 적용한 결과입니다.').length).toBeGreaterThan(0)
  expect(screen.getByText(/평가 2.*공동 충족 0.*누락 0/)).toBeInTheDocument()
})
it('적용·관측이 없으면 예상 문서를 보존한 채 누락 수를 0으로 채우지 않습니다', async () => {
  const f = await fixture()
  const missing: SupplyChainFollowupDto = {
    ...f,
    result: {
      ...f.result,
      application: null,
      actualCounts: null,
      periodCost: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
      directJoint: { status: 'unknown', reasonCode: 'APPLICATION_OBSERVATION_MISSING' },
    },
  }
  render(<SupplyChainFollowupComparison view={missing} />)
  expect(screen.getByText(/평가 미확인.*공동 충족 미확인.*누락 미확인/)).toBeInTheDocument()
  expect(screen.getByText(f.expectedEvaluation.document.fingerprint)).toBeInTheDocument()
})

it('D04의 적용 범위·청구 종료·직접 공동 결과 미확인을 다음 확인 조건으로 설명합니다', async () => {
  const f = await fixture()
  render(
    <SupplyChainFollowupComparison
      view={{
        ...f,
        result: {
          ...f.result,
          periodCost: { status: 'unknown', reasonCode: 'APPLICATION_COVERAGE_UNFIXED' },
          unitCost: { status: 'unknown', reasonCode: 'BILLING_CLOSURE_UNKNOWN' },
          directJoint: { status: 'unknown', reasonCode: 'DIRECT_JOINT_COVERAGE_INCOMPLETE' },
          restrictionCodes: ['COMPARISON_PRECEDES_APPLICATION'],
        },
      }}
    />,
  )
  const table = screen.getByRole('table', { name: '고정 예상과 실제 관측' })
  expect(within(table).getByRole('row', { name: /기간 제공 원가/ })).toHaveTextContent(
    '실제 적용 범위가 아직 고정되지 않았습니다.',
  )
  expect(within(table).getByRole('row', { name: /공동 충족 업무당 원가/ })).toHaveTextContent(
    '청구가 종료됐는지 아직 확인되지 않았습니다.',
  )
  expect(within(table).getByRole('row', { name: /직접 관측한 공동 충족/ })).toHaveTextContent(
    '같은 모집단 전체의 공동 통과 결과가 아직 확인되지 않았습니다.',
  )
  expect(screen.getByText('비교 기간에 적용 전 구간이 포함되어 있습니다.')).toBeInTheDocument()
  expect(table).not.toHaveTextContent('APPLICATION_COVERAGE_UNFIXED')
  expect(table).not.toHaveTextContent('BILLING_CLOSURE_UNKNOWN')
})
