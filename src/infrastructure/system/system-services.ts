import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'

/** 실행 환경의 현재 시각이다. */
export class SystemClock implements Clock {
  now(): string {
    return new Date().toISOString()
  }
}

/**
 * 실행 환경의 난수로 UUID 버전 4를 만든다. 브라우저와 Node.js의 Web Crypto API를 사용한다. crypto.randomUUID는 보안
 * 컨텍스트(HTTPS, localhost)에서만 제공되므로, 없으면 모든 환경에서 제공되는 crypto.getRandomValues로 같은 형식을 만든다.
 * 예를 들어 내부망 HTTP 주소로 접속한 브라우저에서도 새 시나리오를 저장할 수 있어야 한다.
 */
export class CryptoIdGenerator implements IdGenerator {
  next(): string {
    const crypto: Partial<Pick<Crypto, 'randomUUID'>> & Pick<Crypto, 'getRandomValues'> =
      globalThis.crypto
    if (typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID()
    }
    return uuidV4(crypto.getRandomValues(new Uint8Array(16)))
  }
}

/**
 * 난수 16바이트를 UUID 버전 4 문자열로 바꾼다. RFC 9562에 따라 7번째 바이트의 상위 4비트는 버전(0100), 9번째 바이트의
 * 상위 2비트는 변형(10)으로 바꾼다.
 */
function uuidV4(bytes: Uint8Array): string {
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-')
}
