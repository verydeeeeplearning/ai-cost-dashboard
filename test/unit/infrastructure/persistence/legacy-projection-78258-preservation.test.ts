import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import manifest from '@/application/tca/legacy-plan-projection-artifact.json'
import originalArchive from '@/infrastructure/tca/archives/legacy-projection-475de5.json'
import archive from '@/infrastructure/tca/archives/legacy-projection-78258.json'
import {
  recoverLegacyProjectionSource,
  verifyLegacyProjectionArchive,
} from '../../../../scripts/archive-legacy-projection-78258.mjs'
import { replayLegacyPlanForArtifact } from '@/infrastructure/tca/legacy-projection-artifact-registry'
import { legacyReplayFixture } from '../../../support/legacy-plan-replay'

// 현재 핀이 갱신된 뒤에도 과거 핀은 독립 보관 엔진으로 선택돼야 합니다.
vi.mock('@/application/tca/legacy-plan-projection-artifact', () => ({
  LEGACY_PLAN_PROJECTION_ARTIFACT_HASH: 'f'.repeat(64),
}))
const frozenHash = '78258dacb94c8d4c00c7856263ec1da458df63c8dd3002c096c485f54b962a30'
const modelPath = 'src/application/reference-data/model-performance-snapshot.ts'
const modelEntry = {
  path: modelPath,
  sha256: '00cfb1aaf9b66321ff5e906b01e41fe2bb49f23387467abe8c80cd225b0af53f',
  bytes: 5675,
}
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n')
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

describe('78258 과거 투영 핀과 원문의 독립 보존', () => {
  it('112개 원문과 최초 실행 묶음의 독립 SHA를 대사합니다', () => {
    expect(archive.artifactHash).toBe(frozenHash)
    expect(
      verifyLegacyProjectionArchive(
        archive,
        read('src/infrastructure/tca/archives/legacy-projection-78258.mjs'),
      ),
    ).toBe(112)
    expect(archive.sources.find((source) => source.path === modelPath)?.text).toBe(
      originalArchive.sources.find((source) => source.path === modelPath)?.text,
    )
  })

  it('metadata의 bundleHash를 함께 바꾼 실행 묶음 위조도 거부합니다', () => {
    const forged =
      read('src/infrastructure/tca/archives/legacy-projection-78258.mjs') +
      '\nvoid "FORGED_ARCHIVE";\n'
    expect(() =>
      verifyLegacyProjectionArchive({ ...archive, bundleHash: sha(forged) }, forged),
    ).toThrow()
  })

  it('보관 source와 해당 SHA·bytes를 함께 바꿔도 원래 manifest 핀으로 인정하지 않습니다', () => {
    const forged = structuredClone(archive)
    forged.sources[0]!.text += '\n// 위조\n'
    forged.manifest.files[0]!.sha256 = sha(forged.sources[0]!.text)
    forged.manifest.files[0]!.bytes = Buffer.byteLength(forged.sources[0]!.text)
    expect(() =>
      verifyLegacyProjectionArchive(
        forged,
        read('src/infrastructure/tca/archives/legacy-projection-78258.mjs'),
      ),
    ).toThrow()
  })

  it('생성 identity 원문이 다른 핀을 가리키면 실행 묶음이 같아도 거부합니다', () => {
    expect(() =>
      verifyLegacyProjectionArchive(
        { ...archive, identitySource: archive.identitySource.replace(frozenHash, 'f'.repeat(64)) },
        read('src/infrastructure/tca/archives/legacy-projection-78258.mjs'),
      ),
    ).toThrow()
  })

  it('현재 핀이 달라도 과거 78258의 실제 구형 실행을 정확 핀으로 재현합니다', async () => {
    const f = await legacyReplayFixture()
    const result = await replayLegacyPlanForArtifact(frozenHash, f.scope, f.source, 'selected', {
      ...f.dependencies,
      projectionArtifactHash: frozenHash,
    })
    expect(result.projectionArtifactHash).toBe(frozenHash)
    expect(result.sourceResultHash).toBe(f.source.run.resultHash)
    expect(result.nativePeriods).toEqual([
      { periodId: 'Y1', months: '12' },
      { periodId: 'Y2', months: '12' },
    ])
  })

  it('I02의 현재 모델 성능 계약을 되돌리지 않고 정확한 00cfb1 원문만 복원합니다', () => {
    const current = read(modelPath)
    expect(sha(current)).toBe('a668f453a3ae1048f2e73b7219c9de7f7a3e50492033d2815a84b03a418e8f64')
    const restored = recoverLegacyProjectionSource(modelEntry, current, originalArchive)
    expect(sha(restored)).toBe(modelEntry.sha256)
    expect(Buffer.byteLength(restored)).toBe(modelEntry.bytes)
    expect(restored).toBe(originalArchive.sources.find((source) => source.path === modelPath)!.text)
    expect(read(modelPath)).toBe(current)
  })

  it('나머지 111개 원문은 현재 SHA·bytes가 같을 때만 그대로 사용합니다', () => {
    const entries = manifest.files.filter((entry) => entry.path !== modelPath)
    expect(entries).toHaveLength(111)
    for (const entry of entries) {
      const current = read(entry.path)
      expect(recoverLegacyProjectionSource(entry, current, originalArchive)).toBe(current)
    }
  })

  it('다른 파일의 drift는 과거 archive로 조용히 대체하지 않습니다', () => {
    const entry = manifest.files.find((entry) => entry.path !== modelPath)!
    expect(() =>
      recoverLegacyProjectionSource(entry, read(entry.path) + '\n// 변경\n', originalArchive),
    ).toThrow()
  })

  it('복원 후보 text와 후보 metadata SHA를 함께 바꿔도 78258 원문으로 인정하지 않습니다', () => {
    const forged = structuredClone(originalArchive)
    const source = forged.sources.find((source) => source.path === modelPath)!
    source.text += '\n// 위조\n'
    const entry = forged.manifest.files.find((entry) => entry.path === modelPath)!
    entry.sha256 = sha(source.text)
    entry.bytes = Buffer.byteLength(source.text)
    expect(() => recoverLegacyProjectionSource(modelEntry, read(modelPath), forged)).toThrow()
  })

  it('미등록 artifact는 최신 엔진으로 대신 실행하지 않습니다', async () => {
    const f = await legacyReplayFixture()
    await expect(
      replayLegacyPlanForArtifact('0'.repeat(64), f.scope, f.source, 'selected', f.dependencies),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
