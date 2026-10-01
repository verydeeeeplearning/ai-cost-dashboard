import { describe, expect, it, vi } from 'vitest'
import type { RequestContext } from '@/application/platform/request-context'
import {
  CreateIngestionRun,
  ResumeSourceRun,
} from '@/application/platform/use-cases/ingestion/ingestion-runs'
import {
  CONTEXT,
  FakeConnector,
  MemoryIngestion,
  PAGES,
  SOURCE,
} from '../../../../support/ingestion-fakes'

const VIEWER: RequestContext = {
  ...CONTEXT,
  actor: {
    kind: 'user',
    userId: 'user-2',
    verifiedEmail: null,
    memberships: [],
    platformRoles: [],
  },
}
const ANONYMOUS: RequestContext = { ...CONTEXT, actor: { kind: 'anonymous' } }
const ORGANIZATION = { kind: 'organization', organizationId: 'org-1' } as const

function setup(connector: FakeConnector | null = new FakeConnector(PAGES)) {
  const store = new MemoryIngestion()
  let sequence = 0
  const executor = { execute: vi.fn(async () => ({ runId: 'run-1' }) as never) }
  const dependencies = {
    unitOfWork: store.unitOfWork(),
    connectors: { connectorFor: () => connector },
    ids: { next: () => `new-run-${++sequence}` },
    executor,
  }
  return {
    store,
    executor,
    create: new CreateIngestionRun(dependencies),
    resume: new ResumeSourceRun(dependencies),
  }
}

