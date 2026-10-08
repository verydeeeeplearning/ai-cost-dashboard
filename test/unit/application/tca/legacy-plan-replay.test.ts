import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { replayFixedLegacyPlan } from '@/application/tca/legacy-plan-replay'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { resultHashOf } from '@/application/platform/calculation/result-hash'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import { legacyReplayFixture } from '../../../support/legacy-plan-replay'

describe('고정 구형 실행의 native 투영 재현 경계', () => {
  it('선택·기준안의 native 두 기간을 재현하며 원본 bytes와 opaque artifact를 보존한다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    const before = canonicalJson(source)
    for (const selection of ['selected', 'baseline'] as const) {
      const result = await replayFixedLegacyPlan(scope, source, selection, dependencies)
      expect(result.sourceEngineArtifactTag).toBe('development')
      expect(result.nativePeriods).toEqual([
        { periodId: 'Y1', months: '12' },
        { periodId: 'Y2', months: '12' },
      ])
      expect(result.nativeMix.periods).toHaveLength(2)
      expect(result.sourceDocumentHash).toBe(
        await dependencies.hasher.sha256Hex(canonicalJson(source.run.resultDocument)),
      )
      expect(result.sourceResultHash).toBe(source.run.resultHash)
      expect(result.revisionInputHash).toBe(source.revision.inputHash)
      expect(result.nativeInputHash).toBe(source.run.inputHash)
    }
    expect(canonicalJson(source)).toBe(before)
  })
  it.each(['queued', 'running', 'failed'] as const)('%s 원본은 투영할 수 없다', async (status) => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, run: { ...source.run, status } },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('다른 조직 실행을 같은 ID 요청으로 얻을 수 없다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, run: { ...source.run, organizationId: randomUUID() } },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
  it('기존 raw canonical과 normalized 개정 해시를 모두 원문 대사한 경우에만 읽는다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    const rawHash = await dependencies.hasher.sha256Hex(canonicalJson(source.revision.input))
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, revision: { ...source.revision, inputHash: rawHash } },
        'selected',
        dependencies,
      ),
    ).resolves.toMatchObject({ revisionInputHash: rawHash })
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, revision: { ...source.revision, inputHash: 'f'.repeat(64) } },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('미등록 엔진을 현재 엔진으로 대신 재계산하지 않는다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, run: { ...source.run, engineVersion: '3.0.0' } },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
  it.each([
    { hiddenInput: 'unregistered' },
    { engineArtifactHash: 'other-commit' },
    { exchangeRateRevisionId: 'user-input' },
    { resolvedReferenceRevisionIds: ['release:wrong@' + 'a'.repeat(64)] },
  ])('manifest %j 변조는 입력·저장 열·참조와 일치하지 않는다', async (patch) => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    await expect(
      replayFixedLegacyPlan(
        scope,
        {
          ...source,
          run: { ...source.run, manifest: { ...(source.run.manifest as object), ...patch } },
        },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('결과 hash가 제외하는 scenario라도 원본 개정과 다른 입력을 허용하지 않는다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    const original = source.run.resultDocument!
    const altered = { ...original, scenario: { ...original.scenario, releaseId: 'wrong-release' } }
    await expect(
      replayFixedLegacyPlan(
        scope,
        { ...source, run: { ...source.run, resultDocument: altered } },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('결과 hash를 함께 재계산한 자기 일치 위조도 실제 native 엔진과 대사한다', async () => {
    const { scope, source, dependencies } = await legacyReplayFixture()
    const original = source.run.resultDocument!
    const forged: ResultDocumentDto = {
      ...original,
      knownIssues: [
        ...original.knownIssues,
        { id: 'forged', title: '위조', detail: '해시만 재계산', refs: [] },
      ],
    }
    await expect(
      replayFixedLegacyPlan(
        scope,
        {
          ...source,
          run: {
            ...source.run,
            resultDocument: forged,
            resultHash: await resultHashOf(forged, dependencies.hasher),
          },
        },
        'selected',
        dependencies,
      ),
    ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
  })
})
