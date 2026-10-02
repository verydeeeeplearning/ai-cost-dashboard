import { describe, expect, it } from 'vitest'
import type { ExperimentSettingsInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { valueOrThrow } from '@/application/errors'
import { BuildReport } from '@/application/use-cases/build-report'
import { RunOptimizationExperiments } from '@/application/use-cases/run-optimization-experiments'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  FakeReferenceDataRepository,
  releaseWithDiscounts,
  syntheticRelease,
  syntheticScenario,
} from '../../../support/application'
import { input as concreteInput, releaseWithPrices } from '../../../support/concrete-api'

const usd = (amount: string) => ({ status: 'calculated', value: { amount, currency: 'USD' } })
const reduction = (amount: string): ExperimentSettingsInput => ({
  contextReduction: { enabled: true, workloadIds: ['chat'], reduction: amount },
})
const dependencies = () => ({
  referenceData: new FakeReferenceDataRepository(releaseWithDiscounts()),
  hasher: new Sha256Hasher(),
})
function input(experiments?: ExperimentSettingsInput): ScenarioInput {
  const original = syntheticScenario()
  return {
    ...original,
    schemaVersion: 6,
    selection: original.baselineSelection,
    adoptedImprovements: reduction('0.2'),
    ...(experiments === undefined ? {} : { experiments }),
  }
}

