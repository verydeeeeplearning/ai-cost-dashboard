import { describe, expect, it } from 'vitest'
import type { CatalogSourceSummary } from '@/application/platform/ports/ingestion'
import type { SourceConnectorResolver } from '@/application/platform/ports/source-connector'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { IngestionQueries } from '@/application/platform/use-cases/catalog/ingestion-queries'
import { CONTEXT, FakeConnector, SOURCE } from '../../../../support/ingestion-fakes'

const FINISHED = new Date('2026-09-30T00:10:00.000Z')
const run = (
  status: NonNullable<CatalogSourceSummary['lastRun']>['status'],
  lastErrorCode: string | null = null,
): CatalogSourceSummary['lastRun'] => ({
  id: `run-${status}-${lastErrorCode ?? 'ok'}`,
  status,
  pageCount: 2,
  recordCount: 20,
  heldCount: 1,
  lastErrorCode,
  finishedAt: status === 'pending' ? null : FINISHED,
})

function queries(
  sources: readonly CatalogSourceSummary[],
  connectors?: SourceConnectorResolver,
): IngestionQueries {
  const unitOfWork = {
    run: async (work: (tx: CatalogTransactionalPorts) => Promise<unknown>) =>
      work({
        ingestion: { listSources: async () => sources },
        platformRoles: {
          listByUser: async () =>
            CONTEXT.actor.kind === 'user'
              ? CONTEXT.actor.platformRoles.map((role) => ({ role }))
              : [],
        },
      } as never),
  } as UnitOfWork<CatalogTransactionalPorts>
  return new IngestionQueries(unitOfWork, connectors)
}

const registered: SourceConnectorResolver = {
  connectorFor: (source) =>
    source.connectorType === SOURCE.connectorType ? new FakeConnector({}) : null,
}

describe('수집 출처 목록의 조치 가능 여부(2C 4-7)', () => {
  it('등록한 커넥터와 해석기 버전이 같은 사용 중 가격·성능·환율 출처만 수집할 수 있다', async () => {
    // Arrange
    const sources: CatalogSourceSummary[] = [
      { ...SOURCE, id: 'ok', lastRun: null },
      { ...SOURCE, id: 'disabled', enabled: false, lastRun: null },
      { ...SOURCE, id: 'upload', connectorType: 'manual_upload', lastRun: null },
      { ...SOURCE, id: 'parser', parserVersion: 'fake/2', lastRun: null },
      { ...SOURCE, id: 'fx', kind: 'fx', lastRun: null },
      { ...SOURCE, id: 'billing', kind: 'billing_csv', lastRun: null },
    ]

    // Act
    const result = await queries(sources, registered).listSources(CONTEXT, { kind: 'public' })

    // Assert
    expect(result.items.map((item) => [item.id, item.collectable])).toEqual([
      ['ok', true],
      ['disabled', false],
      ['upload', false],
      ['parser', false],
      ['fx', true],
      ['billing', false],
    ])
  })

  it('일부 완료, 대기, 재시도할 수 있는 오류의 실패만 재개할 수 있고, 페이지 수와 보류 후보 수를 반환한다', async () => {
    // Arrange
    const sources: CatalogSourceSummary[] = [
      { ...SOURCE, id: 'partial', lastRun: run('partial', 'TIME_BUDGET_EXCEEDED') },
      { ...SOURCE, id: 'pending', lastRun: run('pending') },
      { ...SOURCE, id: 'rate', lastRun: run('failed', 'SOURCE_RATE_LIMITED') },
      { ...SOURCE, id: 'changed', lastRun: run('failed', 'SOURCE_STRUCTURE_CHANGED') },
      { ...SOURCE, id: 'done', lastRun: run('completed') },
      { ...SOURCE, id: 'running', lastRun: run('running') },
      {
        ...SOURCE,
        id: 'off',
        enabled: false,
        lastRun: run('partial', 'TIME_BUDGET_EXCEEDED'),
      },
    ]

    // Act
    const result = await queries(sources, registered).listSources(CONTEXT, { kind: 'public' })

    // Assert
    expect(result.items.map((item) => [item.id, item.lastRun?.resumable])).toEqual([
      ['partial', true],
      ['pending', true],
      ['rate', true],
      ['changed', false],
      ['done', false],
      ['running', false],
      ['off', false],
    ])
    expect(result.items[0]!.lastRun).toMatchObject({
      pageCount: 2,
      recordCount: 20,
      heldCount: 1,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
      finishedAt: FINISHED.toISOString(),
    })
  })

  it('커넥터 목록이 없으면 수집과 재개를 모두 표시하지 않는다', async () => {
    // Arrange
    const sources: CatalogSourceSummary[] = [
      { ...SOURCE, id: 'partial', lastRun: run('partial', 'TIME_BUDGET_EXCEEDED') },
    ]

    // Act
    const result = await queries(sources).listSources(CONTEXT, { kind: 'public' })

    // Assert
    expect(result.items[0]).toMatchObject({ collectable: false, lastRun: { resumable: false } })
  })
})
