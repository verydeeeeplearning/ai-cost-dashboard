import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'

/** 실행 환경의 현재 시각이다. */
export class SystemClock implements Clock {
  now(): string {
    return new Date().toISOString()
  }
}

/** 실행 환경의 난수로 UUID를 만든다. 브라우저와 Node.js의 Web Crypto API를 사용한다. */
export class CryptoIdGenerator implements IdGenerator {
  next(): string {
    return globalThis.crypto.randomUUID()
  }
}
