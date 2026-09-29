import { describe, expect, it } from 'vitest'
import {
  createApiOption,
  createGpuOption,
  createSeatOption,
  type DeploymentOption,
  type GpuDeploymentOption,
  type SeatDeploymentOption,
} from '@/domain/entities/deployment-option'
import { createWorkload, type Workload } from '@/domain/entities/workload'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  applyExperiments,
  EXPERIMENT_KINDS,
  experimentApplicability,
  type Experiment,
  type GpuOperationsExperiment,
} from '@/domain/services/experiment'
import { buildDeploymentMix, type MixInput } from '@/domain/services/mix'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import {
  apiOptionProps,
  gpuOptionProps,
  hardwareOptionProps,
  seatOptionProps,
  workloadProps,
} from '../../../support/builders'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

// 업무: coding(사람이 사용, Flagship 요구), reports(자동 실행, Basic 요구), agent(자동 실행, 응답 속도 목표),
// chat(사람이 사용, 좌석형), secure(자동 실행, 자체 관리 환경 필요)
const coding = createWorkload(
  workloadProps({ id: 'coding', name: 'Coding', requiredTier: 'flagship' }),
)
const reports = createWorkload(
  workloadProps({ id: 'reports', name: 'Reports', requiredTier: 'basic', usageMode: 'automated' }),
)
const agent = createWorkload(
  workloadProps({
    id: 'agent',
    name: 'Agent',
    requiredTier: 'balanced',
    usageMode: 'automated',
    responseTarget: createResponseTarget({ outputTokens: d('500'), completionSeconds: d('10') }),
  }),
)
const chat = createWorkload(workloadProps({ id: 'chat', name: 'Chat', requiredTier: 'basic' }))
const secure = createWorkload(
  workloadProps({
    id: 'secure',
    name: 'Secure',
    requiredTier: 'balanced',
    dataRequirement: 'self_managed_only',
    usageMode: 'automated',
  }),
)

const flagship = createApiOption(
  apiOptionProps({
    id: 'closed-flagship',
    channel: 'closed',
    qualityTier: 'flagship',
    pricing: {
      inputPerMillion: d('5'),
      outputPerMillion: d('25'),
      cache: { readPerMillion: d('0.5'), writePerMillion: d('6.25') },
      batch: { discountRate: d('0.5') },
    },
  }),
)
const basic = createApiOption(
  apiOptionProps({
    id: 'closed-basic',
    channel: 'closed',
    qualityTier: 'basic',
    pricing: {
      inputPerMillion: d('1'),
      outputPerMillion: d('5'),
      cache: { readPerMillion: d('0.1'), writePerMillion: d('1.25') },
      batch: { discountRate: d('0.5') },
    },
  }),
)
const openBalanced = createApiOption(apiOptionProps({ id: 'open-balanced' }))
const gpu = createGpuOption(
  gpuOptionProps({
    id: 'gpu-rental',
    capacity: {
      headroomFactor: d('1'),
      gpusPerUnit: d('1'),
      throughput: {
        tokensPerGpuPerMonth: d('1000000000'),
        source: 'estimated',
        curve: {
          points: [
            { interactivity: d('20'), throughput: d('1000000000') },
            { interactivity: d('60'), throughput: d('400000000') },
          ],
        },
      },
    },
  }),
)
const seat = createSeatOption(seatOptionProps({ id: 'seat' }))

const OPTIONS: readonly DeploymentOption[] = [flagship, basic, openBalanced, gpu, seat]
const WORKLOADS: readonly Workload[] = [coding, reports, agent, chat, secure]
const ALL = WORKLOADS.map(({ id }) => id)

/** 업무별 월 수요(입력 토큰, 출력 토큰, 사용자 수)다. 기간은 12개월 1개다. */
const MONTHLY: Readonly<Record<string, readonly [string, string, string]>> = {
  coding: ['100000000', '20000000', '100'],
  reports: ['200000000', '10000000', '10'],
  agent: ['50000000', '50000000', '5'],
  chat: ['10000000', '10000000', '200'],
  secure: ['300000000', '100000000', '10'],
}

function baseInput(overrides: Partial<MixInput> = {}): MixInput {
  return {
    workloads: WORKLOADS,
    options: OPTIONS,
    periods: [{ periodId: 'Y1', months: d('12'), employees: d('1000') }],
    demands: WORKLOADS.map(({ id }) => {
      const [input, output, users] = MONTHLY[id] ?? ['0', '0', '0']
      return {
        workloadId: id,
        periodId: 'Y1',
        monthly: tokenVolume(d(input), d(output)),
        users: d(users),
      }
    }),
    selection: {
      coding: 'closed-flagship',
      reports: 'closed-flagship',
      agent: 'open-balanced',
      chat: 'seat',
      secure: 'gpu-rental',
    },
    ...overrides,
  }
}

const demandOf = (input: MixInput, workloadId: string) =>
  input.demands.find((demand) => demand.workloadId === workloadId)

