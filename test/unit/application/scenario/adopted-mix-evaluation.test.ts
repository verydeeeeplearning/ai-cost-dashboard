import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  evaluateMix,
  evaluateSingleChange,
  workloadCumulative,
} from '@/application/scenario/mix-evaluation'
import { outcomeOf, assessAssumptions } from '@/application/scenario/assumption-assessment'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { searchRecommendedMix } from '@/application/scenario/recommended-mix'
import { buildMixView } from '@/application/use-cases/build-deployment-mix'
import { composeSummary } from '@/application/use-cases/compose-decision-summary'
import { reportOf } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  FakeReferenceDataRepository,
  syntheticScenario,
  releaseWithDiscounts,
} from '../../../support/application'

const dependencies = () => ({
  referenceData: new FakeReferenceDataRepository(),
  hasher: new Sha256Hasher(),
})
const rules = { contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' } }
function input(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  const base = syntheticScenario()
  return {
    ...base,
    selection: base.baselineSelection,
    schemaVersion: 6,
    adoptedImprovements: rules,
    ...overrides,
  }
}
const amount = (cost: ReturnType<typeof evaluateMix>['cumulative']) =>
  cost.status === 'calculated' ? cost.value.amount.toString() : cost.status
const usd = (value: string) => ({ status: 'calculated', value: { amount: value, currency: 'USD' } })

describe('채택 규칙의 원본 기반 공통 평가', () => {
  it('같은 선택과 기준도 평가 역할을 구분하고 반복 계산에 문맥 축소를 한 번만 적용한다', async () => {
    const original = input()
    const before = structuredClone(original)
    const { model } = await prepareScenario(original, dependencies())
    for (let index = 0; index < 3; index++) {
      expect(amount(evaluateMix(model, original.selection, 'selected').cumulative)).toBe('18360')
      expect(amount(evaluateMix(model, original.selection, 'baseline').cumulative)).toBe('19080')
    }
    expect(original).toEqual(before)
    expect(model.demands[0]?.result.monthly.input.toString()).toBe('100000000')
  })

  it('원본 수요를 바꾸면 이전 변환을 재사용하지 않고 바뀐 수요에 규칙을 한 번 적용한다', async () => {
    const original = input()
    const changed = input({
      periods: original.periods.map((period) => ({
        ...period,
        employees: String(Number(period.employees) * 2),
      })),
    })
    const { model } = await prepareScenario(changed, dependencies())
    expect(amount(evaluateMix(model, changed.selection, 'selected').cumulative)).toBe('36720')
    expect(amount(evaluateMix(model, changed.baselineSelection, 'baseline').cumulative)).toBe(
      '38160',
    )
  })

  it('요약·조합 선택 칸·가정 영향의 기준 금액과 후보·추천 금액이 같은 규칙으로 계산된다', async () => {
    const prepared = await prepareScenario(input(), dependencies())
    const { model } = prepared
    const selected = evaluateMix(model, model.input.selection, 'selected')
    const mix = buildMixView(prepared)
    const summary = composeSummary(prepared)
    expect(mix.selected.cumulative).toEqual(usd('18360'))
    expect(mix.baseline.cumulative).toEqual(usd('19080'))
    expect(summary.budget.cumulative).toEqual(mix.selected.cumulative)
    expect(summary.savings.baselineCumulative).toEqual(mix.baseline.cumulative)
    expect(
      mix.cells.find((cell) => cell.workloadId === 'chat' && cell.selected)?.cumulative,
    ).toEqual(usd('10080'))
    const candidate = evaluateSingleChange(model, selected, 'chat', 'api-balanced')
    expect(amount(candidate.cumulative)).toBe('13320')
    expect(
      mix.cells.find((cell) => cell.workloadId === 'chat' && cell.optionId === 'api-balanced')
        ?.totalIfSelected,
    ).toEqual(usd('13320'))
    expect(searchRecommendedMix(model)?.total.amount.toString()).toBe('13320')
    const base = outcomeOf(model)
    expect(amount(base.total)).toBe('18360')
    expect(
      assessAssumptions(model, base).every(
        (assessment) => amount(assessment.base.total) === '18360',
      ),
    ).toBe(true)
  })

  it('라우팅 분기의 금액을 원래 업무로 합산하고 실제 변환된 수요 근거를 보존한다', async () => {
    const original = input({
      selection: { ...syntheticScenario().baselineSelection, chat: 'api-flagship' },
      adoptedImprovements: {
        ...rules,
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'api-balanced',
        },
      },
    })
    const prepared = await prepareScenario(original, dependencies())
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    expect(amount(selected.cumulative)).toBe('36000')
    expect(amount(workloadCumulative(selected.result, 'chat', selected.application?.origins))).toBe(
      '27720',
    )
    const mix = buildMixView(prepared)
    const cell = mix.cells.find((item) => item.workloadId === 'chat' && item.selected)
    expect(cell?.cumulative).toEqual(usd('27720'))
    expect(cell?.periods?.map((period) => period.cost)).toEqual([usd('9240'), usd('18480')])
    const document = toResultDocument(reportOf(prepared), original)
    expect(
      document.workloads.find((workload) => workload.workloadId === 'chat')?.cumulative.amount,
    ).toBe('27720')
    if (document.version !== 2) throw new Error('결과 형식이 다르다')
    expect(
      document.decisionEvidence.processingBranches
        .filter(
          (row) =>
            row.selection === 'selected' &&
            row.periodId === 'Y1' &&
            row.workloadId.startsWith('chat'),
        )
        .map((row) => row.monthlyInputTokens),
    ).toEqual(['40000000', '40000000'])
    expect(parseResultDocument(document)).toEqual(document)
  })

  it('잘못된 활성 규칙은 일반 계산에서도 무시하지 않고 거부한다', async () => {
    await expect(
      prepareScenario(
        input({
          adoptedImprovements: { contextReduction: { ...rules.contextReduction, reduction: '' } },
        }),
        dependencies(),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
      issues: [
        expect.objectContaining({
          path: 'adoptedImprovements.contextReduction.reduction',
          code: 'MISSING',
        }),
      ],
    })
  })

  it('채택 라우팅과 충돌하는 후보를 규칙 없는 저가 대안으로 계산하거나 추천하지 않는다', async () => {
    const original = input({
      selection: { ...syntheticScenario().baselineSelection, chat: 'api-flagship' },
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'api-balanced',
        },
      },
    })
    const prepared = await prepareScenario(original, dependencies())
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    const candidate = evaluateSingleChange(prepared.model, selected, 'chat', 'api-balanced')
    expect(candidate.cumulative).toMatchObject({
      status: 'unknown',
      reasonCode: 'ADOPTED_IMPROVEMENT_NOT_APPLICABLE',
    })
    const recommendation = searchRecommendedMix(prepared.model)
    expect(recommendation?.selection.chat).toBe('api-flagship')
    expect(recommendation?.total.amount.toString()).toBe('37980')
    const cell = buildMixView(prepared).cells.find(
      (row) => row.workloadId === 'chat' && row.optionId === 'api-balanced',
    )
    expect(cell?.cumulative?.status).toBe('unknown')
    expect(cell?.totalIfSelected?.status).toBe('unknown')
  })

  it('미리보기 조작값은 일반 실행 해시를 바꾸지 않고 채택과 제거는 원본 의미에 맞는 해시를 만든다', async () => {
    const original = syntheticScenario()
    const raw = await prepareScenario(original, dependencies())
    const adopted = await prepareScenario(
      { ...original, schemaVersion: 6, adoptedImprovements: rules },
      dependencies(),
    )
    const preview = await prepareScenario(
      {
        ...adopted.model.input,
        experiments: { batchProcessing: { enabled: true, workloadIds: ['chat'], share: '0.5' } },
      },
      dependencies(),
    )
    expect(adopted.record.inputHash).not.toBe(raw.record.inputHash)
    expect(preview.record.inputHash).toBe(adopted.record.inputHash)
    const removed = await prepareScenario(
      { ...original, schemaVersion: 6, adoptedImprovements: {} },
      dependencies(),
    )
    expect(removed.record).toEqual(raw.record)
  })

  it('라우팅·문맥·캐시·배치를 정해진 순서로 결합하고 업무·기간·전체 합계를 맞춘다', async () => {
    const original = input({
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.5',
          routedOptionId: 'api-basic',
        },
        contextReduction: { enabled: true, workloadIds: ['agent'], reduction: '0.2' },
        promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
        batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
      },
    })
    const prepared = await prepareScenario(original, {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
    })
    const selected = evaluateMix(prepared.model, original.selection, 'selected')
    // 월 비용은 상위 (8M × 2.75 + 5M × 10) × 0.75 = 54, 하위 (8M × 0.55 + 5M × 2) × 0.75 = 10.8이다.
    expect(
      amount(workloadCumulative(selected.result, 'agent', selected.application?.origins)),
    ).toBe('2332.8')
    expect(amount(selected.cumulative)).toBe('14212.8')
    expect(selected.result.periods.map((period) => amount(period.total))).toEqual([
      '4737.6',
      '9475.2',
    ])
    const mix = buildMixView(prepared)
    expect(mix.selected.cumulative).toEqual(usd('14212.8'))
    expect(composeSummary(prepared).budget.cumulative).toEqual(mix.selected.cumulative)
    expect(mix.cells.filter((cell) => cell.selected).map((cell) => cell.cumulative)).toEqual([
      usd('10800'),
      usd('1080'),
      usd('2332.8'),
    ])
  })
})
