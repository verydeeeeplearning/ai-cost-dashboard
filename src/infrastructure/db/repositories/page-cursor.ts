import { PlatformError } from '@/application/platform/platform-errors'

/** DB 목록의 정렬 키를 외부에 보이지 않는 주소 토큰으로 바꾼다. */
export function encodePageCursor(parts: readonly (string | number)[]): string {
  return Buffer.from(JSON.stringify(parts)).toString('base64url')
}

export function decodePageCursor(cursor: string, length: number): readonly (string | number)[] {
  try {
    const parts: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    if (
      !Array.isArray(parts) ||
      parts.length !== length ||
      parts.some((part) => typeof part !== 'string' && typeof part !== 'number')
    ) {
      throw new Error('커서 구조가 다르다.')
    }
    return parts as readonly (string | number)[]
  } catch {
    throw new PlatformError('VALIDATION_FAILED', '목록 커서를 읽을 수 없다.')
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** 수정 시각의 마이크로초 정밀도와 UUID를 그대로 보관한 목록 커서다. */
export function decodeTimestampIdCursor(cursor: string): readonly [string, string] {
  const [timestamp, id] = decodePageCursor(cursor, 2)
  if (
    typeof timestamp !== 'string' ||
    Number.isNaN(Date.parse(timestamp)) ||
    typeof id !== 'string' ||
    !UUID.test(id)
  ) {
    throw new PlatformError('VALIDATION_FAILED', '목록 커서를 읽을 수 없다.')
  }
  return [timestamp, id]
}

export function decodeRevisionNumberCursor(cursor: string): number {
  const [number] = decodePageCursor(cursor, 1)
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1) {
    throw new PlatformError('VALIDATION_FAILED', '목록 커서를 읽을 수 없다.')
  }
  return number
}
