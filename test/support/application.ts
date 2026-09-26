import type { ScenarioInput, ThroughputInput } from '@/application/dtos/scenario-input'
import { ApplicationError } from '@/application/errors'
import type { Hasher } from '@/application/ports/hasher'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  ReferenceRelease,
  SourcedValue,
  WorkloadTemplate,
} from '@/application/reference-data/reference-release'
import { Decimal } from '@/domain/value-objects/decimal'
import { d } from './values'

const sourced = (value: string, sourceRef?: string): SourcedValue<Decimal> => ({
  value: d(value),
  ...(sourceRef === undefined ? {} : { sourceRef }),
})

function workload(
  id: string,
  tier: 'basic' | 'balanced' | 'flagship',
  requests: string,
  input: string,
  output: string,
  rates: readonly [string, string],
): WorkloadTemplate {
  return {
    id,
    name: `업무 ${id}`,
    description: `${id} 설명`,
    requiredTier: { value: tier, sourceRef: `Sheet!${id}` },
    dataRequirement: { value: 'any' },
    demandProfile: {
      requestsPerUserPerDay: sourced(requests),
      inputTokensPerRequest: sourced(input),
      outputTokensPerRequest: sourced(output),
      multiplier: sourced('1'),
      workingDaysPerMonth: sourced('20'),
    },
    participationRates: {
      Y1: sourced(rates[0], `Sheet!${id}-Y1`),
      Y2: sourced(rates[1], `Sheet!${id}-Y2`),
    },
  }
}

/**
 * 계산하기 쉬운 합성 기준정보다. 월 수요는 chat 입력·출력 100M, analysis 입력 40M·출력 10M,
 * agent 입력 20M·출력 10M이며, 2년차는 직원 수가 두 배라 수요도 두 배다.
 */