describe('현재 채택안 위의 추가 미리보기', () => {
  it('채택용 미리보기는 신규 정책 엔진과 고정 근거를 사용하고 실제 채택 보고의 금액과 같다', async () => {
    const original = syntheticScenario({ experiments: reduction('0.2') })
    const deps = dependencies()
    const view = valueOrThrow(
      await new RunOptimizationExperiments(deps).execute(original, { adoption: true }),
    )
    expect(view.record.engineVersion).toBe('2.0.0')
    expect(view.adoption).toBeDefined()
    if (view.adoption === undefined) throw new Error('채택 근거가 없다')
    const adopted = valueOrThrow(
      await new AdoptImprovements(deps).execute(original, { mode: 'adopt', ...view.adoption }),
    )
    expect(
      valueOrThrow(await new BuildReport(deps).execute(adopted)).summary.budget.cumulative,
    ).toEqual(view.combined?.cumulative)
    expect(original.schemaVersion).toBe(3)
    expect(original.adoptedImprovements).toBeUndefined()
  })

  it('기존 미채택 미리보기는 유지하고 채택용 미리보기의 측정 미지원은 채택 근거를 만들지 않는다', async () => {
    const raw = syntheticScenario()
    const original = {
      ...raw,
      selection: { ...raw.baselineSelection, chat: 'gpu-rental' },
      throughput: {
        tokensPerGpuPerMonth: '50000000',
        source: 'measured' as const,
        sourceRef: '고정 측정',
        asOf: '2026-10-02',
      },
      experiments: reduction('0.2'),
    }
    const service = new RunOptimizationExperiments(dependencies())
    expect(valueOrThrow(await service.execute(original)).combined?.cumulative.status).toBe(
      'calculated',
    )
    const decision = valueOrThrow(await service.execute(original, { adoption: true }))
    expect(decision.combined?.cumulative.status).toBe('unknown')
    expect(decision.adoption).toBeUndefined()
  })

  it('업무 ID가 프로토타입 속성과 같아도 처리 분기의 원래 업무를 문자열로 보존한다', async () => {
    const rename = (id: string) => (id === 'chat' ? 'constructor' : id)
    const raw = input()
    const selected = Object.fromEntries(
      Object.entries(raw.selection).map(([key, value]) => [rename(key), value]),
    )
    const original = {
      ...raw,
      selection: selected,
      baselineSelection: selected,
      workloads: raw.workloads.map((row) => ({ ...row, workloadId: rename(row.workloadId) })),
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['constructor'], reduction: '0.2' },
      },
    }
    const release = syntheticRelease()
    const deps = {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository({
        ...release,
        workloads: release.workloads.map((row) => ({ ...row, id: rename(row.id) })),
      }),
    }
    const view = valueOrThrow(await new RunOptimizationExperiments(deps).execute(original))
    expect(
      view.base.processingBranches?.find((row) => row.workloadId === 'constructor')
        ?.originalWorkloadId,
    ).toBe('constructor')
    expect(view.base.cumulative).toEqual(usd('18360'))
  })

  it('같은 종류를 변경하면 원본에서 최종 규칙을 교체하고 전체 차이와 추가 차이를 구분한다', async () => {
    const original = input(reduction('0.3'))
    const before = structuredClone(original)
    const view = valueOrThrow(
      await new RunOptimizationExperiments(dependencies()).execute(original),
    )
    expect(view.base.cumulative).toEqual(usd('18360'))
    expect(view.baseline?.cumulative).toEqual(usd('19080'))
    expect(view.combined?.cumulative).toEqual(usd('18000'))
    expect(view.combined?.difference).toEqual(usd('-360'))
    expect(view.combined?.baselineDifference).toEqual(usd('-1080'))
    expect(view.workloads.find((row) => row.workloadId === 'chat')).toMatchObject({
      base: usd('10080'),
      combined: { cumulative: usd('9720'), difference: usd('-360') },
    })
    expect(original).toEqual(before)
    expect(
      valueOrThrow(await new BuildReport(dependencies()).execute(original)).summary.budget
        .cumulative,
    ).toEqual(usd('18360'))
  })

  it('다른 규칙의 추가 미리보기는 현재 규칙을 유지하며 현재안과 일반 보고를 바꾸지 않는다', async () => {
    const original = input({
      promptCaching: { enabled: true, workloadIds: ['chat'], readShare: '0.5', writeShare: '0' },
    })
    const view = valueOrThrow(
      await new RunOptimizationExperiments(dependencies()).execute(original),
    )
    // chat 월 비용은 80M × (0.5 × 1 + 0.5 × 0.1) + 100M × 2 = 244다. 36개월과 다른 업무 $8,280을 합한다.
    expect(view.base.cumulative).toEqual(usd('18360'))
    expect(view.combined?.cumulative).toEqual(usd('17064'))
    expect(view.combined?.difference).toEqual(usd('-1296'))
    expect(view.combined?.baselineDifference).toEqual(usd('-2016'))
    expect(original.adoptedImprovements).toEqual(reduction('0.2'))
    expect(
      valueOrThrow(await new BuildReport(dependencies()).execute(original)).summary.budget
        .cumulative,
    ).toEqual(usd('18360'))
  })

  it.each([
    undefined,
    {},
    { contextReduction: { enabled: false, workloadIds: ['chat'], reduction: '0.9' } },
  ] as const)('초기화나 비활성 조작값은 현재 채택을 제거하지 않는다: %j', async (experiments) => {
    const view = valueOrThrow(
      await new RunOptimizationExperiments(dependencies()).execute(input(experiments)),
    )
    expect(view.base.cumulative).toEqual(usd('18360'))
    expect(view.combined).toBeUndefined()
  })

  it('현재 라우팅 분기의 기본 금액과 후속 문맥 미리보기를 원래 업무에 함께 합산한다', async () => {
    const original = input(reduction('0.2'))
    const routed = {
      ...original,
      selection: { ...original.selection, chat: 'api-flagship' },
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'api-balanced',
        },
      },
    }
    const view = valueOrThrow(await new RunOptimizationExperiments(dependencies()).execute(routed))
    expect(view.base.cumulative).toEqual(usd('37980'))
    expect(view.combined?.cumulative).toEqual(usd('36000'))
    expect(view.workloads.find((row) => row.workloadId === 'chat')).toMatchObject({
      base: usd('29700'),
      combined: { cumulative: usd('27720'), difference: usd('-1980') },
    })
    expect(
      view.workloads
        .find((row) => row.workloadId === 'chat')
        ?.basePeriods.filter((row) => row.routed),
    ).toHaveLength(2)
  })

  it('구체 API 라우팅 조작값도 실제 대안으로 검증하고 미리보기 해시에 포함한다', async () => {
    const deps = {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository(releaseWithPrices()),
    }
    const original = concreteInput({
      adoptedImprovements: reduction('0.2'),
      selection: { ...concreteInput().selection, agent: 'api-flagship' },
    })
    const service = new RunOptimizationExperiments(deps)
    const plain = valueOrThrow(await service.execute(original))
    const routed = valueOrThrow(
      await service.execute({
        ...original,
        experiments: {
          modelRouting: {
            enabled: true,
            workloadIds: ['agent'],
            topShare: '0.5',
            routedOptionId: 'api-alpha-groq',
          },
        },
      }),
    )
    expect(routed.experiments.find((row) => row.kind === 'model_routing')?.status).toBe('ready')
    expect(routed.record.inputHash).not.toBe(plain.record.inputHash)
    expect(routed.base.cumulative).toEqual(plain.base.cumulative)
  })
})
