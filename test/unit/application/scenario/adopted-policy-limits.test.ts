import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { evaluateMix } from '@/application/scenario/mix-evaluation'
import { composeSummary } from '@/application/use-cases/compose-decision-summary'
import { AdoptImprovements } from '@/application/use-cases/adopt-improvements'
import { valueOrThrow } from '@/application/errors'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import {
  FakeReferenceDataRepository,
  syntheticScenario,
  verifiedRelease,
} from '../../../support/application'
import {
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareScenario } from '../../../support/hardware-options'
import { input as concreteInput, releaseWithPrices, price } from '../../../support/concrete-api'

function dependencies() {
  return {
    referenceData: new FakeReferenceDataRepository(verifiedRelease()),
    hasher: new Sha256Hasher(),
    benchmarks: new FakeBenchmarkRepository(comparisonSnapshot()),
    candidates: new FakeSelfHostCandidateRepository(),
  }
}
const routing = {
  modelRouting: {
    enabled: true,
    workloadIds: ['chat'],
    topShare: '0.5',
    routedOptionId: 'hw-b200',
  },
}
function routedInput(): ScenarioInput {
  return hardwareScenario(undefined, {
    schemaVersion: 6,
    selection: { ...syntheticScenario().baselineSelection, chat: 'api-flagship' },
    adoptedImprovements: routing,
  })
}

