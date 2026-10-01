import { describe, expect, it } from 'vitest'
import type { SourceBenchmarkRow, SourcePage } from '@/application/platform/ports/source-connector'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { IngestionQueries } from '@/application/platform/use-cases/catalog/ingestion-queries'
import { ExecuteSourceRun } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { CreateIngestionRun } from '@/application/platform/use-cases/ingestion/ingestion-runs'
import { RunDailyCollection } from '@/application/platform/use-cases/ingestion/run-daily-collection'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  CONTEXT,
  FakeConnector,
  ManualClock,
  MemoryIngestion,
  SOURCE,
} from '../../../../support/ingestion-fakes'

const THROUGHPUT_SOURCE = { ...SOURCE, kind: 'throughput' as const }
const SYSTEM = { ...CONTEXT, actor: { kind: 'system' as const, source: 'catalog_cron' as const } }

function measured(index: number, interactivity: string, tput: string): SourceBenchmarkRow {
  return {
    location: `minimaxm3[${index}]`,
    image: 'vllm:1',
    row: {
      model: 'minimaxm3',
      hardware: 'b200',
      framework: 'vllm',
      precision: 'fp8',
      specDecoding: 'none',
      disaggregated: false,
      benchmarkType: 'fixed',
      isl: 1024,
      osl: 1024,
      date: '2026-09-01',
      concurrency: index + 1,
      tputPerGpu: Decimal.parse(tput),
      meanInteractivity: Decimal.parse(interactivity),
    },
  }
}

const BENCHMARK_PAGE: SourcePage = {
  evidence: {
    sourceUrl: 'https://inferencex.semianalysis.com/api/v1/benchmarks',
    contentType: 'application/json',
    bytes: new TextEncoder().encode('[]'),
    observedAt: CONTEXT.now,
    metadata: { status: 200 },
  },
  rows: [],
  benchmarkRows: [measured(0, '200', '100'), measured(1, '100', '600'), measured(2, '40', '1500')],
  skipped: [{ location: 'minimaxm3[3]', code: 'AGENTIC_SCENARIO' }],
  nextCursor: null,
}

function setup() {
  const store = new MemoryIngestion()
  store.sources.set(SOURCE.id, THROUGHPUT_SOURCE)
  const connector = new FakeConnector({ first: BENCHMARK_PAGE })
  let sequence = 0
  const dependencies = {
    unitOfWork: store.unitOfWork(),
    connectors: { connectorFor: () => connector },
    ids: { next: () => `id-${++sequence}` },
    hasher: {
      sha256Hex: async (text: string) => text.length.toString(16).padStart(64, '0'),
      sha256HexOfBytes: async (bytes: Uint8Array) =>
        bytes.byteLength.toString(16).padStart(64, '0'),
    },
    clock: new ManualClock(),
  }
  const executor = new ExecuteSourceRun(dependencies)
  const create = new CreateIngestionRun({ ...dependencies, executor })
  return { store, executor, create, dependencies }
}

describe('성능 출처의 수집(2C 5-3)', () => {
  it('측정 행을 곡선별 throughput 후보로 저장하고, 페이지 원문 근거와 연결한다', async () => {
    // Arrange
    const { store, executor } = setup()

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'completed', pageCount: 1, recordCount: 1 })
    expect(store.candidates).toHaveLength(1)
    expect(store.candidates[0]).toMatchObject({
      kind: 'throughput',
      logicalKey:
        'benchmark:["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]',
      rowLocation: 'minimaxm3[0] 외 2행',
      evidenceId: store.evidence[0]!.id,
      payload: { payloadVersion: 1, selectionRule: 'pareto-frontier/max-64', sourceRowCount: 3 },
    })
  })

  it('사용 중인 성능 출처의 수동 수집 실행을 만들 수 있다', async () => {
    // Arrange
    const { create } = setup()

    // Act
    const run = await create.execute(CONTEXT, {
      sourceId: SOURCE.id,
      slot: 'manual-key-0001',
      trigger: 'manual',
    })

    // Assert
    expect(run).toMatchObject({ sourceId: SOURCE.id, status: 'pending', duplicate: false })
  })

  it('일일 수집은 공개 성능 출처의 예약 실행도 만든다', async () => {
    // Arrange
    const { store, executor, create, dependencies } = setup()
    store.runs.clear()
    const daily = new RunDailyCollection({ ...dependencies, create, executor })

    // Act
    const result = await daily.execute(SYSTEM)

    // Assert
    expect(result.runs).toEqual([
      expect.objectContaining({ sourceId: SOURCE.id, outcome: 'executed' }),
    ])
    expect(store.candidates.map((candidate) => candidate.kind)).toEqual(['throughput'])
  })

  it('출처 목록은 등록 커넥터가 있는 성능 출처를 수집할 수 있다고 표시한다', async () => {
    // Arrange
    const unitOfWork = {
      run: async (work: (tx: CatalogTransactionalPorts) => Promise<unknown>) =>
        work({
          ingestion: { listSources: async () => [{ ...THROUGHPUT_SOURCE, lastRun: null }] },
          platformRoles: { listByUser: async () => [{ role: 'price_publisher' }] },
        } as never),
    } as UnitOfWork<CatalogTransactionalPorts>
    const queries = new IngestionQueries(unitOfWork, {
      connectorFor: () => new FakeConnector({}),
    })

    // Act
    const result = await queries.listSources(CONTEXT, { kind: 'public' })

    // Assert
    expect(result.items[0]).toMatchObject({ kind: 'throughput', collectable: true })
  })
})
