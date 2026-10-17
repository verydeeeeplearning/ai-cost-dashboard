import { describe, expect, it, vi } from 'vitest'
import { ReadPresentationCases } from '@/application/enterprise/use-cases/read-presentation-cases'
import {
  createFixedPresentationCaseCatalog,
  readPresentationDataset,
  parsePresentationSeedReceipt,
} from '@/infrastructure/enterprise/presentation-case-catalog'
import type {
  PresentationSeedReceipt,
  PresentationTarget,
  PresentationScreen,
  PresentationTargetView,
} from '@/application/enterprise/dtos/presentation-cases'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: uuid(1), dataMode: 'demo' as const }
const sessionId = uuid(2)
const context: RequestContext = {
  actor: { kind: 'anonymous' },
  requestId: 'presentation-read',
  now: new Date('2026-10-16T00:00:00Z'),
}

function setup() {
  const dataset = readPresentationDataset()
  const services = dataset.services.map((row, i) => ({
    key: row.key,
    entityId: uuid(100 + i),
    revisionId: uuid(200 + i),
  }))
  const targetKinds: Partial<Record<PresentationScreen, PresentationTarget['kind']>> = {
    operations: 'service',
    resources: 'resource',
    contracts: 'contract',
    portfolio: 'portfolio',
    actuals: 'measurement',
    commercial: 'commercial_plan',
  }
  const receipt: PresentationSeedReceipt = {
    format: 'enterprise-presentation-seed/1',
    ...scope,
    sessionId,
    datasetVersion: dataset.version,
    createdAt: context.now.toISOString(),
    state: 'ready',
    completedSteps: ['services', 'cases'],
    services,
    bindings: dataset.cases.map((row, i) => ({
      catalogKey: row.key,
      serviceId: services.find((service) => service.key === row.serviceKey)!.entityId,
      period: dataset.planningPeriod,
      target: {
        kind: targetKinds[row.primaryScreen] ?? 'decision',
        entityId:
          row.primaryScreen === 'operations'
            ? services.find((service) => service.key === row.serviceKey)!.entityId
            : uuid(300 + i),
        revisionId:
          row.primaryScreen === 'operations'
            ? services.find((service) => service.key === row.serviceKey)!.revisionId
            : uuid(400 + i),
      },
    })),
  }
  const denied = new Set<string>()
  const access = vi.fn(async () => undefined)
  const read = vi.fn(async (_context, requestedScope, target): Promise<PresentationTargetView> => {
    if (denied.has(target.entityId)) throw new PlatformError('FORBIDDEN')
    return { ...requestedScope, ...target, state: 'draft' }
  })
  const create = (value: PresentationSeedReceipt = receipt) =>
    new ReadPresentationCases({
      dataset,
      catalog: createFixedPresentationCaseCatalog([value]),
      access: { requireRead: access },
      targets: { read },
    })
  return { dataset, receipt, denied, access, read, create }
}

