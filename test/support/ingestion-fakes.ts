import type { NewAuditEvent } from '@/application/platform/ports/audit-log'
import type { NewFxRevision } from '@/application/platform/ports/fx-revisions'
import type {
  CandidateRecord,
  CatalogSourceRecord,
  EvidenceRecord,
  IngestionRepository,
  IngestionRunRecord,
  NewEvidence,
  RunLease,
  PublishedModelMapping,
} from '@/application/platform/ports/ingestion'
import {
  PRICE_FILE_FIELDS,
  type PriceFileField,
  type SourcePriceRow,
} from '@/application/platform/ports/reference-file-parser'
import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { IngestionTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'

/** 수집 실행(2C 4-5) 시험의 메모리 저장소, 커넥터, 시계다. */

export const SOURCE: CatalogSourceRecord = {
  id: 'source-1',
  kind: 'price',
  scope: { kind: 'public' },
  connectorType: 'fake-prices',
  parserVersion: 'fake/1',
  enabled: true,
  autoPublish: false,
}
export const CONTEXT: RequestContext = {
  actor: {
    kind: 'user',
    userId: 'user-1',
    verifiedEmail: null,
    memberships: [],
    platformRoles: ['price_publisher'],
  },
  requestId: 'request-1',
  now: new Date('2026-09-30T00:00:00.000Z'),
}

export interface StoredRun extends IngestionRunRecord {
  cursor: string | null
  lease: RunLease | null
  attempts: number
}

/** 트랜잭션이 실패하면 변경을 되돌리는 메모리 저장소다. 열린 트랜잭션 수를 기록한다. */
export class MemoryIngestion {
  modelMappings: PublishedModelMapping[] = []
  runs = new Map<string, StoredRun>()
  evidence: EvidenceRecord[] = []
  candidates: CandidateRecord[] = []
  audits: NewAuditEvent[] = []
  fxRevisions: NewFxRevision[] = []
  openTransactions = 0
  sources = new Map<string, CatalogSourceRecord>([[SOURCE.id, SOURCE]])
  failNextEvidence = false

  constructor() {
    this.runs.set('run-1', {
      id: 'run-1',
      sourceId: SOURCE.id,
      scope: SOURCE.scope,
      trigger: 'manual',
      dedupKey: 'manual:run-1',
      parserVersion: 'fake/1',
      status: 'pending',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'request-1',
      createdBy: 'user-1',
      createdAt: CONTEXT.now,
      finishedAt: null,
      cursor: null,
      lease: null,
      attempts: 0,
    })
  }

  run(id = 'run-1'): StoredRun {
    return this.runs.get(id)!
  }

  unitOfWork() {
    return {
      run: async <T>(work: (tx: IngestionTransactionalPorts) => Promise<T>): Promise<T> => {
        const snapshot = {
          runs: new Map([...this.runs].map(([id, run]) => [id, { ...run }])),
          evidence: [...this.evidence],
          candidates: [...this.candidates],
          audits: [...this.audits],
          fxRevisions: [...this.fxRevisions],
        }
        this.openTransactions += 1
        try {
          return await work(this.ports())
        } catch (error) {
          Object.assign(this, snapshot)
          throw error
        } finally {
          this.openTransactions -= 1
        }
      },
    }
  }

  private ports(): IngestionTransactionalPorts {
    const store = this as MemoryIngestion
    const ingestion: Partial<IngestionRepository> = {
      listEvidence: async (runId) => store.evidence.filter((row) => row.runId === runId),
      modelMappings: async (_sourceId, releaseId) =>
        releaseId === null ? [] : [...store.modelMappings],
      scheduledModelMappings: async () => [...store.modelMappings],
      findSource: async (id) => store.sources.get(id) ?? null,
      listSources: async () =>
        [...store.sources.values()].map((source) => ({ ...source, lastRun: null })),
      listUnfinishedRuns: async (_scope, now, limit) =>
        [...store.runs.values()]
          .filter(
            (run) =>
              run.status === 'pending' ||
              run.status === 'partial' ||
              (run.status === 'running' && (run.lease === null || run.lease.until <= now)),
          )
          .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
          .slice(0, limit)
          .map((run) => ({ ...run })),
      findRunByDedupKey: async (key) => {
        const run = [...store.runs.values()].find((item) => item.dedupKey === key)
        return run === undefined ? null : { ...run }
      },
      insertRun: async (run) => {
        store.runs.set(run.id, {
          ...run,
          createdAt: CONTEXT.now,
          finishedAt: null,
          cursor: null,
          lease: null,
          attempts: 0,
        })
      },
      findRun: async (id) => {
        const run = store.runs.get(id)
        return run === undefined ? null : { ...run }
      },
      acquireLease: async (id, lease, now) => {
        const run = store.runs.get(id)
        if (run === undefined || run.status === 'completed') return null
        if (run.lease !== null && run.lease.until > now) return null
        Object.assign(run, {
          status: 'running',
          finishedAt: null,
          lease,
          attempts: run.attempts + 1,
        })
        return { cursor: run.cursor, pageCount: run.pageCount, recordCount: run.recordCount }
      },
      commitCheckpoint: async (id, lease, checkpoint, now) => {
        const run = store.runs.get(id)!
        if (run.lease?.token !== lease.token || run.lease.until <= now) return false
        Object.assign(run, { ...checkpoint, lease })
        return true
      },
      finishRun: async (id, result) => {
        const run = store.runs.get(id)!
        if (result.leaseToken !== undefined && run.lease?.token !== result.leaseToken) return false
        Object.assign(run, { ...result, lease: null })
        return true
      },
      addEvidence: async (evidence: NewEvidence) => {
        if (store.failNextEvidence) {
          store.failNextEvidence = false
          throw new Error('원문 저장 실패')
        }
        const record: EvidenceRecord = {
          id: evidence.id,
          sourceId: evidence.sourceId,
          runId: evidence.runId,
          scope: evidence.scope,
          sourceUrl: evidence.sourceUrl,
          pageIndex: evidence.pageIndex,
          rawHash: evidence.rawHash,
          byteLength: evidence.byteLength,
          contentType: evidence.contentType,
          observedAt: evidence.observedAt,
          parserVersion: evidence.parserVersion,
        }
        store.evidence.push(record)
        return record
      },
      addCandidates: async (candidates) => {
        const stored = candidates.map((candidate) => ({ ...candidate, state: 'pending' as const }))
        store.candidates.push(...stored)
        return stored
      },
    }
    const sameRevision = (left: NewFxRevision, right: NewFxRevision) =>
      JSON.stringify(left.scope) === JSON.stringify(right.scope) &&
      left.logicalKey === right.logicalKey &&
      left.contentHash === right.contentHash
    return {
      ingestion: ingestion as IngestionRepository,
      fxRevisions: {
        addVerified: async (revisions) => {
          const added = revisions.filter(
            (revision) => !store.fxRevisions.some((stored) => sameRevision(stored, revision)),
          )
          store.fxRevisions.push(...added)
          return added.length
        },
      },
      audit: { append: async (event) => void store.audits.push(event) },
      idempotency: { complete: async () => true },
    }
  }
}

export function priceRow(rate: string, location: string): SourcePriceRow {
  const values = Object.fromEntries(PRICE_FILE_FIELDS.map((field) => [field, ''])) as Record<
    PriceFileField,
    string
  >
  return {
    rowNumber: 1,
    location,
    values: {
      ...values,
      provider: 'Fake',
      channel: 'fake',
      modelId: `model-${location}`,
      dimension: 'input_token',
      unitQuantity: '1',
      rate,
      currency: 'USD',
      sourceRef: 'https://prices.example.com',
    },
  }
}

export function page(cursor: string | null, next: string | null, rows = 1): SourcePage {
  return {
    evidence: {
      sourceUrl: `https://prices.example.com/p/${cursor ?? 'first'}`,
      contentType: 'application/json',
      bytes: new TextEncoder().encode(`{"page":"${cursor ?? 'first'}"}`),
      observedAt: CONTEXT.now,
      metadata: { status: 200 },
    },
    rows: Array.from({ length: rows }, (_, index) =>
      priceRow('0.1', `${cursor ?? 'first'}[${index}]`),
    ),
    skipped: [],
    nextCursor: next,
  }
}

/** 커서별 응답 또는 오류를 순서대로 반환하는 커넥터다. 호출마다 시계를 진행할 수 있다. */
export class FakeConnector implements SourceConnector {
  readonly calls: (string | null)[] = []
  constructor(
    private readonly responses: Record<string, SourcePage | Error>,
    private readonly onFetch: () => void = () => undefined,
    readonly parserVersion = 'fake/1',
  ) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    this.calls.push(cursor)
    this.onFetch()
    const response = this.responses[cursor ?? 'first']
    if (response === undefined) throw new Error(`예상하지 않은 커서 ${cursor}`)
    if (response instanceof Error) throw response
    return response
  }
}

export class ManualClock {
  constructor(public time = CONTEXT.now.getTime()) {}
  now = () => new Date(this.time).toISOString()
  advance(ms: number) {
    this.time += ms
  }
}

export const PAGES = {
  first: page(null, 'p2', 2),
  p2: page('p2', 'p3'),
  p3: page('p3', null),
}
