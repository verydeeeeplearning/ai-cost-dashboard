import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  type DeploymentOption,
} from '@/domain/entities/deployment-option'
import { createWorkload } from '@/domain/entities/workload'
import { buildDeploymentMix, type MixResult } from '@/domain/services/mix'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { calculatedCost, sumCosts } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'
import { projectLegacyPlanSourceRows } from '@/domain/tca/legacy-plan-source-rows'
import {
  apiOptionProps,
  gpuOptionProps,
  seatOptionProps,
  workloadProps,
} from '../../../support/builders'
import { d } from '../../../support/values'

const recurringCosts = ['personnel', 'software', 'facility', 'maintenance'].map((component, i) => ({
  component: component as 'personnel' | 'software' | 'facility' | 'maintenance',
  basis: 'per_month' as const,
  amount: d(String(i + 1)),
}))
function options() {
  return [
    createApiOption(
      apiOptionProps({
        recurringCosts,
        pricing: { inputPerMillion: d('3'), outputPerMillion: d('15') },
      }),
    ),
    createGpuOption(gpuOptionProps({ recurringCosts })),
    createSeatOption(seatOptionProps({ recurringCosts })),
  ]
}
function mixOf(option: DeploymentOption, count = 1): MixResult {
  const workloads = Array.from({ length: count }, (_, i) =>
    createWorkload(workloadProps({ id: 'work-' + i })),
  )
  return buildDeploymentMix({
    workloads,
    options: [option],
    periods: [{ periodId: 'ONE', months: d('1'), employees: d('1000') }],
    demands: workloads.map((workload) => ({
      workloadId: workload.id,
      periodId: 'ONE',
      monthly: tokenVolume(d('66000000'), d('11000000')),
      users: d('20'),
    })),
    selection: Object.fromEntries(workloads.map((w) => [w.id, option.id])),
  })
}
describe('구형 5개 요소의 고정 순수 원천 투영', () => {
  it('토큰 과금과 GPU 구매의 charge model을 고정하며 원래 금액을 새 구매 현금으로 바꾸지 않는다', () => {
    const api = options()[0]!
    const direct = projectLegacyPlanSourceRows(mixOf(api), [api], 'selected')[0]!.rows
    expect(direct.find((row) => row.source.part === 'direct')!.recurrence).toBe('metered')
    const purchased = createGpuOption(
      gpuOptionProps({ recurringCosts, acquisition: { kind: 'purchase', pricePerGpu: d('10') } }),
    )
    const purchaseRows = projectLegacyPlanSourceRows(mixOf(purchased), [purchased], 'selected')[0]!
      .rows
    expect(purchaseRows.find((row) => row.legacyComponent === 'compute')!.recurrence).toBe(
      'one_time',
    )
    expect(
      purchaseRows
        .filter((row) => row.legacyComponent !== 'compute')
        .every((row) => row.recurrence === 'recurring'),
    ).toBe(true)
  })

  it.each(['api', 'gpu', 'seat'] as const)(
    '%s 독립 정수 합계와 기존 원천 요소를 보존한다',
    (kind) => {
      const option = options().find((x) => x.kind === kind)!
      const mix = mixOf(option)
      const projected = projectLegacyPlanSourceRows(mix, [option], 'selected')[0]!
      const expected = kind === 'api' ? '373' : kind === 'gpu' ? '20' : '510'
      expect(projected.rows).toHaveLength(5)
      expect(projected.rows.map((row) => row.legacyComponent).toSorted()).toEqual([
        'compute',
        'facility',
        'maintenance',
        'personnel',
        'software',
      ])
      expect(projected.originalTotal).toEqual(calculatedCost(Money.of(d(expected), 'USD')))
      expect(sumCosts(projected.rows.map((row) => row.calculation.cost))).toEqual(
        projected.originalTotal,
      )
      expect(projected.rows.filter((row) => row.source.part === 'direct')).toHaveLength(
        kind === 'api' ? 1 : 0,
      )
      if (kind === 'seat') {
        const seat = projected.rows.find((row) => row.legacySeatCompute)!
        expect(seat.categoryId).toBe('ai_seats')
        expect(seat.legacyComponent).toBe('compute')
        expect(seat.calculation.cost).toEqual(calculatedCost(Money.of(d('500'), 'USD')))
      }
    },
  )
  it('API 두 업무 직접비와 반복 공유비를 분리하며 aggregate를 다시 행으로 넣지 않는다', () => {
    const option = options()[0]!,
      mix = mixOf(option, 2),
      before = JSON.stringify(mix)
    const selected = projectLegacyPlanSourceRows(mix, [option], 'selected')[0]!
    const baseline = projectLegacyPlanSourceRows(mix, [option], 'baseline')[0]!
    expect(selected.rows).toHaveLength(6)
    expect(selected.originalTotal).toEqual(calculatedCost(Money.of(d('736'), 'USD')))
    expect(
      selected.rows
        .filter((row) => row.source.part === 'direct')
        .map((row) => row.source.workloadKey),
    ).toEqual(['work-0', 'work-1'])
    expect(
      selected.rows
        .filter((row) => row.source.part === 'shared')
        .every((row) => row.sourceWorkloadKeys.length === 2),
    ).toBe(true)
    expect(baseline.rows.every((row) => row.source.selection === 'baseline')).toBe(true)
    expect(JSON.stringify(mix)).toBe(before)
  })
  it('미확인 단가의 누락 항목과 native 부분합을0으로 바꾸지 않는다', () => {
    const option = createApiOption(
      apiOptionProps({ recurringCosts, pricing: { inputPerMillion: d('3') } }),
    )
    const projected = projectLegacyPlanSourceRows(mixOf(option), [option], 'selected')[0]!
    const direct = projected.rows.find((row) => row.source.part === 'direct')!.calculation.cost
    expect(direct.status).toBe('unknown')
    if (direct.status === 'unknown') {
      expect(direct.missingFields.length).toBeGreaterThan(0)
      expect(direct.knownPartial?.amount.toString()).toBe('198')
    }
    expect(projected.originalTotal.status).toBe('unknown')
    if (projected.originalTotal.status === 'unknown')
      expect(projected.originalTotal.knownPartial?.amount.toString()).toBe('208')
  })
  it('bundled/excluded 미입수 범위는 비용0원 행을 만들지 않는다', () => {
    const option = createApiOption(apiOptionProps())
    const projected = projectLegacyPlanSourceRows(mixOf(option), [option], 'selected')[0]!
    expect(projected.rows).toHaveLength(1)
    expect(projected.declaredScopes).toHaveLength(5)
    expect(projected.declaredScopes.filter((x) => !x.hasNativeCalculation).length).toBe(4)
  })
  it('option·period·workload·direct tuple 중복과 미등록 대안을 거부한다', () => {
    const option = options()[0]!,
      mix = mixOf(option),
      period = mix.periods[0]!,
      row = period.options[0]!
    expect(() => projectLegacyPlanSourceRows(mix, [option, option], 'selected')).toThrow()
    expect(() =>
      projectLegacyPlanSourceRows({ ...mix, periods: [period, period] }, [option], 'selected'),
    ).toThrow()
    expect(() =>
      projectLegacyPlanSourceRows(
        { ...mix, periods: [{ ...period, options: [row, row] }] },
        [option],
        'selected',
      ),
    ).toThrow()
    expect(() =>
      projectLegacyPlanSourceRows(
        {
          ...mix,
          periods: [
            {
              ...period,
              options: [{ ...row, workloadIds: [...row.workloadIds, ...row.workloadIds] }],
            },
          ],
        },
        [option],
        'selected',
      ),
    ).toThrow()
    expect(() =>
      projectLegacyPlanSourceRows(
        {
          ...mix,
          periods: [
            {
              ...period,
              options: [{ ...row, directCosts: [...row.directCosts, ...row.directCosts] }],
            },
          ],
        },
        [option],
        'selected',
      ),
    ).toThrow()
    expect(() => projectLegacyPlanSourceRows(mix, [], 'selected')).toThrow()
  })
  it('원천 구성과 대안/전체 합계 불일치를 거부한다', () => {
    const option = options()[0]!,
      mix = mixOf(option),
      period = mix.periods[0]!,
      row = period.options[0]!
    const wrong = calculatedCost(Money.of(d('999'), 'USD'))
    expect(() =>
      projectLegacyPlanSourceRows(
        { ...mix, periods: [{ ...period, options: [{ ...row, cost: wrong }] }] },
        [option],
        'selected',
      ),
    ).toThrow()
    expect(() =>
      projectLegacyPlanSourceRows(
        { ...mix, periods: [{ ...period, total: wrong }] },
        [option],
        'selected',
      ),
    ).toThrow()
  })
})
