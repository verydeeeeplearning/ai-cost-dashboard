import { describe, expect, it } from 'vitest'
import type { HardwareOptionInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError } from '@/application/errors'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { canonicalJson, prepareScenario, runUseCase } from '@/application/scenario/prepare-scenario'
import { DomainError, InvalidInputError, InvalidSelectionError } from '@/domain/errors/domain-error'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
  taskScenario,
  twoSetRepository,
  withWorkload,
} from '../../../support/application'
import {
  comparisonCurves,
  comparisonSnapshot,
  FakeBenchmarkRepository,
  FakeSelfHostCandidateRepository,
} from '../../../support/benchmarks'
import { hardwareOptionInput, hardwareScenario } from '../../../support/hardware-options'

describe('runUseCase', () => {
  it('Application 오류는 오류 코드와 입력 항목별 오류를 그대로 반환한다', async () => {
    // Act
    const result = await runUseCase(async () => {
      throw new ApplicationError('STORAGE_UNAVAILABLE', '저장소를 사용할 수 없다.')
    })

    // Assert
    expect(result).toEqual({
      ok: false,
      error: { code: 'STORAGE_UNAVAILABLE', message: '저장소를 사용할 수 없다.', issues: [] },
    })
  })

  it.each<[string, DomainError, string]>([
    ['입력 오류', new InvalidInputError('months', '개월 수 오류'), 'months'],
    [
      '선택 오류',
      new InvalidSelectionError('INELIGIBLE_OPTION', 'agent', '조건 미충족'),
      'selection.agent',
    ],
    ['그 밖의 Domain 오류', new DomainError('INVALID_ARGUMENT', '인자 오류'), ''],
  ])('Domain 규칙 위반은 INVALID_SCENARIO로 반환한다: %s', async (_label, error, path) => {
    // Act
    const result = await runUseCase(async () => {
      throw error
    })

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', issues: [{ path, code: error.code }] },
    })
  })

  it('Application 오류나 Domain 오류가 아닌 예외는 결함이므로 다시 던진다', async () => {
    await expect(
      runUseCase(async () => {
        throw new TypeError('결함')
      }),
    ).rejects.toThrow(TypeError)
  })
})

describe('prepareScenario', () => {
  const dependencies = () => ({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  })

  it('처리량 입력의 수치 표기가 달라도 같은 해시를 만든다', async () => {
    // Arrange
    const throughput = (tokensPerGpuPerMonth: string) =>
      syntheticScenario({ throughput: { tokensPerGpuPerMonth, source: 'estimated' } })

    // Act
    const [first, second] = await Promise.all([
      prepareScenario(throughput('3000000000'), dependencies()),
      prepareScenario(throughput('3000000000.000'), dependencies()),
    ])

    // Assert
    expect(second.record.inputHash).toBe(first.record.inputHash)
  })

  it('응답 속도 목표와 처리량 곡선을 해시에 포함하고, 수치 표기 차이는 같은 해시로 정규화한다', async () => {
    // Arrange
    const withTarget = (outputTokens: string, interactivity: string) =>
      withWorkload(
        syntheticScenario({
          throughput: {
            tokensPerGpuPerMonth: '1000000000',
            source: 'measured',
            curve: [
              { interactivity, tokensPerGpuPerMonth: '1000000000' },
              { interactivity: '60', tokensPerGpuPerMonth: '200000000' },
            ],
          },
        }),
        'chat',
        { responseTarget: { outputTokens, completionSeconds: '10' } },
      )

    // Act
    const [plain, target, same] = await Promise.all([
      prepareScenario(syntheticScenario(), dependencies()),
      prepareScenario(withTarget('500', '10'), dependencies()),
      prepareScenario(withTarget('500.0', '10.00'), dependencies()),
    ])

    // Assert
    expect(target.record.inputHash).not.toBe(plain.record.inputHash)
    expect(same.record.inputHash).toBe(target.record.inputHash)
  })

  it('예산을 해시에 포함하고, 같은 금액의 표기 차이는 같은 해시로 정규화한다', async () => {
    // Arrange
    const withBudget = (total: string) =>
      syntheticScenario({ budget: { mode: 'total', currency: 'USD', total } })

    // Act
    const [plain, budget, same] = await Promise.all([
      prepareScenario(syntheticScenario(), dependencies()),
      prepareScenario(withBudget('40000'), dependencies()),
      prepareScenario(withBudget('40000.00'), dependencies()),
    ])

    // Assert
    expect(budget.record.inputHash).not.toBe(plain.record.inputHash)
    expect(same.record.inputHash).toBe(budget.record.inputHash)
  })

  it('유스케이스별 추가 입력을 해시에 포함한다', async () => {
    // Act
    const [plain, extended] = await Promise.all([
      prepareScenario(syntheticScenario(), dependencies()),
      prepareScenario(syntheticScenario(), dependencies(), { extraInput: () => ({ view: 'x' }) }),
    ])

    // Assert
    expect(extended.record.inputHash).not.toBe(plain.record.inputHash)
  })

  it('추가 입력의 검사 오류를 시나리오 입력 오류와 함께 반환한다', async () => {
    // Act
    const error = await prepareScenario(syntheticScenario(), dependencies(), {
      validate: () => [{ path: 'crossover.monthlyTokens', code: 'OUT_OF_RANGE', message: '범위' }],
    }).catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).issues.map(({ path }) => path)).toEqual([
      'crossover.monthlyTokens',
    ])
  })
})