describe('수집 실행 생성(2C 4-5, UC15)', () => {
  it('모델 목록 출처도 같은 날짜의 수집 실행을 재사용한다', async () => {
    const { store, create } = setup()
    store.sources.set(SOURCE.id, { ...SOURCE, kind: 'model' })
    const request = { sourceId: SOURCE.id, slot: '2026-10-01', trigger: 'schedule' as const }
    const first = await create.execute(CONTEXT, request)
    expect(await create.execute(CONTEXT, request)).toMatchObject({
      runId: first.runId,
      duplicate: true,
    })
  })
  it('등록한 출처의 pending 실행을 만들고, 같은 멱등 키의 재요청은 같은 실행을 반환한다', async () => {
    // Arrange
    const { store, create } = setup()
    const request = { sourceId: SOURCE.id, slot: 'key-1', trigger: 'manual' as const }

    // Act
    const first = await create.execute(CONTEXT, request)
    const repeated = await create.execute(CONTEXT, request)
    const other = await create.execute(CONTEXT, { ...request, slot: 'key-2' })

    // Assert
    expect(first).toMatchObject({ runId: 'new-run-1', status: 'pending', duplicate: false })
    expect(repeated).toMatchObject({ runId: 'new-run-1', duplicate: true })
    expect(other.runId).toBe('new-run-2')
    expect(store.run('new-run-1')).toMatchObject({
      trigger: 'manual',
      parserVersion: SOURCE.parserVersion,
      dedupKey: `manual:public:${SOURCE.id}:${SOURCE.parserVersion}:key-1`,
      createdBy: 'user-1',
    })
  })

  it('예약 실행은 UTC 예약 날짜로 하루 1개만 만든다', async () => {
    // Arrange
    const { create } = setup()
    const system: RequestContext = {
      ...CONTEXT,
      actor: { kind: 'system', source: 'reference_seed' },
    }
    const request = { sourceId: SOURCE.id, slot: '2026-09-30', trigger: 'schedule' as const }

    // Act
    const first = await create.execute(system, request)
    const second = await create.execute(system, request)

    // Assert
    expect(second).toMatchObject({ runId: first.runId, duplicate: true })
  })

  it.each([
    ['비활성 출처', { enabled: false }, 'SOURCE_NOT_COLLECTABLE'],
    ['청구 파일 출처', { kind: 'billing_csv' as const }, 'SOURCE_NOT_COLLECTABLE'],
    ['파서 버전이 다른 출처', { parserVersion: 'fake/0' }, 'SOURCE_NOT_COLLECTABLE'],
  ])('%s는 실행을 만들지 않는다', async (_, overrides, code) => {
    // Arrange
    const { store, create } = setup()
    store.sources.set(SOURCE.id, { ...SOURCE, ...overrides })

    // Act
    const error = await create
      .execute(CONTEXT, { sourceId: SOURCE.id, slot: 'k', trigger: 'manual' })
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({
      code: 'VALIDATION_FAILED',
      fieldErrors: [expect.objectContaining({ code })],
    })
    expect(store.runs.size).toBe(1)
  })

  it('자동 수집을 등록하지 않은 출처는 실행을 만들지 않는다', async () => {
    // Arrange
    const { create } = setup(null)

    // Act and Assert
    await expect(
      create.execute(CONTEXT, { sourceId: SOURCE.id, slot: 'k', trigger: 'manual' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('가격 편집 권한이 없으면 403, 익명은 401, 없는 출처와 다른 조직 출처는 404다', async () => {
    // Arrange
    const { store, create } = setup()
    const request = { sourceId: SOURCE.id, slot: 'k', trigger: 'manual' as const }
    store.sources.set('org-source', { ...SOURCE, id: 'org-source', scope: ORGANIZATION })

    // Act and Assert
    await expect(create.execute(VIEWER, request)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(create.execute(ANONYMOUS, request)).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    })
    await expect(
      create.execute(CONTEXT, { ...request, sourceId: 'missing' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      create.execute(CONTEXT, { ...request, sourceId: 'org-source' }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('수집 실행 재개(2C 4-5, UC18)', () => {
  it('partial 실행은 재개 감사를 기록한 뒤 실행을 이어 간다', async () => {
    // Arrange
    const { store, executor, resume } = setup()
    Object.assign(store.run(), {
      status: 'partial',
      pageCount: 2,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
    })

    // Act
    await resume.execute(CONTEXT, 'run-1')

    // Assert
    expect(executor.execute).toHaveBeenCalledWith(CONTEXT, 'run-1')
    expect(store.audits).toMatchObject([
      { action: 'ingestion.resumed', details: { sourceId: SOURCE.id, pages: 2 } },
    ])
  })

  it('완료한 실행은 다시 처리하지 않고 저장한 결과를 반환한다', async () => {
    // Arrange
    const { store, executor, resume } = setup()
    Object.assign(store.run(), { status: 'completed', pageCount: 3 })

    // Act
    const result = await resume.execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'completed', pageCount: 3 })
    expect(executor.execute).not.toHaveBeenCalled()
    expect(store.audits).toEqual([])
  })

  it.each([
    [
      '재시도할 수 없는 오류로 실패한 실행',
      { status: 'failed', lastErrorCode: 'SOURCE_STRUCTURE_CHANGED' },
    ],
    ['오류 코드 없이 실패한 실행', { status: 'failed', lastErrorCode: null }],
    ['파서 버전이 바뀐 실행', { status: 'partial', parserVersion: 'fake/0' }],
  ])('%s은 INGESTION_NOT_RESUMABLE이다', async (_, overrides) => {
    // Arrange
    const { store, executor, resume } = setup()
    Object.assign(store.run(), overrides)

    // Act and Assert
    await expect(resume.execute(CONTEXT, 'run-1')).rejects.toMatchObject({
      code: 'INGESTION_NOT_RESUMABLE',
    })
    expect(executor.execute).not.toHaveBeenCalled()
  })

  it('재시도 가능한 오류로 실패한 실행과 비활성 출처를 구분한다', async () => {
    // Arrange
    const retryable = setup()
    Object.assign(retryable.store.run(), { status: 'failed', lastErrorCode: 'SOURCE_RATE_LIMITED' })
    const disabled = setup()
    Object.assign(disabled.store.run(), { status: 'partial' })
    disabled.store.sources.set(SOURCE.id, { ...SOURCE, enabled: false })

    // Act
    await retryable.resume.execute(CONTEXT, 'run-1')
    const error = await disabled.resume.execute(CONTEXT, 'run-1').catch((reason: unknown) => reason)

    // Assert
    expect(retryable.executor.execute).toHaveBeenCalledOnce()
    expect(error).toMatchObject({ code: 'INGESTION_NOT_RESUMABLE' })
  })

  it('권한이 없으면 재개하지 않고, 없는 실행은 404다', async () => {
    // Arrange
    const { executor, resume } = setup()

    // Act and Assert
    await expect(resume.execute(VIEWER, 'run-1')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(resume.execute(CONTEXT, 'missing')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(executor.execute).not.toHaveBeenCalled()
  })
})