describe('현재 권한으로 업무·검토 사례 조회', () => {
  it('로컬 전체 목록은 한 번 조회하고 공개 페이지 크기 제한과 최종 재검사를 유지합니다', async () => {
    const f = setup()
    const result = await f.create().executeAll(context, { ...scope, sessionId })
    expect(result.items).toHaveLength(60)
    expect(new Set(result.items.map((row) => row.key)).size).toBe(60)
    expect(f.read).toHaveBeenCalledTimes(120)
    expect(f.access).toHaveBeenCalledTimes(2)
    await expect(
      f.create().execute(context, { ...scope, sessionId, limit: 60 }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
  })
  it('비용 변형의 고정 참조를 보존하고 중복 key·다른 주 원장·결과 금액 주입을 거부합니다', () => {
    const f = setup()
    const current = f.receipt.bindings.find((row) => row.catalogKey === 'CS-C02')!
    const reference = {
      key: 'period',
      ledgerId: current.target.entityId,
      ledgerRevisionId: current.target.revisionId,
      ledgerHash: 'a'.repeat(64),
      evaluationRunId: uuid(900),
      fingerprint: 'b'.repeat(64),
    }
    const receipt = {
      ...f.receipt,
      bindings: f.receipt.bindings.map((row) =>
        row.catalogKey === current.catalogKey
          ? {
              ...row,
              target: { ...row.target, kind: 'tca_ledger' as const },
              costVariants: [reference],
            }
          : row,
      ),
    }
    expect(
      parsePresentationSeedReceipt(receipt).bindings.find(
        (row) => row.catalogKey === current.catalogKey,
      )?.costVariants,
    ).toEqual([reference])
    const replace = (costVariants: unknown) => ({
      ...receipt,
      bindings: receipt.bindings.map((row) =>
        row.catalogKey === current.catalogKey ? { ...row, costVariants } : row,
      ),
    })
    expect(() => parsePresentationSeedReceipt(replace([reference, reference]))).toThrow()
    expect(() =>
      parsePresentationSeedReceipt(replace([{ ...reference, ledgerId: uuid(999) }])),
    ).toThrow()
    expect(() => parsePresentationSeedReceipt(replace([{ ...reference, total: '0' }]))).toThrow()
  })
  it('비용 사례는 실제 원장의 고정 개정을 연결하고 다른 업무 원장을 섞지 않습니다', async () => {
    const f = setup()
    const receipt = {
      ...f.receipt,
      bindings: f.receipt.bindings.map((row) =>
        row.catalogKey === 'CS-C02'
          ? { ...row, target: { ...row.target, kind: 'tca_ledger' as const } }
          : row,
      ),
    }
    const binding = receipt.bindings.find((row) => row.catalogKey === 'CS-C02')!
    f.read.mockImplementation(async (_context, requestedScope, target) => ({
      ...requestedScope,
      ...target,
      state: 'saved',
      ...(target.kind === 'tca_ledger' ? { serviceId: binding.serviceId } : {}),
    }))
    const page = await f.create(receipt).execute(context, { ...scope, sessionId, family: 'C' })
    const item = page.items.find((row) => row.key === 'CS-C02')!
    expect(item.href).toContain('/tca-ledgers/' + binding.target.entityId + '/economics')
    expect(item.href).toContain('revision=' + binding.target.revisionId)
    expect(item.href).not.toContain('/decision-cases/')
    f.read.mockImplementation(async (_context, requestedScope, target) => ({
      ...requestedScope,
      ...target,
      state: 'saved',
      ...(target.kind === 'tca_ledger' ? { serviceId: uuid(999) } : {}),
    }))
    await expect(
      f.create(receipt).execute(context, { ...scope, sessionId, family: 'C' }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('기본 20개와 전체 60개 수를 반환하고 모든 페이지가 중복 없이 이어진다', async () => {
    const f = setup()
    const reader = f.create()
    const pages = []
    for (let page = 1; page <= 3; page++)
      pages.push(await reader.execute(context, { ...scope, sessionId, page }))
    expect(pages.map((page) => page.items.length)).toEqual([20, 20, 20])
    expect(pages[0]?.total).toBe(60)
    expect(new Set(pages.flatMap((page) => page.items.map((row) => row.key))).size).toBe(60)
    expect(pages[0]?.items[0]?.href).toContain('presentationCase=CS-A01')
    expect(pages[0]?.items[0]?.href).toContain(`presentationSession=${sessionId}`)
  })

  it('유형·부서·이름·상태 필터를 같은 허용 목록에 적용한다', async () => {
    const f = setup()
    const reader = f.create()
    const family = await reader.execute(context, { ...scope, sessionId, family: 'B' })
    expect(family.total).toBe(6)
    expect(family.items.every((row) => row.family === 'B')).toBe(true)
    const filtered = await reader.execute(context, {
      ...scope,
      sessionId,
      departmentKey: 'support',
      query: '채택률',
      state: 'draft',
    })
    expect(filtered.items.length).toBeGreaterThan(0)
    expect(filtered.items.every((row) => row.departmentKey === 'support')).toBe(true)
    const empty = await reader.execute(context, { ...scope, sessionId, query: '없는 업무 이름' })
    expect(empty.total).toBe(0)
    expect(empty.items).toEqual([])
  })

  it('분기 안의 월간 사례도 계획 기간 필터에서 찾을 수 있다', async () => {
    const f = setup()
    const receipt = {
      ...f.receipt,
      bindings: f.receipt.bindings.map((row) =>
        row.catalogKey.startsWith('CS-B')
          ? {
              ...row,
              period: {
                start: '2026-10-01T00:00:00+09:00',
                end: '2026-11-01T00:00:00+09:00',
                timeZone: 'Asia/Seoul',
              },
            }
          : row,
      ),
    }
    const result = await f.create(receipt).execute(context, {
      ...scope,
      sessionId,
      period: 'planning',
    })
    expect(result.total).toBe(60)
  })

  it('조회 권한이 없는 대상의 이름·입력 설명·개수를 반환하지 않는다', async () => {
    const f = setup()
    const first = f.receipt.bindings[0]!
    f.denied.add(first.target.entityId)
    const result = await f.create().execute(context, { ...scope, sessionId })
    expect(result.total).toBe(59)
    expect(JSON.stringify(result)).not.toContain(first.catalogKey)
  })

  it('최종 반환 전 권리 회수를 다시 확인해 결과를 반환하지 않는다', async () => {
    const f = setup()
    let firstReads = 0
    const target = f.receipt.bindings[0]!.target
    f.read.mockImplementation(async (_c, requestedScope, value) => {
      if (value.entityId === target.entityId && ++firstReads > 1)
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return { ...requestedScope, ...value, state: 'draft' }
    })
    await expect(f.create().execute(context, { ...scope, sessionId })).rejects.toMatchObject({
      code: 'FINGERPRINT_CHANGED',
    })
  })

  it('다른 조직·세션·자료판과 customer 모드를 허용하지 않는다', async () => {
    const f = setup()
    for (const input of [
      { ...scope, organizationId: uuid(9), sessionId },
      { ...scope, sessionId: uuid(9) },
      { ...scope, sessionId, datasetVersion: 'enterprise-presentation/2026-10-v2' },
      { ...scope, sessionId, dataMode: 'customer' as const },
    ])
      await expect(f.create().execute(context, input)).rejects.toBeInstanceOf(Error)
  })

  it('조직 권한을 확인한 다음 자료를 읽고 반환 전에 다시 확인한다', async () => {
    const f = setup()
    f.access.mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.create().execute(context, { ...scope, sessionId })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(f.read).not.toHaveBeenCalled()
    f.access.mockResolvedValue(undefined)
    await f.create().execute(context, { ...scope, sessionId })
    expect(f.access).toHaveBeenCalledTimes(3)
  })

  it('잘못된 페이지·유형·부서·중복 target 또는 불완전 seed를 거부한다', async () => {
    const f = setup()
    for (const input of [
      { ...scope, sessionId, page: 0 },
      { ...scope, sessionId, limit: 51 },
      { ...scope, sessionId, departmentKey: 'missing' },
      { ...scope, sessionId, family: 'Z' },
    ])
      await expect(f.create().execute(context, input as never)).rejects.toBeInstanceOf(Error)
    expect(() =>
      parsePresentationSeedReceipt({
        ...f.receipt,
        bindings: [f.receipt.bindings[0], ...f.receipt.bindings.slice(0, 59)],
      }),
    ).toThrow()
    await expect(
      f.create({ ...f.receipt, state: 'preparing' }).execute(context, {
        ...scope,
        sessionId,
      }),
    ).rejects.toMatchObject({ code: 'RUN_INCOMPLETE' })
  })

  it('다른 대상 개정이 반환되면 무결성 오류로 종료한다', async () => {
    const f = setup()
    f.read.mockImplementation(async (_c, requestedScope, target) => ({
      ...requestedScope,
      ...target,
      revisionId: uuid(999),
      state: 'draft',
    }))
    await expect(f.create().execute(context, { ...scope, sessionId })).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('안건 화면에 계약 ID를 연결한 잘못된 저장 참조를 거부한다', () => {
    const f = setup()
    expect(() =>
      parsePresentationSeedReceipt({
        ...f.receipt,
        bindings: [
          {
            ...f.receipt.bindings[0],
            target: {
              ...f.receipt.bindings[0]!.target,
              kind: 'contract',
            },
          },
          ...f.receipt.bindings.slice(1),
        ],
      }),
    ).toThrow()
  })

  it('내부 mode·원천·예상 정답과 실행 코드를 고객 목록에 노출하지 않는다', async () => {
    const f = setup()
    const value = await f.create().execute(context, { ...scope, sessionId })
    expect(Object.keys(value.items[0]!)).not.toContain('syntheticDependency')
    expect(Object.keys(value.items[0]!)).not.toContain('expected')
    expect(Object.keys(value.items[0]!)).not.toContain('sourceMode')
  })
})
