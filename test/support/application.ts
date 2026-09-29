import type { ScenarioInput, ThroughputInput } from '@/application/dtos/scenario-input'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  SavedScenario,
  SavedScenarioList,
  SavedScenarioSummary,
  ScenarioRepository,
} from '@/application/ports/scenario-repository'
import type {
  ReferenceRelease,
  ReleaseAssumptionRange,
  ScopedRelease,
  SeatOptionTemplate,
  SourcedValue,
  WorkloadSetSummary,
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
  usageMode: 'interactive' | 'automated' = 'interactive',
): WorkloadTemplate {
  return {
    id,
    name: `업무 ${id}`,
    description: `${id} 설명`,
    requiredTier: { value: tier, sourceRef: `Sheet!${id}` },
    dataRequirement: { value: 'any' },
    usageMode: { value: usageMode, note: `${id} 사용 방식` },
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

/** 참여율로 수요를 계산하는 합성 업무 묶음이다. */
export const SYNTHETIC_SET: WorkloadSetSummary = Object.freeze({
  id: 'synthetic-set',
  name: '합성 전사 계획',
  description: '직원 수와 참여율로 수요를 계산하는 합성 업무 묶음이다.',
})

/** 업무별 사용자 수로 수요를 계산하는 합성 업무 묶음이다. */
export const TASK_SET: WorkloadSetSummary = Object.freeze({
  id: 'synthetic-tasks',
  name: '합성 업무 단위 견적',
  description: '업무별 사용자 수로 수요를 계산하는 합성 업무 묶음이다.',
})

/** 합성 기준정보에 기록한 1달러당 원화 환율이다. */
export const SYNTHETIC_KRW_RATE = '1300'

/**
 * 계산하기 쉬운 합성 기준정보다. 월 수요는 chat 입력·출력 100M, analysis 입력 40M·출력 10M,
 * agent 입력 20M·출력 10M이며, 2년차는 직원 수가 두 배라 수요도 두 배다. agent는 자동 실행 업무다.
 */
/** 가격을 검증한 릴리스다. 가격 검증 사유 없이 결론 상태를 시험할 때 사용한다. */
export function verifiedRelease(release: ScopedRelease = syntheticRelease()): ScopedRelease {
  return { ...release, verification: 'verified' }
}

export function syntheticRelease(overrides: Partial<ScopedRelease> = {}): ScopedRelease {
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
    workloadSet: SYNTHETIC_SET,
    workloadSets: [SYNTHETIC_SET],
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
      workload('agent', 'flagship', '1', '10000', '5000', ['0.1', '0.1'], 'automated'),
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
        gpusPerUnit: sourced('1', 'Gpu!U1'),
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
    exchangeRates: [
      {
        currency: 'KRW',
        rate: d(SYNTHETIC_KRW_RATE),
        asOf: '2026-09-25',
        sourceRef: 'Rates!KRW',
      },
    ],
    knownIssues: [{ id: 'sample-issue', title: '확인 사항', detail: '설명', refs: ['Sheet!A1'] }],
    ...overrides,
  }
}

function userWorkload(
  id: string,
  tier: 'basic' | 'balanced' | 'flagship',
  requests: string,
  input: string,
  output: string,
  users: string,
  usageMode: 'interactive' | 'automated' = 'interactive',
): WorkloadTemplate {
  return {
    id,
    name: `업무 ${id}`,
    description: `${id} 설명`,
    requiredTier: { value: tier, sourceRef: `Tasks!${id}` },
    dataRequirement: { value: 'any' },
    usageMode: { value: usageMode },
    demandProfile: {
      requestsPerUserPerDay: sourced(requests),
      inputTokensPerRequest: sourced(input),
      outputTokensPerRequest: sourced(output),
      multiplier: sourced('1'),
      workingDaysPerMonth: sourced('22'),
    },
    users: { annual: sourced(users, `Tasks!${id}-users`) },
  }
}

/**
 * 업무별 사용자 수로 수요를 계산하는 합성 업무 묶음을 적용한 기준정보다. 기간은 연간 1개(12개월, 직원 500명)다.
 * draft는 사용자 400명 × 일 5회 × 22일 = 월 44,000회이고 요청당 입력 500·출력 1,000 토큰이다.
 * coding은 사용자 100명 × 일 2회 × 22일 = 월 4,400회이고 요청당 입력 7,500·출력 2,500 토큰이다.
 */
export function taskSetRelease(overrides: Partial<ScopedRelease> = {}): ScopedRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    workloadSet: TASK_SET,
    workloadSets: [SYNTHETIC_SET, TASK_SET],
    periods: [
      {
        periodId: 'annual',
        label: '연간',
        months: sourced('12', 'Tasks!M1'),
        employees: sourced('500', 'Tasks!E1'),
      },
    ],
    workloads: [
      userWorkload('draft', 'basic', '5', '500', '1000', '400'),
      userWorkload('coding', 'flagship', '2', '7500', '2500', '100', 'automated'),
    ],
    defaults: {
      ...base.defaults,
      selection: { draft: 'api-basic', coding: 'api-flagship' },
      baselineSelection: { draft: 'api-flagship', coding: 'api-flagship' },
    },
    assumptionRanges: [
      ...base.assumptionRanges.filter(({ assumptionId }) => assumptionId === 'gpu-throughput'),
      {
        assumptionId: 'task-users',
        label: '업무별 사용자 수',
        note: '사용자 수 가정',
        low: { kind: 'users_multiplier', factor: d('0.5') },
        high: { kind: 'users_multiplier', factor: d('1.5') },
      },
    ],
    ...overrides,
  })
}

