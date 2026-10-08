import { describe, expect, it } from 'vitest'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '@/application/enterprise/evidence-demo-fixtures'
import { customerReviewFixture } from '../../../support/customer-review-clone'

describe('J08 빈 고객 검토의 application 저장 계약', () => {
  it.each(ENTERPRISE_EVIDENCE_FIXTURE_IDS)(
    '%s는 새 고객 ID·개정과 감사 관계만 저장한다',
    async (fixtureId) => {
      const f = customerReviewFixture()
      const original = enterpriseEvidenceDemoFixture(fixtureId),
        before = JSON.stringify(original)
      const useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
      const review = await useCase.execute(f.context, { ...f.input, fixtureId })
      expect(review).toMatchObject({
        organizationId: f.scope.organizationId,
        dataMode: 'customer',
        status: 'connection_deferred',
        internalValues: {},
        observations: [],
        resultState: 'not_evaluated',
        derivedFrom: { fixtureRevisionId: original.fixtureRevisionId, relationship: 'audit_only' },
        syntheticDependency: false,
      })
      expect(review.id).not.toBe(review.revisionId)
      expect(
        review.requirements.every((need) => need.status === 'missing' && need.fixed === null),
      ).toBe(true)
      for (const value of Object.values(original.inputs))
        expect(JSON.stringify(review)).not.toContain('"' + value + '"')
      expect(JSON.stringify(original)).toBe(before)
      expect(f.state.creations).toHaveLength(1)
      expect(f.state.audit).toHaveLength(1)
      expect(f.state.audit[0]).toMatchObject({
        action: 'enterprise.customer_review_created',
        organizationId: f.scope.organizationId,
        beforeRevisionId: null,
        afterRevisionId: review.revisionId,
        details: { fixtureRevisionId: original.fixtureRevisionId, relationship: 'audit_only' },
      })
    },
  )
  it('같은 명령 재전송과 반복 클릭은 같은 ID를 반환하고 감사·저장은 한 번이다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    const [first, second] = await Promise.all([
      useCase.execute(f.context, f.input),
      useCase.execute(f.context, f.input),
    ])
    expect(second).toEqual(first)
    expect(await useCase.execute(f.context, f.input)).toEqual(first)
    expect(f.state.creations).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
    expect(f.state.ids).toBe(2)
  })
  it('감사 저장 실패는 고객 입력서와 명령 저장도 함께 되돌린다', async () => {
    const f = customerReviewFixture()
    f.state.auditFails = true
    const useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await expect(useCase.execute(f.context, f.input)).rejects.toThrow('합성 감사 저장 실패')
    expect(f.state.creations).toEqual([])
    expect(f.state.audit).toEqual([])
  })
  it('재방문 read는 같은 고정 고객 입력서를 반환하며 저장·감사를 추가하지 않는다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    const created = await useCase.execute(f.context, f.input)
    const before = { runs: f.state.runs, audit: f.state.audit.length, ids: f.state.ids }
    expect(await useCase.read(f.context, f.scope, created.id)).toEqual(created)
    expect(await useCase.read(f.context, f.scope, created.id)).toEqual(created)
    expect({ runs: f.state.runs, audit: f.state.audit.length, ids: f.state.ids }).toEqual(before)
    ;(created.requirements[0]!.requiredFields as string[]).push('client-mutation')
    expect(
      (await useCase.read(f.context, f.scope, created.id)).requirements[0]!.requiredFields,
    ).not.toContain('client-mutation')
  })
  it('같은 명령 키의 다른 fixture는 충돌하고 원래 저장 사건이 남는다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    const created = await useCase.execute(f.context, f.input)
    await expect(
      useCase.execute(f.context, { ...f.input, fixtureId: 'OPS-MONTH' }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' })
    expect(f.state.creations).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
    expect(f.state.creations[0]!.review).toEqual(created)
  })
  it.each(['create', 'replay', 'read'] as const)(
    '%s는 현재 권한 회수 후 저장·응답을 거부한다',
    async (kind) => {
      const f = customerReviewFixture(),
        useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
      const created = kind === 'create' ? null : await useCase.execute(f.context, f.input)
      f.state.writeAllowed = false
      f.state.readAllowed = false
      const command =
        kind === 'read'
          ? useCase.read(f.context, f.scope, created!.id)
          : useCase.execute(f.context, f.input)
      await expect(command).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(f.state.creations).toHaveLength(created ? 1 : 0)
      expect(f.state.audit).toHaveLength(created ? 1 : 0)
    },
  )
  it.each(['create', 'replay', 'read'] as const)(
    '%s는 공개 고정 참조의 현재 접근 회수를 거부한다',
    async (kind) => {
      const f = customerReviewFixture(),
        useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
      const created = kind === 'create' ? null : await useCase.execute(f.context, f.input)
      f.state.referenceAllowed = false
      const command =
        kind === 'read'
          ? useCase.read(f.context, f.scope, created!.id)
          : useCase.execute(f.context, f.input)
      await expect(command).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(f.state.creations).toHaveLength(created ? 1 : 0)
      expect(f.state.audit).toHaveLength(created ? 1 : 0)
    },
  )
  it.each(['membership', 'reference'] as const)(
    '저장 직후 %s 접근 회수는 반환을 막고 저장 사건은 한 번 보존한다',
    async (kind) => {
      const f = customerReviewFixture(),
        useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
      f.state.revokeAfterCommit = kind === 'membership'
      f.state.revokeReferenceAfterCommit = kind === 'reference'
      await expect(useCase.execute(f.context, f.input)).rejects.toMatchObject({
        code: kind === 'membership' ? 'FORBIDDEN' : 'EVIDENCE_ACCESS_REVOKED',
      })
      expect(f.state.creations).toHaveLength(1)
      expect(f.state.audit).toHaveLength(1)
      f.state.revokeAfterCommit = false
      f.state.revokeReferenceAfterCommit = false
      f.state.writeAllowed = f.state.readAllowed = f.state.referenceAllowed = true
      expect((await useCase.execute(f.context, f.input)).id).toBe(f.state.creations[0]!.review.id)
      expect(f.state.creations).toHaveLength(1)
      expect(f.state.audit).toHaveLength(1)
    },
  )
  it.each([
    ['internalValues', { investmentLimit: '120000000' }],
    ['observations', [{ kind: 'paid', amount: '60000000' }]],
    ['permissions', ['enterprise.write']],
    ['derivedFrom', { fixtureRevisionId: 'fake', relationship: 'read_access' }],
    ['resultState', 'actual_customer_effect'],
  ] as const)('%s 입력은 고객 복제 필드로 받지 않는다', async (key, value) => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await expect(
      useCase.execute(f.context, { ...f.input, [key]: value } as typeof f.input),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(f.state.runs).toBe(0)
    expect(f.state.ids).toBe(0)
    expect(f.state.creations).toEqual([])
  })
  it('demo mode·다른 조직·미인증 actor는 고객 생성에 사용할 수 없다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await expect(
      useCase.execute(f.context, { ...f.input, scope: { ...f.scope, dataMode: 'demo' } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    await expect(
      useCase.execute(f.context, {
        ...f.input,
        scope: {
          ...f.scope,
          organizationId: '00000000-0000-4000-8000-000000000202',
        },
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      useCase.execute({ ...f.context, actor: { kind: 'anonymous' } }, f.input),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
    expect(f.state.creations).toEqual([])
  })
  it('존재하지 않는 고정 공개 참조는 고객 검토에 저장되지 않는다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await expect(
      useCase.execute(f.context, {
        ...f.input,
        publicReferences: [
          { kind: 'gpu_price', revisionId: 'fixed-missing-v1', entryId: 'missing' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(f.state.ids).toBe(0)
    expect(f.state.audit).toEqual([])
  })
  it('공개 pointer의 권한·가격 값·조직 내부 참조 확장은 저장하지 않는다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await expect(
      useCase.execute(f.context, {
        ...f.input,
        publicReferences: [
          { ...f.publicReferences[0]!, permissions: ['read'], values: { amount: '1' } },
        ] as unknown as typeof f.publicReferences,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(f.state.runs).toBe(0)
  })
  it.each(['observations', 'permissions', 'payloadHash', 'dataMode'] as const)(
    '저장된 %s 변조를 재조회·재전송에서 허용하지 않는다',
    async (key) => {
      const f = customerReviewFixture(),
        useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
      const created = await useCase.execute(f.context, f.input)
      const value = f.state.creations[0]!.review as unknown as Record<string, unknown>
      value[key] =
        key === 'observations'
          ? [{ value: '20000' }]
          : key === 'permissions'
            ? ['enterprise.write']
            : key === 'payloadHash'
              ? '0'.repeat(64)
              : 'demo'
      const code = key === 'dataMode' ? 'NOT_FOUND' : 'INTEGRITY_VIOLATION'
      await expect(useCase.read(f.context, f.scope, created.id)).rejects.toMatchObject({ code })
      await expect(useCase.execute(f.context, f.input)).rejects.toMatchObject({ code })
      expect(f.state.audit).toHaveLength(1)
    },
  )
  it('derivedFrom의 demo ID를 고객 검토 원문 read 대상으로 해석하지 않는다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    const created = await useCase.execute(f.context, f.input)
    const before = f.state.reads
    await expect(
      useCase.read(f.context, f.scope, created.derivedFrom.fixtureRevisionId),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(f.state.reads).toBe(before)
  })
  it('저장 port가 다른 생성자를 반환한 재전송은 무결성 오류다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    await useCase.execute(f.context, f.input)
    const row = f.state.creations[0]!
    const review = { ...row.review, createdBy: '00000000-0000-4000-8000-000000000102' }
    const { payloadHash: ignored, ...body } = review
    void ignored
    const hash = await f.dependencies.hasher.sha256Hex(
      (await import('@/application/mappers/canonical-json')).canonicalJson(body),
    )
    f.state.creations[0] = { ...row, review: { ...review, payloadHash: hash } }
    await expect(useCase.execute(f.context, f.input)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    expect(f.state.audit).toHaveLength(1)
  })
  it('준비 객체 생성은 자동 customer seed나 서버 저장이 아니다', () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    useCase.prepare('OPS-MONTH')
    expect(f.state.runs).toBe(0)
    expect(f.state.creations).toEqual([])
    expect(f.state.audit).toEqual([])
  })
  it('재조회 첫 snapshot 이후 권한 회수도 반환 직전 새 snapshot에서 거부한다', async () => {
    const f = customerReviewFixture(),
      useCase = new CreateEnterpriseCustomerReview(f.ids, f.dependencies)
    const created = await useCase.execute(f.context, f.input)
    f.state.revokeAfterRead = true
    await expect(useCase.read(f.context, f.scope, created.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    expect(f.state.creations).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
  })
  it('ID 공급자가 이미 저장한 고객 ID를 재사용하면 새 명령도 저장하지 않는다', async () => {
    const f = customerReviewFixture()
    const id = '00000000-0000-4000-8000-000000008101'
    const revisionId = '00000000-0000-4000-8000-000000008102'
    let calls = 0
    const useCase = new CreateEnterpriseCustomerReview(
      {
        next: () => (++calls % 2 === 1 ? id : revisionId),
      },
      f.dependencies,
    )
    await useCase.execute(f.context, f.input)
    await expect(
      useCase.execute(f.context, {
        ...f.input,
        logicalCommandId: '00000000-0000-4000-8000-000000008103',
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(f.state.creations).toHaveLength(1)
    expect(f.state.audit).toHaveLength(1)
  })
})