const scopeOf = (input: MixInput, experiment: Experiment) =>
  applyExperiments(input, [experiment]).scopes[0]

describe('applyExperiments', () => {
  it('기준 입력을 바꾸지 않고, 실험을 적용한 복사본을 만든다', () => {
    // Arrange
    const input = baseInput()

    // Act
    const result = applyExperiments(input, [
      { kind: 'context_reduction', workloadIds: ['coding'], reduction: d('0.3') },
    ])

    // Assert
    expect(demandOf(input, 'coding')?.monthly.input.toString()).toBe('100000000')
    expect(demandOf(result.input, 'coding')?.monthly.input.toString()).toBe('70000000')
    expect(result.input).not.toBe(input)
  })

  it('실험 목록의 순서와 관계없이 정해진 순서(모델 구성, 컨텍스트, 캐시, 배치, 약정, GPU 운영)로 적용한다', () => {
    // Act: 캐시 실험을 먼저 지정해도 모델 구성 실험으로 나눈 요청에 캐시를 적용한다.
    const result = applyExperiments(baseInput(), [
      { kind: 'prompt_caching', workloadIds: ['coding'], readShare: d('0.5'), writeShare: d('0') },
      {
        kind: 'model_routing',
        workloadIds: ['coding'],
        topShare: d('0.2'),
        routedOptionId: 'closed-basic',
      },
    ])

    // Assert
    expect(EXPERIMENT_KINDS).toEqual([
      'model_routing',
      'context_reduction',
      'prompt_caching',
      'batch_processing',
      'commitment',
      'gpu_operations',
    ])
    expect(result.scopes.map(({ kind }) => kind)).toEqual(['model_routing', 'prompt_caching'])
    expect(result.scopes[1]?.applied).toEqual(['coding', 'coding-routed'])
    expect(Object.keys(result.input.apiBilling ?? {})).toEqual(['coding', 'coding-routed'])
  })

  it('같은 종류의 실험을 두 번 지정하면 거부한다', () => {
    // Act
    const error = captureError(() =>
      applyExperiments(baseInput(), [
        { kind: 'context_reduction', workloadIds: ['coding'], reduction: d('0.3') },
        { kind: 'context_reduction', workloadIds: ['reports'], reduction: d('0.1') },
      ]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('experiments')
  })

  it('업무가 선택한 대안이 계산 입력에 없으면 거부한다', () => {
    // Arrange
    const input = baseInput({ selection: { ...baseInput().selection, coding: 'unknown' } })

    // Act
    const error = captureError(() =>
      applyExperiments(input, [
        { kind: 'context_reduction', workloadIds: ['coding'], reduction: d('0.3') },
      ]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('selection')
  })

  it('실험 범위에 정의되지 않은 업무가 있으면 거부한다', () => {
    // Act
    const error = captureError(() =>
      applyExperiments(baseInput(), [
        { kind: 'context_reduction', workloadIds: ['unknown'], reduction: d('0.3') },
      ]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('workloadIds')
  })

  it('실험 6종을 모두 적용한 복사본으로 조합 비용을 계산할 수 있다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      {
        kind: 'model_routing',
        workloadIds: ALL,
        topShare: d('0.2'),
        routedOptionId: 'closed-basic',
      },
      { kind: 'context_reduction', workloadIds: ALL, reduction: d('0.3') },
      { kind: 'prompt_caching', workloadIds: ALL, readShare: d('0.5'), writeShare: d('0.1') },
      { kind: 'batch_processing', workloadIds: ALL, share: d('0.5') },
      {
        kind: 'commitment',
        pricingCondition: 'on_demand',
        repricedOptions: [onDemandGpu(), annualSeat()],
      },
      {
        kind: 'gpu_operations',
        utilization: { target: d('0.9'), base: d('0.75') },
        headroomFactor: d('1.2'),
      },
    ])
    const mix = buildDeploymentMix(result.input)

    // Assert
    expect(mix.periods[0]?.total.status).toBe('calculated')
    expect(result.scopes).toHaveLength(6)
  })
})

describe('캐시 사용 실험', () => {
  it('캐시 단가가 있는 API 대안의 업무에 캐시 읽기·쓰기 비중을 적용하고, 적용하지 않은 업무는 사유를 기록한다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      { kind: 'prompt_caching', workloadIds: ALL, readShare: d('0.5'), writeShare: d('0.1') },
    ])

    // Assert
    expect(result.scopes[0]?.applied).toEqual(['coding', 'reports'])
    expect(result.scopes[0]?.skipped).toEqual([
      { workloadId: 'agent', reason: 'NO_CACHE_PRICING' },
      { workloadId: 'chat', reason: 'SEAT_OPTION' },
      { workloadId: 'secure', reason: 'GPU_OPTION' },
    ])
    expect(result.input.apiBilling?.coding).toEqual({
      cacheReadShare: d('0.5'),
      cacheWriteShare: d('0.1'),
      batchShare: d('0'),
    })
    expect(result.input.apiBilling?.agent).toBeUndefined()
  })

  it('실험 범위에 없는 업무는 적용하지 않고 사유도 기록하지 않는다', () => {
    // Act
    const scope = scopeOf(baseInput(), {
      kind: 'prompt_caching',
      workloadIds: ['reports'],
      readShare: d('0.5'),
      writeShare: d('0'),
    })

    // Assert
    expect(scope?.applied).toEqual(['reports'])
    expect(scope?.skipped).toEqual([])
  })

  it.each<[string, Experiment]>([
    [
      'readShare',
      { kind: 'prompt_caching', workloadIds: ALL, readShare: d('1.1'), writeShare: d('0') },
    ],
    [
      'writeShare',
      { kind: 'prompt_caching', workloadIds: ALL, readShare: d('0'), writeShare: d('-0.1') },
    ],
    [
      'cacheShares',
      { kind: 'prompt_caching', workloadIds: ALL, readShare: d('0.8'), writeShare: d('0.3') },
    ],
  ])('비중이 규칙에 맞지 않으면 거부한다: %s', (field, experiment) => {
    // Act
    const error = captureError(() => applyExperiments(baseInput(), [experiment]))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('배치 처리 실험', () => {
  it('응답 속도 목표가 없는 자동 실행 업무 중 배치 할인이 있는 API 대안의 업무에만 배치 비중을 적용한다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      { kind: 'batch_processing', workloadIds: ALL, share: d('0.5') },
    ])

    // Assert
    expect(result.scopes[0]?.applied).toEqual(['reports'])
    expect(result.scopes[0]?.skipped).toEqual([
      { workloadId: 'coding', reason: 'INTERACTIVE_WORKLOAD' },
      { workloadId: 'agent', reason: 'RESPONSE_TARGET' },
      { workloadId: 'chat', reason: 'INTERACTIVE_WORKLOAD' },
      { workloadId: 'secure', reason: 'GPU_OPTION' },
    ])
    expect(result.input.apiBilling?.reports).toEqual({
      cacheReadShare: d('0'),
      cacheWriteShare: d('0'),
      batchShare: d('0.5'),
    })
  })

  it('배치 할인이 없는 API 대안의 업무는 적용하지 않는다', () => {
    // Act
    const scope = scopeOf(
      baseInput({ selection: { ...baseInput().selection, reports: 'open-balanced' } }),
      {
        kind: 'batch_processing',
        workloadIds: ['reports'],
        share: d('0.5'),
      },
    )

    // Assert
    expect(scope?.skipped).toEqual([{ workloadId: 'reports', reason: 'NO_BATCH_PRICING' }])
  })

  it('캐시 실험과 함께 적용하면 같은 업무의 과금 구성에 두 조건을 모두 기록한다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      { kind: 'batch_processing', workloadIds: ['reports'], share: d('0.5') },
      {
        kind: 'prompt_caching',
        workloadIds: ['reports'],
        readShare: d('0.5'),
        writeShare: d('0.1'),
      },
    ])

    // Assert
    expect(result.input.apiBilling?.reports).toEqual({
      cacheReadShare: d('0.5'),
      cacheWriteShare: d('0.1'),
      batchShare: d('0.5'),
    })
  })

  it.each(['0', '1.5'])('배치 비중은 0보다 크고 1 이하여야 한다: %s', (share) => {
    // Act
    const error = captureError(() =>
      applyExperiments(baseInput(), [
        { kind: 'batch_processing', workloadIds: ALL, share: d(share) },
      ]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('share')
  })
})

