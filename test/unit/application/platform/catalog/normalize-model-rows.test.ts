import { describe, expect, it } from 'vitest'
import { normalizeModelRows } from '@/application/platform/catalog/normalize-model-rows'

const row = (payload: Record<string, unknown> = {}, channel = 'openrouter') => ({
  providerModelId: 'lab/new-model',
  channel,
  region: null,
  location: 'data[0]',
  payload: { name: 'New Model', ...payload },
})

describe('신규 모델 발견 후보의 원문 정체성과 미확인 사양', () => {
  it('같은 원문 ID·채널의 동일 메타데이터는 중복 제외하고 상충하는 내용은 모두 보류한다', () => {
    const equal = normalizeModelRows([row(), { ...row(), location: 'data[1]' }], 'source', [], null)
    expect(equal).toHaveLength(1)
    const conflicting = normalizeModelRows(
      [row(), row({ name: 'Changed Model' })],
      'source',
      [],
      null,
    )
    expect(conflicting).toHaveLength(2)
    expect(
      conflicting.every((candidate) =>
        candidate.issues.some(
          ({ code, severity }) => code === 'SOURCE_DUPLICATE_ROW' && severity === 'blocking',
        ),
      ),
    ).toBe(true)
  })

  it('공급업체별 채널과 preview·날짜·latest·thinking 변형의 원문 ID를 합치지 않는다', () => {
    const rows = [
      row({}, 'models-dev:first'),
      row({}, 'models-dev:second'),
      { ...row(), providerModelId: 'lab/new-model-preview' },
      { ...row(), providerModelId: 'lab/new-model-20261001' },
      { ...row(), providerModelId: 'lab/new-model-latest' },
      { ...row(), providerModelId: 'lab/new-model-thinking' },
    ]
    const candidates = normalizeModelRows(rows, 'source', [], null)
    expect(candidates).toHaveLength(6)
    expect(candidates.map((candidate) => candidate.payload.providerModelId)).toEqual(
      rows.map((source) => source.providerModelId),
    )
  })

  it('승인한 같은 조건의 고정 모델·대응만 연결하고 다른 채널이나 다중 개정이면 미대응·보류를 유지한다', () => {
    const mapping = {
      sourceId: 'source',
      providerModelId: 'lab/new-model',
      channel: 'openrouter',
      region: null,
      modelId: 'internal-model',
      modelRevisionId: 'model-revision',
      aliasId: 'alias',
    }
    const [matched] = normalizeModelRows([row()], 'source', [mapping], 'fixed-release')
    expect(matched!.payload).toMatchObject({
      mappingStatus: 'resolved',
      modelId: 'internal-model',
      modelRevisionId: 'model-revision',
      modelAliasId: 'alias',
      modelMappingReleaseId: 'fixed-release',
    })
    const [different] = normalizeModelRows([row({}, 'other')], 'source', [mapping], 'fixed-release')
    expect(different!.payload).toMatchObject({ mappingStatus: 'unresolved', modelId: null })
    const [ambiguous] = normalizeModelRows(
      [row()],
      'source',
      [mapping, { ...mapping, modelRevisionId: 'different-revision' }],
      'fixed-release',
    )
    expect(ambiguous!.issues).toContainEqual({
      code: 'MODEL_AMBIGUOUS',
      severity: 'blocking',
      field: 'providerModelId',
    })
  })

  it('누락·잘못된 사양과 출시일을 0이나 정상 날짜로 생성하지 않고 원문 근거를 유지한다', () => {
    const [candidate] = normalizeModelRows(
      [
        row({
          contextWindow: 'many',
          maxOutput: '0',
          weights: 'unknown',
          releasedAt: '2026-02-30',
          qualityTier: 'flagship',
          sourceRef: 'https://example.com/models',
        }),
      ],
      'source',
      [],
      null,
    )
    expect(candidate!.payload).toMatchObject({
      contextWindow: null,
      maxOutput: null,
      weights: null,
      qualityTier: null,
      releasedAt: null,
      sourceRef: 'https://example.com/models',
    })
    expect(
      candidate!.issues
        .filter(({ code }) => code === 'MODEL_METADATA_INVALID')
        .map(({ field }) => field)
        .sort(),
    ).toEqual(['contextWindow', 'maxOutput', 'releasedAt', 'weights'])
    const [missing] = normalizeModelRows([row()], 'source', [], null)
    expect(missing!.issues.some(({ code }) => code === 'MODEL_METADATA_INVALID')).toBe(false)
  })

  it('부정확한 원문 ID와 이름 없음은 등록 전에 검토하도록 보류한다', () => {
    const [candidate] = normalizeModelRows(
      [{ ...row({ name: null }), providerModelId: ' lab/model ' }],
      'source',
      [],
      null,
    )
    expect(candidate!.payload.providerModelId).toBe(' lab/model ')
    expect(candidate!.issues).toEqual(
      expect.arrayContaining([
        { code: 'MODEL_IDENTITY_INVALID', severity: 'blocking', field: 'providerModelId' },
        { code: 'MODEL_NAME_MISSING', severity: 'blocking', field: 'name' },
      ]),
    )
  })
})
