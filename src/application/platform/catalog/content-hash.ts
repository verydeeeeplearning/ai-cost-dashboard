import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'

/** 속성 순서를 정규화한 JSON 원문에 SHA-256을 적용한다. */
export function contentHash(document: unknown, hasher: Hasher): Promise<string> {
  return hasher.sha256Hex(canonicalJson(document))
}
