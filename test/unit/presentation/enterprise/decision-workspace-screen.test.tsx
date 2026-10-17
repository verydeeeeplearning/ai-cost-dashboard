import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import {
  DecisionWorkspaceDetail,
  DecisionWorkspaceScreen,
} from '@/presentation/enterprise/decision-workspace-screen'
import { decisionWorkspaceScreenFixture } from '../../../support/decision-workspace-screen'

describe('안건 검토의 고정 그래프 화면', () => {
  it('표시 순서의 첫 비교 제한을 정확한 대안의 읽기 근거로 연결합니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const first = view.table[0]!
    const second = view.table[1]!
    const details = vi.fn()
    render(
      <DecisionWorkspaceScreen
        view={{
          ...view,
          table: [
            {
              ...first,
              claimEligibility: { ...first.claimEligibility, directCostComparison: true },
            },
            {
              ...second,
              claimEligibility: { ...second.claimEligibility, directCostComparison: false },
              comparability: { ...second.comparability, differences: ['CURRENCY_DIFFERENT'] },
            },
          ],
        }}
        busy={false}
        onEvaluate={vi.fn()}
        onDetails={details}
      />,
    )
    const action = screen.getByRole('button', { name: 'API 구성 개선 비교 제한의 비용 근거 보기' })
    expect(action.parentElement?.textContent).toContain('통화가 안건과 다릅니다.')
    fireEvent.click(action)
    expect(details).toHaveBeenCalledWith('G03', second.pointId)
    const costRow = screen.getByRole('button', { name: '현행 상담 지원 비용 근거' })
    expect(within(costRow).getByText('비용 근거 보기')).toBeTruthy()
    fireEvent.click(costRow)
    expect(details).toHaveBeenLastCalledWith('G03', first.pointId)
  })
  it('전체 비용 순위가 있으면 비교 불가 경고의 읽기 행동을 추가하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    render(
      <DecisionWorkspaceScreen
        view={{
          ...view,
          summary: { ...view.summary, fullTcaRanking: [[view.table[0]!.alternativeRevisionId]] },
        }}
        busy={false}
        onEvaluate={vi.fn()}
        onDetails={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /비교 제한의 비용 근거 보기/ })).toBeNull()
  })
  it('비용·품질 비교 뒤에 공개 자료와 모델 설정을 접힌 상세로 둡니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const { container } = render(
      <DecisionWorkspaceScreen
        view={view}
        busy={false}
        onEvaluate={vi.fn()}
        onDetails={vi.fn()}
        modelCosts={<p>공개 설정 근거</p>}
      />,
    )
    const disclosure = screen.getByText('공개 자료·임금·GPU·전력 설정').closest('details')!
    expect(disclosure).not.toBeNull()
    expect(disclosure.hasAttribute('open')).toBe(false)
    const comparison = container.querySelector('#decision-comparison')!
    expect(
      comparison.compareDocumentPosition(disclosure) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
  it('모델 부분 비용을 전체 비용 경계가 확인된 것으로 표시하지 않습니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const point = {
      ...view.table[0]!,
      coverage: 'full_tca' as const,
      modelCostOrigin: {
        alternativeRevisionId: view.table[0]!.alternativeRevisionId,
        sourceEvaluationRunId: view.context.evaluationRunId,
        modelSourceManifestHash: 'a'.repeat(64),
        purpose: 'conditional_operating_estimate' as const,
        unclassifiedFixedCost: { amount: '1400000', currency: 'KRW' },
        missingFields: ['fixedCostClassification'],
      },
    }
    render(
      <DecisionWorkspaceDetail
        detail={{
          format: 'ai-cost-dashboard/decision-graph-detail',
          version: 1,
          context: view.context,
          basis: view.basis,
          comparisonScope: view.comparisonScope,
          syntheticDependency: true,
          graphId: 'G03',
          point,
        }}
        name="대안"
        onClose={vi.fn()}
      />,
    )
    expect(screen.queryByText('전체 비용 경계')).toBeNull()
    expect(screen.getByText('조건부 직접비 · 전체 비용 미확인')).toBeTruthy()
  })
  it('공동 통과율과 실제 분모·누락을 같은 그래프·표·상세에 표시합니다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const original = view.table[0]!
    const measurement = {
      alternativeRevisionId: original.alternativeRevisionId,
      status: 'calculated' as const,
      value: '0.93',
      metric: 'joint_quality_slo_pass_rate' as const,
      scope: 'measured_subset' as const,
      reasonCodes: ['PARTIAL_MEASUREMENT'],
      syntheticDependency: true,
      confidence: 'assumed' as const,
      counts: {
        population: '100000',
        eligible: '100000',
        missing: '1000',
        completed: '99000',
        evaluated: '99000',
        jointPassed: '92070',
      },
      sampleMethod: 'synthetic_sample' as const,
      populationOutcome: 'not_derived' as const,
      constraintAssessment: 'not_derived' as const,
      manifest: {
        policyVersion: 'decision-service-quality/1' as const,
        binding: null,
        serviceId: view.context.organizationId,
        serviceRevisionId: view.context.caseRevisionId,
        period: view.comparisonScope.period,
        inputSnapshotHash: 'a'.repeat(64),
        facts: [],
      },
    }
    const point = {
      ...original,
      quality: {
        ...original.quality,
        value: '0.93',
        numericEvidenceUnavailableReason: null,
        measurement,
        sourceBasis: {
          bindingRevisionId: view.context.caseRevisionId,
          bindingHash: 'b'.repeat(64),
          stateRevisionId: view.context.evaluationRunId,
          stateHash: 'c'.repeat(64),
          state: 'active' as const,
          fingerprint: 'd'.repeat(64),
        },
      },
    }
    const details = vi.fn()
    const rendered = render(
      <DecisionWorkspaceScreen
        view={{ ...view, table: [point, view.table[1]!] }}
        onDetails={details}
        onEvaluate={vi.fn()}
        busy={false}
      />,
    )
    const panel = screen.getByRole('region', { name: '선택 전에 확인할 품질·제약 조건' })
    expect(within(panel).getByText('93%')).toBeTruthy()
    expect(within(panel).getByText(/99,000건 중 92,070건/)).toBeTruthy()
    expect(within(panel).getByText(/누락 1,000건/)).toBeTruthy()
    expect(within(panel).getByText('품질 수치 미확인')).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: '현행 상담 지원 품질 근거' }))
    expect(details).toHaveBeenCalledWith('G04', point.pointId)
    expect(
      within(within(panel).getByRole('button', { name: '현행 상담 지원 품질 근거' })).getByText(
        '품질 근거 보기',
      ),
    ).toBeTruthy()
    fireEvent.click(within(panel).getByRole('button', { name: '표로 보기' }))
    expect(within(panel).getByRole('table', { name: '대안별 공동 품질·SLO 통과율' })).toBeTruthy()
    expect(within(panel).getByText('93%')).toBeTruthy()
    rendered.unmount()
    render(
      <DecisionWorkspaceDetail
        detail={{
          format: 'ai-cost-dashboard/decision-graph-detail',
          version: 1,
          context: view.context,
          basis: view.basis,
          comparisonScope: view.comparisonScope,
          syntheticDependency: true,
          graphId: 'G04',
          point,
        }}
        name="현행 상담 지원"
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByRole('dialog')).toHaveTextContent('93%')
    expect(screen.getByRole('dialog')).toHaveTextContent('99,000건 중 92,070건')
    expect(screen.getByRole('dialog')).toHaveTextContent(
      '전체 모집단의 성과나 제약 충족을 확정하지 않습니다.',
    )
    expect(screen.queryByText('측정값·표본·추정 범위가 이 평가에 고정되지 않았습니다.')).toBeNull()
  })
  it('수집 시각은 비교 시간대로 표시하고 잔여 수집과 고정 평가를 구분한다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    render(
      <DecisionWorkspaceScreen
        view={{
          ...view,
          comparisonScope: {
            ...view.comparisonScope,
            period: { ...view.comparisonScope.period, timeZone: 'Asia/Seoul' },
          },
          freshness: {
            ...view.freshness,
            dataThrough: '2026-09-30T15:00:00Z',
            sourceStatus: 'reported',
            sourceCount: 2,
            hasMore: true,
            collectionBasis: 'fixed_evaluation_sources_current_checkpoints',
          },
        }}
        onDetails={vi.fn()}
        onEvaluate={vi.fn()}
        busy={false}
      />,
    )
    expect(
      screen.getByText(/2개 원천의 공통 수집 기준 시각은 2026-10-01 00:00 \(Asia\/Seoul\)/),
    ).toBeTruthy()
    expect(screen.getByText(/추가로 수집할 자료가 남아 있습니다/)).toBeTruthy()
    expect(
      screen.getByText(/새로 수집한 자료를 비용에 적용하려면 새 평가가 필요합니다/),
    ).toBeTruthy()
  })
  it('부분합·품질 미확인을 표시하고 같은 고정 지점의 근거를 연다', async () => {
    const view = await decisionWorkspaceScreenFixture(),
      details = vi.fn()
    render(
      <DecisionWorkspaceScreen view={view} onDetails={details} onEvaluate={vi.fn()} busy={false} />,
    )
    expect(screen.getByText('12,345.678901234567 KRW')).toBeTruthy()
    expect(screen.queryByText('0 KRW')).toBeNull()
    expect(screen.getByText('전체 비용 순위를 정할 수 없습니다.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '현행 상담 지원 비용 근거' }))
    expect(details).toHaveBeenCalledWith('G03', view.table[0]!.pointId)
    fireEvent.click(screen.getByRole('button', { name: '표로 보기' }))
    expect(screen.getByRole('table', { name: '대안별 고정 비용과 품질' })).toBeTruthy()
    expect(screen.getAllByText('품질 수치 미확인').length).toBeGreaterThan(0)
  })
  it('현재 행동 권한이 없으면 평가를 실행하지 못하며 미구현 그래프를 0으로 그리지 않는다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const evaluate = vi.fn()
    render(
      <DecisionWorkspaceScreen
        view={{ ...view, actions: view.actions.map((a) => ({ ...a, available: false })) }}
        onDetails={vi.fn()}
        onEvaluate={evaluate}
        busy={false}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '현재 자료로 기준안 평가' }))
    expect(evaluate).not.toHaveBeenCalled()
    expect(screen.getByText('비용 추이·변화 요인·전환 조건은 아직 제공하지 않습니다.')).toBeTruthy()
  })
  it('직접 비교할 수 없는 경계 차이를 그래프·표·상세에 표시한다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const point = {
      ...view.table[0]!,
      comparability: {
        status: 'different' as const,
        differences: ['TCA_BOUNDARY_SCOPE_DIFFERENT', 'DENOMINATOR_QUANTITY_DIFFERENT'],
      },
      claimEligibility: { ...view.table[0]!.claimEligibility, directCostComparison: false },
    }
    const rendered = render(
      <DecisionWorkspaceScreen
        view={{ ...view, table: [point] }}
        onDetails={vi.fn()}
        onEvaluate={vi.fn()}
        busy={false}
      />,
    )
    expect(screen.getByText('직접 비용 비교 불가')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '표로 보기' }))
    expect(screen.getByText('직접 비용 비교 불가')).toBeTruthy()
    rendered.unmount()
    render(
      <DecisionWorkspaceDetail
        detail={{
          format: 'ai-cost-dashboard/decision-graph-detail',
          version: 1,
          context: view.context,
          basis: view.basis,
          comparisonScope: view.comparisonScope,
          syntheticDependency: true,
          graphId: 'G03',
          point,
        }}
        name="현행 상담 지원"
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByText(/비용에 포함한 범위나 적용 정책이 기준안과 다릅니다\./)).toBeTruthy()
    expect(screen.getByText(/성과 수량이 기준안과 다릅니다\./)).toBeTruthy()
    expect(screen.queryByText('TCA_BOUNDARY_SCOPE_DIFFERENT')).toBeNull()
  })
  it('품질·조건 상세에 고정 필수·참고 조건과 판정을 표시한다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const constraints = [
      {
        id: 'quality-check',
        kind: 'quality' as const,
        threshold: '0.95',
        operator: 'gte' as const,
        required: true,
      },
      {
        id: 'budget-check',
        kind: 'budget' as const,
        threshold: '5000.25',
        operator: 'lte' as const,
        required: false,
      },
      {
        id: 'minutes-check',
        kind: 'human_minutes' as const,
        threshold: '120',
        operator: 'lte' as const,
        required: true,
      },
    ]
    const point = {
      ...view.table[0]!,
      quality: {
        ...view.table[0]!.quality,
        constraintResults: [
          { constraintId: 'quality-check', required: true, status: 'violated' as const },
          { constraintId: 'budget-check', required: false, status: 'satisfied' as const },
          { constraintId: 'minutes-check', required: true, status: 'undetermined' as const },
        ],
      },
    }
    render(
      <DecisionWorkspaceDetail
        detail={{
          format: 'ai-cost-dashboard/decision-graph-detail',
          version: 1,
          context: view.context,
          basis: view.basis,
          comparisonScope: view.comparisonScope,
          syntheticDependency: true,
          graphId: 'G04',
          point,
        }}
        constraints={constraints}
        name="현행 상담 지원"
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByText('필수 품질 · 미충족')).toBeTruthy()
    expect(screen.getByText('참고 예산 · 충족')).toBeTruthy()
    expect(screen.getByText('필수 공수 · 미확인')).toBeTruthy()
    expect(screen.getByText('고정 조건: 0.95 이상')).toBeTruthy()
    expect(screen.getByText('고정 조건: 5,000.25 KRW 이하 · 전체 비용 한도')).toBeTruthy()
    expect(screen.getByText('고정 조건: 120분 이하')).toBeTruthy()
  })
  it('큰 음수와 양수는 같은 0 축을 사용하고 정확한 0·미확인·적용 불가를 구분한다', async () => {
    const view = await decisionWorkspaceScreenFixture()
    const costs = [
      {
        status: 'calculated' as const,
        value: { amount: '-9007199254740993.125', currency: 'KRW' },
      },
      { status: 'calculated' as const, value: { amount: '0', currency: 'KRW' } },
      { status: 'unknown' as const, reasonCode: 'COST_UNCONFIRMED', missingFields: ['totalCost'] },
      { status: 'not_applicable' as const, reasonCode: 'COST_EXCLUDED' },
      {
        status: 'calculated' as const,
        value: { amount: '4503599627370496.5625', currency: 'KRW' },
      },
    ]
    const table = costs.map((cost, index) => ({
      ...view.table[0]!,
      cost,
      pointId: `point-${index}`,
      alternativeRevisionId: `alternative-${index}`,
    }))
    render(
      <DecisionWorkspaceScreen
        view={{ ...view, table }}
        onDetails={vi.fn()}
        onEvaluate={vi.fn()}
        busy={false}
      />,
    )
    const rows = screen.getAllByRole('button', { name: '대안 비용 근거' })
    const negative = rows[0]!.querySelector<HTMLElement>('[data-zero]')!
    expect(negative.style.left).toBe('0%')
    expect(negative.style.width).toBe('50%')
    expect(within(rows[0]!).getByText('-9,007,199,254,740,993.125 KRW')).toBeTruthy()
    const zero = rows[1]!.querySelector<HTMLElement>('[data-zero]')!
    expect(zero.dataset.zero).toBe('true')
    expect(zero.style.left).toBe('50%')
    expect(zero.style.width).toBe('2px')
    expect(within(rows[1]!).getByText('0 KRW')).toBeTruthy()
    expect(rows[2]!.querySelector('[data-zero]')).toBeNull()
    expect(within(rows[2]!).getByText('비용 미확인')).toBeTruthy()
    expect(rows[3]!.querySelector('[data-zero]')).toBeNull()
    expect(within(rows[3]!).getByText('비용 적용 불가')).toBeTruthy()
    const positive = rows[4]!.querySelector<HTMLElement>('[data-zero]')!
    expect(positive.style.left).toBe('50%')
    expect(positive.style.width).toBe('25%')
  })
})