/** 합성 전사 계획과 합성 업무 단위 견적을 함께 제공하는 기준정보 저장소다. */
export function twoSetRepository(): FakeReferenceDataRepository {
  return new FakeReferenceDataRepository(
    syntheticRelease({ workloadSets: [SYNTHETIC_SET, TASK_SET] }),
    taskSetRelease(),
  )
}

/**
 * 업무 묶음을 적용한 기준정보를 릴리스로 되돌린다. 같은 릴리스 ID의 업무 묶음은 전달한 순서로 두고,
 * 민감도 범위는 그 범위를 포함한 업무 묶음에 적용한다. 릴리스 공통 값은 첫 번째 값을 사용한다.
 */
export function toReferenceReleases(scoped: readonly ScopedRelease[]): ReferenceRelease[] {
  const releaseIds = [...new Set(scoped.map(({ releaseId }) => releaseId))]
  return releaseIds.map((releaseId) => {
    const members = scoped.filter((item) => item.releaseId === releaseId)
    const first = members[0] ?? syntheticRelease()
    const ranges = new Map<string, ReleaseAssumptionRange>()
    for (const member of members) {
      for (const range of member.assumptionRanges) {
        const known = ranges.get(range.assumptionId)
        ranges.set(range.assumptionId, {
          ...(known ?? range),
          workloadSetIds: [...(known?.workloadSetIds ?? []), member.workloadSet.id],
        })
      }
    }
    return {
      releaseId,
      title: first.title,
      currency: first.currency,
      priceAsOf: first.priceAsOf,
      verification: first.verification,
      sourceNote: first.sourceNote,
      workloadSets: members.map((member) => ({
        ...member.workloadSet,
        periods: member.periods,
        workloads: member.workloads,
        selection: member.defaults.selection,
        baselineSelection: member.defaults.baselineSelection,
      })),
      gpuSizing: first.gpuSizing,
      options: first.options,
      defaults: {
        pricingCondition: first.defaults.pricingCondition,
        crossover: first.defaults.crossover,
      },
      assumptionRanges: [...ranges.values()],
      exchangeRates: first.exchangeRates,
      knownIssues: first.knownIssues,
    }
  })
}

/** 기준정보 저장소 모의 객체다. 조회 횟수를 기록한다. */
export class FakeReferenceDataRepository implements ReferenceDataRepository {
  readonly requestedReleaseIds: string[] = []
  private readonly releases: readonly ReferenceRelease[]

