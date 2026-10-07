import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, it, expect } from 'vitest'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import type { RouteHandler } from '@/infrastructure/http/route'
import type {
  EnterpriseReadPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { PortfolioDecisionRecord } from '@/domain/enterprise/portfolio-authorization'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise`
describe('현재 투자 선택 재방문 조회의 실제 저장·격리·권한 경계', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  let routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  let portfolioId: string, revisionId: string
  beforeEach(async () => {
    f = await createInvestmentFixture('KRW', 'demo')
    routes = createEnterpriseInvestmentRoutes({
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    })
    const {
      name,
      purpose,
      period,
      currency,
      baselineRevisionId,
      choices,
      selectedChoiceIds,
      resourcePoolRevisionIds,
      constraints,
    } = f.portfolio
    const created = await callRoute(
      routes.portfolioCreate,
      f.request(`${base}/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: investmentToJson({
          name,
          purpose,
          period,
          currency,
          baselineRevisionId,
          choices,
          selectedChoiceIds,
          resourcePoolRevisionIds,
          constraints,
        }),
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const body = created.body as { identity: { id: string }; revision: { id: string } }
    portfolioId = body.identity.id
    revisionId = body.revision.id
  })
  afterEach(async () => f.database.close())
  const route = () => (routes as unknown as Record<string, RouteHandler>).portfolioCurrentDecision!
  const read = (query = 'dataMode=demo', id = portfolioId, organizationId = ORG_ID) =>
    callRoute(
      route(),
      f.request(
        `/api/organizations/${organizationId}/enterprise/portfolios/${id}/current-decision?${query}`,
      ),
      { organizationId, portfolioId: id },
    )
  async function counts() {
    return (
      await f.database.client.query<Record<string, string | number>>(`select
      (select count(*) from audit_events) as audit,
      (select count(*) from enterprise_portfolio_decisions) as decisions,
      (select count(*) from enterprise_portfolio_authorizations) as authorizations,
      (select count(*) from enterprise_budget_links) as budget,
      (select count(*) from idempotency_keys) as idempotency`)
    ).rows.map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)])),
    )
  }
  async function freeze() {
    const commands = new EnterpriseInvestments(f.dependencies)
    const input = { scope: f.scope, portfolioId, revisionId }
    const preview = await commands.preview(f.context, input)
    return commands.freeze(f.context, {
      ...input,
      expectedGeneration: 1,
      previewFingerprint: preview.fingerprint,
    })
  }
  it('선택 없는 조합은 null이며 반복 GET이 선택·승인·예산·감사·멱등을 추가하지 않는다', async () => {
    const before = await counts()
    expect(await read()).toMatchObject({ status: 200, body: null })
    expect(await read()).toMatchObject({ status: 200, body: null })
    expect((await read()).headers.get('cache-control')).toBe('private, no-store')
    expect(await counts()).toEqual(before)
  })
  it('선택→보류→검증 요청을 현재 head로 읽고 과거 선택과 평가 문서는 그대로 보존한다', async () => {
    const evaluation = await freeze()
    let previous: string | null = null
    let first: PortfolioDecisionRecord | undefined
    for (const disposition of ['selected', 'deferred', 'validation_requested'] as const) {
      const chosen = await callRoute(
        routes.portfolioDecide,
        f.request(`${base}/portfolios/${portfolioId}/decisions`, 'POST', {
          dataMode: 'demo',
          evaluationRunId: evaluation.id,
          fingerprint: evaluation.document.fingerprint,
          expectedCurrentDecisionId: previous,
          disposition,
          reason: `합성 검토 ${disposition}`,
          followUpConditions: ['같은 기간의 품질 자료 확인'],
        }),
        { organizationId: ORG_ID, portfolioId },
      )
      expect(chosen.status).toBe(201)
      const value = chosen.body as PortfolioDecisionRecord
      first ??= value
      expect(await read()).toMatchObject({ status: 200, body: value })
      expect(value.selectedChoiceIds).toEqual(disposition === 'selected' ? [f.choice.id] : [])
      previous = value.id
    }
    const before = await counts()
    await read()
    expect(await counts()).toEqual(before)
    expect(
      await f.dependencies.unitOfWork.readSnapshot((tx) =>
        tx.portfolios.getDecision(f.scope, first!.id),
      ),
    ).toEqual(first)
    expect(
      (
        await f.dependencies.unitOfWork.readSnapshot((tx) =>
          tx.portfolios.getEvaluation(f.scope, evaluation.id),
        )
      )?.document,
    ).toEqual(evaluation.document)
    expect(before[0]).toMatchObject({ authorizations: 0, budget: 0 })
  })
  it('고정 snapshot을 읽은 뒤 자격을 회수하면 새 읽기 범위에서 다시 확인하여 반환하지 않는다', async () => {
    const original = f.dependencies.unitOfWork
    let reads = 0
    const unitOfWork: EnterpriseUnitOfWork = {
      run: original.run.bind(original),
      writeSnapshot: original.writeSnapshot.bind(original),
      readSnapshot: async <T>(work: (ports: EnterpriseReadPorts) => Promise<T>): Promise<T> => {
        const attempt = ++reads
        const value = await original.readSnapshot(work)
        if (attempt === 1)
          await f.database.client.query(
            'delete from memberships where organization_id=$1 and user_id=$2',
            [ORG_ID, USER_ID],
          )
        return value
      },
    }
    routes = createEnterpriseInvestmentRoutes({
      ...f.dependencies,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      requestNow: () => new Date(f.time),
    })
    const before = await counts()
    expect(await read()).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
    expect(reads).toBe(2)
    expect(await counts()).toEqual(before)
  })
  it('중복·미등록 query와 잘못된 UUID를 거부하고 조직·모드·대상을 섞지 않는다', async () => {
    expect(await read('dataMode=demo&dataMode=demo')).toMatchObject({ status: 400 })
    expect(await read('dataMode=demo&amount=1')).toMatchObject({ status: 400 })
    expect(await read('')).toMatchObject({ status: 400 })
    expect(await read('dataMode=customer')).toMatchObject({ status: 404 })
    expect(await read('dataMode=demo', 'invalid')).toMatchObject({ status: 400 })
    expect(await read('dataMode=demo', randomUUID())).toMatchObject({ status: 404 })
    expect(await read('dataMode=demo', portfolioId, randomUUID())).toMatchObject({ status: 404 })
  })
})