describe('컨텍스트 조정 실험', () => {
  it('요청당 입력 토큰을 감소율만큼 줄이고 출력 토큰은 유지한다. 좌석형 대안의 업무는 적용하지 않는다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      { kind: 'context_reduction', workloadIds: ALL, reduction: d('0.3') },
    ])

    // Assert
    expect(result.scopes[0]?.applied).toEqual(['coding', 'reports', 'agent', 'secure'])
    expect(result.scopes[0]?.skipped).toEqual([{ workloadId: 'chat', reason: 'SEAT_OPTION' }])
    expect(demandOf(result.input, 'secure')?.monthly).toEqual(
      tokenVolume(d('210000000'), d('100000000')),
    )
    expect(demandOf(result.input, 'chat')?.monthly).toEqual(
      tokenVolume(d('10000000'), d('10000000')),
    )
  })

  it.each(['0', '1'])('감소율은 0보다 크고 1보다 작아야 한다: %s', (reduction) => {
    // Act
    const error = captureError(() =>
      applyExperiments(baseInput(), [
        { kind: 'context_reduction', workloadIds: ALL, reduction: d(reduction) },
      ]),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe('reduction')
  })
})

describe('모델 구성 실험', () => {
  const routing = (overrides: Partial<Extract<Experiment, { kind: 'model_routing' }>> = {}) =>
    ({
      kind: 'model_routing',
      workloadIds: ALL,
      topShare: d('0.2'),
      routedOptionId: 'closed-basic',
      ...overrides,
    }) satisfies Experiment

  it('상위 모델 비중만 현재 대안으로 처리하고, 나머지 요청은 하위 등급 대안으로 처리하도록 업무를 나눈다', () => {
    // Act
    const result = applyExperiments(baseInput(), [routing({ workloadIds: ['coding'] })])

    // Assert
    expect(result.input.workloads.map(({ id }) => id)).toEqual([
      'coding',
      'coding-routed',
      'reports',
      'agent',
      'chat',
      'secure',
    ])
    expect(demandOf(result.input, 'coding')?.monthly).toEqual(
      tokenVolume(d('20000000'), d('4000000')),
    )
    expect(demandOf(result.input, 'coding-routed')?.monthly).toEqual(
      tokenVolume(d('80000000'), d('16000000')),
    )
    expect(demandOf(result.input, 'coding-routed')?.users).toEqual(d('100'))
    expect(result.input.selection['coding-routed']).toBe('closed-basic')
    expect(result.origins).toEqual({ 'coding-routed': 'coding' })
  })

  it('하위 대안의 품질 등급이 요구 등급보다 낮으면 차단하지 않고 요구 품질 등급 미충족 요청 비중을 영향으로 기록한다', () => {
    // Act
    const scope = scopeOf(baseInput(), routing())

    // Assert
    expect(scope?.applied).toEqual(['coding', 'reports', 'agent'])
    expect(scope?.impacts).toEqual([
      {
        code: 'QUALITY_TIER_BELOW_REQUIRED',
        workloadId: 'coding',
        share: d('0.8'),
        required: 'flagship',
        offered: 'basic',
      },
      {
        code: 'QUALITY_TIER_BELOW_REQUIRED',
        workloadId: 'agent',
        share: d('0.8'),
        required: 'balanced',
        offered: 'basic',
      },
      { code: 'RESPONSE_SPEED_UNCONFIRMED', workloadId: 'agent' },
    ])
  })

  it('좌석형 대안의 업무, 하위 대안이 처리 조건을 충족하지 않는 업무, 하위 등급이 아닌 대안은 적용하지 않는다', () => {
    // Act
    const toBasic = scopeOf(baseInput(), routing())
    const toFlagship = scopeOf(
      baseInput(),
      routing({ workloadIds: ['coding', 'agent'], routedOptionId: 'closed-flagship' }),
    )

    // Assert
    expect(toBasic?.skipped).toEqual([
      { workloadId: 'chat', reason: 'SEAT_OPTION' },
      { workloadId: 'secure', reason: 'ROUTED_OPTION_INELIGIBLE', violations: ['DATA_CONSTRAINT'] },
    ])
    expect(toFlagship?.skipped).toEqual([
      { workloadId: 'coding', reason: 'SAME_OPTION' },
      { workloadId: 'agent', reason: 'NOT_LOWER_TIER' },
    ])
  })

  it('상위 모델 비중이 0이면 모든 요청을 하위 대안으로 처리한다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      routing({ workloadIds: ['reports'], topShare: d('0') }),
    ])

    // Assert
    expect(demandOf(result.input, 'reports')?.monthly).toEqual(tokenVolume(d('0'), d('0')))
    expect(demandOf(result.input, 'reports-routed')?.monthly).toEqual(
      tokenVolume(d('200000000'), d('10000000')),
    )
  })

  it('나눈 업무의 ID가 기존 업무와 겹치면 겹치지 않는 번호를 붙인다', () => {
    // Arrange
    const existingIds = ['coding-routed', 'coding-routed-2']
    const input = baseInput({
      workloads: [
        ...WORKLOADS,
        ...existingIds.map((id) => createWorkload(workloadProps({ id, name: 'Existing' }))),
      ],
      demands: [
        ...baseInput().demands,
        ...existingIds.map((workloadId) => ({
          workloadId,
          periodId: 'Y1',
          monthly: tokenVolume(d('1'), d('1')),
          users: d('1'),
        })),
      ],
      selection: {
        ...baseInput().selection,
        ...Object.fromEntries(existingIds.map((id) => [id, 'closed-basic'])),
      },
    })

    // Act
    const result = applyExperiments(input, [routing({ workloadIds: ['coding'] })])

    // Assert
    expect(result.origins).toEqual({ 'coding-routed-3': 'coding' })
  })

  it.each<[string, Partial<Extract<Experiment, { kind: 'model_routing' }>>]>([
    ['topShare', { topShare: d('1') }],
    ['topShare', { topShare: d('-0.1') }],
    ['routedOptionId', { routedOptionId: 'unknown' }],
    ['routedOptionId', { routedOptionId: 'seat' }],
  ])('설정이 규칙에 맞지 않으면 거부한다: %s', (field, overrides) => {
    // Act
    const error = captureError(() => applyExperiments(baseInput(), [routing(overrides)]))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

/** 단가 조건을 온디맨드로 바꾼 GPU 임대 대안이다. GPU당 월 $20이다. */
function onDemandGpu(): GpuDeploymentOption {
  return createGpuOption({
    ...gpu,
    acquisition: {
      kind: 'rental',
      pricingCondition: 'on_demand',
      pricePerGpu: d('20'),
      billingUnit: 'gpu_month',
    },
  })
}

/** 연 결제로 바꾼 좌석형 대안이다. 좌석당 월 $20이다. */
function annualSeat(): SeatDeploymentOption {
  return createSeatOption({
    ...seat,
    subscription: { ...seat.subscription, billing: 'annual', pricePerSeatPerMonth: d('20') },
  })
}

describe('약정 조건 실험', () => {
  it('GPU 임대 대안의 단가와 좌석형 대안의 결제 방식을 새 단가 조건의 값으로 바꾸고, 약정 기간을 영향으로 기록한다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      {
        kind: 'commitment',
        pricingCondition: 'on_demand',
        repricedOptions: [onDemandGpu(), annualSeat()],
      },
    ])

    // Assert
    const options = new Map(result.input.options.map((option) => [option.id, option]))
    const rental = options.get('gpu-rental')
    const subscription = options.get('seat')
    expect(rental?.kind === 'gpu' ? rental.acquisition : undefined).toMatchObject({
      pricingCondition: 'on_demand',
      pricePerGpu: d('20'),
    })
    expect(rental?.kind === 'gpu' ? rental.capacity : undefined).toEqual(gpu.capacity)
    expect(subscription?.kind === 'seat' ? subscription.subscription.billing : undefined).toBe(
      'annual',
    )
    expect(options.get('closed-flagship')).toBe(flagship)
    expect(result.scopes[0]?.applied).toEqual(['chat', 'secure'])
    expect(result.scopes[0]?.skipped).toEqual([
      { workloadId: 'coding', reason: 'API_OPTION' },
      { workloadId: 'reports', reason: 'API_OPTION' },
      { workloadId: 'agent', reason: 'API_OPTION' },
    ])
    expect(result.scopes[0]?.impacts).toEqual([
      { code: 'COMMITMENT_MONTHS', optionId: 'gpu-rental', months: d('0') },
      { code: 'COMMITMENT_MONTHS', optionId: 'seat', months: d('12') },
    ])
  })

  it('GPU 구매 대안의 업무는 단가 조건이 없으므로 적용하지 않는다', () => {
    // Arrange
    const purchase = createGpuOption(
      gpuOptionProps({
        id: 'gpu-purchase',
        acquisition: { kind: 'purchase', pricePerGpu: d('1') },
      }),
    )
    const input = baseInput({
      options: [...OPTIONS, purchase],
      selection: { ...baseInput().selection, secure: 'gpu-purchase' },
    })

    // Act
    const scope = scopeOf(input, {
      kind: 'commitment',
      pricingCondition: 'on_demand',
      repricedOptions: [onDemandGpu(), annualSeat()],
    })

    // Assert
    expect(scope?.skipped).toContainEqual({ workloadId: 'secure', reason: 'PURCHASE_OPTION' })
  })

  it.each<[string, readonly DeploymentOption[]]>([
    ['좌석형 대안 없음', [onDemandGpu()]],
    ['GPU 임대 대안 없음', [annualSeat()]],
    [
      'GPU 임대 대안의 종류가 다름',
      [createApiOption({ ...basic, id: 'gpu-rental' }), annualSeat()],
    ],
  ])(
    '새 단가 조건의 대안에 바꿀 대안이 없거나 종류가 다르면 거부한다: %s',
    (_label, repricedOptions) => {
      // Act
      const error = captureError(() =>
        applyExperiments(baseInput(), [
          { kind: 'commitment', pricingCondition: 'on_demand', repricedOptions },
        ]),
      )

      // Assert
      expect(error).toBeInstanceOf(InvalidInputError)
      expect((error as InvalidInputError).field).toBe('repricedOptions')
    },
  )
})