export function syntheticRelease(overrides: Partial<ReferenceRelease> = {}): ReferenceRelease {
  const api = (
    id: string,
    tier: 'basic' | 'balanced' | 'flagship',
    input: string,
    output: string,
  ) => ({
    kind: 'api' as const,
    id,
    name: `API ${id}`,
    model: `model-${id}`,
    channel: 'open' as const,
    qualityTier: tier,
    dataEnvironment: 'provider_managed' as const,
    pricing: { inputPerMillion: d(input), outputPerMillion: d(output), sourceRef: `Price!${id}` },
    recurringCosts: [],
    bundledComponents: ['facility', 'maintenance'] as const,
  })
  return {
    releaseId: 'synthetic-release',
    title: '합성 기준정보',
    currency: 'USD',
    priceAsOf: '2026-06',
    verification: 'unverified',
    sourceNote: '테스트용 합성 값이다.',
    periods: [
      {
        periodId: 'Y1',
        label: '1년차',
        months: sourced('12'),
        employees: sourced('1000', 'Sheet!E1'),
      },
      {
        periodId: 'Y2',
        label: '2년차',
        months: sourced('12'),
        employees: sourced('2000', 'Sheet!E2'),
      },
    ],
    workloads: [
      workload('chat', 'basic', '10', '1000', '1000', ['0.5', '0.5']),
      workload('analysis', 'balanced', '5', '2000', '500', ['0.2', '0.2']),
      workload('agent', 'flagship', '1', '10000', '5000', ['0.1', '0.1']),
    ],
    gpuSizing: {
      headroomFactor: sourced('1', 'Sheet!H1'),
      throughput: { ...sourced('1000000000', 'Sheet!T1'), source: 'estimated' },
      utilization: sourced('0.75', 'Sheet!U1'),
    },
    options: [
      api('api-basic', 'basic', '1', '2'),
      api('api-balanced', 'balanced', '0.5', '1'),
      api('api-flagship', 'flagship', '5', '10'),
      {
        kind: 'gpu',
        id: 'gpu-rental',
        name: 'GPU 임대',
        model: 'open-balanced',
        hosting: 'neocloud',
        hardware: 'A100',
        qualityTier: 'balanced',
        dataEnvironment: 'self_managed',
        gpusPerUnit: sourced('1'),
        acquisition: {
          kind: 'rental',
          billingUnit: 'gpu_hour',
          prices: [
            { pricingCondition: 'on_demand', pricePerGpu: d('2'), sourceRef: 'Gpu!OD' },
            { pricingCondition: 'reserved_1_year', pricePerGpu: d('1'), sourceRef: 'Gpu!R1' },
          ],
        },
        recurringCosts: [],
        bundledComponents: ['facility', 'maintenance'],
      },
      {
        kind: 'gpu',
        id: 'gpu-instance',
        name: 'GPU 인스턴스',
        model: 'open-balanced',
        hosting: 'hyperscaler',
        hardware: 'A100 × 8',
        qualityTier: 'balanced',
        dataEnvironment: 'self_managed',
        gpusPerUnit: sourced('8'),
        acquisition: {
          kind: 'rental',
          billingUnit: 'gpu_hour',
          prices: [{ pricingCondition: 'on_demand', pricePerUnit: d('16'), sourceRef: 'Gpu!I8' }],
        },
        recurringCosts: [],
        bundledComponents: ['facility', 'maintenance'],
      },
    ],
    defaults: {
      pricingCondition: 'reserved_1_year',
      selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
      baselineSelection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
      crossover: {
        selfHostOptionId: 'gpu-rental',
        minMonthlyTokens: d('1000000'),
        maxMonthlyTokens: d('10000000000'),
        chartPoints: 5,
        thresholdStep: d('100000000'),
        maxThroughput: d('10000000000'),
        operatingCosts: [
          { component: 'personnel', basis: 'per_month', amount: d('1000'), sourceRef: 'Ops!P1' },
        ],
      },
    },
    assumptionRanges: [
      {
        assumptionId: 'gpu-throughput',
        label: 'GPU당 월 처리량',
        note: '처리량 가정',
        sourceRef: 'Sheet!T1',
        low: { kind: 'throughput_multiplier', factor: d('0.5') },
        high: { kind: 'throughput_multiplier', factor: d('2') },
      },
      {
        assumptionId: 'employee-growth',
        label: '직원 수',
        note: '직원 수 가정',
        low: { kind: 'employees_multiplier', factor: d('0.5') },
        high: { kind: 'employees_multiplier', factor: d('1.5') },
      },
    ],
    knownIssues: [{ id: 'sample-issue', title: '확인 사항', detail: '설명', refs: ['Sheet!A1'] }],
    ...overrides,
  }
}

/** 기준정보 저장소 모의 객체다. 조회 횟수를 기록한다. */
export class FakeReferenceDataRepository implements ReferenceDataRepository {
  readonly requestedReleaseIds: string[] = []
  private readonly releases: readonly ReferenceRelease[]

  constructor(...releases: readonly ReferenceRelease[]) {
    this.releases = releases.length === 0 ? [syntheticRelease()] : releases
  }

  async getRelease(releaseId: string): Promise<ReferenceRelease> {
    this.requestedReleaseIds.push(releaseId)
    const release = this.releases.find((item) => item.releaseId === releaseId)
    if (release === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `없는 릴리스: ${releaseId}`)
    }
    return release
  }

  async listReleases() {
    return this.releases.map(({ releaseId, title, priceAsOf }) => ({ releaseId, title, priceAsOf }))
  }

  async getDefaultReleaseId(): Promise<string> {
    return this.releases[0]?.releaseId ?? ''
  }
}

/** 입력 문자열을 기록하고 FNV-1a 해시를 반환하는 모의 해시 함수다. */
export class FakeHasher implements Hasher {
  readonly inputs: string[] = []

