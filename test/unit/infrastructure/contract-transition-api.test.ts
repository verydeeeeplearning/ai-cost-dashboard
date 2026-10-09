import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import type { ContractTransitionRecognitionReader } from '@/application/enterprise/ports/contract-transition-recognition-reader'
import { PlatformError } from '@/application/platform/platform-errors'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import type { EnterpriseInvestmentApiDependencies } from '@/infrastructure/http/routes/enterprise-investments-api'
import {
  timelineFixture,
  transitionId,
  transitionScope,
} from '../../support/contract-transition-fixture'
const hasher = {
  sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
}
afterEach(() => vi.restoreAllMocks())
async function fixture(connected = true) {
  const f = timelineFixture(),
    fixed = [f.keep[0]!, f.change[1]!]
  for (const item of fixed)
    item.recognition = {
      ...item.recognition!,
      payloadHash: await enterpriseRevisionHash(item.recognition!, hasher),
    }
  const reads = vi
    .spyOn(EnterpriseInvestments.prototype, 'read')
    .mockImplementation(async (_context, input) => {
      const p = fixed.find(
        (item) =>
          item.contract.entityId === input.entityId && item.contract.id === input.revisionId,
      )
      if (!p) throw new PlatformError('NOT_FOUND')
      return { revision: p.contract } as Awaited<ReturnType<EnterpriseInvestments['read']>>
    })
  const write = vi.fn().mockRejectedValue(new Error('미리보기에서 쓰기 금지'))
  const reader: ContractTransitionRecognitionReader = {
    readFixed: async (_context, _scope, contractId, policyId) =>
      fixed.find((item) => item.contract.id === contractId && item.recognition?.id === policyId)
        ?.recognition ?? null,
  }
  const deps = {
    config: { database: {}, auth: {} },
    requestId: () => transitionId(3),
    now: () => 0,
    requestNow: () => new Date('2026-10-09T00:00:00Z'),
    log: vi.fn(),
    currentActor: {
      current: async () => ({ kind: 'user', userId: transitionId(2), platformRole: 'user' }),
    },
    hasher,
    unitOfWork: { write, writeSnapshot: write },
    ids: { uuid: () => transitionId(4) },
    capabilities: {},
  } as unknown as EnterpriseInvestmentApiDependencies
  const route = createEnterpriseInvestmentComparisonRoutes({
    ...deps,
    ...(connected ? { contractTransitionRecognitionReader: reader } : {}),
  }).contractTransitionPreview
  const body = {
    dataMode: f.dataMode,
    currency: f.currency,
    period: f.period,
    asOf: f.asOf,
    keep: f.keep.map((item) => ({
      entityId: item.contract.entityId,
      revisionId: item.contract.id,
    })),
    change: f.change.map((item) => ({
      entityId: item.contract.entityId,
      revisionId: item.contract.id,
    })),
  }
  const request = async (value: unknown = body) =>
    route(
      new Request(
        'http://localhost/api/organizations/' +
          transitionScope.organizationId +
          '/enterprise/contract-transition-previews',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://localhost',
            Authorization: 'Bearer synthetic-unit-test',
          },
          body: JSON.stringify(value),
        },
      ),
      { params: Promise.resolve({ organizationId: transitionScope.organizationId }) },
    )
  return { body, request, reads, write }
}
describe('전환 미리보기 strict HTTP + 실제 계산 usecase', () => {
  it('같은 고정 개정으로 다른 시점을 POST하면 네 지표와 fingerprint가 함께 바뀐다', async () => {
    const f = await fixture(),
      a = await f.request(),
      b = await f.request({ ...f.body, asOf: '2026-02-01T00:00:00Z' })
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
    expect(b.headers.get('cache-control')).toBe('private, no-store')
    const x = await a.json(),
      y = await b.json()
    expect(x.result.cash.switchOutflow.amount).toBe('6100000')
    expect(y.result.cash.switchOutflow.amount).toBe('2100000')
    expect(y.result.periodCost.value.amount).toBe('3050000')
    expect(y.result.changeObligations.hypothetical.amount).toBe('2100000')
    expect(y.result.overlap.hours).toBe('672')
    expect(y.fingerprint).not.toBe(x.fingerprint)
    expect(y.persisted).toBe(false)
    expect(y.authorizationCreated).toBe(false)
    expect(f.write).not.toHaveBeenCalled()
  })
  it('인식 reader가 연결되지 않으면 기존 경로도 unknown을 반환한다', async () => {
    const f = await fixture(false),
      response = await f.request(),
      body = await response.json()
    expect(response.status).toBe(200)
    expect(body.result.periodCost.status).toBe('unknown')
    expect(body.result.periodCost.knownPartial).toBeUndefined()
  })
  it.each([
    { asOf: '2026-02-30T00:00:00Z' },
    { periodCost: '0' },
    { recognitionPolicyRevisionId: transitionId(20) },
  ])('불가능한 ISO 날짜나 caller 금액·정책 주입을 계산 전에 거부한다: %o', async (extra) => {
    const f = await fixture(),
      response = await f.request({ ...f.body, ...extra })
    expect([400, 422]).toContain(response.status)
    expect(f.reads).not.toHaveBeenCalled()
    expect(f.write).not.toHaveBeenCalled()
  })
  it('현재 고정 원문의 권한 거부를 HTTP 403으로 반환하고 금액을 노출하지 않는다', async () => {
    const f = await fixture()
    f.reads.mockRejectedValue(new PlatformError('FORBIDDEN'))
    const response = await f.request(),
      body = await response.json()
    expect(response.status).toBe(403)
    expect(body.code).toBe('FORBIDDEN')
    expect(body.result).toBeUndefined()
    expect(f.write).not.toHaveBeenCalled()
  })
})
