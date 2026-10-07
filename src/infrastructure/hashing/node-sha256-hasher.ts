import 'server-only'
import { createHash } from 'node:crypto'
import type { ByteHasher, Hasher } from '@/application/ports/hasher'

/** Node 서버에서 표준 SHA-256을 계산한다. 브라우저 어댑터와 같은 UTF-8·바이트 규칙을 쓴다. */
export class NodeSha256Hasher implements Hasher, ByteHasher {
  async sha256Hex(text: string): Promise<string> {
    return createHash('sha256').update(text, 'utf8').digest('hex')
  }

  async sha256HexOfBytes(bytes: Uint8Array): Promise<string> {
    return createHash('sha256').update(bytes).digest('hex')
  }
}
