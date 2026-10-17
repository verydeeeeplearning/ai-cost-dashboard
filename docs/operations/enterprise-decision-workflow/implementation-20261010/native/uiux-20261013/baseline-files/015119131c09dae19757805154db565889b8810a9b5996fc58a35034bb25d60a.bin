import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { fixedEvidenceRevision } from '../../../support/enterprise-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseInvestmentStateRoutes } from '@/infrastructure/http/routes/enterprise-investment-state-api'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import { createPortfolioStateFixture } from '../../../support/portfolio-state-read'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

describe('현재 투자 승인·예약 GET의 독립 저장·권한 oracle', () => {
  let f: Awaited<ReturnType<typeof createPortfolioStateFixture>>
  let routes: ReturnType<typeof createEnterpriseInvestmentStateRoutes>
  beforeEach(async () => {
    f = await createPortfolioStateFixture()
    routes = createEnterpriseInvestmentStateRoutes({
      ...f.dependencies,
      requestNow: () => new Date(f.time),
    })
  })
  afterEach(async () => f.database.close())
  const get = (
    kind: 'authorization' | 'budget' = 'budget',
    query = 'dataMode=demo',
    portfolioId: string = f.identity.id,
    org: string = ORG_ID,
  ) =>
    callRoute(
      kind === 'budget' ? routes.portfolioBudgetLinksRead : routes.portfolioCurrentAuthorization,
      f.request(
        '/api/organizations/' +
          org +
          '/enterprise/portfolios/' +
          portfolioId +
          '/' +
          (kind === 'budget' ? 'budget-links' : 'authorizations') +
          '?' +
          query,
      ),
      { organizationId: org, portfolioId },
    )
  async function counts() {
    return (
      await f.database.client.query(
        'select (select count(*) from audit_events) as audit, (select count(*) from enterprise_portfolio_authorizations) as approvals, (select count(*) from enterprise_budget_links) as links, (select count(*) from budget_baselines) as baselines, (select count(*) from enterprise_allocation_cash_refs) as cash, (select count(*) from idempotency_keys) as idempotency',
      )
    ).rows
  }
  function readOnlyRoutes(
    project: (ports: EnterpriseReadPorts) => EnterpriseReadPorts = (ports) => ports,
    afterRead?: (count: number) => Promise<void>,
  ) {
    const original = f.dependencies.unitOfWork
    let reads = 0
    const unitOfWork: EnterpriseUnitOfWork = {
      run: async () => {
        throw new Error('GET이 mutation run을 호출했다.')
      },
      writeSnapshot: async () => {
        throw new Error('GET이 write snapshot을 호출했다.')
      },
      readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>): Promise<T> => {
        const value = await original.readSnapshot((ports) => work(project(ports)))
        await afterRead?.(++reads)
        return value
      },
    }
    routes = createEnterpriseInvestmentStateRoutes({
      ...f.dependencies,
      unitOfWork,
      requestNow: () => new Date(f.time),
    })
  }
  it('승인 없음은 실제 0원 승인이나 예산으로 바꾸지 않는다', async () => {
    expect(await get('authorization')).toMatchObject({ status: 200, body: null })
    expect(await get()).toMatchObject({
      status: 200,
      body: { authorization: null, links: [], summary: null },
    })
  })
  it('현재 승인의 원래 평가·fingerprint·기간·기준·한도를 재방문 조회한다', async () => {
    await f.approve()
    const before = await counts()
    for (let n = 0; n < 2; n++)
      expect(await get('authorization')).toMatchObject({
        status: 200,
        body: {
          id: f.authorization.id,
          evaluationRunId: f.evaluation.id,
          fingerprint: f.document.fingerprint,
          portfolioRevisionId: f.portfolio.id,
          period: f.period,
          budgetBasis: 'period_cost',
          limit: { amount: '10000000', currency: 'USD' },
        },
      })
    expect(await counts()).toEqual(before)
  })
  it('한도 1000만·사용 400만·지급 100만·잔여 600만을 별도 집계한다', async () => {
    await f.approve()
    const { linked, remaining } = await f.linkBudget()
    await f.pay(linked.allocationId)
    const before = await counts()
    for (let n = 0; n < 2; n++) {
      const response = await get()
      expect(response).toMatchObject({
        status: 200,
        body: {
          authorization: { id: f.authorization.id },
          links: expect.arrayContaining([
            expect.objectContaining({
              id: remaining.id,
              baselineMappingRevisionId: null,
              mappingRevision: null,
              status: 'reserved',
            }),
          ]),
          summary: {
            limit: { amount: '10000000', currency: 'USD' },
            limitUsed: { amount: '4000000', currency: 'USD' },
            cashPaid: { amount: '1000000', currency: 'USD' },
            remaining: { amount: '6000000', currency: 'USD' },
          },
        },
      })
      expect(response.headers.get('cache-control')).toBe('private, no-store')
    }
    expect(await counts()).toEqual(before)
  })
  it('취소 사건은 보존하고 현재 사용액에서 제외한다', async () => {
    await f.approve()
    const current = await f.reserve()
    await f.write((repo) =>
      repo.replaceCurrentLink(f.scope, {
        expectedAuthorizationId: f.authorization.id,
        expectedCurrentLinkId: current.id,
        next: { ...current, id: randomUUID(), status: 'released', supersedesLinkId: current.id },
        superseded: { ...current, status: 'superseded' },
      }),
    )
    const before = await counts(),
      response = await get()
    expect(response).toMatchObject({
      status: 200,
      body: { summary: { limitUsed: { amount: '0' }, remaining: { amount: '10000000' } } },
    })
    expect(
      (response.body as { links: { status: string }[] }).links.map((link) => link.status).sort(),
    ).toEqual(['released', 'superseded'])
    expect(await counts()).toEqual(before)
  })
  it.each(['authorization', 'budget'] as const)(
    '%s의 조회 중 자격 회수를 반환 전에 다시 검사한다',
    async (kind) => {
      await f.approve()
      const original = f.dependencies.unitOfWork
      let reads = 0
      const unitOfWork: EnterpriseUnitOfWork = {
        run: original.run.bind(original),
        writeSnapshot: original.writeSnapshot.bind(original),
        readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>): Promise<T> => {
          const value = await original.readSnapshot(work)
          if (++reads === 1)
            await f.database.client.query(
              'delete from memberships where organization_id=$1 and user_id=$2',
              [ORG_ID, USER_ID],
            )
          return value
        },
      }
      routes = createEnterpriseInvestmentStateRoutes({
        ...f.dependencies,
        unitOfWork,
        requestNow: () => new Date(f.time),
      })
      const before = await counts()
      expect(await get(kind)).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
      expect(await counts()).toEqual(before)
    },
  )
  it.each(['authorization', 'budget'] as const)(
    '%s의 중복·미등록 query·잘못된 UUID와 조직·mode 혼합을 거부한다',
    async (kind) => {
      await f.approve()
      expect(await get(kind, 'dataMode=demo&dataMode=demo')).toMatchObject({ status: 400 })
      expect(await get(kind, 'dataMode=demo&amount=0')).toMatchObject({ status: 400 })
      expect(await get(kind, '')).toMatchObject({ status: 400 })
      expect(await get(kind, 'dataMode=customer')).toMatchObject({ status: 404 })
      expect(await get(kind, 'dataMode=demo', 'invalid')).toMatchObject({ status: 400 })
      expect(await get(kind, 'dataMode=demo', randomUUID())).toMatchObject({ status: 404 })
      expect(await get(kind, 'dataMode=demo', f.identity.id, randomUUID())).toMatchObject({
        status: 404,
      })
    },
  )
  it('승인된 평가 개정은 portfolio head가 바뀌어도 원래 평가로 조회한다', async () => {
    await f.approve()
    await f.reserve()
    const value = {
      ...f.portfolio,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: f.portfolio.id,
      name: '합성 수정 조합',
    }
    const revision = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    expect(
      await f.dependencies.unitOfWork.writeSnapshot((tx) =>
        tx.portfolios.saveRevision(f.scope, {
          revision,
          expectedRevisionId: f.portfolio.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    const before = await counts()
    expect(await get('authorization')).toMatchObject({
      status: 200,
      body: { portfolioRevisionId: f.portfolio.id, evaluationRunId: f.evaluation.id },
    })
    expect(await get()).toMatchObject({
      status: 200,
      body: { authorization: { portfolioRevisionId: f.portfolio.id } },
    })
    expect(await counts()).toEqual(before)
  })
  it('mapping head 교체 후에도 링크의 고정 mapping FK와 구형 승인 snapshot을 보존한다', async () => {
    await f.approve()
    const { mapping, linked, baseline } = await f.linkBudget()
    const originalBaseline = (
      await f.database.client.query('select id,status,snapshot from budget_baselines where id=$1', [
        baseline.id,
      ])
    ).rows
    const value = {
      ...mapping,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: mapping.id,
      interpretation: '두 번째 합성 해석',
    }
    const replacement = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
    expect(
      await f.write((repo) =>
        repo.saveMappingRevision(f.scope, {
          revision: replacement,
          expectedRevisionId: mapping.id,
          expectedGeneration: 1,
        }),
      ),
    ).toBe(true)
    const before = await counts()
    const response = await get()
    expect(response).toMatchObject({
      status: 200,
      body: {
        links: expect.arrayContaining([
          expect.objectContaining({
            id: linked.id,
            baselineMappingRevisionId: mapping.id,
            mappingRevision: expect.objectContaining({
              id: mapping.id,
              payloadHash: mapping.payloadHash,
              interpretation: mapping.interpretation,
            }),
          }),
        ]),
      },
    })
    expect(JSON.stringify(response.body)).not.toContain(replacement.id)
    expect(JSON.stringify(response.body)).not.toContain('baselineMappingEvidenceTargets')
    const existing = createEnterpriseInvestmentRoutes({
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    })
    for (const revision of [mapping, replacement]) {
      expect(
        await callRoute(
          existing.baselineMappingRead,
          f.request(
            '/api/organizations/' +
              ORG_ID +
              '/enterprise/baseline-mapping-revisions/' +
              revision.id +
              '?dataMode=demo',
          ),
          { organizationId: ORG_ID, revisionId: revision.id },
        ),
      ).toMatchObject({ status: 200, body: { id: revision.id, payloadHash: revision.payloadHash } })
    }
    expect(
      (
        await f.database.client.query(
          'select id,status,snapshot from budget_baselines where id=$1',
          [baseline.id],
        )
      ).rows,
    ).toEqual(originalBaseline)
    expect(await counts()).toEqual(before)
  })
  it.each([
    ['missing_mapping', 'INTEGRITY_VIOLATION'],
    ['foreign_mapping', 'NOT_FOUND'],
    ['missing_target', 'VALIDATION_REQUIRED'],
    ['foreign_row', 'NOT_FOUND'],
  ] as const)('%s projection은 mapping head로 추정하거나 응답하지 않는다', async (fault, code) => {
    await f.approve()
    await f.linkBudget()
    const before = await counts()
    readOnlyRoutes((ports) => ({
      ...ports,
      budgetLinks: {
        ...ports.budgetLinks,
        listAuthorizationLinks: async (scope, id) =>
          (await ports.budgetLinks.listAuthorizationLinks(scope, id)).map((row) =>
            row.baseline === null
              ? row
              : fault === 'missing_mapping'
                ? { ...row, baselineMappingRevisionId: null }
                : fault === 'foreign_mapping'
                  ? { ...row, baselineMappingRevisionId: randomUUID() }
                  : fault === 'missing_target'
                    ? { ...row, baselineMappingEvidenceTargets: [] }
                    : { ...row, organizationId: randomUUID() },
          ),
      },
    }))
    const response = await get()
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(response.body).toMatchObject({ code })
    expect(await counts()).toEqual(before)
  })
  it.each(['denied', 'expired', 'restricted'] as const)(
    '조회 도중 고정 근거의 현재 %s 권리가 바뀌면 payload를 반환하지 않는다',
    async (fault) => {
      await f.approve()
      const { proof } = await f.linkBudget()
      const before = await counts()
      readOnlyRoutes(
        (ports) => ports,
        async (count) => {
          if (count !== 1) return
          if (fault === 'restricted') {
            const revision = fixedEvidenceRevision({
              ...proof.state,
              id: randomUUID(),
              revisionNo: 2,
              parentRevisionId: proof.state.id,
              state: 'access_restricted' as const,
              reasonCode: 'MOCK_ACCESS_REVOKED',
            })
            expect(
              await f.dependencies.unitOfWork.writeSnapshot((tx) =>
                tx.evidence.saveSourceState(proof.context, {
                  revision,
                  expectedRevisionId: proof.state.id,
                  expectedGeneration: 1,
                }),
              ),
            ).toBe(true)
          } else {
            const revision = fixedEvidenceRevision({
              ...proof.rights,
              id: randomUUID(),
              revisionNo: 2,
              parentRevisionId: proof.rights.id,
              permissions: {
                ...proof.rights.permissions,
                read: fault === 'denied' ? ('denied' as const) : ('allowed' as const),
              },
              validUntil: fault === 'expired' ? '2026-10-06T00:00:00Z' : null,
            })
            expect(
              await f.dependencies.unitOfWork.writeSnapshot((tx) =>
                tx.evidence.saveRightsRevision(proof.context, {
                  revision,
                  expectedRevisionId: proof.rights.id,
                  expectedGeneration: 1,
                }),
              ),
            ).toBe(true)
          }
        },
      )
      const response = await get()
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.body).toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(JSON.stringify(response.body)).not.toContain(f.authorization.id)
      expect(await counts()).toEqual(before)
    },
  )
  it.each(['authorization', 'budget'] as const)(
    '%s의 재방문은 write snapshot·감사·멱등 완료를 호출하지 않는다',
    async (kind) => {
      await f.approve()
      const { linked } = await f.linkBudget()
      await f.pay(linked.allocationId)
      const before = await counts()
      readOnlyRoutes()
      expect(await get(kind)).toMatchObject({ status: 200 })
      expect(await get(kind)).toMatchObject({ status: 200 })
      expect(await counts()).toEqual(before)
    },
  )
  it.each(['authorization', 'budget'] as const)(
    '%s는 승인 평가 fingerprint가 다르면 값을 반환하지 않는다',
    async (kind) => {
      await f.approve()
      const before = await counts()
      readOnlyRoutes((ports) => ({
        ...ports,
        portfolios: {
          ...ports.portfolios,
          getCurrentAuthorization: async (scope, id) => {
            const record = await ports.portfolios.getCurrentAuthorization(scope, id)
            return record === null ? null : { ...record, fingerprint: '0'.repeat(64) }
          },
        },
      }))
      const response = await get(kind)
      expect(response.status).toBeGreaterThanOrEqual(400)
      expect(response.body).toMatchObject({ code: 'FINGERPRINT_CHANGED' })
      expect(await counts()).toEqual(before)
    },
  )
  it('금액 변경은 새 배정으로 기록하고 해제·대체 이력과 현재 합계를 보존한다', async () => {
    await f.approve()
    const current = await f.reserve()
    const originalCounts = await counts()
    await expect(
      f.write((repo) =>
        repo.replaceCurrentLink(f.scope, {
          expectedAuthorizationId: f.authorization.id,
          expectedCurrentLinkId: current.id,
          next: {
            ...current,
            id: randomUUID(),
            amount: current.amount.plus(current.amount),
            supersedesLinkId: current.id,
          },
          superseded: { ...current, status: 'superseded' },
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await counts()).toEqual(originalCounts)
    expect(
      await f.write((repo) =>
        repo.replaceCurrentLink(f.scope, {
          expectedAuthorizationId: f.authorization.id,
          expectedCurrentLinkId: current.id,
          next: { ...current, id: randomUUID(), status: 'released', supersedesLinkId: current.id },
          superseded: { ...current, status: 'superseded' },
        }),
      ),
    ).toBe(true)
    const next = await f.reserve('8000000')
    const before = await counts()
    expect(await get()).toMatchObject({
      status: 200,
      body: {
        links: expect.arrayContaining([
          expect.objectContaining({
            id: current.id,
            status: 'superseded',
            amount: { amount: '4000000', currency: 'USD' },
          }),
          expect.objectContaining({
            id: next.id,
            status: 'reserved',
            amount: { amount: '8000000', currency: 'USD' },
          }),
        ]),
        summary: { limitUsed: { amount: '8000000' }, remaining: { amount: '2000000' } },
      },
    })
    expect(await counts()).toEqual(before)
  })
  it('예약 해제 후 승인 교체는 현재 승인을 조회하고 이전 사건은 저장된 채 보존한다', async () => {
    await f.approve()
    const current = await f.reserve()
    expect(
      await f.write((repo) =>
        repo.replaceCurrentLink(f.scope, {
          expectedAuthorizationId: f.authorization.id,
          expectedCurrentLinkId: current.id,
          next: { ...current, id: randomUUID(), status: 'released', supersedesLinkId: current.id },
          superseded: { ...current, status: 'superseded' },
        }),
      ),
    ).toBe(true)
    const replacement = {
      ...f.authorization,
      id: randomUUID(),
      reason: '합성 재검토 승인',
      supersedesAuthorizationId: f.authorization.id,
    }
    expect(
      await f.dependencies.unitOfWork.writeSnapshot((tx) =>
        tx.portfolios.insertAuthorization(replacement, {
          expectedCurrentAuthorizationId: f.authorization.id,
        }),
      ),
    ).toBe(true)
    const before = await counts()
    expect(await get('authorization')).toMatchObject({
      status: 200,
      body: { id: replacement.id, supersedesAuthorizationId: f.authorization.id },
    })
    expect(await get()).toMatchObject({
      status: 200,
      body: {
        authorization: { id: replacement.id },
        links: [],
        summary: { limitUsed: { amount: '0' }, remaining: { amount: '10000000' } },
      },
    })
    expect(
      await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.portfolios.getAuthorization(f.scope, f.authorization.id),
      ),
    ).toMatchObject({ id: f.authorization.id })
    expect(
      await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.budgetLinks.listAuthorizationLinks(f.scope, f.authorization.id),
      ),
    ).toHaveLength(2)
    expect(await counts()).toEqual(before)
  })
  it('구형 불투명 근거 조회는 유지하되 고정 target 없는 새 GET은 검증 필요로 거부한다', async () => {
    await f.approve()
    await f.linkBudget(true)
    const before = await counts()
    expect(
      await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.budgetLinks.listAuthorizationLinks(f.scope, f.authorization.id),
      ),
    ).toHaveLength(3)
    const response = await get()
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(response.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    expect(JSON.stringify(response.body)).not.toContain(f.authorization.id)
    expect(await counts()).toEqual(before)
  })
  it.each(['authorization', 'budget'] as const)(
    '%s는 기존 평가 reader의 재검사 이후 회수된 권한도 마지막 snapshot에서 거부한다',
    async (kind) => {
      await f.approve()
      await f.reserve()
      const before = await counts()
      let revoked = false
      readOnlyRoutes(
        (ports) => ports,
        async (count) => {
          // 1: 승인·예약, 2: 기존 고정 평가, 3: 그 reader의 권한 재검사.
          if (count !== 3) return
          await f.database.client.query(
            'delete from memberships where organization_id=$1 and user_id=$2',
            [ORG_ID, USER_ID],
          )
          revoked = true
        },
      )
      expect(await get(kind)).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
      expect(revoked).toBe(true)
      expect(await counts()).toEqual(before)
    },
  )
})
