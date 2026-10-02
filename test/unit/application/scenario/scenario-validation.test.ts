import { describe, expect, it } from 'vitest'
import { MAX_HARDWARE_OPTIONS, type ScenarioInput } from '@/application/dtos/scenario-input'
import {
  decimalIssues,
  parseDecimal,
  validateScenarioFields,
} from '@/application/scenario/scenario-validation'
import {
  syntheticRelease,
  syntheticScenario,
  taskScenario,
  taskSetRelease,
  withWorkload,
} from '../../../support/application'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'
import { d } from '../../../support/values'

/** 타입이 허용하지 않는 값을 넣은 입력이다. 저장소나 공유 링크에서 읽은 입력을 흉내 낸다. */
const unchecked = (value: unknown): ScenarioInput => value as ScenarioInput

const issuesOf = (input: ScenarioInput) =>
  validateScenarioFields(input, syntheticRelease()).map(({ path, code }) => [path, code])

describe('validateScenarioFields', () => {
  it('기본 시나리오는 오류가 없다', () => {
    expect(issuesOf(syntheticScenario())).toEqual([])
  })

  it.each<[string, ScenarioInput, [string, string][]]>([
    [
      '지원하지 않는 버전',
      unchecked({ ...syntheticScenario(), schemaVersion: 7 }),
      [['schemaVersion', 'UNSUPPORTED_VERSION']],
    ],
    [
      '정의되지 않은 단가 조건',
      unchecked({ ...syntheticScenario(), pricingCondition: 'weekly' }),
      [['pricingCondition', 'INVALID_VALUE']],
    ],
    [
      '같은 기간을 두 번 입력',
      syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1000' },
          { periodId: 'Y1', employees: '1000' },
          { periodId: 'Y2', employees: '2000' },
        ],
      }),
      [['periods.Y1', 'DUPLICATE']],
    ],
    [
      '기준정보에 없는 기간',
      syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1000' },
          { periodId: 'Y2', employees: '2000' },
          { periodId: 'Y9', employees: '1' },
        ],
      }),
      [['periods.Y9', 'UNKNOWN_PERIOD']],
    ],
    [
      '기간 누락',
      syntheticScenario({ periods: [{ periodId: 'Y1', employees: '1000' }] }),
      [['periods.Y2.employees', 'MISSING']],
    ],
  ])('기간 입력을 검사한다: %s', (_label, input, expected) => {
    expect(issuesOf(input)).toEqual(expected)
  })

  it.each<[string, (workloads: ScenarioInput['workloads']) => unknown[], [string, string][]]>([
    ['업무 누락', (workloads) => workloads.slice(1), [['workloads.chat', 'MISSING']]],
    [
      '같은 업무를 두 번 입력',
      (workloads) => [...workloads, workloads[0]],
      [['workloads.chat', 'DUPLICATE']],
    ],
    [
      '기준정보에 없는 업무',
      (workloads) => [...workloads, { ...workloads[0], workloadId: 'ghost' }],
      [['workloads.ghost', 'UNKNOWN_WORKLOAD']],
    ],
    [
      '정의되지 않은 품질 등급과 데이터 처리 조건',
      (workloads) => [
        { ...workloads[0], requiredTier: 'premium', dataRequirement: 'on_device' },
        ...workloads.slice(1),
      ],
      [
        ['workloads.chat.requiredTier', 'INVALID_VALUE'],
        ['workloads.chat.dataRequirement', 'INVALID_VALUE'],
      ],
    ],
    [
      '기준정보에 없는 기간의 참여율',
      (workloads) => [
        { ...workloads[0], participationRates: { Y1: '0.5', Y2: '0.5', Y3: '0.5' } },
        ...workloads.slice(1),
      ],
      [['workloads.chat.participationRates.Y3', 'UNKNOWN_PERIOD']],
    ],
  ])('업무 입력을 검사한다: %s', (_label, change, expected) => {
    // Arrange
    const scenario = syntheticScenario()
    const input = unchecked({ ...scenario, workloads: change(scenario.workloads) })

    // Act & Assert
    expect(issuesOf(input)).toEqual(expected)
  })

  it('처리량 출처가 정의되지 않은 값이면 오류다', () => {
    // Arrange
    const input = unchecked({
      ...syntheticScenario(),
      throughput: { tokensPerGpuPerMonth: '1000', source: 'guessed' },
    })

    // Act & Assert
    expect(issuesOf(input)).toEqual([['throughput.source', 'INVALID_VALUE']])
  })

  it('선택에 기준정보에 없는 업무가 있으면 오류다', () => {
    // Arrange
    const input = syntheticScenario({
      selection: { chat: 'api-basic', analysis: 'gpu-rental', agent: 'api-flagship', ghost: 'x' },
    })

    // Act & Assert
    expect(issuesOf(input)).toEqual([['selection.ghost', 'UNKNOWN_WORKLOAD']])
  })

  it('배포 방식을 선택하지 않은 업무는 MISSING 오류다', () => {
    // Arrange
    const input = syntheticScenario({ selection: { chat: 'api-basic', analysis: 'gpu-rental' } })

    // Act & Assert
    expect(issuesOf(input)).toEqual([['selection.agent', 'MISSING']])
  })
})

