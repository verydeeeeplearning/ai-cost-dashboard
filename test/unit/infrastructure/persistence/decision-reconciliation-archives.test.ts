import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import tcaArchive from '@/infrastructure/tca/archives/tca-e2b887.json'
import projectionArchive from '@/infrastructure/tca/archives/legacy-projection-aed0b3.json'
import { verifyTcaArchive } from '../../../../scripts/archive-tca-e2b887-engine.mjs'
import { verifyLegacyProjectionArchive } from '../../../../scripts/archive-legacy-projection-aed0b3.mjs'
import { evaluateArchivedTca } from '@/infrastructure/tca/archives/tca-e2b887.mjs'
import { replayArchivedLegacyPlan } from '@/infrastructure/tca/archives/legacy-projection-aed0b3.mjs'
import {
  KNOWN_TCA_ARTIFACT_HASHES,
  reproduceTcaForArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import {
  KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES,
  replayLegacyPlanForArtifact,
} from '@/infrastructure/tca/legacy-projection-artifact-registry'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { evaluateTca } from '@/application/tca/evaluate-tca'
import golden from '../../../support/fixtures/tca-a57e3c-record.json'
import { legacyReplayFixture } from '../../../support/legacy-plan-replay'

const tcaHash = 'e2b887b09c54fe6b3ace2cfcc1fbff32588d161740f7054df4046612ff924ff5'
const projectionHash = 'aed0b33b1ab58487b7b26ee2fa7664a558d1aca48d0459c87e0e585b5e39abd5'
const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const identity = { ...golden.identity, engineArtifactHash: tcaHash }
const fixed = () => structuredClone(golden.fixed) as unknown as Parameters<typeof evaluateTca>[0]

describe('청구 대사 원천 추가 전 고정 엔진 보관', () => {
  it.each([
    { name: 'tca-e2b887', hash: tcaHash, archive: tcaArchive, verify: verifyTcaArchive },
    {
      name: 'legacy-projection-aed0b3',
      hash: projectionHash,
      archive: projectionArchive,
      verify: verifyLegacyProjectionArchive,
    },
  ])('$name의 원문과 묶음을 검증하고 동시 위조를 거부한다', ({ name, hash, archive, verify }) => {
    const bundle = readFileSync(`src/infrastructure/tca/archives/${name}.mjs`, 'utf8').replace(
      /\r\n?/g,
      '\n',
    )
    expect(archive.artifactHash).toBe(hash)
    expect(verify(archive, bundle)).toBe(archive.manifest.files.length)
    const forgedSource = structuredClone(archive)
    forgedSource.sources[0]!.text += '\n// altered source\n'
    expect(() => verify(forgedSource, bundle)).toThrow()
    const forgedBundle = bundle + '\nvoid "FORGED_ARCHIVE";\n'
    expect(() => verify({ ...archive, bundleHash: sha(forgedBundle) }, forgedBundle)).toThrow()
  })

  it('e2b887의 기존 원장 계산 결과를 직접 실행과 정확 registry 선택으로 보존한다', async () => {
    const input = fixed()
    const before = canonicalJson(input)
    const hasher = new NodeSha256Hasher()
    const archived = await evaluateArchivedTca(input, hasher)
    const registered = await reproduceTcaForArtifact(identity, input, hasher)
    expect(KNOWN_TCA_ARTIFACT_HASHES).toContain(tcaHash)
    expect(registered).toEqual(archived)
    expect(registered.engineArtifactHash).toBe(tcaHash)
    expect(registered.result).toEqual(golden.document.result)
    expect(canonicalJson(input)).toBe(before)
  })

  it.each(['selected', 'baseline'] as const)(
    'aed0b3의 %s 계획을 실제 보관 엔진으로 재현하고 원본을 보존한다',
    async (selection) => {
      const { scope, source, dependencies } = await legacyReplayFixture()
      const deps = { ...dependencies, projectionArtifactHash: projectionHash }
      const before = canonicalJson(source)
      const archived = await replayArchivedLegacyPlan(scope, source, selection, deps)
      const registered = await replayLegacyPlanForArtifact(
        projectionHash,
        scope,
        source,
        selection,
        deps,
      )
      expect(KNOWN_LEGACY_PROJECTION_ARTIFACT_HASHES).toContain(projectionHash)
      expect(canonicalJson(registered)).toBe(canonicalJson(archived))
      expect(canonicalJson(source)).toBe(before)
    },
  )

  it('미등록 identity는 현재 엔진으로 대체하지 않는다', async () => {
    await expect(
      reproduceTcaForArtifact(
        { ...identity, engineArtifactHash: '0'.repeat(64) },
        fixed(),
        new NodeSha256Hasher(),
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
    const { scope, source, dependencies } = await legacyReplayFixture()
    await expect(
      replayLegacyPlanForArtifact('0'.repeat(64), scope, source, 'selected', dependencies),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })

  it('e2b887 재현에서도 변조된 고정 원장 해시를 거부한다', async () => {
    const input = fixed()
    await expect(
      reproduceTcaForArtifact(
        identity,
        { ...input, ledger: { ...input.ledger, payloadHash: '0'.repeat(64) } },
        new NodeSha256Hasher(),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
