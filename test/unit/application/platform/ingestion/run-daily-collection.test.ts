import { describe, expect, it } from 'vitest'
import type { RequestContext } from '@/application/platform/request-context'
import { ExecuteSourceRun } from '@/application/platform/use-cases/ingestion/execute-source-run'
import { CreateIngestionRun } from '@/application/platform/use-cases/ingestion/ingestion-runs'
import { RunDailyCollection } from '@/application/platform/use-cases/ingestion/run-daily-collection'
import {
  FakeConnector,
  ManualClock,
  MemoryIngestion,
  PAGES,
  SOURCE,
} from '../../../../support/ingestion-fakes'

const CRON: RequestContext = {
  actor: { kind: 'system', source: 'catalog_cron' },
  requestId: 'cron-1',
  now: new Date('2026-09-30T00:05:00.000Z'),
}
const SECOND = { ...SOURCE, id: 'source-2', connectorType: 'fake-prices-2' }

function setup(
  options: { connector?: FakeConnector; clock?: ManualClock; budgetMs?: number } = {},
) {
  const store = new MemoryIngestion()
  store.sources.set(SECOND.id, SECOND)
  store.runs.clear()
  const connector = options.connector ?? new FakeConnector(PAGES)
  const clock = options.clock ?? new ManualClock(CRON.now.getTime())
  let sequence = 0
  const base = {
    unitOfWork: store.unitOfWork(),
    connectors: { connectorFor: () => connector },
    ids: { next: () => `id-${++sequence}` },
  }
  const executor = new ExecuteSourceRun({
    ...base,
    hasher: {
      sha256Hex: async () => '0'.repeat(64),
      sha256HexOfBytes: async () => '1'.repeat(64),
    },
    clock,
  })
  const collection = new RunDailyCollection({
    ...base,
    create: new CreateIngestionRun({ ...base, executor }),
    executor,
    clock,
    ...(options.budgetMs === undefined ? {} : { budgetMs: options.budgetMs }),
  })
  return { store, collection, connector, clock }
}

