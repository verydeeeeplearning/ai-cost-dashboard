import { describe, expect, it, vi } from 'vitest'
import { ModelSourceHealth } from '@/application/platform/use-cases/catalog/model-source-health'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type {
  ModelSourceHistoryRun,
  ModelSourceObservation,
} from '@/application/platform/ports/model-source-health'
import { syntheticCatalog } from '../../../support/catalog'

const context = {
  actor: {
    kind: 'user' as const,
    userId: 'user',
    verifiedEmail: null,
    memberships: [],
    platformRoles: ['price_publisher' as const],
  },
  requestId: 'health',
  now: new Date('2026-10-04T00:00:00Z'),
}
const source = {
  id: 'source',
  kind: 'model' as const,
  scope: { kind: 'public' as const },
  connectorType: 'models-dev',
  parserVersion: 'models-dev/2',
  enabled: true,
  autoPublish: false,
}
const observation = (
  at: string,
  extra: Partial<ModelSourceObservation> = {},
): ModelSourceObservation => ({
  kind: 'model',
  providerModelId: 'alpha',
  channel: 'native',
  region: 'seoul',
  modelId: 'alpha',
  state: 'pending',
  observedAt: at,
  evaluatedAt: null,
  ...extra,
})
const run = (
  at: string,
  observations: readonly ModelSourceObservation[],
  extra: Partial<ModelSourceHistoryRun> = {},
): ModelSourceHistoryRun => ({
  id: at,
  status: 'completed',
  cursor: null,
  lastErrorCode: null,
  finishedAt: at,
  hasModelListing: true,
  observations,
  ...extra,
})
function fixture(runs: readonly ModelSourceHistoryRun[]) {
  const read = vi.fn(async () => ({
    catalog: syntheticCatalog(),
    registeredAt: { alpha: '2026-01-01T00:00:00Z' },
    runs,
  }))
  const tx = {
    ingestion: { findSource: async () => source, modelMappings: async () => [] },
    platformRoles: { listByUser: async () => [{ role: 'price_publisher' }] },
    modelSourceHealth: { read },
    publications: { releaseModelIdentities: async () => ({ models: [], aliases: [] }) },
    modelPerformance: { currentHeads: async () => [] },
  } as unknown as CatalogTransactionalPorts
  const unitOfWork: UnitOfWork<CatalogTransactionalPorts> = { run: async (work) => work(tx) }
  return { tx, read, service: new ModelSourceHealth(unitOfWork) }
}
describe('출처의 모델 등록·관측·확인 상태', () => {
  it('최근 가격 재확인은 등록일을 바꾸지 않으며 부분 페이지는 완전 성공 시점을 갱신하지 않는다', async () => {
    const f = fixture([
      run(
        '2026-10-03T23:00:00Z',
        [observation('2026-10-03T23:00:00Z', { providerModelId: 'new', modelId: null })],
        { status: 'partial', cursor: 'next' },
      ),
      run('2026-10-03T00:00:00Z', [
        observation('2026-10-03T00:00:00Z'),
        observation('2026-10-03T00:00:00Z', { kind: 'price' }),
      ]),
      run('2026-10-02T00:00:00Z', [observation('2026-10-02T00:00:00Z')]),
    ])
    const result = await f.service.execute(context, source.id)
    expect(result).toMatchObject({
      lastObservedAt: '2026-10-03T23:00:00Z',
      lastCompleteAt: '2026-10-03T00:00:00Z',
      freshness: 'current',
      registrationsSincePreviousComplete: 0,
      registrationPending: 1,
    })
    expect(result.models.find((row) => row.modelId === 'alpha')).toMatchObject({
      registeredAt: '2026-01-01T00:00:00Z',
      priceCheckedAt: '2026-10-03T00:00:00Z',
      performanceEvaluatedAt: null,
    })
    expect(result.paths.find((row) => row.providerModelId === 'new')).toMatchObject({
      status: 'unconfirmed',
      missingCompleteRuns: 0,
    })
  })
  it('완료 시각으로 누락을 검사하고 429·부분 수집 사이에 한 경로만 3회 누락하면 해당 경로만 검토한다', async () => {
    const tokyo = observation('2026-10-03T00:00:00Z', { region: 'tokyo' })
    const f = fixture([
      run('2026-10-01T00:00:00Z', [
        observation('2026-10-01T00:00:00Z'),
        { ...tokyo, observedAt: '2026-10-01T00:00:00Z' },
      ]),
      run('2026-10-03T00:00:00Z', [tokyo]),
      run('2026-10-02T12:00:00Z', [], { status: 'failed', lastErrorCode: 'SOURCE_RATE_LIMITED' }),
      run('2026-10-02T00:00:00Z', [{ ...tokyo, observedAt: '2026-10-02T00:00:00Z' }]),
      run('2026-10-04T00:00:00Z', [{ ...tokyo, observedAt: '2026-10-04T00:00:00Z' }]),
      run('2026-10-03T12:00:00Z', [], { status: 'partial', cursor: 'next' }),
    ])
    const result = await f.service.execute(context, source.id)
    expect(result.paths.find((row) => row.region === 'seoul')).toMatchObject({
      status: 'retirement_review',
      missingCompleteRuns: 3,
    })
    expect(result.paths.find((row) => row.region === 'tokyo')).toMatchObject({
      status: 'observed',
      missingCompleteRuns: 0,
    })
    expect(result.models).toHaveLength(4)
  })
  it('승인한 정확한 대응은 과거 보류 관측의 대기 수와 모델별 최초 관측에 반영한다', async () => {
    const f = fixture([
      run('2026-10-01T00:00:00Z', [observation('2026-10-01T00:00:00Z', { modelId: null })]),
    ])
    f.tx.ingestion.modelMappings = async () => [
      {
        sourceId: source.id,
        providerModelId: 'alpha',
        channel: 'native',
        region: 'seoul',
        modelId: 'alpha',
        modelRevisionId: 'revision',
        aliasId: 'alias',
      },
    ]
    const result = await f.service.execute(context, source.id)
    expect(result.registrationPending).toBe(0)
    expect(result.paths[0]?.modelId).toBe('alpha')
    expect(result.models.find((row) => row.modelId === 'alpha')?.firstObservedAt).toBe(
      '2026-10-01T00:00:00Z',
    )
  })
  it('조회할 때 현재 권한을 다시 확인하고 읽기 전에 권한 회수를 거부한다', async () => {
    const f = fixture([])
    f.tx.platformRoles.listByUser = async () => []
    await expect(f.service.execute(context, source.id)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.read).not.toHaveBeenCalled()
    await expect(
      f.service.execute({ ...context, actor: { kind: 'anonymous' } }, source.id),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })
  it('다른 출처에서 새로 등록한 모델을 해당 출처의 신규 등록 수에 포함하지 않는다', async () => {
    const f = fixture([
      run('2026-10-03T00:00:00Z', [observation('2026-10-03T00:00:00Z')]),
      run('2026-10-02T00:00:00Z', [observation('2026-10-02T00:00:00Z')]),
    ])
    f.read.mockResolvedValue({
      catalog: syntheticCatalog(),
      registeredAt: { alpha: '2026-10-02T12:00:00Z', beta: '2026-10-02T12:00:00Z' } as {
        alpha: string
      },
      runs: [
        run('2026-10-03T00:00:00Z', [observation('2026-10-03T00:00:00Z')]),
        run('2026-10-02T00:00:00Z', [observation('2026-10-02T00:00:00Z')]),
      ],
    })
    expect((await f.service.execute(context, source.id)).registrationsSincePreviousComplete).toBe(1)
  })
  it('전체 모델 목록이 없는 가격 확인은 목록을 최신으로 표시하지 않는다', async () => {
    const f = fixture([
      run('2026-10-03T00:00:00Z', [observation('2026-10-03T00:00:00Z', { kind: 'price' })], {
        hasModelListing: false,
      }),
    ])
    expect(await f.service.execute(context, source.id)).toMatchObject({
      lastCompleteAt: null,
      freshness: 'unconfirmed',
      registrationsSincePreviousComplete: null,
    })
  })
  it('원문을 관측했지만 후보가 없는 완전 목록도 관측 시점을 유지한다', async () => {
    const f = fixture([run('2026-10-03T00:00:00Z', [], { observedAt: '2026-10-02T23:00:00Z' })])
    expect(await f.service.execute(context, source.id)).toMatchObject({
      lastObservedAt: '2026-10-02T23:00:00Z',
      lastCompleteAt: '2026-10-03T00:00:00Z',
      freshness: 'current',
      registrationPending: 0,
    })
  })
})