  /** 업무 묶음을 적용한 기준정보를 받아 릴리스로 되돌려 저장한다. 없으면 합성 기준정보를 사용한다. */
  constructor(...scoped: readonly ScopedRelease[]) {
    this.releases = toReferenceReleases(scoped.length === 0 ? [syntheticRelease()] : scoped)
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

/**
 * 메모리에 저장하는 시나리오 저장소 모의 객체다. 손상된 저장 항목 수와 저장소를 사용할 수 없는 상태를 흉내 낼 수
 * 있다. 목록은 최근에 저장한 순서다.
 */
export class FakeScenarioRepository implements ScenarioRepository {
  readonly entries = new Map<string, SavedScenario>()
  corruptCount = 0
  unavailable = false

  async save(entry: SavedScenario): Promise<Result<SavedScenarioSummary>> {
    return this.run(() => {
      this.entries.set(entry.id, entry)
      return { id: entry.id, name: entry.name, savedAt: entry.savedAt }
    })
  }

  async get(id: string): Promise<Result<SavedScenario>> {
    return this.run(() => {
      const entry = this.entries.get(id)
      if (entry === undefined) {
        throw new ApplicationError('SCENARIO_NOT_FOUND', `저장한 시나리오가 없다: ${id}`)
      }
      return entry
    })
  }

  async list(): Promise<Result<SavedScenarioList>> {
    return this.run(() => ({
      entries: [...this.entries.values()]
        .map(({ id, name, savedAt }) => ({ id, name, savedAt }))
        .toSorted((left, right) => (left.savedAt < right.savedAt ? 1 : -1)),
      corruptCount: this.corruptCount,
    }))
  }

  async delete(id: string): Promise<Result<{ readonly id: string }>> {
    return this.run(() => {
      if (!this.entries.delete(id)) {
        throw new ApplicationError('SCENARIO_NOT_FOUND', `저장한 시나리오가 없다: ${id}`)
      }
      return { id }
    })
  }

  private run<T>(action: () => T): Result<T> {
    if (this.unavailable) {
      return failure(
        new ApplicationError('STORAGE_UNAVAILABLE', '브라우저 저장소를 사용할 수 없다.'),
      )
    }
    try {
      return success(action())
    } catch (error) {
      if (error instanceof ApplicationError) {
        return failure(error)
      }
      throw error
    }
  }
}

/** 정해 둔 시각을 차례로 반환하는 시계 모의 객체다. 마지막 시각 뒤에는 마지막 시각을 반복한다. */
export class FixedClock implements Clock {
  private index = 0

  constructor(private readonly times: readonly string[] = ['2026-09-26T09:00:00.000Z']) {}

  now(): string {
    const time = this.times[Math.min(this.index, this.times.length - 1)] ?? ''
    this.index += 1
    return time
  }
}

/** 'scenario-1', 'scenario-2'처럼 차례로 ID를 만드는 모의 객체다. */
export class SequenceIdGenerator implements IdGenerator {
  private count = 0

  next(): string {
    this.count += 1
    return `scenario-${this.count}`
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
    schemaVersion: 3,
    releaseId: 'synthetic-release',
    workloadSetId: 'synthetic-set',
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

/** 합성 업무 단위 견적의 기본값으로 채운 시나리오다. */
export function taskScenario(overrides: Partial<ScenarioInput> = {}): ScenarioInput {
  return {
    schemaVersion: 3,
    releaseId: 'synthetic-release',
    workloadSetId: 'synthetic-tasks',
    pricingCondition: 'reserved_1_year',
    periods: [{ periodId: 'annual', employees: '500' }],
    workloads: [
      {
        workloadId: 'draft',
        requiredTier: 'basic',
        dataRequirement: 'any',
        users: { annual: '400' },
      },
      {
        workloadId: 'coding',
        requiredTier: 'flagship',
        dataRequirement: 'any',
        users: { annual: '100' },
      },
    ],
    selection: { draft: 'api-basic', coding: 'api-flagship' },
    baselineSelection: { draft: 'api-flagship', coding: 'api-flagship' },
    ...overrides,
  }
}

/** 업무 묶음 ID를 뺀 시나리오 객체다. 업무 묶음이 없는 이전 버전의 저장값을 흉내 낸다. */
export function withoutWorkloadSet(scenario: ScenarioInput): Record<string, unknown> {
  return Object.fromEntries(Object.entries(scenario).filter(([key]) => key !== 'workloadSetId'))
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

/** GPU가 싸고 처리량이 낮아 처리량 가정에 따라 선택 조합과 기준안의 우열이 바뀌는 기준정보다. */
export function throughputSensitiveRelease(): ScopedRelease {
  const base = syntheticRelease()
  return syntheticRelease({
    gpuSizing: {
      ...base.gpuSizing,
      throughput: { value: d('10000000'), source: 'estimated', sourceRef: 'Sheet!T1' },
    },
    options: base.options.map((option) =>
      option.id === 'gpu-rental' && option.kind === 'gpu' && option.acquisition.kind === 'rental'
        ? {
            ...option,
            acquisition: {
              ...option.acquisition,
              prices: [{ pricingCondition: 'reserved_1_year', pricePerGpu: d('0.01') }],
            },
          }
        : option,
    ),
    defaults: {
      ...base.defaults,
      crossover: { ...base.defaults.crossover, thresholdStep: d('1000000') },
    },
  })
}

/** GPU 8개 단위로 구매하는 대안을 추가한 기준정보다. 단위 가격은 $100,000이다. */
export function releaseWithPurchaseOption(): ScopedRelease {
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

/** 최소 좌석 수가 없는 좌석형 대안이다. 좌석당 월 단가는 월 결제 $30, 연 결제 $25다. */
export const SEAT_OPTION_WITHOUT_MINIMUM: SeatOptionTemplate = {
  kind: 'seat',
  id: 'seat-team',
  name: '팀 좌석 구독',
  model: 'model-seat',
  qualityTier: 'flagship',
  dataEnvironment: 'provider_managed',
  prices: [
    { billing: 'monthly', pricePerSeatPerMonth: d('30'), sourceRef: 'Seat!M' },
    { billing: 'annual', pricePerSeatPerMonth: d('25'), sourceRef: 'Seat!A' },
  ],
  recurringCosts: [],
  bundledComponents: ['facility', 'maintenance'],
}

/** 좌석형 대안이다. 좌석당 월 단가는 월 결제 $30, 연 결제 $25이고 최소 5석이다. */
export const SEAT_OPTION: SeatOptionTemplate = {
  ...SEAT_OPTION_WITHOUT_MINIMUM,
  minimumSeats: { value: d('5'), sourceRef: 'Seat!MIN' },
}

/** 좌석형 대안을 추가한 기준정보다. */
export function releaseWithSeatOption(
  base: ScopedRelease = syntheticRelease(),
  seat: SeatOptionTemplate = SEAT_OPTION,
): ScopedRelease {
  return { ...base, options: [...base.options, seat] }
}

/**
 * gpu-rental에 월 $100의 소프트웨어 비용을 추가한 기준정보다. 사용량이 없어도 12개월 금액은 $1,200이므로, 사용량이
 * 없는 업무의 공유 비용 배분을 확인할 때 사용한다.
 */
export function releaseWithRentalSoftwareFee(
  base: ScopedRelease = syntheticRelease(),
): ScopedRelease {
  return {
    ...base,
    options: base.options.map((option) =>
      option.id === 'gpu-rental'
        ? {
            ...option,
            recurringCosts: [{ component: 'software', basis: 'per_month', amount: d('100') }],
          }
        : option,
    ),
  }
}

/**
 * api-basic과 api-flagship에 캐시 단가와 배치 할인율을 추가한 기준정보다. 캐시 단가는 입력 단가의 0.1배(읽기),
 * 1.25배(쓰기)이고 배치 할인율은 50%다. api-balanced에는 캐시 단가와 배치 할인율이 없다.
 */
export function releaseWithDiscounts(base: ScopedRelease = syntheticRelease()): ScopedRelease {
  const cacheOf: Readonly<Record<string, readonly [string, string]>> = {
    'api-basic': ['0.1', '1.25'],
    'api-flagship': ['0.5', '6.25'],
  }
  return {
    ...base,
    options: base.options.map((option) => {
      const cache = cacheOf[option.id]
      if (option.kind !== 'api' || cache === undefined) {
        return option
      }
      return {
        ...option,
        pricing: {
          ...option.pricing,
          cache: {
            readPerMillion: d(cache[0]),
            writePerMillion: d(cache[1]),
            sourceRef: `Cache!${option.id}`,
          },
          batch: { discountRate: d('0.5'), sourceRef: `Batch!${option.id}` },
        },
      }
    }),
  }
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

/**
 * 결과 DTO의 모든 USD 금액을 원화로 환산한 값이다. 표시 통화 테스트의 기대값으로 사용한다. 금액 DTO는
 * amount와 currency만 가진 객체이며, 근거의 입력값은 형태가 다르므로 바꾸지 않는다.
 */
export function convertedToKrw<T>(value: T, rate: string = SYNTHETIC_KRW_RATE): T {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => convertedToKrw(item, rate)) as T
  }
  if (value === null || typeof value !== 'object') {
    return value
  }
  const entries = Object.entries(value)
  const record = Object.fromEntries(entries)
  const isUsdMoney =
    entries.length === 2 && typeof record.amount === 'string' && record.currency === 'USD'
  if (isUsdMoney) {
    return {
      amount: Decimal.parse(record.amount as string)
        .times(Decimal.parse(rate))
        .toString(),
      currency: 'KRW',
      original: { amount: record.amount, currency: 'USD' },
    } as T
  }
  return Object.fromEntries(entries.map(([key, item]) => [key, convertedToKrw(item, rate)])) as T
}

/** 계산 기록을 뺀 결과다. 표시 통화가 다르면 계산 실행 ID가 다르므로 금액만 비교할 때 사용한다. */
export function withoutRecord<T extends object>(view: T): Omit<T, 'record'> {
  return Object.fromEntries(Object.entries(view).filter(([key]) => key !== 'record')) as Omit<
    T,
    'record'
  >
}
