import type { ResultDocumentDto } from '@/application/dtos/result-document'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'

/** 입력은 개정본 해시로 확인하므로, 결과 해시에는 시나리오 입력 속성을 넣지 않는다. */
export function resultHashOf(document: ResultDocumentDto, hasher: Hasher): Promise<string> {
  const result = Object.fromEntries(Object.entries(document).filter(([key]) => key !== 'scenario'))
  return hasher.sha256Hex(canonicalJson(result))
}