describe('validateScenarioFields 예산', () => {
  it.each<[string, unknown, [string, string][]]>([
    ['총액 예산', { mode: 'total', currency: 'USD', total: '40000' }, []],
    ['기간별 예산', { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '0' } }, []],
    [
      '기준정보와 다른 통화',
      { mode: 'total', currency: 'KRW', total: '40000' },
      [['budget.currency', 'CURRENCY_MISMATCH']],
    ],
    [
      '음수 총액',
      { mode: 'total', currency: 'USD', total: '-1' },
      [['budget.total', 'OUT_OF_RANGE']],
    ],
    [
      '형식이 잘못된 총액',
      { mode: 'total', currency: 'USD', total: '4만' },
      [['budget.total', 'INVALID_DECIMAL']],
    ],
    [
      '기간 누락',
      { mode: 'periods', currency: 'USD', periods: { Y1: '15000' } },
      [['budget.periods.Y2', 'MISSING']],
    ],
    [
      '기준정보에 없는 기간',
      { mode: 'periods', currency: 'USD', periods: { Y1: '1', Y2: '2', Y9: '3' } },
      [['budget.periods.Y9', 'UNKNOWN_PERIOD']],
    ],
    [
      '정의되지 않은 입력 방식',
      { mode: 'monthly', currency: 'USD', total: '1' },
      [['budget.mode', 'INVALID_VALUE']],
    ],
  ])('예산 입력을 검사한다: %s', (_label, budget, expected) => {
    // Arrange
    const input = unchecked({ ...syntheticScenario(), budget })

    // Act & Assert
    expect(issuesOf(input)).toEqual(expected)
  })
})

describe('decimalIssues', () => {
  it.each<[string, string | undefined, Parameters<typeof decimalIssues>[2], string[]]>([
    ['정상 값', '5', { min: d('0'), max: d('10') }, []],
    ['값 없음', undefined, {}, ['MISSING']],
    ['형식 오류', '1e3', {}, ['INVALID_DECIMAL']],
    ['최솟값 미만', '-1', { min: d('0') }, ['OUT_OF_RANGE']],
    ['최댓값 초과', '11', { max: d('10') }, ['OUT_OF_RANGE']],
    ['양수가 아닌 값', '0', { positive: true }, ['OUT_OF_RANGE']],
    ['너무 긴 값', '1'.repeat(41), {}, ['TOO_LONG']],
  ])('10진 문자열을 검사한다: %s', (_label, text, range, codes) => {
    expect(decimalIssues(text, 'field', range).map(({ code }) => code)).toEqual(codes)
  })

  it('형식이 잘못된 문자열은 값이 없다', () => {
    expect(parseDecimal('1,000')).toBeUndefined()
    expect(parseDecimal('1000')?.toString()).toBe('1000')
  })
})

