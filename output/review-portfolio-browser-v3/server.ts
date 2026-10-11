import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createWorkSignalFixture } from '../../test/support/decision-work-signal-store'
import { createInvestmentFixture } from '../../test/support/enterprise-investments'
import { createDecisionReviewRoutes } from '../../src/infrastructure/http/routes/enterprise-decision-review-api'
import { createDecisionPortfolioRoute } from '../../src/infrastructure/http/routes/enterprise-decision-portfolio-api'
import { EnterpriseInvestments } from '../../src/application/enterprise/use-cases/investments'
import { evaluatePortfolioReview } from '../../src/application/enterprise/use-cases/evaluate-portfolio'
import { computeInvestmentRevisionHash } from '../../src/infrastructure/persistence/enterprise-investment-schema'
import { USER_ID } from '../../test/support/platform-db'
import type { RouteHandler } from '../../src/infrastructure/http/route'
import type { DecisionReviewRequestView } from '../../src/application/enterprise/dtos/decision-review-request'
import type { StoredDecisionWorkflowEvaluation } from '../../src/application/enterprise/ports/enterprise-evaluation-repository'

const origin = 'http://127.0.0.1:3195'
const assets = resolve(
  'docs/operations/enterprise-decision-workflow/implementation-20261010/native/review-portfolio-browser-v3',
)
const review = await createWorkSignalFixture('service')
const investment = await createInvestmentFixture('KRW', 'demo')
const reviewRoutes = createDecisionReviewRoutes(review.deps)
const portfolioRoute = createDecisionPortfolioRoute(investment.dependencies)
const scope = review.bootstrap.scope
const caseId = review.bootstrap.caseId
const base = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/review-requests`
const requests: unknown[] = []
let latestRequest: DecisionReviewRequestView | null = null
async function invoke(
  route: RouteHandler,
  path: string,
  params: Record<string, string>,
  body?: unknown,
) {
  const headers = {
    Authorization: 'Bearer synthetic-session',
    Origin: origin,
    'Content-Type': 'application/json',
    'Idempotency-Key': randomUUID(),
  }
  const response = await route(
    new Request(`${origin}${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
    { params: Promise.resolve(params) },
  )
  const value = await response.json()
  assert(response.ok, `합성 seed 응답 ${response.status}: ${JSON.stringify(value)}`)
  requests.push({
    seed: true,
    path,
    method: body ? 'POST' : 'GET',
    status: response.status,
    request: body ?? null,
    response: value,
  })
  return value
}
const original = await review.unitOfWork.readSnapshot((tx) =>
  review.decisions.readDecisionEvaluationInSnapshot(review.context, review.bootstrap, tx),
)
const params = { organizationId: scope.organizationId, caseId }
latestRequest = (await invoke(reviewRoutes.create, base, params, {
  dataMode: 'demo',
  evaluationRunId: original.id,
  evaluationFingerprint: original.document.fingerprint,
  ownerRole: 'admin',
  assigneeUserId: USER_ID,
  reason: '합성 이전 평가의 검토 제출',
  initialState: 'submitted',
  supersedes: null,
})) as DecisionReviewRequestView
latestRequest = (await invoke(
  reviewRoutes.transition,
  `${base}/${latestRequest.item.requestId}/transitions`,
  { ...params, requestId: latestRequest.item.requestId },
  {
    dataMode: 'demo',
    expectedRevisionId: latestRequest.item.revisionId,
    expectedGeneration: latestRequest.item.generation,
    state: 'changes_requested',
    reason: '합성 수정 평가와 대체 요청이 필요합니다.',
    supersededRequestExpectedHead: null,
  },
)) as DecisionReviewRequestView
const second = (await invoke(
  review.autoRoutes.decisionWorkflowAutomaticFreeze,
  `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/evaluations/workflow/automatic`,
  params,
  { dataMode: 'demo', expectedCaseRevisionId: original.caseRevisionId },
)) as StoredDecisionWorkflowEvaluation
const workspace = await invoke(
  review.workspaceRoutes.decisionWorkspaceRead,
  `/api/organizations/${scope.organizationId}/enterprise/views/decision-cases/${caseId}?dataMode=demo&evaluationRunId=${second.id}`,
  params,
)

