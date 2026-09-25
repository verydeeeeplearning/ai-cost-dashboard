import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  scaleTokenVolume,
  sumTokenVolumes,
  tokenVolume,
  totalTokens,
} from '@/domain/value-objects/token-volume'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

describe('TokenVolume', () => {
  it('입력 토큰과 출력 토큰을 보관하고 합계를 계산한다', () => {
    // Act
    const volume = tokenVolume(d('800'), d('1200'))

    // Assert
    expect(volume.input.toString()).toBe('800')
    expect(volume.output.toString()).toBe('1200')
    expect(totalTokens(volume).toString()).toBe('2000')
    expect(Object.isFrozen(volume)).toBe(true)
  })

  it.each([
    ['inputTokens', '-1', '0'],
    ['outputTokens', '0', '-1'],
  ])('음수 토큰 수를 거부한다: %s', (field, input, output) => {
    // Act
    const error = captureError(() => tokenVolume(d(input), d(output)))

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })

  it('여러 토큰 수요를 합산한다', () => {
    // Act
    const total = sumTokenVolumes([
      tokenVolume(d('1'), d('2')),
      tokenVolume(d('10'), d('20')),
      tokenVolume(d('100'), d('200')),
    ])

    // Assert
    expect([total.input.toString(), total.output.toString()]).toEqual(['111', '222'])
  })

  it('빈 목록의 합계는 0 토큰이다', () => {
    // Act
    const total = sumTokenVolumes([])

    // Assert
    expect(total.input.isZero() && total.output.isZero()).toBe(true)
  })

  it('입력 토큰과 출력 토큰에 같은 배수를 곱한다', () => {
    // Act
    const scaled = scaleTokenVolume(tokenVolume(d('800'), d('1200')), d('12'))

    // Assert
    expect([scaled.input.toString(), scaled.output.toString()]).toEqual(['9600', '14400'])
  })

  it('음수 배수를 거부한다', () => {
    expect(() => scaleTokenVolume(tokenVolume(Decimal.ONE, Decimal.ONE), d('-1'))).toThrow(
      InvalidInputError,
    )
  })
})