describe('validateScenarioFields 수요 가정', () => {
  it.each<[string, Record<string, string>, [string, string][]]>([
    [
      '올바른 값',
      {
        requestsPerUserPerDay: '12',
        inputTokensPerRequest: '0',
        outputTokensPerRequest: '900',
        multiplier: '1.2',
        workingDaysPerMonth: '21',
      },
      [],
    ],
    [
      '음수 요청 수',
      { requestsPerUserPerDay: '-1' },
      [['workloads.chat.demand.requestsPerUserPerDay', 'OUT_OF_RANGE']],
    ],
    ['0 배수', { multiplier: '0' }, [['workloads.chat.demand.multiplier', 'OUT_OF_RANGE']]],
    [
      '월 근무일 31일 초과',
      { workingDaysPerMonth: '32' },
      [['workloads.chat.demand.workingDaysPerMonth', 'OUT_OF_RANGE']],
    ],
    [
      '형식이 잘못된 토큰 수',
      { inputTokensPerRequest: '1천' },
      [['workloads.chat.demand.inputTokensPerRequest', 'INVALID_DECIMAL']],
    ],
    ['정의되지 않은 항목', { tokens: '1' }, [['workloads.chat.demand.tokens', 'UNKNOWN_FIELD']]],
  ])('%s', (_label, demand, expected) => {
    // Arrange
    const input = unchecked(
      withWorkload(syntheticScenario(), 'chat', unchecked({ demand }) as never),
    )

    // Act & Assert
    expect(issuesOf(input)).toEqual(expected)
  })
})

describe('validateScenarioFields 응답 속도 목표', () => {
  it.each<[string, Record<string, string>, [string, string][]]>([
    ['올바른 값', { outputTokens: '500', completionSeconds: '10' }, []],
    [
      '0 출력 토큰',
      { outputTokens: '0', completionSeconds: '10' },
      [['workloads.chat.responseTarget.outputTokens', 'OUT_OF_RANGE']],
    ],
    [
      '상한을 넘는 출력 토큰',
      { outputTokens: '100001', completionSeconds: '10' },
      [['workloads.chat.responseTarget.outputTokens', 'OUT_OF_RANGE']],
    ],
    [
      '상한을 넘는 완료 시간',
      { outputTokens: '500', completionSeconds: '3601' },
      [['workloads.chat.responseTarget.completionSeconds', 'OUT_OF_RANGE']],
    ],
    [
      '완료 시간 누락',
      { outputTokens: '500', completionSeconds: '' },
      [['workloads.chat.responseTarget.completionSeconds', 'MISSING']],
    ],
    [
      '형식이 잘못된 출력 토큰',
      { outputTokens: '5백', completionSeconds: '10' },
      [['workloads.chat.responseTarget.outputTokens', 'INVALID_DECIMAL']],
    ],
  ])('%s', (_label, responseTarget, expected) => {
    // Arrange
    const input = unchecked(
      withWorkload(syntheticScenario(), 'chat', unchecked({ responseTarget }) as never),
    )

    // Act & Assert
    expect(issuesOf(input)).toEqual(expected)
  })
})

