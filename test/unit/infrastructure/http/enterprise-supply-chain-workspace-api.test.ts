import { describe, expect, it, vi } from 'vitest'
import { createEnterpriseDecisionViewRoutes } from '@/infrastructure/http/routes/enterprise-decision-views-api'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseDecisionApiDependencies } from '@/infrastructure/http/routes/enterprise-decisions-api'

const readers = vi.hoisted(() => ({ old: vi.fn(), supply: vi.fn() }))
vi.mock('@/application/enterprise/use-cases/read-decision-workspace', () => ({
  ReadDecisionWorkspace: class {
    execute = readers.old
  },
}))
vi.mock('@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api', () => ({
  createDecisionAnalysisServices: () => ({ readSupplyChain: { execute: readers.supply } }),
}))
const id = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, '0')}`
function fixture() {
  readers.old.mockReset().mockResolvedValue({ format: 'legacy', version: 1 })
  readers.supply.mockReset().mockResolvedValue({
    document: { format: 'ai-cost-dashboard/token-supply-chain-evaluation', version: 1 },
  })
  const deps = {
    currentActor: {
      current: async () => ({
        kind: 'user',
        userId: id(1),
        memberships: [],
        platformRoles: [],
        verifiedEmail: null,
      }),
    },
    config: {
      database: {
        url: 'postgresql://fixture.invalid/unit',
        host: 'fixture.invalid',
        unpooledUrl: null,
        poolMax: 1,
      },
      auth: { publishableKey: 'fixture', secretKey: 'fixture', webhookSigningSecret: null },
      required: [],
      platformAdminEmails: [],
    },
    requestId: () => id(2),
    now: () => 0,
    log: vi.fn(),
  } as unknown as EnterpriseDecisionApiDependencies
  const route = createEnterpriseDecisionViewRoutes(deps).decisionWorkspaceRead
  const read = (query: string) =>
    route(
      new Request(`http://fixture.local/workspace?${query}`, {
        headers: { authorization: 'Bearer fixture' },
      }),
      { params: Promise.resolve({ organizationId: id(3), caseId: id(4) }) },
    )
  return { read, query: `dataMode=demo&evaluationRunId=${id(5)}` }
}
describe('고정 공급망 조회의 명시 형식 경계', () => {
  it('구형 URL의 reader와 반환 형식을 그대로 유지합니다', async () => {
    const f = fixture(),
      response = await f.read(f.query)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ format: 'legacy', version: 1 })
    expect(readers.old).toHaveBeenCalledTimes(1)
    expect(readers.supply).not.toHaveBeenCalled()
  })
  it('명시 버전일 때만 새 reader로 현재 권리와 고정 문서를 읽습니다', async () => {
    const f = fixture(),
      response = await f.read(`${f.query}&contractVersion=token-supply-chain%2F1`)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')
    expect(readers.supply).toHaveBeenCalledWith(
      expect.objectContaining({ actor: expect.objectContaining({ userId: id(1) }) }),
      { scope: { organizationId: id(3), dataMode: 'demo' }, caseId: id(4), evaluationRunId: id(5) },
    )
    expect(readers.old).not.toHaveBeenCalled()
  })
  it('권리 철회·미지원 버전·중복 query를 구형 reader로 대체하지 않습니다', async () => {
    const f = fixture()
    readers.supply.mockRejectedValue(new PlatformError('FORBIDDEN'))
    expect((await f.read(`${f.query}&contractVersion=token-supply-chain%2F1`)).status).toBe(403)
    expect((await f.read(`${f.query}&contractVersion=token-supply-chain%2F2`)).status).toBe(400)
    expect(
      (
        await f.read(
          `${f.query}&contractVersion=token-supply-chain%2F1&contractVersion=token-supply-chain%2F1`,
        )
      ).status,
    ).toBe(400)
    expect(readers.old).not.toHaveBeenCalled()
  })
})