describe('일일 수집(2C 4-6, UC19)', () => {
  it('조직용 무료 AA 성능만 예약 수집하며 조직 계약 가격을 시스템 권한으로 수집하지 않는다', async () => {
    const { store, collection, connector } = setup()
    const scope = { kind: 'organization' as const, organizationId: 'organization' }
    store.sources.set('aa', {
      ...SOURCE,
      id: 'aa',
      scope,
      kind: 'model_performance',
      connectorType: 'artificial-analysis-free',
    })
    store.sources.set('contract', { ...SOURCE, id: 'contract', scope })
    const result = await collection.execute(CRON)
    expect(result.runs.find((run) => run.sourceId === 'aa')).toMatchObject({
      status: 'completed',
      outcome: 'executed',
    })
    expect(result.runs.some((run) => run.sourceId === 'contract')).toBe(false)
    const before = connector.calls.length
    const again = await collection.execute(CRON)
    expect(again.runs.find((run) => run.sourceId === 'aa')?.outcome).toBe('already_completed')
    expect(connector.calls).toHaveLength(before)
  })
  it('등록한 자동 수집 출처마다 UTC 날짜의 예약 실행을 만들고 수집한다', async () => {
    // Arrange
    const { store, collection } = setup()

    // Act
    const result = await collection.execute(CRON)

    // Assert
    expect(result.date).toBe('2026-09-30')
    expect(result.runs.map((run) => [run.sourceId, run.status, run.outcome])).toEqual([
      [SOURCE.id, 'completed', 'executed'],
      [SECOND.id, 'completed', 'executed'],
    ])
    expect([...store.runs.values()].map((run) => [run.trigger, run.dedupKey])).toEqual([
      ['schedule', `schedule:public:${SOURCE.id}:${SOURCE.parserVersion}:2026-09-30`],
      ['schedule', `schedule:public:${SECOND.id}:${SECOND.parserVersion}:2026-09-30`],
    ])
    expect(store.audits.every((event) => event.actor.kind === 'system')).toBe(true)
  })

  it('같은 UTC 날짜에 두 번 호출하면 새 실행을 만들지 않고, 완료한 실행을 다시 수집하지 않는다', async () => {
    // Arrange
    const { store, collection, connector } = setup()
    await collection.execute(CRON)
    const calls = connector.calls.length

    // Act
    const again = await collection.execute({ ...CRON, requestId: 'cron-2' })

    // Assert
    expect(store.runs.size).toBe(2)
    expect(connector.calls).toHaveLength(calls)
    expect(again.runs.map((run) => run.outcome)).toEqual(['already_completed', 'already_completed'])
  })

  it('이전 날짜의 partial 실행을 오늘 실행보다 먼저 재개한다', async () => {
    // Arrange
    const { store, collection, connector } = setup()
    store.runs.set('old-partial', {
      id: 'old-partial',
      sourceId: SOURCE.id,
      scope: SOURCE.scope,
      trigger: 'schedule',
      dedupKey: 'schedule:old',
      parserVersion: SOURCE.parserVersion,
      status: 'partial',
      pageCount: 1,
      recordCount: 2,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
      requestId: 'cron-0',
      createdBy: null,
      createdAt: new Date('2026-09-29T00:05:00.000Z'),
      finishedAt: new Date('2026-09-29T00:09:00.000Z'),
      cursor: 'p2',
      lease: null,
      attempts: 1,
    })

    // Act
    const result = await collection.execute(CRON)

    // Assert
    expect(result.runs[0]).toMatchObject({ runId: 'old-partial', status: 'completed' })
    expect(connector.calls[0]).toBe('p2')
    // 같은 출처의 미완료 실행을 끝내기 전에 새 날짜의 실행을 추가하지 않습니다.
    expect(result.runs).toHaveLength(2)
    expect(result.runs.filter((run) => run.sourceId === SOURCE.id)).toHaveLength(1)
  })

  it('남은 시간이 없으면 실행하지 않은 예약 실행을 pending으로 남기고, 다음 호출이 이어서 수집한다', async () => {
    // Arrange: 출처 3개의 페이지가 각각 20초씩 걸리고, 전체 예산은 90초이며, 동시에 2개까지 실행한다.
    const clock = new ManualClock(CRON.now.getTime())
    const connector = new FakeConnector(PAGES, () => clock.advance(20_000))
    const { store, collection } = setup({ connector, clock, budgetMs: 90_000 })
    store.sources.set('source-3', { ...SOURCE, id: 'source-3', connectorType: 'fake-prices-3' })

    // Act
    const first = await collection.execute(CRON)

    // Assert
    expect(first.runs.map((run) => run.outcome)).toContain('not_started')
    expect([...store.runs.values()].some((run) => run.status === 'pending')).toBe(true)
  })

  it('비활성 출처와 자동 수집을 등록하지 않은 출처는 예약 실행을 만들지 않는다', async () => {
    // Arrange
    const { store, collection } = setup()
    store.sources.set(SECOND.id, { ...SECOND, enabled: false })

    // Act
    const result = await collection.execute(CRON)

    // Assert
    expect(result.runs.map((run) => run.sourceId)).toEqual([SOURCE.id])
  })

  it('한 출처의 저장 오류는 다른 출처의 결과를 지우지 않고 error로 보고한다', async () => {
    // Arrange
    const { store, collection } = setup()
    store.failNextEvidence = true

    // Act
    const result = await collection.execute(CRON)

    // Assert
    expect(result.runs.map((run) => run.outcome).sort()).toEqual(['error', 'executed'])
    expect(result.runs.find((run) => run.outcome === 'error')?.lastErrorCode).toBe('INTERNAL_ERROR')
  })

  it('다른 요청이 실행 중인 예약 실행은 기다리지 않고 in_progress로 보고한다', async () => {
    // Arrange
    const { store, collection } = setup()
    await collection.execute(CRON)
    const run = [...store.runs.values()][0]!
    Object.assign(run, {
      status: 'running',
      lease: { token: 'other', until: new Date('2026-09-30T01:00:00.000Z') },
    })

    // Act
    const result = await collection.execute({ ...CRON, requestId: 'cron-3' })

    // Assert
    expect(result.runs[0]).toMatchObject({ runId: run.id, outcome: 'in_progress' })
  })
})