describe('validateScenarioFields 처리량 곡선', () => {
  const point = (interactivity: string, tokensPerGpuPerMonth: string) => ({
    interactivity,
    tokensPerGpuPerMonth,
  })

  it.each<[string, readonly ReturnType<typeof point>[], [string, string][]]>([
    ['올바른 곡선', [point('50', '1000000000'), point('10', '3000000000')], []],
    ['측정점 없음', [], [['throughput.curve', 'EMPTY']]],
    ['형식이 잘못된 응답 속도', [point('빠름', '1000')], [['throughput.curve', 'INVALID_DECIMAL']]],
    ['1토큰보다 작은 처리량', [point('10', '0.5')], [['throughput.curve', 'OUT_OF_RANGE']]],
    [
      '같은 응답 속도',
      [point('10', '3000000000'), point('10', '2000000000')],
      [['throughput.curve', 'DUPLICATE_INTERACTIVITY']],
    ],
    [
      '응답 속도가 높을수록 처리량이 높음',
      [point('10', '1000000000'), point('50', '2000000000')],
      [['throughput.curve', 'NOT_DECREASING']],
    ],
    [
      '측정점 65개',
      Array.from({ length: 65 }, (_, index) => point(String(index + 1), '1000')),
      [['throughput.curve', 'TOO_MANY_POINTS']],
    ],
  ])('%s', (_label, curve, expected) => {
    // Arrange
    const input = syntheticScenario({
      throughput: { tokensPerGpuPerMonth: '3000000000', source: 'measured', curve },
    })

    // Act & Assert
    expect(issuesOf(input)).toEqual(expected)
  })
})

describe('validateScenarioFields 업무 묶음과 업무별 사용자 수', () => {
  const taskIssuesOf = (input: ScenarioInput) =>
    validateScenarioFields(input, taskSetRelease()).map(({ path, code }) => [path, code])

  it('업무 단위 견적의 기본 시나리오는 오류가 없다', () => {
    expect(taskIssuesOf(taskScenario())).toEqual([])
  })

  it('기준정보에 적용한 업무 묶음과 시나리오의 업무 묶음이 다르면 오류다', () => {
    expect(taskIssuesOf(taskScenario({ workloadSetId: 'synthetic-set' }))).toContainEqual([
      'workloadSetId',
      'WORKLOAD_SET_MISMATCH',
    ])
  })

  it.each<[string, ScenarioInput, [string, string][]]>([
    [
      '사용자 수 누락',
      withWorkload(taskScenario(), 'draft', { users: {} }),
      [['workloads.draft.users.annual', 'MISSING']],
    ],
    [
      '음수 사용자 수',
      withWorkload(taskScenario(), 'draft', { users: { annual: '-1' } }),
      [['workloads.draft.users.annual', 'OUT_OF_RANGE']],
    ],
    [
      '형식이 잘못된 사용자 수',
      withWorkload(taskScenario(), 'draft', { users: { annual: '1,000' } }),
      [['workloads.draft.users.annual', 'INVALID_DECIMAL']],
    ],
    [
      '기준정보에 없는 기간의 사용자 수',
      withWorkload(taskScenario(), 'draft', { users: { annual: '400', Y9: '1' } }),
      [['workloads.draft.users.Y9', 'UNKNOWN_PERIOD']],
    ],
    [
      '업무별 사용자 수를 사용하는 업무의 참여율',
      withWorkload(taskScenario(), 'draft', { participationRates: { annual: '0.5' } }),
      [['workloads.draft.participationRates', 'UNEXPECTED_FIELD']],
    ],
    [
      '기간 직원 수보다 많은 사용자 수',
      withWorkload(taskScenario(), 'draft', { users: { annual: '501' } }),
      [['workloads.draft.users.annual', 'EXCEEDS_EMPLOYEES']],
    ],
    [
      '사용자 수보다 적은 기간 직원 수',
      taskScenario({ periods: [{ periodId: 'annual', employees: '300' }] }),
      [['workloads.draft.users.annual', 'EXCEEDS_EMPLOYEES']],
    ],
    [
      '형식이 잘못된 기간 직원 수',
      taskScenario({ periods: [{ periodId: 'annual', employees: '3,000' }] }),
      [['periods.annual.employees', 'INVALID_DECIMAL']],
    ],
  ])('업무별 사용자 수 입력이 규칙에 맞지 않으면 오류다: %s', (_label, input, expected) => {
    expect(taskIssuesOf(input)).toEqual(expected)
  })

  it('업무별 사용자 수가 기간 직원 수와 같으면 오류가 없다', () => {
    expect(
      taskIssuesOf(withWorkload(taskScenario(), 'draft', { users: { annual: '500' } })),
    ).toEqual([])
  })

  it('참여율을 사용하는 업무에 업무별 사용자 수를 입력하면 오류다', () => {
    expect(
      issuesOf(withWorkload(syntheticScenario(), 'chat', { users: { Y1: '10', Y2: '10' } })),
    ).toEqual([['workloads.chat.users', 'UNEXPECTED_FIELD']])
  })

  it('참여율을 사용하는 업무에 참여율이 없으면 기간마다 MISSING 오류다', () => {
    expect(
      issuesOf(withWorkload(syntheticScenario(), 'chat', { participationRates: undefined })),
    ).toEqual([
      ['workloads.chat.participationRates.Y1', 'MISSING'],
      ['workloads.chat.participationRates.Y2', 'MISSING'],
    ])
  })
})

