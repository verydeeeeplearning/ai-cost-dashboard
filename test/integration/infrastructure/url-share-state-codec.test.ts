import { describe, expect, it } from 'vitest'
import { ApplicationError } from '@/application/errors'
import type { ShareState } from '@/application/ports/share-state-codec'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import {
  syntheticScenario,
  taskScenario,
  withoutWorkloadSet,
  withWorkload,
} from '../../support/application'
import { captureError } from '../../support/capture-error'
import { hardwareOptionInput, hardwareScenario } from '../../support/hardware-options'

const codec = new UrlShareStateCodec()

const state = (overrides: Partial<ShareState> = {}): ShareState => ({
  version: 1,
  scenario: syntheticScenario(),
  viewMode: 'presentation',
  ...overrides,
})

/** 임의의 JSON 값을 공유 문자열 형식(base64url)으로 만든다. */
const encodeJson = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

function errorCodeOf(text: string): string {
  const error = captureError(() => codec.decode(text))
  expect(error).toBeInstanceOf(ApplicationError)
  return (error as ApplicationError).code
}

describe('UrlShareStateCodec', () => {
  it.each(['budget', 'deployment_mix', 'savings'])(
    '결정 질문 값(%s)이 있는 기존 공유 문자열을 오류 없이 읽고, 질문 값은 결과와 새 문자열에 남기지 않는다',
    (questionType) => {
      // Arrange
      const legacy = encodeJson({
        version: 1,
        scenario: syntheticScenario(),
        viewMode: 'review',
        questionType,
      })

      // Act
      const decoded = codec.decode(legacy)
      const reencoded = JSON.parse(Buffer.from(codec.encode(decoded), 'base64url').toString())

      // Assert
      expect(decoded).toEqual({ version: 1, scenario: syntheticScenario(), viewMode: 'review' })
      expect(reencoded).not.toHaveProperty('questionType')
    },
  )

  it('시나리오 입력, 조합 선택, 보기 상태를 URL에 넣을 수 있는 문자열로 왕복 복원한다', () => {
    // Arrange
    const original = state()

    // Act
    const encoded = codec.encode(original)

    // Assert
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(codec.decode(encoded)).toEqual(original)
  })

  it('한글과 측정 처리량 출처를 포함한 상태를 복원한다', () => {
    // Arrange
    const original = state({
      scenario: syntheticScenario({
        throughput: {
          tokensPerGpuPerMonth: '3000000000',
          source: 'measured',
          sourceRef: '사내 벤치마크.csv',
          measuredAt: '2026-09-01',
        },
      }),
    })

    // Act & Assert
    expect(codec.decode(codec.encode(original))).toEqual(original)
  })

  it('보기 상태가 없는 공유 상태도 복원한다', () => {
    // Arrange
    const original: ShareState = { version: 1, scenario: syntheticScenario() }

    // Act & Assert
    expect(codec.decode(codec.encode(original))).toEqual(original)
  })

  it('예산을 포함한 상태를 왕복 복원한다', () => {
    // Arrange
    const original = state({
      scenario: syntheticScenario({
        budget: { mode: 'periods', currency: 'USD', periods: { Y1: '15000', Y2: '20000' } },
      }),
    })

    // Act & Assert
    expect(codec.decode(codec.encode(original))).toEqual(original)
  })

  it('업무별 수요 가정을 포함한 상태를 왕복 복원한다', () => {
    // Arrange
    const original = state({
      scenario: withWorkload(syntheticScenario(), 'chat', {
        demand: { requestsPerUserPerDay: '12', multiplier: '1.5' },
      }),
    })

    // Act & Assert
    expect(codec.decode(codec.encode(original))).toEqual(original)
  })

  it('응답 속도 목표와 처리량 곡선을 포함한 상태를 왕복 복원한다', () => {
    // Arrange
    const original = state({
      scenario: withWorkload(
        syntheticScenario({
          throughput: {
            tokensPerGpuPerMonth: '1000000000',
            source: 'measured',
            sourceRef: 'bench.csv',
            curve: [
              { interactivity: '10', tokensPerGpuPerMonth: '1000000000' },
              { interactivity: '40', tokensPerGpuPerMonth: '200000000' },
            ],
          },
        }),
        'chat',
        { responseTarget: { outputTokens: '500', completionSeconds: '10' } },
      ),
    })

    // Act & Assert
    expect(codec.decode(codec.encode(original))).toEqual(original)
  })

  it('처리량 곡선의 측정점에 정의되지 않은 항목이 있으면 SHARE_STATE_INVALID로 거부한다', () => {
    // Arrange
    const invalid = {
      ...state(),
      scenario: syntheticScenario({
        throughput: JSON.parse(
          '{"tokensPerGpuPerMonth":"1","source":"measured","curve":[{"interactivity":"10","tokensPerGpuPerMonth":"1","gpu":"H100"}]}',
        ) as never,
      }),
    }

    // Act & Assert
    expect(errorCodeOf(encodeJson(invalid))).toBe('SHARE_STATE_INVALID')
  })

  it('정의되지 않은 수요 가정 항목은 SHARE_STATE_INVALID로 거부한다', () => {
    // Arrange
    const invalid = {
      ...state(),
      scenario: withWorkload(syntheticScenario(), 'chat', {
        demand: JSON.parse('{"requestsPerHour":"3"}') as Record<string, string>,
      }),
    }

    // Act & Assert
    expect(errorCodeOf(encodeJson(invalid))).toBe('SHARE_STATE_INVALID')
  })

  it.each([1, 2])(
    '시나리오 버전 %i로 만든 공유 링크는 전사 도입 계획 업무 묶음의 버전 3으로 변환해 복원한다',
    (schemaVersion) => {
      // Arrange: 버전 1과 2에는 업무 묶음이 없다.
      const legacy = {
        ...state(),
        scenario: { ...withoutWorkloadSet(syntheticScenario()), schemaVersion },
      }

      // Act
      const decoded = codec.decode(encodeJson(legacy))

      // Assert
      expect(decoded).toEqual(
        state({ scenario: syntheticScenario({ workloadSetId: 'enterprise' }) }),
      )
    },
  )

  it('업무별 사용자 수를 입력한 시나리오를 복원한다', () => {
    // Arrange
    const original = state({ scenario: taskScenario() })

    // Act
    const decoded = codec.decode(codec.encode(original))

    // Assert
    expect(decoded).toEqual(original)
  })

  it('업무 묶음이 없는 버전 3 시나리오는 SHARE_STATE_INVALID로 거부한다', () => {
    // Arrange
    const scenario = withoutWorkloadSet(syntheticScenario())

    // Act & Assert
    expect(errorCodeOf(encodeJson({ ...state(), scenario }))).toBe('SHARE_STATE_INVALID')
  })

  it('정의되지 않은 예산 입력 방식은 SHARE_STATE_INVALID로 거부한다', () => {
    // Arrange
    const invalid = {
      ...state(),
      scenario: { ...syntheticScenario(), budget: { mode: 'weekly', currency: 'USD' } },
    }

    // Act & Assert
    expect(errorCodeOf(encodeJson(invalid))).toBe('SHARE_STATE_INVALID')
  })

  it.each<[string, unknown]>([
    ['공유 상태 버전', { ...state(), version: 2 }],
    ['시나리오 버전', { ...state(), scenario: { ...syntheticScenario(), schemaVersion: 6 } }],
  ])('버전이 다르면 SHARE_STATE_VERSION_MISMATCH로 거부한다: %s', (_label, value) => {
    expect(errorCodeOf(encodeJson(value))).toBe('SHARE_STATE_VERSION_MISMATCH')
  })

  it.each<[string, string]>([
    ['빈 문자열', ''],
    ['base64url이 아닌 문자', 'abc$%^'],
    ['JSON이 아닌 내용', Buffer.from('not json').toString('base64url')],
    ['UTF-8이 아닌 바이트', Buffer.from([0xff, 0xfe, 0xfd]).toString('base64url')],
    ['객체가 아닌 JSON', encodeJson([1, 2, 3])],
    ['버전이 없는 객체', encodeJson({ scenario: syntheticScenario() })],
    ['필수 필드 누락', encodeJson({ version: 1 })],
    ['정의되지 않은 보기', encodeJson({ ...state(), viewMode: 'kiosk' })],
    ['정의되지 않은 속성', encodeJson({ ...state(), extra: true })],
    [
      '프로토타입 속성 이름의 키',
      encodeJson({
        ...state(),
        scenario: { ...syntheticScenario(), selection: JSON.parse('{"__proto__":"x"}') },
      }),
    ],
    ['너무 긴 문자열', 'A'.repeat(20_001)],
  ])(
    '손상된 문자열은 기본값으로 대체하지 않고 SHARE_STATE_INVALID로 거부한다: %s',
    (_label, text) => {
      expect(errorCodeOf(text)).toBe('SHARE_STATE_INVALID')
    },
  )

  it('형식 오류에는 필드 경로를 포함한다', () => {
    // Act
    const error = captureError(() =>
      codec.decode(encodeJson({ ...state(), scenario: { ...syntheticScenario(), periods: 'x' } })),
    )

    // Assert
    expect((error as ApplicationError).issues.map(({ path }) => path)).toEqual(['scenario.periods'])
  })

  it('다시 해석할 수 없는 상태는 공유 문자열로 만들지 않고 SHARE_STATE_INVALID로 거부한다', () => {
    // Arrange
    const oversized = state({
      scenario: syntheticScenario({
        periods: [
          { periodId: 'Y1', employees: '1'.repeat(41) },
          { periodId: 'Y2', employees: '2000' },
        ],
      }),
    })

    // Act
    const error = captureError(() => codec.encode(oversized))

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('SHARE_STATE_INVALID')
    expect((error as ApplicationError).issues.map(({ path }) => path)).toEqual([
      'scenario.periods.0.employees',
    ])
  })
})

