import { describe, it, expect } from 'vitest'
import { RegisterSyntheticDecisionMonitors } from '@/application/enterprise/use-cases/register-synthetic-decision-monitors'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { DecisionMonitorSpecification } from '@/application/enterprise/dtos/decision-monitor-samples'
import type { RequestContext } from '@/application/platform/request-context'
const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { organizationId: id(1), dataMode: 'demo' as const }
const c: RequestContext = {
  actor: { kind: 'user', userId: id(3), verifiedEmail: null, memberships: [], platformRoles: [] },
  requestId: 'monitor',
  now: new Date('2026-11-01Z'),
}
const spec = { ...scope, id: id(2) } as DecisionMonitorSpecification
describe('합성 기업의 고정 운영 설정 등록', () => {
  it('서버 feed의 같은 고정 cohort 설정을 외부 transaction에 저장합니다', async () => {
    const saved: DecisionMonitorSpecification[] = []
    const usecase = new RegisterSyntheticDecisionMonitors({
      capabilities: enterpriseCapabilities({ decisions: true }),
      feed: { get: async () => [spec] },
      unitOfWork: {
        writeSnapshot: async () => {
          throw new Error('nested')
        },
      },
    })
    expect(
      await usecase.register(
        c,
        { scope, feedId: 'company/policy/1' },
        {
          requireCurrentAccess: async () => {},
          register: async (_c, s) => {
            saved.push(s)
            return s
          },
        },
      ),
    ).toEqual([spec])
    expect(saved).toEqual([spec])
  })
  it('고객 mode와 다른 조직 설정은 저장하지 않습니다', async () => {
    let saves = 0
    const tx = {
      requireCurrentAccess: async () => {},
      register: async (_c: RequestContext, s: DecisionMonitorSpecification) => {
        saves++
        return s
      },
    }
    const usecase = new RegisterSyntheticDecisionMonitors({
      capabilities: enterpriseCapabilities({ decisions: true }),
      feed: { get: async () => [{ ...spec, organizationId: id(9) }] },
      unitOfWork: { writeSnapshot: async (work) => work(tx) },
    })
    await expect(
      usecase.register(c, {
        scope: { ...scope, dataMode: 'customer' },
        feedId: 'company/policy/1',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(usecase.register(c, { scope, feedId: 'company/policy/1' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
    expect(saves).toBe(0)
  })
  it('비어 있거나 중복한 운영 설정과 권한 실패는 거부합니다', async () => {
    const tx = {
      requireCurrentAccess: async () => {},
      register: async (_c: RequestContext, s: DecisionMonitorSpecification) => s,
    }
    const usecase = new RegisterSyntheticDecisionMonitors({
      capabilities: enterpriseCapabilities({ decisions: true }),
      feed: { get: async () => [spec, spec] },
      unitOfWork: { writeSnapshot: async (work) => work(tx) },
    })
    await expect(usecase.register(c, { scope, feedId: 'company/policy/1' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    await expect(
      usecase.register(
        c,
        { scope, feedId: 'company/policy/1' },
        {
          ...tx,
          requireCurrentAccess: async () => {
            throw new Error('denied')
          },
        },
      ),
    ).rejects.toThrow('denied')
  })
})
