import { describe, expect, it, vi } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import type { ModelPerformanceSnapshot } from '@/application/reference-data/model-performance-snapshot'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { ApplyApiCandidate } from '@/application/use-cases/apply-api-candidate'
import { toResultDocument } from '@/application/mappers/result-document'
import { parseResultDocument } from '@/infrastructure/persistence/result-document-schema'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../support/application'
import { syntheticPerformanceSnapshot } from '../../../support/model-performance'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { decisionDraft } from '../../../support/decision-input'

const modelRevisionId = '11111111-1111-4111-8111-111111111111'
const snapshotHash = 'a'.repeat(64)
const snapshotId = `mperf-epoch-${snapshotHash}`
const organizationId = '22222222-2222-4222-8222-222222222222'
const actorUserId = '33333333-3333-4333-8333-333333333333'

function snapshot(): ModelPerformanceSnapshot {
  const base = syntheticPerformanceSnapshot()
  return {
    ...base,
    schemaVersion: 2,
    snapshotId,
    contentHash: snapshotHash,
    source: {
      ...base.source,
      sourceId: '44444444-4444-4444-8444-444444444444',
      scope: { kind: 'public' },
      current: true,
    },
    models: base.models.map((row) => ({ ...row, modelRevisionId })),
  }
}
function input(): ScenarioInput {
  const base = syntheticScenario()
  return {
    ...base,
    schemaVersion: 6,
    references: {
      publicReleaseId: base.releaseId,
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-02',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      vendorPriceSelections: [],
      modelPerformanceSelections: [
        { modelId: 'alpha', modelRevisionId, snapshotId, snapshotHash, metricIds: ['eci'] },
      ],
    },
  }
}
async function dependencies(value = snapshot()) {
  const repository = new FakeReferenceDataRepository()
  const release = await repository.getRelease(input().releaseId)
  const getSnapshot = vi.fn(async (id?: string) => {
    void id
    return value
  })
  return {
    referenceData: {
      ...repository,
      getRelease: async () => ({
        ...release,
        modelRevisions: [{ modelId: 'alpha', modelRevisionId }],
      }),
      listReleases: () => repository.listReleases(),
      getDefaultReleaseId: () => repository.getDefaultReleaseId(),
    },
    hasher: new Sha256Hasher(),
    modelPerformance: { getSnapshot },
  }
}