describe('UrlShareStateCodec 형식 4', () => {
  it('하드웨어 대안을 포함한 형식 4 시나리오를 왕복 복원한다', () => {
    // Arrange
    const original = state({ scenario: hardwareScenario() })

    // Act
    const decoded = codec.decode(codec.encode(original))

    // Assert
    expect(decoded).toEqual(original)
  })

  it('공유 문자열이 길이 한도를 넘으면, 해석할 수 없는 주소를 만들지 않고 SHARE_STATE_TOO_LONG으로 거부한다', () => {
    // Arrange: 곡선 ID가 긴 하드웨어 대안 20개는 공유 문자열 한도 20,000자를 넘는다.
    const curve = { curveId: 'c'.repeat(200), operatingPoint: '30' }
    const options = Array.from({ length: 20 }, (_, index) =>
      hardwareOptionInput({
        optionId: `hw-b200-${index + 1}`,
        workloads: { chat: curve, analysis: curve, agent: curve },
      }),
    )

    // Act
    const error = captureError(() => codec.encode(state({ scenario: hardwareScenario(options) })))

    // Assert
    expect(error).toBeInstanceOf(ApplicationError)
    expect((error as ApplicationError).code).toBe('SHARE_STATE_TOO_LONG')
  })
})

describe('UrlShareStateCodec 표시 통화', () => {
  it('표시 통화와 사용자 입력 환율을 포함한 상태를 왕복 복원한다', () => {
    // Arrange
    const original = state({
      scenario: syntheticScenario({ displayCurrency: 'KRW', exchangeRate: '1400.5' }),
    })

    // Act
    const decoded = codec.decode(codec.encode(original))

    // Assert
    expect(decoded).toEqual(original)
  })

  it.each<[string, Record<string, unknown>]>([
    ['통화 코드 형식이 아닌 표시 통화', { displayCurrency: 'krw' }],
    ['문자열이 아닌 환율', { displayCurrency: 'KRW', exchangeRate: 1400 }],
  ])('표시 통화 형식 오류는 SHARE_STATE_INVALID로 거부한다: %s', (_label, change) => {
    // Arrange
    const invalid = { ...state(), scenario: { ...syntheticScenario(), ...change } }

    // Act & Assert
    expect(errorCodeOf(encodeJson(invalid))).toBe('SHARE_STATE_INVALID')
  })
})