describe('prepareScenario 형식 4', () => {
  /** 같은 곡선을 담았지만, ID와 내용 해시가 다른 두 번째 스냅숏이다. */
  const nextSnapshot = () => ({
    ...comparisonSnapshot(),
    snapshotId: 'inferencex-2026-10-06',
    contentHash: 'b'.repeat(64),
  })
  const dependencies = () => ({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    benchmarks: new FakeBenchmarkRepository(comparisonSnapshot(), nextSnapshot()),
    candidates: new FakeSelfHostCandidateRepository(),
  })
  const keyOf = async (input: ScenarioInput) =>
    (await prepareScenario(input, dependencies())).record.inputHash

  it('형식 4의 계산 키는 하드웨어 입력과 스냅숏 해시를 포함하고, 수치 표기 차이는 같은 키로 정규화한다', async () => {
    // Arrange
    const option = hardwareOptionInput()
    const next = nextSnapshot()
    const variants = [
      hardwareScenario([option]),
      hardwareScenario([
        { ...option, snapshotId: next.snapshotId, snapshotHash: next.contentHash },
      ]),
      hardwareScenario([{ ...option, price: { ...option.price, hourlyPerGpu: '4.5' } }]),
      hardwareScenario([{ ...option, gpusPerUnit: '8' }]),
      hardwareScenario([
        {
          ...option,
          workloads: {
            ...option.workloads,
            chat: { ...option.workloads.chat!, operatingPoint: '31' },
          },
        },
      ]),
      hardwareScenario([{ ...option, workloads: { chat: option.workloads.chat! } }]),
    ]

    // Act
    const keys = await Promise.all(variants.map(keyOf))
    const [plain, notation] = await Promise.all([
      keyOf(syntheticScenario()),
      keyOf(
        hardwareScenario([
          {
            ...option,
            price: { ...option.price, hourlyPerGpu: '4.00' },
            workloads: {
              chat: { ...option.workloads.chat!, operatingPoint: '30.0' },
              analysis: option.workloads.analysis!,
            },
          },
        ]),
      ),
    ])

    // Assert
    expect(new Set([...keys, plain]).size).toBe(variants.length + 1)
    expect(notation).toBe(keys[0])
  })

  it('하드웨어 대안이 없는 형식 4는 형식 3과 같은 계산 키를 만든다', async () => {
    // Act
    const [base, empty, absent] = await Promise.all([
      keyOf(syntheticScenario()),
      keyOf(syntheticScenario({ schemaVersion: 4, hardwareOptions: [] })),
      keyOf(syntheticScenario({ schemaVersion: 4 })),
    ])

    // Assert
    expect(empty).toBe(base)
    expect(absent).toBe(base)
  })
})

