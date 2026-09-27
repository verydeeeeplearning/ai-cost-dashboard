import { describe, expect, it } from 'vitest'
import {
  decodePageCursor,
  decodeRevisionNumberCursor,
  decodeTimestampIdCursor,
  encodePageCursor,
} from '@/infrastructure/db/repositories/page-cursor'

describe('저장소 목록 커서', () => {
  it('시각의 마이크로초 값과 UUID를 왕복한다', () => {
    const timestamp = '2026-09-28 06:00:00.000002+00'
    const id = '00000000-0000-4000-8000-000000000401'
    expect(decodeTimestampIdCursor(encodePageCursor([timestamp, id]))).toEqual([timestamp, id])
    expect(decodeRevisionNumberCursor(encodePageCursor([2]))).toBe(2)
  })

  it('깨진 JSON과 열 수가 다른 커서를 입력 오류로 거부한다', () => {
    for (const value of [
      'invalid',
      encodePageCursor(['only-one']),
      Buffer.from(JSON.stringify([{}, 1])).toString('base64url'),
    ]) {
      expect(() => decodePageCursor(value, 2)).toThrowError(
        expect.objectContaining({ code: 'VALIDATION_FAILED' }),
      )
    }
  })

  it('시각, UUID와 개정 번호가 잘못되면 DB에 보내기 전에 거부한다', () => {
    const id = '00000000-0000-4000-8000-000000000401'
    for (const value of [
      encodePageCursor(['잘못된 시각', id]),
      encodePageCursor(['2026-09-28T06:00:00Z', '잘못된 ID']),
    ]) {
      expect(() => decodeTimestampIdCursor(value)).toThrowError(
        expect.objectContaining({ code: 'VALIDATION_FAILED' }),
      )
    }
    expect(() => decodeRevisionNumberCursor(encodePageCursor([0]))).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
  })
})
