import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'

/** hash 필드만 제외한다. ID·소유 범위·시각·본문과 배열 순서는 고정 개정의 일부다. */
export function enterpriseRevisionHash<T extends EnterpriseRevision>(
  revision: T,
  hasher: Hasher,
): Promise<string> {
  const document = Object.fromEntries(
    Object.entries(revision).filter(([key]) => key !== 'payloadHash'),
  )
  return hasher.sha256Hex(canonicalJson(document))
}
