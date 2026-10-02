import { describe, expect, it } from 'vitest'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { syntheticScenario } from '../../../support/application'
import { hardwareScenario } from '../../../support/hardware-options'

describe('플랫폼 시나리오 구조 변환', () => {
  const parser = new ScenarioInputParserAdapter()
  it('지원하지 않는 버전은 UNSUPPORTED_SCHEMA_VERSION이다', () => {
    expect(() => parser.parse({ ...syntheticScenario(), schemaVersion: 7 })).toThrow(
      expect.objectContaining({ code: 'UNSUPPORTED_SCHEMA_VERSION' }),
    )
  })
  it('이전 입력은 현재 버전과 전사 업무 묶음으로 변환한다', () => {
    const input = Object.fromEntries(
      Object.entries(syntheticScenario()).filter(([key]) => key !== 'workloadSetId'),
    )
    expect(parser.parse({ ...input, schemaVersion: 2 })).toMatchObject({
      schemaVersion: 3,
      workloadSetId: 'enterprise',
    })
  })
  it('형식 4의 하드웨어 대안을 읽고, 하드웨어 대안이 없는 형식 4는 형식 3으로 변환한다', () => {
    expect(parser.parse(hardwareScenario())).toEqual(hardwareScenario())
    expect(parser.parse({ ...syntheticScenario(), schemaVersion: 4 })).toEqual(syntheticScenario())
  })
  it('문자열과 미정의 속성은 입력 항목 오류로 거부한다', () => {
    expect(() => parser.parse('invalid')).toThrow(
      expect.objectContaining({ code: 'INVALID_SCENARIO' }),
    )
    expect(() => parser.parse({ ...syntheticScenario(), unexpected: true })).toThrow(
      expect.objectContaining({ code: 'INVALID_SCENARIO' }),
    )
  })
})