describe('validateScenarioFields 표시 통화', () => {
  it('표시 통화는 기준정보 통화이거나 환율을 기록한 통화여야 한다', () => {
    expect(issuesOf(syntheticScenario({ displayCurrency: 'USD' }))).toEqual([])
    expect(issuesOf(syntheticScenario({ displayCurrency: 'KRW' }))).toEqual([])
    expect(issuesOf(syntheticScenario({ displayCurrency: 'EUR' }))).toEqual([
      ['displayCurrency', 'UNKNOWN_CURRENCY'],
    ])
    expect(issuesOf(unchecked({ ...syntheticScenario(), displayCurrency: 42 }))).toEqual([
      ['displayCurrency', 'UNKNOWN_CURRENCY'],
    ])
  })

  it.each<[string, Partial<ScenarioInput>, [string, string][]]>([
    ['원화 표시의 사용자 입력 환율', { displayCurrency: 'KRW', exchangeRate: '1400.5' }, []],
    [
      '0 이하의 환율',
      { displayCurrency: 'KRW', exchangeRate: '0' },
      [['exchangeRate', 'OUT_OF_RANGE']],
    ],
    [
      '숫자 형식이 아닌 환율',
      { displayCurrency: 'KRW', exchangeRate: '1,400' },
      [['exchangeRate', 'INVALID_DECIMAL']],
    ],
    [
      '환산하지 않는 표시 통화의 환율',
      { displayCurrency: 'USD', exchangeRate: '1400' },
      [['exchangeRate', 'NOT_APPLICABLE']],
    ],
    ['표시 통화 없이 입력한 환율', { exchangeRate: '1400' }, [['exchangeRate', 'NOT_APPLICABLE']]],
  ])('사용자 입력 환율을 검사한다: %s', (_label, change, expected) => {
    expect(issuesOf(syntheticScenario(change))).toEqual(expected)
  })
})

