import 'server-only'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  SyntheticCompanySelection,
  SyntheticCompanyProfile,
} from '@/application/enterprise/dtos/synthetic-company-settings'
import type { SyntheticCompanyProfileReader } from '@/application/enterprise/ports/synthetic-company-profiles'
import {
  syntheticCompanyProfileSchema,
  syntheticCompanySelectionSchema,
} from '@/infrastructure/persistence/synthetic-company-settings-schema'

/** 회사 설정의 고정 선택을 서버에서 지정합니다. 첫 비교나 latest로 대체하지 않습니다. */
export function createFixedSyntheticCompanyProfiles(
  entries: readonly { selection: SyntheticCompanySelection; profile: SyntheticCompanyProfile }[],
): SyntheticCompanyProfileReader {
  const rows = entries.map(({ selection, profile }) => ({
    selection: syntheticCompanySelectionSchema.parse(selection),
    profile: syntheticCompanyProfileSchema.parse(profile),
  }))
  const keys = rows.map((r) => canonicalJson(r.selection))
  if (new Set(keys).size !== keys.length)
    throw new TypeError('합성 회사 profile의 고정 선택이 중복됩니다.')
  return {
    async get(_context, selection) {
      const row = rows.find((r) => canonicalJson(r.selection) === canonicalJson(selection))
      if (!row || row.profile.key !== selection.profileKey) throw new PlatformError('NOT_FOUND')
      return structuredClone(row.profile)
    },
  }
}