describe('채택 규칙의 측정·가격·품질 제한', () => {
  it('API에서 추정 GPU로 라우팅한 비용의 처리량 민감도를 조건부 사유에 포함한다', async () => {
    const raw = syntheticScenario()
    const original = {
      ...raw,
      schemaVersion: 6 as const,
      selection: { ...raw.baselineSelection, chat: 'api-flagship' },
      throughput: { tokensPerGpuPerMonth: '50000000', source: 'estimated' as const },
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['chat'],
          topShare: '0.5',
          routedOptionId: 'gpu-rental',
        },
      },
    }
    const prepared = await prepareScenario(original, dependencies())
    const statement = composeSummary(prepared).statements.find(
      (row) => row.questionType === 'budget',
    )
    expect(statement?.status).toBe('conditional')
    expect(statement?.reasons).toContainEqual({
      code: 'ESTIMATED_THROUGHPUT',
      subjects: ['gpu-rental'],
    })
  })

  it('라우팅된 GPU가 근사 길이의 곡선을 쓰면 원래 업무의 근사 조건을 결론에 포함한다', async () => {
    const raw = routedInput()
    const original = {
      ...raw,
      workloads: raw.workloads.map((row) =>
        row.workloadId === 'chat' ? { ...row, demand: { inputTokensPerRequest: '1100' } } : row,
      ),
    }
    const prepared = await prepareScenario(original, dependencies())
    const statement = composeSummary(prepared).statements.find(
      (row) => row.questionType === 'budget',
    )
    expect(statement?.status).toBe('conditional')
    expect(statement?.reasons).toContainEqual({
      code: 'THROUGHPUT_APPROXIMATED',
      subjects: ['hw-b200'],
    })
  })

  it('공통 측정 처리량의 가동률 환산이 문맥 길이 미지원 검사를 우회하지 않는다', async () => {
    const raw = syntheticScenario()
    const original = {
      ...raw,
      schemaVersion: 6 as const,
      selection: { ...raw.baselineSelection, chat: 'gpu-rental' },
      throughput: {
        tokensPerGpuPerMonth: '50000000',
        source: 'measured' as const,
        sourceRef: '고정 측정',
        asOf: '2026-10-02',
      },
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
        gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' },
      },
    }
    const prepared = await prepareScenario(original, dependencies())
    expect(evaluateMix(prepared.model, original.selection, 'selected').cumulative).toMatchObject({
      status: 'unknown',
      reasonCode: 'MEASURED_CONTEXT_UNSUPPORTED',
    })
  })

  it('GPU로 라우팅한 분기는 원래 업무의 고정 측정 곡선을 사용하고 원래 업무 연결을 보존한다', async () => {
    const original = routedInput()
    const { model } = await prepareScenario(original, dependencies())
    const selected = evaluateMix(model, original.selection, 'selected')
    const option = selected.application?.input.options.find((row) => row.id === 'hw-b200')
    const source = model.options.find((row) => row.id === 'hw-b200')
    if (option?.kind !== 'gpu' || source?.kind !== 'gpu') throw new Error('GPU가 없다')
    expect(option.capacity.measured?.workloads['chat-routed']).toEqual(
      source.capacity.measured?.workloads.chat,
    )
    expect(selected.application?.origins['chat-routed']).toBe('chat')
    expect(selected.cumulative.status).toBe('calculated')
    expect(original.hardwareOptions?.[0]?.workloads['chat-routed']).toBeUndefined()
  })

  it('원래 업무에 곡선이 없으면 다른 업무나 모델 이름의 곡선으로 대신 계산하지 않는다', async () => {
    const original = routedInput()
    const hardware = original.hardwareOptions![0]!
    const noCurve = {
      ...original,
      hardwareOptions: [{ ...hardware, workloads: { analysis: hardware.workloads.analysis! } }],
    }
    const { model } = await prepareScenario(noCurve, dependencies())
    expect(evaluateMix(model, noCurve.selection, 'selected').cumulative.status).toBe('unknown')
  })

  it('측정 GPU로 라우팅한 뒤 문맥 길이를 줄이면 원래 길이의 곡선으로 확정 비용을 만들지 않는다', async () => {
    const original = routedInput()
    const changed = {
      ...original,
      adoptedImprovements: {
        ...routing,
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
      },
    }
    const { model } = await prepareScenario(changed, dependencies())
    expect(evaluateMix(model, changed.selection, 'selected').cumulative).toMatchObject({
      status: 'unknown',
      reasonCode: 'MEASURED_CONTEXT_UNSUPPORTED',
    })
  })

  it('측정 근거가 부족한 최종 규칙은 미리보기 해시가 맞아도 실제 채택을 보류한다', async () => {
    const original = routedInput()
    const rules = {
      ...routing,
      contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
    }
    const service = new AdoptImprovements(dependencies())
    const preview = valueOrThrow(await service.preview(original, { mode: 'adopt', rules }))
    expect(await service.execute(original, { mode: 'adopt', ...preview })).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO' },
    })
    expect(original.adoptedImprovements).toEqual(routing)
  })

  it('하드웨어의 실제 가동률이 기준 가동률과 달라도 목표 가동률을 정확히 한 번 적용한다', async () => {
    const raw = routedInput()
    const original = {
      ...raw,
      references: {
        publicReleaseId: raw.releaseId,
        contractReleaseId: null,
        contractPolicy: 'public_only' as const,
        valuationDate: '2026-10-02',
        exchangeRateRevisionId: null,
        throughputSelections: [
          {
            optionId: 'hw-b200',
            workloadId: 'chat',
            revisionId: 'fixed-throughput',
            utilization: '0.85',
          },
          {
            optionId: 'hw-b200',
            workloadId: 'analysis',
            revisionId: 'fixed-throughput',
            utilization: '0.85',
          },
        ],
      },
      adoptedImprovements: {
        ...routing,
        gpuOperations: { enabled: true, utilization: '0.75', headroomFactor: '' },
      },
    }
    const snapshot = comparisonSnapshot()
    const published = {
      ...snapshot,
      curves: snapshot.curves.map((row) => ({ ...row, revisionId: 'fixed-throughput' })),
    }
    const { model } = await prepareScenario(original, {
      ...dependencies(),
      benchmarks: new FakeBenchmarkRepository(published),
    })
    const first = evaluateMix(model, original.selection, 'selected')
    const second = evaluateMix(model, original.selection, 'selected')
    const option = first.application?.input.options.find((row) => row.id === 'hw-b200')
    if (option?.kind !== 'gpu') throw new Error('GPU가 없다')
    expect(option.capacity.measured?.utilization.toString()).toBe('0.75')
    expect(first.cumulative).toEqual(second.cumulative)
    const source = model.options.find((row) => row.id === 'hw-b200')
    if (source?.kind !== 'gpu') throw new Error('원래 GPU가 없다')
    expect(source.capacity.measured?.utilization.toString()).toBe('0.85')
    expect(option.capacity.measured?.workloads.chat?.curve).toEqual(
      source.capacity.measured?.workloads.chat?.curve,
    )
  })

  it('낮은 등급으로 처리하는 요청은 금액이 산정돼도 원래 품질 조건을 충족했다고 결론을 표시하지 않는다', async () => {
    const raw = syntheticScenario()
    const original = {
      ...raw,
      schemaVersion: 6 as const,
      selection: raw.baselineSelection,
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.5',
          routedOptionId: 'api-basic',
        },
      },
    }
    const prepared = await prepareScenario(original, dependencies())
    const statement = composeSummary(prepared).statements.find(
      (row) => row.questionType === 'budget',
    )
    expect(statement?.status).toBe('conditional')
    expect(statement?.reasons).toContainEqual({
      code: 'QUALITY_TIER_BELOW_REQUIRED',
      subjects: ['agent'],
    })
    expect(original.workloads.find((row) => row.workloadId === 'agent')?.requiredTier).toBe(
      'flagship',
    )
  })

  it('공급업체 캐시·배치 가격이 따로 있어도 조합 캐시 가격이 없으면 일반 가격으로 대체하지 않는다', async () => {
    const release = releaseWithPrices([
      price('base-input', 'OpenAI', 'input_token', '1'),
      price('base-output', 'OpenAI', 'output_token', '2'),
      price('groq-input', 'Groq', 'input_token', '1'),
      price('groq-output', 'Groq', 'output_token', '2'),
      price('groq-cache', 'Groq', 'cache_read', '0.1'),
      price('groq-batch-input', 'Groq', 'input_token', '0.5', { batch: true }),
      price('groq-batch-output', 'Groq', 'output_token', '1', { batch: true }),
    ])
    const raw = concreteInput()
    const original = {
      ...raw,
      workloads: raw.workloads.map((row) =>
        row.workloadId === 'agent' ? { ...row, requiredTier: 'balanced' as const } : row,
      ),
      selection: { ...raw.selection, agent: 'api-alpha-groq' },
      adoptedImprovements: {
        promptCaching: { enabled: true, workloadIds: ['agent'], readShare: '0.5', writeShare: '0' },
        batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
      },
    }
    const { model } = await prepareScenario(original, {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository(release),
    })
    const selected = evaluateMix(model, original.selection, 'selected')
    expect(selected.application?.scopes.every((scope) => scope.applied.includes('agent'))).toBe(
      true,
    )
    expect(selected.cumulative).toMatchObject({
      status: 'unknown',
      missingFields: expect.arrayContaining(['batchCacheReadPrice']),
    })
    const complete = releaseWithPrices([
      ...release.options.flatMap((row) =>
        row.kind === 'api' && row.id === 'api-balanced'
          ? (row.priceSelection?.revisions ?? [])
          : [],
      ),
      price('groq-batch-cache', 'Groq', 'cache_read', '0.05', { batch: true }),
    ])
    const known = await prepareScenario(original, {
      ...dependencies(),
      referenceData: new FakeReferenceDataRepository(complete),
    })
    const calculated = evaluateMix(known.model, original.selection, 'selected').cumulative
    expect(calculated.status).toBe('calculated')
    if (calculated.status === 'calculated') expect(calculated.value.amount.toString()).toBe('13797')
  })
})
