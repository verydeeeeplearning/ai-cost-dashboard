import 'server-only'
import { randomBytes } from 'node:crypto'
import type { TokenGenerator } from '@/application/platform/ports/token-generator'

export class CryptoTokenGenerator implements TokenGenerator {
  async randomToken(): Promise<string> {
    return randomBytes(32).toString('base64url')
  }
}