const investments = new EnterpriseInvestments(investment.dependencies)
const pool = await investments.reviseResource(investment.context, {
  scope: investment.scope,
  fields: {
    name: '합성 공유 GPU',
    lifecycle: 'available',
    kind: 'gpu',
    period: investment.period,
    unit: 'gpu_hour',
    populationId: 'browser-gpu',
    capacity: {
      value: '80',
      unit: 'gpu_hour',
      populationId: 'browser-gpu',
      period: investment.period,
    },
    currency: 'KRW',
    costLines: [],
  },
})
const source = await investments.registerUsage(investment.context, {
  scope: investment.scope,
  source: {
    poolRevisionId: pool.revision.id,
    serviceRevisionId: investment.service.revision.id,
    serviceId: investment.service.service.id,
    kind: 'demand',
    quantity: {
      value: '100',
      unit: 'gpu_hour',
      populationId: 'browser-gpu',
      period: investment.period,
    },
    measurementDatasetRevisionId: null,
    datumBasis: 'assumed',
    completeness: 'complete',
    syntheticDependency: true,
    evidence: [
      {
        scope: 'public',
        dataType: 'synthetic_fixture',
        revisionId: 'browser-resource-assumption',
        applicabilityRevisionId: 'browser-resource-scope',
      },
    ],
  },
})
const usage = await investments.reviseUsage(investment.context, {
  scope: investment.scope,
  sourceUsageId: source.id,
})
const unsigned = {
  ...investment.portfolio,
  resourcePoolRevisionIds: [pool.revision.id],
  choices: investment.portfolio.choices.map((choice) => ({
    ...choice,
    resourceUsageRevisionIds: [usage.id],
  })),
  constraints: [{ id: randomUUID(), kind: 'capacity' as const, poolRevisionId: pool.revision.id }],
}
const portfolio = { ...unsigned, payloadHash: computeInvestmentRevisionHash(unsigned) }
const sources = await investment.dependencies.unitOfWork.readSnapshot(async (tx) => ({
  alternatives: await tx.cases.listAlternativeRevisions(
    investment.scope,
    investment.choice.caseRevisionId,
  ),
  decision: await tx.evaluations.getById(investment.scope, investment.choice.evaluationRunId),
}))
assert(sources.decision)
const document = await evaluatePortfolioReview(
  {
    portfolio,
    alternatives: sources.alternatives,
    resources: [pool.revision],
    usages: [usage],
    decisionDocuments: [
      { evaluationRunId: sources.decision.id, document: sources.decision.document },
    ],
  },
  investment.dependencies.hasher,
)
const evaluationIds = [randomUUID(), randomUUID()]
await investment.dependencies.unitOfWork.writeSnapshot(async (tx) => {
  await tx.portfolios.insert(investment.identity)
  await tx.portfolios.saveRevision(investment.scope, {
    revision: portfolio,
    expectedRevisionId: null,
    expectedGeneration: 0,
  })
  for (const id of evaluationIds)
    await tx.portfolios.insertEvaluation({
      ...investment.scope,
      id,
      portfolioRevisionId: portfolio.id,
      createdAt: investment.time,
      createdBy: USER_ID,
      document,
    })
})
const bootstrap = {
  workspace,
  portfolio: { scope: investment.scope, portfolioId: investment.identity.id },
  source:
    '격리 SQL seed와 실제 제품 HTTP·React입니다. 합성 session이며 Next·Clerk·실제 고객 검증이 아닙니다.',
}
async function counts() {
  const result: Record<string, unknown> = {}
  for (const [name, database, tables] of [
    [
      'review',
      review.f.database,
      ['enterprise_workflow_records', 'enterprise_workflow_revisions', 'audit_events'],
    ],
    [
      'portfolio',
      investment.database,
      ['enterprise_portfolios', 'enterprise_portfolio_evaluations', 'audit_events'],
    ],
  ] as const) {
    const values: Record<string, number> = {}
    for (const table of tables)
      values[table] = (
        await database.client.query<{ n: number }>(`select count(*)::int n from ${table}`)
      ).rows[0]!.n
    result[name] = values
  }
  return result
}
const before = await counts()
let stopping = false
const server = createServer(async (req, res) => {
  const json = (value: unknown, status = 200) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(value))
  }
  try {
    if (!['127.0.0.1:3195', 'localhost:3195'].includes(req.headers.host ?? ''))
      return json({ code: 'HOST_FORBIDDEN' }, 403)
    const url = new URL(req.url ?? '/', origin)
    if (req.method === 'POST' && req.headers.origin !== origin)
      return json({ code: 'ORIGIN_FORBIDDEN' }, 403)
    if (url.pathname === '/__fixture/bootstrap') return json(bootstrap)
    if (url.pathname === '/__fixture/stop' && req.method === 'POST') {
      json({ stopped: true })
      setTimeout(() => void stop(), 0)
      return
    }
    if (url.pathname === '/__fixture/review-conflict' && req.method === 'POST') {
      assert(latestRequest)
      const current = (await invoke(
        reviewRoutes.read,
        `${base}/${latestRequest.item.requestId}?dataMode=demo`,
        { ...params, requestId: latestRequest.item.requestId },
      )) as DecisionReviewRequestView
      if (!current.item.canAssign) return json({ code: 'FIXTURE_NO_ASSIGNABLE_REQUEST' }, 409)
      latestRequest = (await invoke(
        reviewRoutes.assign,
        `${base}/${current.item.requestId}/assignments`,
        { ...params, requestId: current.item.requestId },
        {
          dataMode: 'demo',
          expectedRevisionId: current.item.revisionId,
          expectedGeneration: current.item.generation,
          ownerRole: current.item.ownerRole,
          assigneeUserId: current.item.assigneeUserId,
          reason: '합성 다른 담당자가 개정을 변경했습니다.',
        },
      )) as DecisionReviewRequestView
      return json({ revisionId: latestRequest.item.revisionId })
    }
    if (url.pathname === '/__fixture/access' && req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        area: string
        revoke: boolean
      }
      const database = input.area === 'portfolio' ? investment.database : review.f.database
      await database.client.query(
        "update memberships set status=$1, removed_at=case when $1='removed' then now() else null end where organization_id=$2 and user_id=$3",
        [input.revoke ? 'removed' : 'active', scope.organizationId, USER_ID],
      )
      requests.push({ fixture: 'membership', area: input.area, revoked: input.revoke })
      return json({ revoked: input.revoke })
    }
    if (!url.pathname.startsWith('/api/')) {
      const file =
        url.pathname === '/' || url.pathname.endsWith('/decision')
          ? 'index.html'
          : url.pathname.slice(1)
      if (!['index.html', 'entry.js', 'entry.css', 'font.woff2'].includes(file))
        return json({ code: 'NOT_FOUND' }, 404)
      const bytes = await readFile(resolve(assets, file))
      res.writeHead(200, {
        'Content-Type': file.endsWith('.html')
          ? 'text/html; charset=utf-8'
          : file.endsWith('.js')
            ? 'text/javascript'
            : file.endsWith('.css')
              ? 'text/css'
              : 'font/woff2',
      })
      res.end(bytes)
      return
    }
    if (req.headers.authorization !== 'Bearer synthetic-session')
      return json({ code: 'UNAUTHENTICATED' }, 401)
    let route: RouteHandler | undefined
    const routeParams: Record<string, string> = { organizationId: scope.organizationId, caseId }
    if (url.pathname === base)
      route = req.method === 'POST' ? reviewRoutes.create : reviewRoutes.list
    const match = url.pathname.startsWith(`${base}/`)
      ? url.pathname.slice(base.length + 1).match(/^([a-f0-9-]+)(?:\/(transitions|assignments))?$/)
      : null
    if (match) {
      routeParams.requestId = match[1]!
      route =
        match[2] === 'transitions'
          ? reviewRoutes.transition
          : match[2] === 'assignments'
            ? reviewRoutes.assign
            : reviewRoutes.read
    }
    if (
      url.pathname ===
      `/api/organizations/${scope.organizationId}/enterprise/views/portfolios/${investment.identity.id}`
    ) {
      route = portfolioRoute
      routeParams.portfolioId = investment.identity.id
    }
    if (!route) return json({ code: 'NOT_FOUND' }, 404)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString('utf8'),
      headers = new Headers()
    for (const [key, value] of Object.entries(req.headers))
      if (typeof value === 'string') headers.set(key, value)
    const response = await route(
      new Request(url, { method: req.method, headers, ...(body ? { body } : {}) }),
      { params: Promise.resolve(routeParams) },
    )
    const text = await response.text(),
      value = JSON.parse(text)
    requests.push({
      path: url.pathname,
      query: url.search,
      method: req.method,
      status: response.status,
      request: body ? JSON.parse(body) : null,
      response: value,
    })
    if (response.ok && req.method === 'POST' && url.pathname.startsWith(base)) latestRequest = value
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(text)
  } catch (error) {
    console.error(error instanceof Error ? error.name : 'fixture_error')
    json({ code: 'FIXTURE_ERROR' }, 500)
  }
})
async function stop() {
  if (stopping) return
  stopping = true
  await new Promise<void>((done) => server.close(() => done()))
  await writeFile(
    resolve(assets, 'server-final.json'),
    JSON.stringify(
      { pid: process.pid, before, after: await counts(), requests, source: bootstrap.source },
      null,
      2,
    ),
  )
  await review.close()
  await investment.database.close()
  console.log('STOPPED')
  process.exit(0)
}
await new Promise<void>((done, reject) => {
  server.once('error', reject)
  server.listen(3195, '127.0.0.1', done)
})
await writeFile(
  resolve(assets, 'server-proof.json'),
  JSON.stringify(
    {
      pid: process.pid,
      origin,
      before,
      scope,
      caseId,
      portfolioId: investment.identity.id,
      evaluationIds,
      source: bootstrap.source,
    },
    null,
    2,
  ),
)
console.log(`READY ${origin} PID ${process.pid}`)
process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())
