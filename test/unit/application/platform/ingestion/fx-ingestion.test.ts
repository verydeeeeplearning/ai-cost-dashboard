import { describe, expect, it } from 'vitest'
import type { SourceFxRow, SourcePage } from '@/application/platform/ports/source-connector'
import { ExecuteSourceRun } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { collectProblemOf } from '@/application/platform/use-cases/ingestion/ingestion-runs'
import {
  CONTEXT,
  FakeConnector,
  ManualClock,
  MemoryIngestion,
  SOURCE,
} from '../../../../support/ingestion-fakes'

const FX_SOURCE = { ...SOURCE, kind: 'fx' as const }
const SYSTEM = { ...CONTEXT, actor: { kind: 'system' as const, source: 'catalog_cron' as const } }

const fx = (date: string, rate: string, values: Partial<SourceFxRow> = {}): SourceFxRow => ({
  location: `[${date}]`,
  provider: 'ECB',
  base: 'USD',
  quote: 'KRW',
  rate,
  date,
  ...values,
})

function fxPage(rows: readonly SourceFxRow[], body = 'ecb'): SourcePage {
  return {
    evidence: {
      sourceUrl: 'https://api.frankfurter.dev/v2/rates',
      contentType: 'application/json',
      bytes: new TextEncoder().encode(body),
      observedAt: CONTEXT.now,
      metadata: { status: 200 },
    },
    rows: [],
    fxRows: rows,
    skipped: [],
    nextCursor: null,
  }
}

const PAGE = fxPage([
  fx('2026-09-28', '1357.93'),
  fx('2026-09-29', '1353.36'),
  fx('2026-09-29', '0.00074', { base: 'KRW', quote: 'USD', location: '[reverse]' }),
])

function setup(page: SourcePage = PAGE) {
  const store = new MemoryIngestion()
  store.sources.set(SOURCE.id, FX_SOURCE)
  let sequence = 0
  const executor = (next: SourcePage = page) =>
    new ExecuteSourceRun({
      unitOfWork: store.unitOfWork(),
      connectors: { connectorFor: () => new FakeConnector({ first: next }) },
      ids: { next: () => `id-${++sequence}` },
      hasher: {
        sha256Hex: async (text: string) =>
          [...text]
            .reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 2 ** 48, 7)
            .toString(16)
            .padStart(64, '0'),
        sha256HexOfBytes: async (bytes: Uint8Array) =>
          bytes.byteLength.toString(16).padStart(64, '0'),
      },
      clock: new ManualClock(),
    })
  const rerun = (id: string) => {
    const first = store.run()
    store.runs.set(id, {
      ...first,
      id,
      dedupKey: `manual:${id}`,
      status: 'pending',
      pageCount: 0,
      recordCount: 0,
      cursor: null,
      lease: null,
      attempts: 0,
    })
  }
  return { store, executor, rerun }
}

describe('환율 출처의 수집과 참고 fx 개정(2C 6-1, UC28)', () => {
  it('환율 행을 fx 후보로 저장하고, 차단 문제가 없는 행만 원문 근거와 연결한 fx 개정으로 추가한다', async () => {
    // Arrange
    const { store, executor } = setup()

    // Act
    const result = await executor().execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'completed', recordCount: 3 })
    expect(store.candidates.map(({ kind, logicalKey }) => `${kind} ${logicalKey}`)).toEqual([
      'fx fx:USD:KRW',
      'fx fx:USD:KRW',
      'fx fx:KRW:USD',
    ])
    expect(store.fxRevisions).toHaveLength(2)
    expect(store.fxRevisions[1]).toMatchObject({
      scope: { kind: 'public' },
      logicalKey: 'fx:USD:KRW',
      payload: { from: 'USD', to: 'KRW', rate: '1353.36', asOf: '2026-09-29', provider: 'ECB' },
      evidenceIds: [store.evidence[0]!.id],
      createdBy: { kind: 'user', userId: 'user-1' },
      createdAt: CONTEXT.now,
    })
    expect(store.fxRevisions[1]!.contentHash).toMatch(/^[0-9a-f]{64}$/)
    expect(store.audits.find(({ action }) => action === 'fx.revisions_created')).toMatchObject({
      organizationId: null,
      target: { type: 'ingestion_run', id: 'run-1' },
      details: { sourceId: SOURCE.id, created: 2 },
    })
  })

  it('같은 기준일·값을 다시 수집하면 새 개정을 만들지 않고, 같은 기준일의 정정 값은 새 개정으로 추가한다', async () => {
    // Arrange
    const { store, executor, rerun } = setup()
    await executor().execute(CONTEXT, 'run-1')
    rerun('run-2')
    rerun('run-3')

    // Act
    await executor(fxPage([fx('2026-09-29', '1353.360')], 'same')).execute(CONTEXT, 'run-2')
    const unchangedAudits = store.audits.filter(({ action }) => action === 'fx.revisions_created')
    await executor(fxPage([fx('2026-09-29', '1353.5')], 'corrected')).execute(SYSTEM, 'run-3')

    // Assert
    expect(unchangedAudits).toHaveLength(1)
    expect(store.fxRevisions.map(({ payload }) => `${payload.asOf} ${payload.rate}`)).toEqual([
      '2026-09-28 1357.93',
      '2026-09-29 1353.36',
      '2026-09-29 1353.5',
    ])
    expect(store.fxRevisions[2]!.createdBy).toEqual({ kind: 'system', source: 'catalog_cron' })
  })

  it('가격 행만 있는 페이지는 fx 개정을 만들지 않는다', async () => {
    // Arrange
    const { store, executor } = setup(fxPage([]))

    // Act
    await executor().execute(CONTEXT, 'run-1')

    // Assert
    expect(store.fxRevisions).toEqual([])
    expect(store.audits.map(({ action }) => action)).toEqual(['ingestion.completed'])
  })

  it('사용 중인 환율 출처도 자동 수집 대상이다', () => {
    // Act
    const problem = collectProblemOf(FX_SOURCE, {
      connectorFor: () => new FakeConnector({}),
    })

    // Assert
    expect(problem).toBeNull()
  })
})