describe('GPU 운영 조건 실험', () => {
  it('가동률은 기준 가동률에 대한 비율로 처리량 곡선을 포함한 GPU당 처리량을 바꾸고, 여유율을 바꾼다', () => {
    // Act
    const result = applyExperiments(baseInput(), [
      {
        kind: 'gpu_operations',
        utilization: { target: d('0.9'), base: d('0.75') },
        headroomFactor: d('1.2'),
      },
    ])

    // Assert
    const option = result.input.options.find(({ id }) => id === 'gpu-rental')
    const capacity = option?.kind === 'gpu' ? option.capacity : undefined
    expect(capacity?.headroomFactor).toEqual(d('1.2'))
    expect(capacity?.throughput?.tokensPerGpuPerMonth).toEqual(d('1200000000'))
    expect(capacity?.throughput?.curve?.points.map(({ throughput }) => throughput)).toEqual([
      d('1200000000'),
      d('480000000'),
    ])
    expect(result.scopes[0]?.applied).toEqual(['secure'])
    expect(result.scopes[0]?.skipped).toEqual([
      { workloadId: 'coding', reason: 'API_OPTION' },
      { workloadId: 'reports', reason: 'API_OPTION' },
      { workloadId: 'agent', reason: 'API_OPTION' },
      { workloadId: 'chat', reason: 'SEAT_OPTION' },
    ])
  })

  it('측정값 처리량은 목표 가동률이 기준 가동률과 다르면 추정값으로 바꾸고, 같으면 측정값으로 유지한다', () => {
    // Arrange: 측정값은 기준 가동률에서 잰 값이므로, 가동률을 바꿔 환산한 처리량은 측정값이 아니다.
    const measured = baseInput({
      options: OPTIONS.map((option) =>
        option.kind === 'gpu' && option.capacity.throughput !== undefined
          ? createGpuOption({
              ...option,
              capacity: {
                ...option.capacity,
                throughput: { ...option.capacity.throughput, source: 'measured' },
              },
            })
          : option,
      ),
    })
    const sourceAfter = (target: string) => {
      const result = applyExperiments(measured, [
        { kind: 'gpu_operations', utilization: { target: d(target), base: d('0.75') } },
      ])
      const option = result.input.options.find(({ id }) => id === 'gpu-rental')
      return option?.kind === 'gpu' ? option.capacity.throughput?.source : undefined
    }

    // Act & Assert
    expect(sourceAfter('0.9')).toBe('estimated')
    expect(sourceAfter('0.75')).toBe('measured')
  })

  it('가동률로 환산한 처리량은 원본 위치를 지우고 환산 과정을 기록하며, 바꾼 여유율에는 실험의 출처를 기록한다', () => {
    // Arrange: 처리량과 여유율에 원본 위치가 있는 GPU 대안이다.
    const sourced = baseInput({
      options: OPTIONS.map((option) =>
        option.kind === 'gpu' && option.capacity.throughput !== undefined
          ? createGpuOption({
              ...option,
              capacity: {
                ...option.capacity,
                headroomFactorSourceRef: 'Sheet!H1',
                throughput: { ...option.capacity.throughput, sourceRef: 'Sheet!T1' },
              },
            })
          : option,
      ),
    })
    const capacityAfter = (experiment: GpuOperationsExperiment) => {
      const result = applyExperiments(sourced, [experiment])
      const option = result.input.options.find(({ id }) => id === 'gpu-rental')
      return option?.kind === 'gpu' ? option.capacity : undefined
    }

    // Act
    const scaled = capacityAfter({
      kind: 'gpu_operations',
      utilization: {
        target: d('0.9'),
        base: d('0.75'),
        targetSourceRef: 'user-input',
        baseSourceRef: 'Sheet!U1',
      },
    })
    const unchanged = capacityAfter({
      kind: 'gpu_operations',
      utilization: { target: d('0.75'), base: d('0.75') },
    })
    const headroom = capacityAfter({
      kind: 'gpu_operations',
      headroomFactor: d('1.5'),
      headroomFactorSourceRef: 'user-input',
    })
    const unsourcedHeadroom = capacityAfter({ kind: 'gpu_operations', headroomFactor: d('1.5') })

    // Assert: 환산한 처리량 1,200,000,000은 원본 값이 아니므로 원본 위치가 없다. 응답 속도 목표가 있는 업무의
    // 환산 전 처리량을 근거에 기록할 수 있도록 환산 전 곡선도 기록한다.
    expect(scaled?.throughput?.tokensPerGpuPerMonth).toEqual(d('1200000000'))
    expect(scaled?.throughput?.sourceRef).toBeUndefined()
    expect(scaled?.throughput?.scaling).toEqual({
      baseTokensPerGpuPerMonth: d('1000000000'),
      baseSourceRef: 'Sheet!T1',
      baseCurve: {
        points: [
          { interactivity: d('20'), throughput: d('1000000000') },
          { interactivity: d('60'), throughput: d('400000000') },
        ],
      },
      baseUtilization: d('0.75'),
      baseUtilizationSourceRef: 'Sheet!U1',
      targetUtilization: d('0.9'),
      targetSourceRef: 'user-input',
    })
    expect(scaled?.headroomFactorSourceRef).toBe('Sheet!H1')
    // 목표 가동률이 기준 가동률과 같으면 처리량을 환산하지 않으므로 원본 위치를 유지한다.
    expect(unchanged?.throughput?.sourceRef).toBe('Sheet!T1')
    expect(unchanged?.throughput?.scaling).toBeUndefined()
    // 여유율을 바꾸면 기준정보의 원본 위치를 바꾼 값에 남기지 않는다.
    expect(headroom?.headroomFactor).toEqual(d('1.5'))
    expect(headroom?.headroomFactorSourceRef).toBe('user-input')
    expect(unsourcedHeadroom?.headroomFactorSourceRef).toBeUndefined()
    expect(headroom?.throughput?.sourceRef).toBe('Sheet!T1')
  })

  it('가동률을 높이거나 여유율을 낮추면 응답 지연과 수요 증가 대응의 영향으로 기록한다', () => {
    // Act
    const raised = scopeOf(baseInput(), {
      kind: 'gpu_operations',
      utilization: { target: d('0.9'), base: d('0.75') },
    })
    const lowered = scopeOf(
      baseInput({
        options: OPTIONS.map((option) =>
          option.kind === 'gpu'
            ? createGpuOption({
                ...option,
                capacity: { ...option.capacity, headroomFactor: d('1.3') },
              })
            : option,
        ),
      }),
      { kind: 'gpu_operations', headroomFactor: d('1.1') },
    )

    // Assert
    expect(raised?.impacts).toEqual([
      { code: 'UTILIZATION_INCREASED', from: d('0.75'), to: d('0.9') },
    ])
    expect(lowered?.impacts).toEqual([
      { code: 'HEADROOM_REDUCED', optionId: 'gpu-rental', from: d('1.3'), to: d('1.1') },
    ])
  })

  it('GPU 대안을 선택한 업무가 없으면 가동률을 높여도 영향을 기록하지 않는다', () => {
    // Arrange: GPU 대안을 선택한 유일한 업무(secure)도 API 대안을 선택한다.
    const input = baseInput({
      selection: { ...baseInput().selection, secure: 'open-balanced' },
    })

    // Act
    const scope = scopeOf(input, {
      kind: 'gpu_operations',
      utilization: { target: d('0.9'), base: d('0.75') },
    })

    // Assert
    expect(scope?.applied).toEqual([])
    expect(scope?.impacts).toEqual([])
  })

  it.each<[string, Experiment]>([
    ['utilization', { kind: 'gpu_operations', utilization: { target: d('0'), base: d('0.75') } }],
    ['utilization', { kind: 'gpu_operations', utilization: { target: d('1.1'), base: d('0.75') } }],
    ['headroomFactor', { kind: 'gpu_operations', headroomFactor: d('0.9') }],
    ['gpuOperations', { kind: 'gpu_operations' }],
  ])('설정이 규칙에 맞지 않으면 거부한다: %s', (field, experiment) => {
    // Act
    const error = captureError(() => applyExperiments(baseInput(), [experiment]))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})

describe('하드웨어 대안의 실험', () => {
  /** secure 업무에 하드웨어 대안을 선택한 계산 입력이다. */
  const hardware = createGpuOption(hardwareOptionProps(['secure']))
  const withHardware = () =>
    baseInput({
      options: [...OPTIONS, hardware],
      selection: { ...baseInput().selection, secure: hardware.id },
    })

  it('GPU 운영 조건 실험의 가동률은 업무별 곡선을 월 처리량으로 바꾸는 가동률을 바꾸고, 곡선은 측정값으로 유지한다', () => {
    // Act
    const result = applyExperiments(withHardware(), [
      {
        kind: 'gpu_operations',
        utilization: { target: d('0.9'), base: d('0.75'), targetSourceRef: 'user-input' },
        headroomFactor: d('1.2'),
      },
    ])

    // Assert
    const option = result.input.options.find(({ id }) => id === hardware.id)
    const capacity = option?.kind === 'gpu' ? option.capacity : undefined
    expect(capacity?.headroomFactor).toEqual(d('1.2'))
    expect(capacity?.throughput).toBeUndefined()
    expect(capacity?.measured?.utilization).toEqual(d('0.9'))
    expect(capacity?.measured?.utilizationSourceRef).toBe('user-input')
    expect(capacity?.measured?.workloads.secure).toEqual(
      hardware.capacity.measured?.workloads.secure,
    )
    expect(result.scopes[0]?.applied).toEqual(['secure'])
  })

  it('약정 조건 실험은 입력한 단가 조건의 가격만 있는 하드웨어 대안의 업무에 적용하지 않는다', () => {
    // Act
    const result = applyExperiments(withHardware(), [
      {
        kind: 'commitment',
        pricingCondition: 'on_demand',
        repricedOptions: [onDemandGpu(), annualSeat()],
      },
    ])

    // Assert
    expect(result.input.options.find(({ id }) => id === hardware.id)).toBe(hardware)
    expect(result.scopes[0]?.skipped).toContainEqual({
      workloadId: 'secure',
      reason: 'HARDWARE_OPTION',
    })
    expect(result.scopes[0]?.impacts.map(({ code }) => code)).toEqual(['COMMITMENT_MONTHS'])
  })
})

describe('applyExperiments 업무 ID', () => {
  it('업무 ID가 객체의 기본 속성 이름과 같아도 실험 범위에 포함한다', () => {
    // Arrange
    const named = createWorkload(workloadProps({ id: 'constructor', name: 'Named' }))
    const input = baseInput({
      workloads: [named],
      demands: [
        {
          workloadId: 'constructor',
          periodId: 'Y1',
          monthly: tokenVolume(d('100000000'), d('0')),
          users: d('10'),
        },
      ],
      selection: { constructor: 'closed-basic' },
    })

    // Act
    const scope = scopeOf(input, {
      kind: 'context_reduction',
      workloadIds: ['constructor'],
      reduction: d('0.5'),
    })

    // Assert
    expect(scope?.applied).toEqual(['constructor'])
  })
})

describe('experimentApplicability', () => {
  it('실험 범위와 관계없이 모든 업무의 적용 가능 여부와 사유를 업무 순서대로 반환한다', () => {
    // Act
    const result = experimentApplicability(baseInput(), { kind: 'batch_processing' })

    // Assert
    expect(result).toEqual([
      { workloadId: 'coding', skip: { reason: 'INTERACTIVE_WORKLOAD' } },
      { workloadId: 'reports' },
      { workloadId: 'agent', skip: { reason: 'RESPONSE_TARGET' } },
      { workloadId: 'chat', skip: { reason: 'INTERACTIVE_WORKLOAD' } },
      { workloadId: 'secure', skip: { reason: 'GPU_OPTION' } },
    ])
  })

  it('모델 구성 실험을 함께 지정하면 원래 요청에는 적용할 수 없고 나눈 요청에만 적용할 수 있는 업무를 표시한다', () => {
    // Arrange: agent는 캐시 단가가 없는 open-balanced를 선택하고, 요청의 70%를 캐시 단가가 있는 closed-basic으로 나눈다.
    const routing = {
      kind: 'model_routing' as const,
      workloadIds: ['agent', 'secure'],
      topShare: d('0.3'),
      routedOptionId: 'closed-basic',
    }

    // Act
    const caching = experimentApplicability(baseInput(), { kind: 'prompt_caching' }, routing)
    const batch = experimentApplicability(baseInput(), { kind: 'batch_processing' }, routing)

    // Assert: secure는 데이터 조건 때문에 나누지 않는다. agent의 나눈 요청은 응답 속도 목표가 있어 배치 처리를 적용하지 않는다.
    expect(caching).toEqual([
      { workloadId: 'coding' },
      { workloadId: 'reports' },
      { workloadId: 'agent', skip: { reason: 'NO_CACHE_PRICING' }, routedOnly: true },
      { workloadId: 'chat', skip: { reason: 'SEAT_OPTION' } },
      { workloadId: 'secure', skip: { reason: 'GPU_OPTION' } },
    ])
    expect(batch.find(({ workloadId }) => workloadId === 'agent')).toEqual({
      workloadId: 'agent',
      skip: { reason: 'RESPONSE_TARGET' },
    })
  })

  it('모델 구성 실험은 하위 대안을 기준으로 적용 가능 여부를 판단하고, 하위 대안이 규칙에 맞지 않으면 거부한다', () => {
    // Act
    const result = experimentApplicability(baseInput(), {
      kind: 'model_routing',
      routedOptionId: 'closed-basic',
    })
    const error = captureError(() =>
      experimentApplicability(baseInput(), { kind: 'model_routing', routedOptionId: 'seat' }),
    )

    // Assert
    expect(result).toEqual([
      { workloadId: 'coding' },
      { workloadId: 'reports' },
      { workloadId: 'agent' },
      { workloadId: 'chat', skip: { reason: 'SEAT_OPTION' } },
      {
        workloadId: 'secure',
        skip: { reason: 'ROUTED_OPTION_INELIGIBLE', violations: ['DATA_CONSTRAINT'] },
      },
    ])
    expect((error as InvalidInputError).field).toBe('routedOptionId')
  })

  it('하위 대안을 정하지 않은 모델 구성 실험은 좌석형 대안의 업무만 적용하지 않는다', () => {
    // Act
    const result = experimentApplicability(baseInput(), { kind: 'model_routing' })

    // Assert
    expect(result).toEqual([
      { workloadId: 'coding' },
      { workloadId: 'reports' },
      { workloadId: 'agent' },
      { workloadId: 'chat', skip: { reason: 'SEAT_OPTION' } },
      { workloadId: 'secure' },
    ])
  })

  it('실험 값 없이 종류만으로 적용 가능 여부를 판단한다', () => {
    // Act
    const result = experimentApplicability(baseInput(), { kind: 'prompt_caching' })

    // Assert
    expect(result.map(({ skip }) => skip?.reason)).toEqual([
      undefined,
      undefined,
      'NO_CACHE_PRICING',
      'SEAT_OPTION',
      'GPU_OPTION',
    ])
  })
})