describe('UrlShareStateCodec 실험 설정', () => {
  it('최적화 실험 설정을 포함한 상태를 왕복 복원한다', () => {
    // Arrange
    const original = state({
      scenario: syntheticScenario({
        experiments: {
          modelRouting: {
            enabled: true,
            workloadIds: ['agent'],
            topShare: '0.3',
            routedOptionId: 'api-balanced',
          },
          contextReduction: { enabled: false, workloadIds: [], reduction: '' },
          promptCaching: {
            enabled: true,
            workloadIds: ['chat', 'agent'],
            readShare: '0.5',
            writeShare: '0.1',
          },
          batchProcessing: { enabled: true, workloadIds: ['agent'], share: '0.5' },
          commitment: { enabled: true, pricingCondition: '' },
          gpuOperations: { enabled: true, utilization: '0.9', headroomFactor: '' },
        },
      }),
    })

    // Act
    const decoded = codec.decode(codec.encode(original))

    // Assert
    expect(decoded).toEqual(original)
  })

  it.each<[string, Record<string, unknown>]>([
    ['정의되지 않은 실험', { routing: { enabled: true } }],
    [
      '실험에 정의되지 않은 항목',
      { batchProcessing: { enabled: true, workloadIds: [], share: '0.5', extra: '1' } },
    ],
    ['정의되지 않은 단가 조건', { commitment: { enabled: true, pricingCondition: 'weekly' } }],
    [
      'ID 형식이 아닌 업무',
      { batchProcessing: { enabled: true, workloadIds: ['__proto__'], share: '0.5' } },
    ],
    ['켜짐 여부가 없는 실험', { gpuOperations: { utilization: '0.9', headroomFactor: '' } }],
  ])('실험 설정의 형식 오류는 SHARE_STATE_INVALID로 거부한다: %s', (_label, experiments) => {
    // Arrange
    const invalid = { ...state(), scenario: { ...syntheticScenario(), experiments } }

    // Act & Assert
    expect(errorCodeOf(encodeJson(invalid))).toBe('SHARE_STATE_INVALID')
  })
})
