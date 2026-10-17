import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DecisionSupplyChainComparison } from '@/app/enterprise/decision-supply-chain-comparison'
import type { SupplyChainComparisonDto } from '@/application/enterprise/dtos/supply-chain-comparison'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'

const value = (): SupplyChainComparisonDto => ({
  format: 'ai-cost-dashboard/token-supply-chain-comparison',
  version: 1,
  engineVersion: 'token-supply-chain/1',
  context: {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    caseId: caseRevision.entityId,
    caseRevisionId: caseRevision.id,
    period: caseRevision.period,
    costBasis: 'period_cost',
    currency: 'KRW',
  },
  sourceManifest: {
    caseRevisionId: caseRevision.id,
    casePayloadHash: caseRevision.payloadHash,
    alternatives: [],
    publicEvidence: [],
    resultBindings: [],
    observationSources: [],
    capacity: null,
  },
  sourceManifestHash: 'a'.repeat(64),
  projectionHash: 'b'.repeat(64),
  availability: 'partial',
  syntheticDependency: true,
  selectionRecommended: false,
  requiresCurrentAccessCheck: true,
  publicEvidence: [],
  capacity: null,
  contractCash: null,
  actions: { freezeForReview: true, selectionRequiresCurrentRecheck: true },
  rows: [6, 8].map((id) => ({
    alternativeRevisionId: makeAlternative(id).id,
    name: id === 6 ? '확인된 기준안' : '미확인 후보',
    cost:
      id === 6
        ? { status: 'calculated', value: { amount: '0', currency: 'KRW' } }
        : { status: 'unknown', reasonCode: 'COST_FIELDS_MISSING', missingFields: ['human_review'] },
    costCoverage: 'full_tca',
    providedCosts: null,
    quality: null,
    resultBinding: null,
    counts: null,
    checks: [
      {
        condition: 'quality',
        state: id === 6 ? 'fail' : 'unknown',
        basis: 'synthetic',
        reason: '필수 QA 확인',
      },
    ],
    requiredConstraints: [],
    eligibility: id === 6 ? 'excluded' : 'pending_validation',
    executionEligible: false,
    unitCost: null,
    rank: null,
    missingEvidence: ['registered_result'],
    capacity: [],
  })),
})

type ProvidedCosts = NonNullable<SupplyChainComparisonDto['rows'][number]['providedCosts']>
const providedCosts = (changes: Partial<ProvidedCosts> = {}): ProvidedCosts => ({
  context: {
    organizationId: caseRevision.organizationId,
    dataMode: 'demo',
    serviceKey: 'support',
    period: caseRevision.period,
    populationId: 'roots',
    cohortId: 'cohort-v1',
    configurationKey: 'config-v1',
    definitionKey: 'completion',
    unit: 'request',
  },
  costScope: 'provided_records_and_declared_components',
  currency: 'USD',
  costBasis: 'period_cost',
  valueStatus: 'calculated',
  knownSubtotal: '5',
  totalCost: '5',
  nativeSubtotals: [{ currency: 'USD', amount: '5' }],
  jointAccepted: '2',
  unitCost: '2.5',
  denominatorReason: null,
  reasons: [],
  reconciliationDelta: '-0.2',
  attribution: 'partial',
  evidenceKind: 'synthetic',
  syntheticDependency: true,
  sourceRefs: [
    {
      sourceId: 'fixture-billing',
      sourceRecordKey: 'invoice',
      sourceRevision: 'v1',
      payloadHash: 'c'.repeat(64),
    },
  ],
  requiresCurrentAccessCheck: true,
  ...changes,
})
const withProvidedCosts = (costs: ProvidedCosts): SupplyChainComparisonDto => {
  const base = value()
  return {
    ...base,
    context: { ...base.context, currency: 'USD' },
    rows: base.rows.map((row, index) =>
      index === 1 ? { ...row, providedCosts: costs, costCoverage: 'unknown' } : row,
    ),
  }
}

