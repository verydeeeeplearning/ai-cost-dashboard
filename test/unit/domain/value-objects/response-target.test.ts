import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { createResponseTarget } from '@/domain/value-objects/response-target'
import { captureError } from '../../../support/capture-error'
import { d } from '../../../support/values'

describe('createResponseTarget', () => {
  it('출력 500토큰을 10초 안에 완료하려면 사용자당 초당 50토큰의 응답 속도가 필요하다', () => {
    // Act
    const target = createResponseTarget({ outputTokens: d('500'), completionSeconds: d('10') })

    // Assert
    expect(target.outputTokens.toString()).toBe('500')
    expect(target.completionSeconds.toString()).toBe('10')
    expect(target.interactivity.toString()).toBe('50')
    expect(Object.isFrozen(target)).toBe(true)
  })

  it('나누어떨어지지 않는 응답 속도는 소수점 이하 12자리로 반올림한다', () => {
    // Act
    const target = createResponseTarget({ outputTokens: d('1000'), completionSeconds: d('7') })

    // Assert
    expect(target.interactivity.toString()).toBe('142.857142857143')
  })

  it('출력 토큰 수와 완료 시간의 상한값은 허용한다', () => {
    // Act
    const target = createResponseTarget({
      outputTokens: d('100000'),
      completionSeconds: d('3600'),
    })

    // Assert
    expect(target.interactivity.toString()).toBe('27.777777777778')
  })

  it.each<[string, string, string]>([
    ['outputTokens', '0', '10'],
    ['outputTokens', '-1', '10'],
    ['outputTokens', '100001', '10'],
    ['completionSeconds', '500', '0'],
    ['completionSeconds', '500', '-5'],
    ['completionSeconds', '500', '3601'],
  ])('%s 값이 범위 밖이면 거부한다(출력 %s토큰, 완료 %s초)', (field, outputTokens, seconds) => {
    // Act
    const error = captureError(() =>
      createResponseTarget({ outputTokens: d(outputTokens), completionSeconds: d(seconds) }),
    )

    // Assert
    expect(error).toBeInstanceOf(InvalidInputError)
    expect((error as InvalidInputError).field).toBe(field)
  })
})
