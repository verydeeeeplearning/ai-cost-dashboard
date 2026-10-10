import { describe, expect, it, vi } from 'vitest'
import { DecisionServiceQualityBindings } from '@/application/enterprise/use-cases/decision-service-quality-bindings'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

describe('등록 응답 재전송의 현재 정책 확인', () => {
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
  const fields = {
    serviceRevisionId: '00000000-0000-4000-8000-000000008201',
    definitionRevisionId: '00000000-0000-4000-8000-000000008202',
    requirementRevisionId: '00000000-0000-4000-8000-000000008203',
    definitionKey: 'service-completion/v1',
    reason: '고정 공동 품질 정의를 연결합니다.',
  }
  function setup(state: 'active' | 'withdrawn', denied = false) {
    const writeAccess = vi.fn(async () => {
      if (denied) throw new PlatformError('FORBIDDEN')
    })
    const insert = vi.fn(),
      appendState = vi.fn(),
      audit = vi.fn()
    const tx = {
      currentAccess: { requireWriteAccess: writeAccess },
      qualityBindings: {
        findFixed: vi.fn(async () => ({
          id: fields.serviceRevisionId,
          reason: fields.reason,
          definitionHash: 'd',
          requirementHash: 'r',
        })),
        currentState: vi.fn(async () => ({ state })),
        insert,
        appendState,
      },
      measurements: {
        getOutcomeDefinition: vi.fn(async () => ({ payloadHash: 'd' })),
        getRequirement: vi.fn(async () => ({ payloadHash: 'r' })),
      },
      audit: { append: audit },
    } as unknown as EnterpriseTransactionalPorts
    const policies = new DecisionServiceQualityBindings({
      capabilities: enterpriseCapabilities({ services: true }),
      codec: { normalizeRegistration: (value) => value } as ConstructorParameters<
        typeof DecisionServiceQualityBindings
      >[0]['codec'],
    } as ConstructorParameters<typeof DecisionServiceQualityBindings>[0])
    const context: RequestContext = {
      actor: {
        kind: 'user',
        userId: USER_ID,
        verifiedEmail: null,
        memberships: [],
        platformRoles: [],
      },
      requestId: 'quality-policy-replay-test',
      now: new Date('2026-10-11T01:00:00.000Z'),
    }
    return {
      run: () => policies.authorizeRegistrationReplay(context, { scope, fields }, tx),
      writeAccess,
      insert,
      appendState,
      audit,
      tx,
    }
  }
  it('활성 정책은 현재 권한 확인만 하고 저장하지 않습니다', async () => {
    const f = setup('active')
    await expect(f.run()).resolves.toBeUndefined()
    expect(f.writeAccess).toHaveBeenCalledOnce()
    expect(f.insert).not.toHaveBeenCalled()
    expect(f.appendState).not.toHaveBeenCalled()
    expect(f.audit).not.toHaveBeenCalled()
  })
  it('철회된 정책의 과거 활성 응답은 재전송하지 않습니다', async () => {
    const f = setup('withdrawn')
    await expect(f.run()).rejects.toMatchObject({ code: 'STALE_REVISION' })
    expect(f.insert).not.toHaveBeenCalled()
    expect(f.appendState).not.toHaveBeenCalled()
  })
  it('정책 상태보다 현재 권한을 먼저 확인합니다', async () => {
    const f = setup('active', true)
    await expect(f.run()).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(f.tx.qualityBindings!.findFixed).not.toHaveBeenCalled()
  })
})
