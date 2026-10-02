import { describe, expect, it } from 'vitest'
import {
  parseJsonStrict,
  scenarioInputSchema,
  SUPPORTED_SCENARIO_VERSIONS,
} from '@/infrastructure/persistence/scenario-schema'
import { syntheticScenario, withoutWorkloadSet } from '../../support/application'
import { hardwareOptionInput, hardwareScenario } from '../../support/hardware-options'

describe('parseJsonStrict', () => {
  it('JSON을 해석한다', () => {
    expect(parseJsonStrict('{"a":[1,{"b":"c"}]}')).toEqual({ a: [1, { b: 'c' }] })
  })

  it.each(['{"__proto__":{"polluted":true}}', '{"a":{"__proto__":"x"}}', '[{"__proto__":1}]'])(
    '객체의 프로토타입을 가리키는 속성 이름은 위치와 관계없이 거부한다: %s',
    (text) => {
      expect(() => parseJsonStrict(text)).toThrow(SyntaxError)
      expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    },
  )
})

describe('scenarioInputSchema 형식 4', () => {
  it('형식 4의 하드웨어 대안(대안 ID, 하드웨어, 호스팅, 가격과 출처, 임대 단위, 모델 키, 업무별 곡선과 운영점, 스냅숏 ID와 해시)을 읽고, 같은 값으로 다시 기록한다', () => {
    // Arrange
    const scenario = hardwareScenario()

    // Act
    const parsed = scenarioInputSchema.parse(parseJsonStrict(JSON.stringify(scenario)))

    // Assert
    expect(parsed).toEqual(scenario)
    expect(scenarioInputSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(scenario)
  })

  it('하드웨어 대안이 없는 형식 4는 하드웨어 대안 목록 없이 형식 3으로 읽는다', () => {
    // Act
    const parsed = scenarioInputSchema.parse({
      ...syntheticScenario(),
      schemaVersion: 4,
      hardwareOptions: [],
    })

    // Assert
    expect(parsed).toEqual(syntheticScenario())
    expect(parsed.schemaVersion).toBe(3)
  })

  it('형식 1과 2는 하드웨어 대안이 없는 형식 3으로 변환하고, 형식 4를 읽을 수 있는 버전에 포함한다', () => {
    // Act
    const parsed = scenarioInputSchema.parse({
      ...withoutWorkloadSet(syntheticScenario()),
      schemaVersion: 2,
    })

    // Assert
    expect(parsed).toMatchObject({ schemaVersion: 3, workloadSetId: 'enterprise' })
    expect(parsed).not.toHaveProperty('hardwareOptions')
    expect(SUPPORTED_SCENARIO_VERSIONS).toEqual([1, 2, 3, 4, 5, 6])
  })

  it('형식 3에 하드웨어 대안이 있으면, 거부한다', () => {
    // Act
    const parsed = scenarioInputSchema.safeParse({
      ...syntheticScenario(),
      hardwareOptions: [hardwareOptionInput()],
    })

    // Assert
    expect(parsed.success).toBe(false)
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['정의되지 않은 항목', { ...hardwareOptionInput(), extra: 1 }, 'hardwareOptions.0'],
    [
      '정의되지 않은 호스팅',
      { ...hardwareOptionInput(), hosting: 'on_premise' },
      'hardwareOptions.0.hosting',
    ],
    [
      '정의되지 않은 가격 출처',
      { ...hardwareOptionInput(), price: { ...hardwareOptionInput().price, source: 'guess' } },
      'hardwareOptions.0.price.source',
    ],
    [
      'ID 형식이 아닌 대안 ID',
      { ...hardwareOptionInput(), optionId: '__proto__' },
      'hardwareOptions.0.optionId',
    ],
    [
      '200자를 넘는 곡선 ID',
      {
        ...hardwareOptionInput(),
        workloads: { chat: { curveId: 'x'.repeat(201), operatingPoint: '30' } },
      },
      'hardwareOptions.0.workloads.chat.curveId',
    ],
  ])('하드웨어 대안의 입력 오류(%s)를 필드 경로와 함께 거부한다', (_, option, path) => {
    // Act
    const parsed = scenarioInputSchema.safeParse(hardwareScenario([option as never]))

    // Assert
    expect(parsed.success).toBe(false)
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toContain(path)
  })
})
