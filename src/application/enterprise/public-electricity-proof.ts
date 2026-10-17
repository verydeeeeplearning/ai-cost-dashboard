import { PlatformError } from '@/application/platform/platform-errors'
import type { FixedElectricityEvidence } from './dtos/public-electricity-profile'
import { assertEnterpriseUuid } from '@/domain/enterprise/context'

export const PUBLIC_ELECTRICITY_TAG = 'historical-public-electricity/1'
export function electricityProofTags(
  profile: FixedElectricityEvidence,
  tariff: FixedElectricityEvidence,
): readonly string[] {
  return [
    PUBLIC_ELECTRICITY_TAG,
    `electricity-profile/${profile.ref.revisionId}/${profile.evidenceHash}`,
    `electricity-tariff/${tariff.ref.revisionId}/${tariff.evidenceHash}`,
  ]
}
export function readElectricityProof(tags: readonly string[]) {
  const relevant = tags.filter(
    (t) =>
      t.startsWith('historical-public-electricity') ||
      t.startsWith('electricity-profile/') ||
      t.startsWith('electricity-tariff/'),
  )
  if (!relevant.length) return null
  if (relevant.length !== 3 || relevant.filter((t) => t === PUBLIC_ELECTRICITY_TAG).length !== 1)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const pin = (prefix: string) => {
    const found = relevant.filter((t) => t.startsWith(prefix))
    if (found.length !== 1) throw new PlatformError('INTEGRITY_VIOLATION')
    const parts = found[0]!.split('/')
    if (parts.length !== 3 || !/^[a-f0-9]{64}$/.test(parts[2]!))
      throw new PlatformError('INTEGRITY_VIOLATION')
    assertEnterpriseUuid(parts[1]!, prefix)
    return { evidenceId: parts[1]!, evidenceHash: parts[2]! }
  }
  return { profile: pin('electricity-profile/'), tariff: pin('electricity-tariff/') }
}
