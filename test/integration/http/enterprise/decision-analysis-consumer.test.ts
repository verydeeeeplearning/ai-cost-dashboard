import { createServer } from 'node:http'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { DrizzleDecisionAnalysisJobRepository } from '@/infrastructure/db/repositories/decision-analysis-job-repository'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import { USER_ID, SECOND_USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import {
  parseDecisionAnalysisConsumerOptions,
  consumeDecisionAnalysisQueue,
} from '../../../../scripts/decision-analysis-consumer'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'

describe('브라우저 없이 소비하는 조직/demo 분석 queue', () => {
  let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
  let routes: ReturnType<typeof createDecisionAnalysisJobRoutes>
  beforeAll(async () => {
    f = await createDecisionWorkspaceBrowserFixture(true)
    routes = createDecisionAnalysisJobRoutes(f.deps)
  })
  afterAll(async () => {
    await f?.close()
  })
  const tickPath = () =>
    `/api/organizations/${f.bootstrap.scope.organizationId}/enterprise/analysis-jobs/tick`
  const params = () => ({ organizationId: f.bootstrap.scope.organizationId })
  async function enqueue() {
    const { scope, caseId, evaluationRunId } = f.bootstrap
    const evaluation = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getWorkflowById(scope, evaluationRunId),
    )
    const result = await callRoute(
      routes.analysisJobsEnqueue,
      f.f.request(
        `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/analysis-jobs`,
        'POST',
        {
          dataMode: 'demo',
          expectedCaseRevisionId: evaluation!.caseRevisionId,
          evaluationRunId,
          evaluationFingerprint: evaluation!.document.fingerprint,
          analysisKind: 'cost_graphs',
          parameters: { axis: 'none', values: [], searchResolution: null },
        },
        randomUUID(),
      ),
      { ...params(), caseId },
    )
    expect(result.status).toBe(202)
    return result.body as DecisionAnalysisJobView
  }
  it('저장 queued를 실제 loopback HTTP 상주 호출기가 완료하고 다음 tick은 새 결과를 만들지 않는다', async () => {
    const queued = await enqueue()
    const reports: { tick: number; status: string }[] = []
    const server = createServer(async (incoming, outgoing) => {
      try {
        const chunks: Buffer[] = []
        for await (const chunk of incoming) chunks.push(Buffer.from(chunk))
        const request = new Request(
          `http://127.0.0.1:${(server.address() as { port: number }).port}${incoming.url}`,
          {
            method: incoming.method,
            headers: new Headers(
              Object.entries(incoming.headers).filter(
                (entry): entry is [string, string] => typeof entry[1] === 'string',
              ),
            ),
            body: Buffer.concat(chunks).toString(),
          },
        )
        const response = await routes.analysisJobsTick(request, {
          params: Promise.resolve(params()),
        })
        outgoing.statusCode = response.status
        response.headers.forEach((value, key) => outgoing.setHeader(key, value))
        outgoing.end(await response.text())
      } catch {
        outgoing.statusCode = 500
        outgoing.end('{}')
      }
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
      const result = await consumeDecisionAnalysisQueue(
        parseDecisionAnalysisConsumerOptions(
          [
            '--origin',
            origin,
            '--organization-id',
            f.bootstrap.scope.organizationId,
            '--ticks',
            '3',
            '--interval-ms',
            '1000',
          ],
          'synthetic-local-session',
        ),
        {
          fetch,
          wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          report: (value) => reports.push(value),
        },
      )
      expect(result).toEqual({ ticks: 3, reason: 'tick_limit' })
      expect(reports.map((value) => value.status)).toEqual(['processed', 'idle', 'idle'])
      const read = await callRoute(
        routes.analysisJobsRead,
        f.f.request(
          `/api/organizations/${params().organizationId}/enterprise/analysis-jobs/${queued.jobId}?dataMode=demo`,
        ),
        { ...params(), jobId: queued.jobId },
      )
      expect(read.status).toBe(200)
      expect(read.body).toMatchObject({
        state: 'completed',
        attempt: 1,
        result: { output: { analysisKind: 'cost_graphs' } },
      })
      const rows = await f.f.database.client.query<{ n: number }>(
        'select count(*)::int as n from enterprise_analysis_job_results where job_id=$1',
        [queued.jobId],
      )
      expect(rows.rows[0]!.n).toBe(1)
      const cliJob = await enqueue()
      const cli = await promisify(execFile)(
        process.execPath,
        [
          '--import',
          'tsx',
          'scripts/decision-analysis-consumer.ts',
          '--origin',
          origin,
          '--organization-id',
          params().organizationId,
          '--ticks',
          '3',
          '--interval-ms',
          '1000',
        ],
        {
          cwd: process.cwd(),
          env: { ...process.env, ENTERPRISE_DEMO_SESSION_TOKEN: 'synthetic-local-session' },
          timeout: 20000,
        },
      )
      expect(cli.stdout).not.toContain('synthetic-local-session')
      expect(
        cli.stdout
          .trim()
          .split(/\r?\n/)
          .map((line) => JSON.parse(line)),
      ).toEqual([
        { tick: 1, status: 'processed' },
        { tick: 2, status: 'idle' },
        { tick: 3, status: 'idle' },
        { ticks: 3, reason: 'tick_limit' },
      ])
      const cliRead = await callRoute(
        routes.analysisJobsRead,
        f.f.request(
          `/api/organizations/${params().organizationId}/enterprise/analysis-jobs/${cliJob.jobId}?dataMode=demo`,
        ),
        { ...params(), jobId: cliJob.jobId },
      )
      expect(cliRead.body).toMatchObject({ state: 'completed', attempt: 1 })
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
  it('DB 목록은 현재 요청자·조직·demo를 분리하고 다른 사용자 작업을 소비하지 않는다', async () => {
    const queued = await enqueue()
    const reader = new DrizzleDecisionAnalysisJobRepository(f.f.database.db)
    const listing = { requestedBy: USER_ID, at: f.deps.requestNow!().toISOString(), limit: 4 }
    expect(await reader.listRunnable(f.bootstrap.scope, listing)).toContain(queued.jobId)
    expect(
      await reader.listRunnable(f.bootstrap.scope, { ...listing, afterJobId: queued.jobId }),
    ).not.toContain(queued.jobId)
    expect(
      await reader.listRunnable(f.bootstrap.scope, { ...listing, requestedBy: SECOND_USER_ID }),
    ).toEqual([])
    expect(
      await reader.listRunnable({ ...f.bootstrap.scope, organizationId: SECOND_ORG_ID }, listing),
    ).toEqual([])
    await expect(
      reader.listRunnable({ ...f.bootstrap.scope, dataMode: 'customer' }, listing),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    await expect(
      reader.listRunnable(f.bootstrap.scope, { ...listing, limit: 21 }),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    await callRoute(
      routes.analysisJobsCancel,
      f.f.request(
        `/api/organizations/${params().organizationId}/enterprise/analysis-jobs/${queued.jobId}/cancel`,
        'POST',
        { dataMode: 'demo' },
      ),
      { ...params(), jobId: queued.jobId },
    )
    expect(await reader.listRunnable(f.bootstrap.scope, listing)).not.toContain(queued.jobId)
  })
  it('유효 lease는 발견하지 않고 만료 lease는 기존 작업을 이어받아 한 번만 완료한다', async () => {
    const queued = await enqueue()
    let at = f.deps.requestNow!(),
      release!: () => void,
      started!: () => void,
      rejectStarted!: (error: unknown) => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const ready = new Promise<void>((resolve, reject) => {
      started = resolve
      rejectStarted = reject
    })
    const original = HydrateDecisionCostGraphs.prototype.execute
    const spy = vi
      .spyOn(HydrateDecisionCostGraphs.prototype, 'execute')
      .mockImplementationOnce(async function (this: HydrateDecisionCostGraphs, ...args) {
        started()
        await gate
        return original.apply(this, args)
      })
    const currentRoutes = createDecisionAnalysisJobRoutes({ ...f.deps, requestNow: () => at })
    const pending = callRoute(
      currentRoutes.analysisJobsRun,
      f.f.request(
        `/api/organizations/${params().organizationId}/enterprise/analysis-jobs/${queued.jobId}/run`,
        'POST',
        { dataMode: 'demo' },
      ),
      { ...params(), jobId: queued.jobId },
    )
    void pending.then(
      (value) => rejectStarted(new Error(`계산 점유 없이 반환했습니다: ${value.status}`)),
      rejectStarted,
    )
    try {
      await ready
      const reader = new DrizzleDecisionAnalysisJobRepository(f.f.database.db)
      expect(
        await reader.listRunnable(f.bootstrap.scope, {
          requestedBy: USER_ID,
          at: at.toISOString(),
          limit: 20,
        }),
      ).not.toContain(queued.jobId)
      at = new Date(at.getTime() + 31000)
      expect(
        await reader.listRunnable(f.bootstrap.scope, {
          requestedBy: USER_ID,
          at: at.toISOString(),
          limit: 20,
        }),
      ).toContain(queued.jobId)
      release()
      expect((await pending).body).toMatchObject({ state: 'running', attempt: 1, result: null })
      const next = await callRoute(
        currentRoutes.analysisJobsTick,
        f.f.request(tickPath(), 'POST', { dataMode: 'demo' }),
        params(),
      )
      expect(next.body).toMatchObject({ completed: 1, scanned: 1 })
      const read = await callRoute(
        currentRoutes.analysisJobsRead,
        f.f.request(
          `/api/organizations/${params().organizationId}/enterprise/analysis-jobs/${queued.jobId}?dataMode=demo`,
        ),
        { ...params(), jobId: queued.jobId },
      )
      expect(read.body).toMatchObject({ state: 'completed', attempt: 2 })
    } finally {
      release()
      await pending
      spy.mockRestore()
    }
  })
  it('GET·customer·교차 origin·권한 회수는 consumer 실행을 만들지 않는다', async () => {
    const count = async () =>
      (
        await f.f.database.client.query<{ n: number }>(
          "select count(*)::int as n from enterprise_workflow_revisions where kind='analysis_job'",
        )
      ).rows[0]!.n
    const before = await count()
    expect(
      (await callRoute(routes.analysisJobsTick, f.f.request(tickPath()), params())).status,
    ).toBeGreaterThanOrEqual(400)
    expect(
      (
        await callRoute(
          routes.analysisJobsTick,
          f.f.request(tickPath(), 'POST', { dataMode: 'customer' }),
          params(),
        )
      ).status,
    ).toBe(422)
    const cross = new Request(`https://example.test${tickPath()}`, {
      method: 'POST',
      headers: {
        Origin: 'https://other.invalid',
        Authorization: 'Bearer synthetic-local-session',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ dataMode: 'demo' }),
    })
    expect((await callRoute(routes.analysisJobsTick, cross, params())).status).toBe(403)
    await f.f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [params().organizationId, USER_ID],
    )
    expect(
      (
        await callRoute(
          routes.analysisJobsTick,
          f.f.request(tickPath(), 'POST', { dataMode: 'demo' }),
          params(),
        )
      ).status,
    ).toBe(404)
    expect(await count()).toBe(before)
  })
})
