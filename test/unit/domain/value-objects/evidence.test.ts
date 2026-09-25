import { describe, expect, it } from 'vitest'
import { InvalidArgumentError } from '@/domain/errors/domain-error'
import { createEvidence, evidenceInput } from '@/domain/value-objects/evidence'
import { d } from '../../../support/values'

describe('Evidence', () => {
  it('산식 ID, 입력값, 가정을 보관하고 변경할 수 없게 한다', () => {
    // Arrange
    const inputs = [evidenceInput('inputTokens', d('2000000'), 'tokens')]

    // Act
    const evidence = createEvidence('api.token_cost', inputs, [
      { code: 'HOURS_PER_MONTH', value: '730' },
    ])

    // Assert
    expect(evidence.formulaId).toBe('api.token_cost')
    expect(evidence.inputs).toEqual([{ name: 'inputTokens', value: '2000000', unit: 'tokens' }])
    expect(evidence.assumptions).toEqual([{ code: 'HOURS_PER_MONTH', value: '730' }])
    expect(Object.isFrozen(evidence)).toBe(true)
    expect(Object.isFrozen(evidence.inputs)).toBe(true)
    expect(Object.isFrozen(evidence.inputs[0])).toBe(true)
    expect(Object.isFrozen(evidence.assumptions[0])).toBe(true)
  })

  it('가정을 지정하지 않으면 빈 목록이다', () => {
    expect(createEvidence('tco.cumulative', [evidenceInput('x', '1')]).assumptions).toEqual([])
  })

  it('evidenceInput은 Decimal을 정규 문자열로 변환하고, 누락 값은 null로 기록한다', () => {
    expect(evidenceInput('inputPrice', d('1.50'), 'USD/1M tokens', 'Infra TCO!D37')).toEqual({
      name: 'inputPrice',
      value: '1.5',
      unit: 'USD/1M tokens',
      sourceRef: 'Infra TCO!D37',
    })
    expect(evidenceInput('outputPrice', null)).toEqual({ name: 'outputPrice', value: null })
    expect(evidenceInput('billingUnit', 'gpu_hour')).toEqual({
      name: 'billingUnit',
      value: 'gpu_hour',
    })
  })

  it('evidenceInput은 값이 없는 선택 필드를 객체에 포함하지 않는다', () => {
    expect(Object.keys(evidenceInput('outputPrice', null))).toEqual(['name', 'value'])
  })

  it.each(['', 'Api.cost', 'api', 'api..cost', 'api.cost-v1'])(
    '형식이 맞지 않는 산식 ID를 거부한다: %j',
    (id) => {
      expect(() => createEvidence(id, [evidenceInput('x', '1')])).toThrow(InvalidArgumentError)
    },
  )

  it('입력값이 없는 근거를 거부한다', () => {
    expect(() => createEvidence('api.token_cost', [])).toThrow(InvalidArgumentError)
  })

  it('가정 코드는 대문자 스네이크 표기여야 한다', () => {
    expect(() =>
      createEvidence('api.token_cost', [evidenceInput('x', '1')], [{ code: 'hours', value: '1' }]),
    ).toThrow(InvalidArgumentError)
  })
})