describe('validateScenarioFields 하드웨어 대안', () => {
  const option = hardwareOptionInput()
  const withOption = (overrides: Record<string, unknown>) =>
    hardwareScenario([unchecked({ ...option, ...overrides }) as never])

  it('형식 4의 하드웨어 대안은 오류가 없고, 선택 조합과 기준안에서 하드웨어 대안을 선택할 수 있다', () => {
    // Arrange
    const input = hardwareScenario([option], {
      selection: { chat: 'hw-b200', analysis: 'hw-b200', agent: 'api-flagship' },
      baselineSelection: { chat: 'api-basic', analysis: 'hw-b200', agent: 'api-flagship' },
    })

    // Assert
    expect(issuesOf(input)).toEqual([])
    expect(issuesOf(syntheticScenario({ schemaVersion: 4 }))).toEqual([])
  })

  it('형식 3에 하드웨어 대안이 있으면, 오류다', () => {
    expect(issuesOf({ ...hardwareScenario(), schemaVersion: 3 })).toEqual([
      ['hardwareOptions', 'UNSUPPORTED_VERSION'],
    ])
  })

  it('하드웨어 대안 ID가 기준정보 대안 ID나 다른 하드웨어 대안 ID와 같으면, 오류다', () => {
    // Arrange
    const input = hardwareScenario([
      option,
      hardwareOptionInput({ optionId: 'gpu-rental' }),
      hardwareOptionInput(),
    ])

    // Assert
    expect(issuesOf(input)).toEqual([
      ['hardwareOptions.gpu-rental.optionId', 'DUPLICATE_OPTION'],
      ['hardwareOptions.hw-b200.optionId', 'DUPLICATE_OPTION'],
    ])
  })

  it('하드웨어 대안이 20개를 넘으면, 대안 수 오류 1개만 반환한다', () => {
    // Arrange: 저장과 공유의 입력 스키마와 같은 한도(20개)다.
    const options = Array.from({ length: MAX_HARDWARE_OPTIONS + 1 }, (_, index) =>
      hardwareOptionInput({ optionId: `hw-b200-${index + 1}` }),
    )

    // Assert
    expect(MAX_HARDWARE_OPTIONS).toBe(20)
    expect(issuesOf(hardwareScenario(options.slice(0, MAX_HARDWARE_OPTIONS)))).toEqual([])
    expect(issuesOf(hardwareScenario(options))).toEqual([['hardwareOptions', 'TOO_MANY_OPTIONS']])
  })

  it.each<[string, Record<string, unknown>, [string, string][]]>([
    [
      '양수가 아닌 가격',
      { price: { ...option.price, hourlyPerGpu: '0' } },
      [['hardwareOptions.hw-b200.price.hourlyPerGpu', 'OUT_OF_RANGE']],
    ],
    [
      '정수가 아닌 임대 단위',
      { gpusPerUnit: '1.5' },
      [['hardwareOptions.hw-b200.gpusPerUnit', 'NOT_INTEGER']],
    ],
    [
      '정의되지 않은 단가 조건',
      { price: { ...option.price, pricingCondition: 'weekly' } },
      [['hardwareOptions.hw-b200.price.pricingCondition', 'INVALID_VALUE']],
    ],
    [
      '정의되지 않은 호스팅과 가격 출처',
      { hosting: 'on_premise', price: { ...option.price, source: 'guess' } },
      [
        ['hardwareOptions.hw-b200.hosting', 'INVALID_VALUE'],
        ['hardwareOptions.hw-b200.price.source', 'INVALID_VALUE'],
      ],
    ],
    [
      '형식이 잘못된 스냅숏 해시',
      { snapshotHash: 'not-a-hash' },
      [['hardwareOptions.hw-b200.snapshotHash', 'INVALID_VALUE']],
    ],
    [
      '곡선을 적용한 업무 없음',
      { workloads: {} },
      [['hardwareOptions.hw-b200.workloads', 'MISSING']],
    ],
    [
      '기준정보에 없는 업무와 양수가 아닌 운영점',
      {
        workloads: {
          unknown: option.workloads.chat,
          chat: { ...option.workloads.chat, operatingPoint: '0' },
        },
      },
      [
        ['hardwareOptions.hw-b200.workloads.unknown', 'UNKNOWN_WORKLOAD'],
        ['hardwareOptions.hw-b200.workloads.chat.operatingPoint', 'OUT_OF_RANGE'],
      ],
    ],
    [
      '빈 곡선 ID',
      { workloads: { chat: { ...option.workloads.chat, curveId: '' } } },
      [['hardwareOptions.hw-b200.workloads.chat.curveId', 'MISSING']],
    ],
  ])('하드웨어 대안의 입력 오류(%s)를 대안 ID 경로로 반환한다', (_, overrides, expected) => {
    expect(issuesOf(withOption(overrides))).toEqual(expected)
  })
})
