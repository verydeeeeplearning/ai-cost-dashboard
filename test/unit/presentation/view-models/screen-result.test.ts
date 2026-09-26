import { describe, expect, it } from 'vitest'
import { ApplicationError, failure, success } from '@/application/errors'
import {
  recalculationStatus,
  settle,
  UNEXPECTED_ERROR,
} from '@/presentation/view-models/screen-result'

const COPY_TEXTS = { invalid: '입력 오류', calculating: '계산하는 중' }

describe('settle', () => {
  it('유스케이스가 돌려준 성공과 실패는 그대로 전달한다', async () => {
    // Arrange
    const failed = failure<number>(new ApplicationError('INVALID_SCENARIO', '입력 오류'))

    // Act & Assert
    expect(await settle(Promise.resolve(success(1)))).toEqual({ ok: true, value: 1 })
    expect(await settle(Promise.resolve(failed))).toBe(failed)
  })

  it('유스케이스가 예외를 던지면 새로 고침을 안내하는 UNEXPECTED_ERROR 실패로 바꾼다', async () => {
    // Act
    const result = await settle<number>(Promise.reject(new Error('결함')))

    // Assert
    expect(result).toEqual({
      ok: false,
      error: {
        code: UNEXPECTED_ERROR,
        message: '예상하지 못한 오류가 발생했다. 페이지를 새로 고친 뒤 다시 시도한다.',
        issues: [],
      },
    })
  })
})

describe('recalculationStatus', () => {
  it('입력 오류는 입력을 고치도록 안내하고, 다른 실패는 이전 입력 기준 결과를 표시한다고 알린다', () => {
    // Act & Assert
    expect(
      recalculationStatus({ code: 'INVALID_SCENARIO', message: '', issues: [] }, false, COPY_TEXTS),
    ).toBe('입력 오류')
    expect(
      recalculationStatus({ code: UNEXPECTED_ERROR, message: '', issues: [] }, false, COPY_TEXTS),
    ).toBe('다시 계산하지 못해 이전 입력 기준 결과를 표시한다.')
    expect(
      recalculationStatus(
        { code: 'REFERENCE_DATA_UNAVAILABLE', message: '', issues: [] },
        true,
        COPY_TEXTS,
      ),
    ).toBe('다시 계산하지 못해 이전 입력 기준 결과를 표시한다.')
  })

  it('실패가 없으면 계산 중에는 계산 중 문구를, 계산을 마치면 빈 문자열을 반환한다', () => {
    // Act & Assert
    expect(recalculationStatus(undefined, true, COPY_TEXTS)).toBe('계산하는 중')
    expect(recalculationStatus(undefined, false, COPY_TEXTS)).toBe('')
  })
})