describe('고정 모델 성능 근거', () => {
  it.each([null, 'outside'])(
    '견적 방식이 없으면 성능 참조도 채택하지 않는다: %s',
    async (workloadSetId) => {
      const deps = await dependencies()
      const result = await new ApplyApiCandidate(deps).adoptPerformance(
        decisionDraft({ workloadSetId }),
        input().references!.modelPerformanceSelections![0]!,
        '2026-10-02',
      )
      expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_SCENARIO' } })
      expect(deps.modelPerformance.getSnapshot).not.toHaveBeenCalled()
    },
  )
  it('부분 초안의 동일 모델 근거는 교체하고 기준이나 완전 입력을 만들지 않는다', async () => {
    const deps = await dependencies()
    const draft = decisionDraft({ references: input().references })
    const before = structuredClone(draft)
    const result = await new ApplyApiCandidate(deps).adoptPerformance(
      draft,
      input().references!.modelPerformanceSelections![0]!,
      '2026-10-02',
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value).not.toHaveProperty('schemaVersion')
    expect(result.value.baselineSelection).toBeNull()
    expect(result.value.references?.modelPerformanceSelections).toHaveLength(1)
    expect(draft).toEqual(before)
  })
  it('성능 채택 명령은 모델·가격·선택을 유지하고 검증한 참조만 입력에 기록한다', async () => {
    const deps = await dependencies()
    const original = syntheticScenario()
    const result = await new ApplyApiCandidate(deps).adoptPerformance(
      original,
      input().references!.modelPerformanceSelections![0]!,
      '2026-10-02',
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.selection).toEqual(original.selection)
      expect(result.value.baselineSelection).toEqual(original.baselineSelection)
      expect(result.value.apiOptions).toBeUndefined()
      expect(result.value.references?.modelPerformanceSelections).toEqual(
        input().references!.modelPerformanceSelections,
      )
      expect(result.value.schemaVersion).toBe(6)
    }
  })
  it('현재 포인터가 달라져도 같은 지정 근거의 문서와 공개 주소 복원은 같다', async () => {
    const deps = await dependencies()
    const first = toResultDocument(reportOf(await prepareScenario(input(), deps)), input())
    const value = snapshot()
    const other = await dependencies({ ...value, source: { ...value.source, current: false } })
    const second = toResultDocument(reportOf(await prepareScenario(input(), other)), input())
    expect(second).toEqual(first)
    const codec = new UrlShareStateCodec(other.modelPerformance)
    const state = { version: 1 as const, scenario: input() }
    const encoded = await codec.encodePublic(state)
    expect(await codec.decodePublic(encoded)).toEqual(state)
    expect(other.modelPerformance.getSnapshot.mock.calls.every(([id]) => id === snapshotId)).toBe(
      true,
    )
  })
  it.each(['negative', 'interval', 'duplicate', 'current'])(
    '저장 근거의 잘못된 점수와 중복은 읽기 경계에서 거부한다: %s',
    async (kind) => {
      const deps = await dependencies()
      const original = toResultDocument(reportOf(await prepareScenario(input(), deps)), input())
      if (original.version !== 2) throw new Error('결과 형식이 다르다.')
      const row = original.decisionEvidence.modelPerformance[0]!
      const score = row.scores[0]!
      const scores =
        kind === 'negative'
          ? [{ ...score, value: '-1' }]
          : kind === 'interval'
            ? [{ ...score, low: '141' }]
            : [score, score]
      const changed = {
        ...original,
        decisionEvidence: {
          ...original.decisionEvidence,
          modelPerformance: [
            {
              ...row,
              scores: kind === 'current' ? row.scores : scores,
              source: kind === 'current' ? { ...row.source, current: true } : row.source,
            },
          ],
        },
      }
      expect(() => parseResultDocument(changed)).toThrow()
    },
  )
  it('성능 근거만 채택하면 금액은 같고 지정 스냅숏과 지표를 결과 2에 보존한다', async () => {
    const deps = await dependencies()
    const before = reportOf(await prepareScenario(syntheticScenario(), deps))
    const prepared = await prepareScenario(input(), deps)
    const document = toResultDocument(reportOf(prepared), input())
    expect(document.selected).toEqual(toResultDocument(before, syntheticScenario()).selected)
    expect(document.version).toBe(2)
    if (document.version !== 2) throw new Error('결과 형식이 다르다.')
    expect(document.decisionEvidence.modelPerformance).toMatchObject([
      {
        modelId: 'alpha',
        modelRevisionId,
        snapshotId,
        snapshotHash,
        scope: { kind: 'public' },
        scores: [{ metric: 'eci', value: '140', low: '138', high: '142' }],
      },
    ])
    expect(deps.modelPerformance.getSnapshot).toHaveBeenCalledWith(snapshotId, undefined)
    expect(parseResultDocument(document)).toBe(document)
  })
  it.each(['hash', 'model', 'revision', 'metric', 'withdrawal', 'legacy'])(
    '다른 내용과 미보존 근거는 조용히 대체하지 않고 거부한다: %s',
    async (kind) => {
      const base = snapshot()
      const value =
        kind === 'hash'
          ? { ...base, contentHash: 'b'.repeat(64) }
          : kind === 'model'
            ? { ...base, models: [] }
            : kind === 'revision'
              ? {
                  ...base,
                  models: base.models.map((row) => ({ ...row, modelRevisionId: actorUserId })),
                }
              : kind === 'metric'
                ? { ...base, models: base.models.map((row) => ({ ...row, scores: [] })) }
                : kind === 'withdrawal'
                  ? {
                      ...base,
                      source: {
                        ...base.source,
                        withdrawal: { reason: '잘못된 대응', withdrawnAt: '2026-10-02T00:00:00Z' },
                      },
                    }
                  : syntheticPerformanceSnapshot()
      await expect(prepareScenario(input(), await dependencies(value))).rejects.toMatchObject({
        code: 'INVALID_SCENARIO',
        issues: [
          expect.objectContaining({
            path: 'references.modelPerformanceSelections.0',
            code: 'MODEL_PERFORMANCE_REFERENCE_INVALID',
          }),
        ],
      })
    },
  )
  it('조직 근거는 같은 조직 문맥에서만 계산하고 공개 주소 생성과 복원에서는 거부한다', async () => {
    const base = snapshot()
    const deps = await dependencies({
      ...base,
      source: { ...base.source, scope: { kind: 'organization', organizationId } },
    })
    await expect(prepareScenario(input(), deps)).rejects.toMatchObject({ code: 'INVALID_SCENARIO' })
    await expect(
      prepareScenario(input(), { ...deps, performanceContext: { organizationId, actorUserId } }),
    ).resolves.toBeDefined()
    await expect(
      prepareScenario(input(), {
        ...deps,
        performanceContext: { organizationId: actorUserId, actorUserId },
      }),
    ).rejects.toMatchObject({ code: 'INVALID_SCENARIO' })
    const codec = new UrlShareStateCodec(deps.modelPerformance)
    expect(() => codec.encode({ version: 1, scenario: input() })).toThrow()
    const text = Buffer.from(JSON.stringify({ version: 1, scenario: input() })).toString(
      'base64url',
    )
    expect(() => codec.decode(text)).toThrow()
    await expect(codec.encodePublic({ version: 1, scenario: input() })).rejects.toMatchObject({
      code: 'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED',
    })
    await expect(codec.decodePublic(text)).rejects.toMatchObject({
      code: 'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED',
    })
  })
  it('같은 의존 객체라도 조직을 바꾸면 계산과 저장에 새 문맥을 사용한다', async () => {
    const base = snapshot()
    const deps = await dependencies({
      ...base,
      source: { ...base.source, scope: { kind: 'organization', organizationId } },
    })
    let current = { organizationId, actorUserId }
    const scoped = { ...deps, performanceContext: () => current }
    await expect(prepareScenario(input(), { ...scoped })).resolves.toBeDefined()
    current = { organizationId: actorUserId, actorUserId }
    await expect(prepareScenario(input(), { ...scoped })).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
    })
  })
})
