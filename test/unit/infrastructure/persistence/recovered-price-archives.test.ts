import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import tcaArchive from '@/infrastructure/tca/archives/tca-a9065b.json'
import projectionArchive from '@/infrastructure/tca/archives/legacy-projection-b93c41.json'
import { verifyTcaArchive } from '../../../../scripts/archive-tca-a9065b-engine.mjs'
import { verifyLegacyProjectionArchive } from '../../../../scripts/archive-legacy-projection-b93c41.mjs'
import { replayArchivedLegacyPlan } from '@/infrastructure/tca/archives/legacy-projection-b93c41.mjs'
import {
  ARCHIVED_LEGACY_PROJECTION_B93_HASH,
  replayLegacyPlanForArtifact,
} from '@/infrastructure/tca/legacy-projection-artifact-registry'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { legacyReplayFixture } from '../../../support/legacy-plan-replay'

const pricePath = 'src/domain/platform/catalog/resolve-price.ts'
const originalPriceHash = '7c5de6ce7221848dcccb96afcb8d5ecfd2fbbc3cf68ed0da2993afb60879fb93'
const sha = (value: string) => createHash('sha256').update(value).digest('hex')
describe('가격 선택 분리 전 두 엔진의 고정 원본 복구', () => {
  it.each([
    { name: 'tca-a9065b', archive: tcaArchive, verify: verifyTcaArchive },
    {
      name: 'legacy-projection-b93c41',
      archive: projectionArchive,
      verify: verifyLegacyProjectionArchive,
    },
  ])(
    '$name의 원문과 실행 묶음을 대사하고 함께 위조한 hash를 거부한다',
    ({ name, archive, verify }) => {
      const bundle = readFileSync(`src/infrastructure/tca/archives/${name}.mjs`, 'utf8').replace(
        /\r\n?/g,
        '\n',
      )
      expect(verify(archive, bundle)).toBeGreaterThan(0)
      const original = archive.sources.find((entry) => entry.path === pricePath)!
      expect(sha(original.text)).toBe(originalPriceHash)
      expect(archive.manifest.files.find((entry) => entry.path === pricePath)?.sha256).toBe(
        originalPriceHash,
      )
      const forged = bundle + '\nvoid "FORGED_ARCHIVE";\n'
      expect(() => verify({ ...archive, bundleHash: sha(forged) }, forged)).toThrow()
    },
  )
  it.each(['selected', 'baseline'] as const)(
    'b93의 %s 계획을 별도 보관 엔진과 registry로 재현한다',
    async (selection) => {
      const { scope, source, dependencies } = await legacyReplayFixture()
      const deps = { ...dependencies, projectionArtifactHash: ARCHIVED_LEGACY_PROJECTION_B93_HASH }
      const before = canonicalJson(source)
      const current = await replayFixedLegacyPlan(scope, source, selection, deps)
      const archived = await replayArchivedLegacyPlan(scope, source, selection, deps)
      const registered = await replayLegacyPlanForArtifact(
        ARCHIVED_LEGACY_PROJECTION_B93_HASH,
        scope,
        source,
        selection,
        deps,
      )
      expect(canonicalJson(archived)).toBe(canonicalJson(current))
      expect(canonicalJson(registered)).toBe(canonicalJson(archived))
      expect(canonicalJson(source)).toBe(before)
    },
  )
})