describe('서버 공급망 비교표·근거·다음 행동', () => {
  it('표보다 앞에서 판단 범위와 미확인 조건을 읽고 해당 대안 근거를 엽니다', async () => {
    const source = value()
    const before = structuredClone(source)
    render(<DecisionSupplyChainComparison value={source} canFreeze onFreeze={vi.fn()} />)
    const summary = screen.getByRole('region', { name: '현재 확인된 범위' })
    const blockers = screen.getByRole('region', { name: '판단을 막는 조건' })
    const next = screen.getByRole('region', { name: '다음 확인' })
    const table = screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    expect(summary.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary).toHaveTextContent('해당 조건에서 확인 0개')
    expect(summary).toHaveTextContent('필수 조건 미충족 1개')
    expect(summary).toHaveTextContent('조건 확인 필요 1개')
    expect(blockers).toHaveTextContent('품질 미충족')
    expect(blockers).toHaveTextContent('품질 미확인')
    await userEvent.click(
      within(next).getByRole('button', { name: '미확인 후보 조건과 근거 보기' }),
    )
    expect(screen.getByRole('dialog', { name: '미확인 후보 · 조건과 근거' })).toBeInTheDocument()
    expect(source).toEqual(before)
  })
  it('확인된 판정이어도 누락 근거와 부분 비용·순위 미제공의 경계를 유지합니다', () => {
    const source = value()
    const supplied: SupplyChainComparisonDto = {
      ...source,
      rows: [
        {
          ...source.rows[0]!,
          eligibility: 'eligible',
          checks: [],
          costCoverage: 'direct_only',
          cost: {
            status: 'unknown',
            reasonCode: 'PARTIAL',
            missingFields: ['human'],
            knownPartial: { amount: '3', currency: 'KRW' },
          },
          missingEvidence: ['same_population_cost'],
        },
      ],
    }
    render(<DecisionSupplyChainComparison value={supplied} canFreeze={false} onFreeze={vi.fn()} />)
    expect(screen.getByRole('region', { name: '판단을 막는 조건' })).toHaveTextContent(
      '동일 범위의 비용·결과 근거 확인',
    )
    expect(screen.getByRole('region', { name: '현재 확인된 범위' })).toHaveTextContent(
      '비용 포함 범위가 다르면 총원가 순위로 비교하지 않습니다.',
    )
    expect(screen.queryByText(/동등 전체 원가 순위/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '검토안 고정' })).toHaveAccessibleDescription(
      '고정할 수 있는 최신 분석 결과를 확인하세요.',
    )
  })
  it('새 projection으로 바뀌면 이전 요약에서 연 상세를 닫습니다', async () => {
    const source = value()
    const { rerender } = render(
      <DecisionSupplyChainComparison value={source} canFreeze onFreeze={vi.fn()} />,
    )
    await userEvent.click(
      within(screen.getByRole('region', { name: '다음 확인' })).getByRole('button', {
        name: '미확인 후보 조건과 근거 보기',
      }),
    )
    rerender(
      <DecisionSupplyChainComparison
        value={{ ...source, projectionHash: 'c'.repeat(64) }}
        canFreeze
        onFreeze={vi.fn()}
      />,
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  it('전체 TCA가 미확인이어도 등록 제공원가 5와 직접 공동 결과 2의 서버 단가 2.5를 표시합니다', async () => {
    render(
      <DecisionSupplyChainComparison
        value={withProvidedCosts(providedCosts())}
        canFreeze
        onFreeze={vi.fn()}
      />,
    )
    const table = screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    const candidate = within(table).getByRole('row', { name: /미확인 후보/ })
    expect(within(candidate).getByText('등록 제공원가: 5 USD')).toBeInTheDocument()
    expect(within(candidate).getByText('제공 범위 공동 단가: 2.5 USD/요청')).toBeInTheDocument()
    expect(within(candidate).getByText('비용 범위 미확인')).toBeInTheDocument()
    expect(within(candidate).getByText('동등 결과 단가 미확인')).toBeInTheDocument()
    expect(within(candidate).queryByText(/동등 전체 원가 순위/)).not.toBeInTheDocument()
    await userEvent.click(within(candidate).getByRole('button', { name: '조건과 근거 보기' }))
    const detail = screen.getByRole('region', { name: '등록 제공원가' })
    expect(detail).toHaveTextContent('확인된 부분합5 USD')
    expect(detail).toHaveTextContent('직접 공동 분모2 요청')
    expect(detail).toHaveTextContent('원 통화 부분합5 USD')
    expect(detail).toHaveTextContent('청구 대사 차이-0.2 USD')
    expect(detail).toHaveTextContent('상세 원인 일부 미확인')
    expect(detail).toHaveTextContent('roots')
    expect(detail).toHaveTextContent('cohort-v1')
    expect(detail).toHaveTextContent('config-v1')
    expect(detail).toHaveTextContent('전체 TCA')
  })

  it.each([
    { joint: '0', reason: 'ZERO_ACCEPTED_DENOMINATOR', label: '0 요청' },
    { joint: null, reason: 'DIRECT_JOINT_REQUIRED', label: '미확인' },
  ])(
    '직접 공동 분모를 요청 수나 0 단가로 대체하지 않습니다: $joint',
    async ({ joint, reason, label }) => {
      render(
        <DecisionSupplyChainComparison
          value={withProvidedCosts(
            providedCosts({ jointAccepted: joint, unitCost: null, denominatorReason: reason }),
          )}
          canFreeze
          onFreeze={vi.fn()}
        />,
      )
      const candidate = within(
        screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
      ).getByRole('row', { name: /미확인 후보/ })
      expect(within(candidate).getByText('등록 제공원가: 5 USD')).toBeInTheDocument()
      expect(within(candidate).getByText('제공 범위 공동 단가: 미확인')).toBeInTheDocument()
      expect(
        within(candidate).queryByText('제공 범위 공동 단가: 0 USD/요청'),
      ).not.toBeInTheDocument()
      await userEvent.click(within(candidate).getByRole('button', { name: '조건과 근거 보기' }))
      const detail = screen.getByRole('region', { name: '등록 제공원가' })
      expect(detail).toHaveTextContent('직접 공동 분모' + label)
      expect(detail).toHaveTextContent(reason)
    },
  )

  it('부분 자료는 확인된 부분합과 원 통화를 표시하고 미확인 제공원가·청구 대사를 0으로 채우지 않습니다', async () => {
    const partial = providedCosts({
      valueStatus: 'partial',
      totalCost: null,
      unitCost: null,
      nativeSubtotals: [
        { currency: 'USD', amount: '5' },
        { currency: 'KRW', amount: '0' },
      ],
      reconciliationDelta: null,
      reasons: ['BILLING_COVERAGE_PARTIAL', 'FIXED_FX_REQUIRED'],
    })
    render(
      <DecisionSupplyChainComparison
        value={withProvidedCosts(partial)}
        canFreeze
        onFreeze={vi.fn()}
      />,
    )
    const candidate = within(
      screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' }),
    ).getByRole('row', { name: /미확인 후보/ })
    expect(within(candidate).getByText('등록 제공원가: 미확인')).toBeInTheDocument()
    expect(within(candidate).getByText('확인된 부분합: 5 USD')).toBeInTheDocument()
    await userEvent.click(within(candidate).getByRole('button', { name: '조건과 근거 보기' }))
    const detail = screen.getByRole('region', { name: '등록 제공원가' })
    expect(detail).toHaveTextContent('제공 범위 일부 미확인')
    expect(detail).toHaveTextContent('원 통화 부분합5 USD · 0 KRW')
    expect(detail).toHaveTextContent('청구 대사 차이미확인')
    expect(detail).toHaveTextContent('BILLING_COVERAGE_PARTIAL')
    expect(detail).not.toHaveTextContent('등록 제공원가0 USD')
  })

  it('같은 표에서 실제 0원·미확인 비용·분리 조건을 읽고 미확인 품질을 0%로 만들지 않습니다', () => {
    render(<DecisionSupplyChainComparison value={value()} canFreeze onFreeze={vi.fn()} />)
    const table = screen.getByRole('table', { name: '같은 업무의 공급망 대안 비교' })
    const baseline = within(table).getByRole('row', { name: /확인된 기준안/ })
    expect(within(baseline).getByText('₩0')).toBeInTheDocument()
    expect(within(baseline).getByText('필수 조건 미충족')).toBeInTheDocument()
    const candidate = within(table).getByRole('row', { name: /미확인 후보/ })
    expect(within(candidate).getByText('조건 확인 필요')).toBeInTheDocument()
    expect(screen.queryByText('0%')).not.toBeInTheDocument()
    expect(screen.getByText('합성 자료에 의존한 검토')).toBeInTheDocument()
  })
  it('필수 unknown은 검토용으로 표시하고 편집 후 옛 결과의 고정은 비활성 사유를 보입니다', async () => {
    const freeze = vi.fn()
    render(
      <DecisionSupplyChainComparison
        value={value()}
        canFreeze={false}
        freezeReason="안건 개정이 바뀌었습니다. 다시 분석하세요."
        onFreeze={freeze}
      />,
    )
    expect(screen.getByRole('button', { name: '검토안 고정' })).toBeDisabled()
    expect(screen.getByText('안건 개정이 바뀌었습니다. 다시 분석하세요.')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: '조건과 근거 보기' })[0]!)
    const detail = screen.getByRole('dialog', { name: '확인된 기준안 · 조건과 근거' })
    expect(within(detail).getByText('필수 QA 확인')).toBeInTheDocument()
    expect(freeze).not.toHaveBeenCalled()
  })
  it('미지원 버전을 구형 비교표로 조용히 읽지 않습니다', () => {
    render(
      <DecisionSupplyChainComparison
        value={{ ...value(), version: 2 } as unknown as SupplyChainComparisonDto}
        canFreeze
        onFreeze={vi.fn()}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('지원하지 않는 비교 형식')
    expect(screen.queryByRole('button', { name: '검토안 고정' })).not.toBeInTheDocument()
  })
  it('공급 조건·향후 지급·공개 지표를 고정 원값과 범위로 보여주고 지급 부분집합을 더하지 않습니다', () => {
    const base = value(),
      zero = { status: 'calculated' as const, value: { amount: '0', currency: 'KRW' } }
    const missing = {
      status: 'unknown' as const,
      reasonCode: 'PAYMENT_NOT_REGISTERED',
      missingFields: ['payment'],
    }
    const supplied: SupplyChainComparisonDto = {
      ...base,
      rows: base.rows.map((row, i) =>
        i
          ? row
          : {
              ...row,
              capacity: [
                {
                  scenarioId: 'scenario-1',
                  sourceHash: 'c'.repeat(64),
                  costs: null,
                  sourceRef: {
                    scope: 'organization',
                    organizationId: base.context.organizationId,
                    dataMode: 'demo',
                    dataType: 'synthetic_fixture',
                    revisionId: makeAlternative(6).id,
                    applicabilityRevisionId: makeAlternative(8).id,
                  },
                  evaluation: {
                    id: row.alternativeRevisionId,
                    mode: 'batch',
                    eligibility: 'pending_validation',
                    executionEligible: false,
                    sizing: {
                      status: 'unknown',
                      reasonCode: 'GOODPUT_NOT_REGISTERED',
                      physicalChipsPerReplica: null,
                      requiredReplicas: null,
                      requiredPhysicalChips: null,
                      provisionedPhysicalChips: null,
                      billableHours: null,
                    },
                    allocation: {
                      state: 'unknown',
                      allocatedPhysicalChips: null,
                      shortfallPhysicalChips: null,
                    },
                    deadline: { state: 'unknown', reasonCode: 'DEADLINE_NOT_REGISTERED' },
                    technicalTail: null,
                    technicalTailState: 'unknown',
                    recovery: { independence: 'not_established', commonFailureDomains: [] },
                  },
                },
              ],
            },
      ),
      contractCash: {
        futureCash: {
          keep: zero,
          change: missing,
          incrementalOutflow: missing,
          cashSavings: missing,
        },
        paymentSubsets: { initial: zero, transition: zero, dual_operation: zero },
        allocatedPeriodCostChange: null,
        syntheticDependency: true,
        realizedSavings: false,
      },
      publicEvidence: [
        {
          id: 'public-1',
          sourceKey: 'metr',
          snapshotId: 'snapshot-1',
          snapshotHash: 'e'.repeat(64),
          sourceRecordKey: 'record-1',
          metric: 'time_horizon',
          value: null,
          low: '10',
          high: '20',
          unit: 'minute',
          conditions: { successProbability: '0.5' },
          attribution: '공개 고정 지표',
          permittedUses: ['internal_report'],
        },
      ],
    }
    render(<DecisionSupplyChainComparison value={supplied} canFreeze onFreeze={vi.fn()} />)
    const capacity = screen.getByRole('table', { name: '등록 공급 조건과 물리자원' })
    expect(within(capacity).getByText('배치')).toBeInTheDocument()
    expect(within(capacity).queryByText('0개')).not.toBeInTheDocument()
    expect(screen.getByRole('table', { name: '향후 지급과 기간 원가' })).toHaveTextContent(
      '현금 절감 미확인',
    )
    expect(
      screen.getByText(
        '초기·전환·병행 지급은 향후 지급의 부분집합이며 합계에 다시 더하지 않습니다.',
      ),
    ).toBeInTheDocument()
    const publicTable = screen.getByRole('table', { name: '고정 공개 지표와 적용 조건' })
    expect(publicTable).toHaveTextContent('10 ~ 20 minute')
    expect(publicTable).toHaveTextContent('successProbability: 0.5')
    expect(publicTable).toHaveTextContent('값 미확인')
  })
})
