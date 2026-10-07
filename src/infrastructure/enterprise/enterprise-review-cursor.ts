import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { EnterpriseReviewCursorSigner } from '@/application/enterprise/ports/enterprise-review-reader'
/** 키는 서버 composition이 주입한다. 설정·credential 생성은 이 leaf에서 수행하지 않는다. */
export class HmacEnterpriseReviewCursor implements EnterpriseReviewCursorSigner {
  constructor(
    private readonly key: Uint8Array,
    private readonly keyId = 'v1',
  ) {
    if (key.byteLength < 32 || !/^[a-zA-Z0-9_-]{1,32}$/.test(keyId))
      throw new Error('32바이트 이상의 주입 서명 key와 keyId가 필요합니다.')
    this.key = new Uint8Array(key)
  }
  async sign(payload: string) {
    const encoded = Buffer.from(payload).toString('base64url'),
      text = `${this.keyId}.${encoded}`
    if (text.length > 4000) throw new Error('cursor payload가 너무 큽니다.')
    return `${text}.${createHmac('sha256', this.key).update(text).digest('base64url')}`
  }
  async verify(token: string) {
    if (token.length > 4096) return null
    const parts = token.split('.')
    if (
      parts.length !== 3 ||
      parts[0] !== this.keyId ||
      !/^[A-Za-z0-9_-]+$/.test(parts[1]!) ||
      !/^[A-Za-z0-9_-]{43}$/.test(parts[2]!)
    )
      return null
    const expected = createHmac('sha256', this.key).update(`${parts[0]}.${parts[1]}`).digest(),
      actual = Buffer.from(parts[2]!, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const decoded = Buffer.from(parts[1]!, 'base64url')
    if (decoded.toString('base64url') !== parts[1]) return null
    return decoded.toString('utf8')
  }
}