describe('prepareScenario 하드웨어 대안의 벤치마크 자료', () => {
  const dependencies = (benchmarks = new FakeBenchmarkRepository(comparisonSnapshot())) => ({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
    benchmarks,
    candidates: new FakeSelfHostCandidateRepository(),
  })

  it('하드웨어 대안이 참조하는 스냅숏과 후보 모델로 계산 모델에 하드웨어 대안을 추가한다', async () => {
    // Arrange
    const benchmarks = new FakeBenchmarkRepository(comparisonSnapshot())

    // Act
    const prepared = await prepareScenario(hardwareScenario(), dependencies(benchmarks))

    // Assert
    expect(prepared.model.options.at(-1)?.id).toBe('hw-b200')
    expect(prepared.model.hardware?.snapshots.map(({ snapshotId }) => snapshotId)).toEqual([
      'inferencex-2026-09-29',
    ])
    expect(benchmarks.requested).toEqual(['inferencex-2026-09-29'])
  })

  it('하드웨어 대안이 없으면, 벤치마크 자료를 조회하지 않는다', async () => {
    // Arrange
    const benchmarks = new FakeBenchmarkRepository(comparisonSnapshot())

    // Act
    const prepared = await prepareScenario(syntheticScenario(), dependencies(benchmarks))

    // Assert
    expect(prepared.model.hardware).toBeUndefined()
    expect(benchmarks.requested).toEqual([])
  })

  it('벤치마크 저장소 없이 하드웨어 대안을 계산하면, REFERENCE_DATA_UNAVAILABLE로 거부한다', async () => {
    // Act
    const error = await prepareScenario(hardwareScenario(), {
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    }).catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('REFERENCE_DATA_UNAVAILABLE')
  })

  it('측정 곡선을 적용하지 않은 업무에 하드웨어 대안을 선택하면, INELIGIBLE_OPTION으로 거부한다', async () => {
    // Arrange
    const scenario = hardwareScenario(
      [
        hardwareOptionInput({
          workloads: { analysis: { curveId: comparisonCurves.mtpB200.id, operatingPoint: '30' } },
        }),
      ],
      { selection: { chat: 'hw-b200', analysis: 'hw-b200', agent: 'api-flagship' } },
    )

    // Act
    const error = await prepareScenario(scenario, dependencies()).catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).issues).toEqual([
      {
        path: 'selection.chat',
        code: 'INELIGIBLE_OPTION',
        message: '업무 조건을 충족하지 않는 배포 방식이다',
      },
    ])
  })

  it.each<[string, HardwareOptionInput, string, string]>([
    [
      '스냅숏이 없음',
      hardwareOptionInput({ snapshotId: 'inferencex-2026-01-01' }),
      'hardwareOptions.hw-b200.snapshotId',
      'UNKNOWN_SNAPSHOT',
    ],
    [
      '스냅숏 해시가 다름',
      hardwareOptionInput({ snapshotHash: 'c'.repeat(64) }),
      'hardwareOptions.hw-b200.snapshotHash',
      'SNAPSHOT_HASH_MISMATCH',
    ],
    [
      '후보 모델이 아님',
      hardwareOptionInput({ modelKey: 'beta-bench' }),
      'hardwareOptions.hw-b200.modelKey',
      'UNKNOWN_MODEL',
    ],
    [
      '스냅숏에 없는 하드웨어',
      hardwareOptionInput({ hardwareId: 'gb300' }),
      'hardwareOptions.hw-b200.hardwareId',
      'UNKNOWN_HARDWARE',
    ],
    [
      '스냅숏에 없는 곡선',
      hardwareOptionInput({
        workloads: { chat: { curveId: '["missing"]', operatingPoint: '30' } },
      }),
      'hardwareOptions.hw-b200.workloads.chat.curveId',
      'UNKNOWN_CURVE',
    ],
    [
      '다른 하드웨어의 곡선',
      hardwareOptionInput({
        workloads: { chat: { curveId: comparisonCurves.h100.id, operatingPoint: '30' } },
      }),
      'hardwareOptions.hw-b200.workloads.chat.curveId',
      'CURVE_MISMATCH',
    ],
    [
      '다른 정밀도의 곡선',
      hardwareOptionInput({ precision: 'fp4' }),
      'hardwareOptions.hw-b200.workloads.analysis.curveId',
      'CURVE_MISMATCH',
    ],
  ])(
    '벤치마크 자료와 맞지 않는 하드웨어 대안은 INVALID_SCENARIO로 거부한다: %s',
    async (_label, option, path, code) => {
      // Act
      const error = await prepareScenario(hardwareScenario([option]), dependencies()).catch(
        (caught: unknown) => caught,
      )

      // Assert
      expect(error).toBeInstanceOf(ApplicationError)
      expect((error as ApplicationError).code).toBe('INVALID_SCENARIO')
      expect(
        (error as ApplicationError).issues.map((item) => [item.path, item.code]),
      ).toContainEqual([path, code])
    },
  )
})

describe('normalizeStoredScenarioInput 형식 4', () => {
  it('저장할 입력은 하드웨어 대안을 보존하고, 하드웨어 대안이 없는 형식 4는 형식 3으로 저장한다', () => {
    // Act
    const stored = normalizeStoredScenarioInput(hardwareScenario())
    const empty = normalizeStoredScenarioInput(
      syntheticScenario({ schemaVersion: 4, hardwareOptions: [] }),
    )

    // Assert
    expect(stored.schemaVersion).toBe(4)
    expect(stored.hardwareOptions).toEqual([hardwareOptionInput()])
    expect(empty).toEqual(normalizeStoredScenarioInput(syntheticScenario()))
    expect(empty.schemaVersion).toBe(3)
    expect(empty).not.toHaveProperty('hardwareOptions')
  })
})