  async sha256Hex(text: string): Promise<string> {
    this.inputs.push(text)
    let hash = 0xcbf29ce484222325n
    for (const char of text) {
      hash ^= BigInt(char.codePointAt(0) ?? 0)
      hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
    }
    return hash.toString(16).padStart(16, '0').repeat(4)
  }
}

/** 출력 500토큰을 10초 안에 완료하는 응답 속도 목표다. 사용자당 초당 50토큰이 필요하다. */
export const RESPONSE_TARGET_50 = Object.freeze({ outputTokens: '500', completionSeconds: '10' })

/**
 * 측정한 처리량 곡선이다. 응답 속도 10에서 GPU당 월 1.0B, maxInteractivity에서 0.2B이며,
 * 응답 속도 목표가 없는 업무는 1.0B를 사용한다.
 */
export function measuredCurve(maxInteractivity = '40'): ThroughputInput {
  return {
    tokensPerGpuPerMonth: '1000000000',
    source: 'measured',
    sourceRef: 'bench.csv',
    measuredAt: '2026-09-01',
    curve: [
      { interactivity: '10', tokensPerGpuPerMonth: '1000000000' },
      { interactivity: maxInteractivity, tokensPerGpuPerMonth: '200000000' },
    ],
  }
}

/** 합성 기준정보의 기본값으로 채운 시나리오다. */
export function syntheticScenario(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return {
    schemaVersion: 2,
    releaseId: 'synthetic-release',
    pricingCondition: 'reserved_1_year',
    periods: [
      { periodId: 'Y1', employees: '1000' },
      { periodId: 'Y2', employees: '2000' },
    ],
    workloads: [
      {
        workloadId: 'chat',
        requiredTier: 'basic',
        dataRequirement: 'any',
        participationRates: { Y1: '0.5', Y2: '0.5' },
      },
      {
        workloadId: 'analysis',
        requiredTier: 'balanced',
        dataRequirement: 'any',
        participationRates: { Y1: '0.2', Y2: '0.2' },
      },
      {
        workloadId: 'agent',
        requiredTier: 'flagship',
        dataRequirement: 'any',
        participationRates: { Y1: '0.1', Y2: '0.1' },
      },
    ],
    selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship' },
    baselineSelection: { chat: 'api-basic', analysis: 'api-balanced', agent: 'api-flagship' },
    ...overrides,
  }
}

export function withWorkload(
  scenario: ScenarioInput,
  workloadId: string,
  change: Partial<ScenarioInput['workloads'][number]>,
): ScenarioInput {
  return {
    ...scenario,
    workloads: scenario.workloads.map((item) =>
      item.workloadId === workloadId ? { ...item, ...change } : item,
    ),
  }
}

export const decimalOf = (text: string): Decimal => Decimal.parse(text)

/** GPU 8개 단위로 구매하는 대안을 추가한 기준정보다. 단위 가격은 $100,000이다. */
export function releaseWithPurchaseOption(): ReferenceRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    options: [
      ...base.options,
      {
        kind: 'gpu',
        id: 'gpu-owned',
        name: 'GPU 구매',
        model: 'open-balanced',
        hosting: 'on_premise',
        hardware: 'A100 × 8',
        qualityTier: 'balanced',
        dataEnvironment: 'self_managed',
        gpusPerUnit: { value: d('8') },
        acquisition: { kind: 'purchase', pricePerUnit: d('100000'), sourceRef: 'Capex!P1' },
        recurringCosts: [],
        bundledComponents: ['facility', 'maintenance'],
      },
    ],
  })
}

/** 모든 업무의 기간별 참여율을 같은 값으로 바꾼 시나리오다. */
export function withParticipation(
  scenario: ScenarioInput,
  rates: Readonly<Record<string, Readonly<Record<string, string>>>>,
): ScenarioInput {
  return {
    ...scenario,
    workloads: scenario.workloads.map((item) => ({
      ...item,
      participationRates: rates[item.workloadId] ?? item.participationRates,
    })),
  }
}