describe('prepareScenario 업무 묶음', () => {
  it('기준정보에 없는 업무 묶음은 INVALID_SCENARIO와 workloadSetId 경로로 거부한다', async () => {
    // Act
    const error = await prepareScenario(syntheticScenario({ workloadSetId: 'missing' }), {
      referenceData: new FakeReferenceDataRepository(),
      hasher: new FakeHasher(),
    }).catch((caught: unknown) => caught)

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('INVALID_SCENARIO')
    expect((error as ApplicationError).issues).toEqual([
      {
        path: 'workloadSetId',
        code: 'UNKNOWN_WORKLOAD_SET',
        message: '기준정보에 없는 업무 묶음이다',
      },
    ])
  })

  it('시나리오의 업무 묶음을 적용한 기준정보로 계산 모델을 만든다', async () => {
    // Act
    const prepared = await prepareScenario(taskScenario(), {
      referenceData: twoSetRepository(),
      hasher: new FakeHasher(),
    })

    // Assert
    expect(prepared.release.workloadSet.id).toBe('synthetic-tasks')
    expect(prepared.model.workloads.map(({ id }) => id)).toEqual(['draft', 'coding'])
  })

  it('업무별 사용자 수를 해시에 포함하고, 수치 표기 차이는 같은 해시로 정규화한다', async () => {
    // Arrange
    const withUsers = (users: string) =>
      withWorkload(taskScenario(), 'draft', { users: { annual: users } })
    const prepare = (input: ScenarioInput) =>
      prepareScenario(input, { referenceData: twoSetRepository(), hasher: new FakeHasher() })

    // Act
    const [first, same, other] = await Promise.all([
      prepare(withUsers('400')),
      prepare(withUsers('400.0')),
      prepare(withUsers('401')),
    ])

    // Assert
    expect(same.record.inputHash).toBe(first.record.inputHash)
    expect(other.record.inputHash).not.toBe(first.record.inputHash)
  })
})

describe('canonicalJson', () => {
  it('중첩된 객체의 속성도 이름 순으로 정렬하고 배열 순서는 유지한다', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, 1], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,1]},"b":1}',
    )
  })
})

describe('prepareScenario 표시 통화', () => {
  const dependencies = () => ({
    referenceData: new FakeReferenceDataRepository(),
    hasher: new FakeHasher(),
  })

  it('표시 통화가 기준정보 통화이면 환산 근거가 없고, 표시 통화를 지정하지 않은 입력과 같은 실행 ID를 만든다', async () => {
    // Act
    const [plain, usd] = await Promise.all([
      prepareScenario(syntheticScenario(), dependencies()),
      prepareScenario(syntheticScenario({ displayCurrency: 'USD' }), dependencies()),
    ])

    // Assert
    expect(usd.record.conversion).toBeUndefined()
    expect(usd.record.runId).toBe(plain.record.runId)
  })

  it('원화로 표시하면 기준정보 환율, 원본 위치, 기준일을 계산 기록의 환산 근거에 한 번 기록한다', async () => {
    // Act
    const prepared = await prepareScenario(
      syntheticScenario({ displayCurrency: 'KRW' }),
      dependencies(),
    )

    // Assert
    expect(prepared.record.conversion).toEqual({
      formulaId: 'currency.conversion',
      inputs: [{ name: 'exchangeRate', value: '1300', unit: 'KRW/USD', sourceRef: 'Rates!KRW' }],
      assumptions: [{ code: 'EXCHANGE_RATE_AS_OF', value: '2026-09-25' }],
    })
  })

  it('사용자가 입력한 환율은 사용자 입력으로 기록하고, 기준정보 환율을 함께 기록한다', async () => {
    // Act
    const prepared = await prepareScenario(
      syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
      dependencies(),
    )

    // Assert
    expect(prepared.record.conversion?.inputs).toEqual([
      { name: 'exchangeRate', value: '1400', unit: 'KRW/USD', sourceRef: 'user-input' },
      { name: 'referenceExchangeRate', value: '1300', unit: 'KRW/USD', sourceRef: 'Rates!KRW' },
    ])
  })

  it('계산 실행 ID에 표시 통화와 환율을 반영하고, 환율의 표기 차이는 같은 실행 ID로 정규화한다', async () => {
    // Act
    const [plain, krw, userRate, same] = await Promise.all([
      prepareScenario(syntheticScenario(), dependencies()),
      prepareScenario(syntheticScenario({ displayCurrency: 'KRW' }), dependencies()),
      prepareScenario(
        syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400' }),
        dependencies(),
      ),
      prepareScenario(
        syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400.00' }),
        dependencies(),
      ),
    ])

    // Assert
    expect(new Set([plain, krw, userRate].map(({ record }) => record.runId)).size).toBe(3)
    expect(same.record.runId).toBe(userRate.record.runId)
  })
})
