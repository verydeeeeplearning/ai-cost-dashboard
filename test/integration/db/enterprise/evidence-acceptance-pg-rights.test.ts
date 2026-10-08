import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { createEvidenceAcceptancePg } from '../../../support/enterprise-evidence-acceptance-pg'
import { crossContext } from '../../../support/enterprise-ui-export-fixture'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const enabled = process.env.ENTERPRISE_EVIDENCE_NATIVE_PG === '1'
/** 두 실제 PostgreSQL 연결의 관측이다. 전체 acceptance 기준을 PASS로 승격하지 않는다. */
describe.skipIf(!enabled)('정식 PG 두 연결 · 출력과 현재 권리 경합', () => {
  it('준비·renderer 후 B 철회는 차단하고 기존 write snapshot의 권리 가시성 한계를 재현한다', async () => {
    const f = await createEvidenceAcceptancePg()
    const findings: Record<string, unknown> = {
      data: 'synthetic demo customer stand-ins; no real customer records',
      database: 'actual native PostgreSQL; localhost:5549/acdb_integration',
      connectionA: f.infoA,
      connectionB: f.infoB,
      transport: 'production Route Handler called with Request; no TCP HTTP server',
      criterionOverallPass: false,
    }
    try {
      expect(f.infoA.pid).not.toBe(f.infoB.pid)
      expect(f.infoA.server_version).toMatch(/^16\./)
      const routes = createEnterpriseReviewExportRoutes(f.exportDeps)
      const base = `/api/organizations/${ORG_ID}/enterprise/review-exports`
      const command = {
        dataMode: 'demo' as const,
        logicalCommandId: randomUUID(),
        kind: 'portfolio' as const,
        runId: f.portfolio.fixed.id,
        expectedFingerprint: f.portfolio.fixed.document.fingerprint,
        projection: 'full' as const,
        artifactFormat: 'csv' as const,
      }
      const request = (body: object, key = randomUUID()) =>
        new Request(`http://127.0.0.1:3188${base}`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            Origin: 'http://127.0.0.1:3188',
            'Idempotency-Key': key,
          },
          body: JSON.stringify(body),
        })
      const create = (body: object = command, key = randomUUID()) =>
        callRoute(routes.create, request(body, key), { organizationId: ORG_ID })
      const counts = async () =>
        (
          await f.b.query(
            `select
        (select count(*)::int from enterprise_review_export_receipts where portfolio_evaluation_id=$1) receipts,
        (select count(*)::int from enterprise_review_export_artifacts a join enterprise_review_export_receipts r on r.id=a.receipt_id where r.portfolio_evaluation_id=$1) artifacts,
        (select count(*)::int from audit_events where action='enterprise.evaluation_exported' and target_id=$1::text) audits,
        (select count(*)::int from idempotency_keys where route like '%review-exports%' and status='completed' and response_body->'fixed'->>'runId'=$1::text) completed`,
            [command.runId],
          )
        ).rows[0]
      const frozen = async () =>
        (
          await f.b.query('select * from enterprise_portfolio_evaluations where id=$1', [
            command.runId,
          ])
        ).rows
      const saved = async () =>
        (
          await f.b.query(
            'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id where r.portfolio_evaluation_id=$1 order by r.id',
            [command.runId],
          )
        ).rows
      const key = randomUUID(),
        first = await create(command, key)
      expect(first.status, JSON.stringify(first.body)).toBe(201)
      const receipt = first.body as { id: string; contentHash: string }
      const baselineCounts = await counts(),
        historical = await frozen(),
        originalStorage = await saved()
      expect(baselineCounts).toEqual({ receipts: 1, artifacts: 1, audits: 1, completed: 1 })
      expect((await create(command, key)).body).toEqual(first.body)
      expect((await create({ ...command, projection: 'restricted' }, key)).status).toBe(409)
      expect(await counts()).toEqual(baselineCounts)
      findings.baseline = {
        status: first.status,
        counts: baselineCounts,
        receiptId: receipt.id,
        contentHash: receipt.contentHash,
        replay: 'same key same receipt; changed projection same key 409',
      }

      const commands = new EnterpriseReviewExports(f.exportDeps)
      const next = { ...command, scope: f.portfolio.scope, logicalCommandId: randomUUID() }
      const prepared = await commands.prepare(crossContext, next)
      expect(prepared.artifact?.bytes.length).toBeGreaterThan(0)
      await f.reportPermission('denied')
      await expect(commands.commit(crossContext, next, prepared)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
      expect((await create(command, key)).status).toBe(403)
      const download = await routes.download(
        new Request(`http://127.0.0.1:3188${base}/${receipt.id}/download?dataMode=demo`, {
          headers: { Authorization: 'Bearer synthetic-session' },
        }),
        { params: Promise.resolve({ organizationId: ORG_ID, exportId: receipt.id }) },
      )
      expect(download.status).toBe(403)
      expect(await counts()).toEqual(baselineCounts)
      expect(await saved()).toEqual(originalStorage)
      expect(await frozen()).toEqual(historical)
      findings.prepareThenRevoke = {
        result: 'PASS for this narrow case',
        commitError: 'FORBIDDEN',
        replayStatus: 403,
        downloadStatus: 403,
        counts: await counts(),
        fixedRunAndStorageUnchanged: true,
      }

      await f.reportPermission('allowed')
      let actualPdfBytes = 0
      const nativeRenderer = new ChromiumEnterpriseReviewPdfRenderer()
      const renderingRoutes = createEnterpriseReviewExportRoutes({
        ...f.exportDeps,
        pdfRenderer: {
          render: async (report) => {
            const rendered = await nativeRenderer.render(report)
            actualPdfBytes = rendered.bytes.length
            await f.reportPermission('denied')
            return rendered
          },
        },
      })
      const rendererResult = await callRoute(
        renderingRoutes.create,
        request({ ...command, logicalCommandId: randomUUID(), artifactFormat: 'pdf' }),
        { organizationId: ORG_ID },
      )
      expect(actualPdfBytes).toBeGreaterThan(1000)
      expect(rendererResult.status).toBe(403)
      expect(await counts()).toEqual(baselineCounts)
      expect(await saved()).toEqual(originalStorage)
      expect(await frozen()).toEqual(historical)
      findings.actualRendererThenRevoke = {
        result: 'PASS for this narrow case',
        renderer: 'actual local ChromiumEnterpriseReviewPdfRenderer',
        pdfBytes: actualPdfBytes,
        routeStatus: rendererResult.status,
        counts: await counts(),
        noPartialStorage: true,
      }

      await f.reportPermission('allowed')
      const liveInput = { ...next, logicalCommandId: randomUUID() }
      const livePrepared = await commands.prepare(crossContext, liveInput)
      let rightsCommittedBeforeACommit = false
      // A establishes repeatable-read snapshot via production current access query; B commits independently before A commit().
      const liveReceipt = await f.exportUow.writeSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: crossContext.actor,
          organizationId: ORG_ID,
          action: 'enterprise.read',
        })
        await f.reportPermission('denied')
        rightsCommittedBeforeACommit = true
        return commands.commit(crossContext, liveInput, livePrepared, tx)
      })
      expect(rightsCommittedBeforeACommit).toBe(true)
      expect(liveReceipt.id).toBeTruthy()
      const afterLive = await counts()

      await expect(
        commands.read(crossContext, f.portfolio.scope, liveReceipt.id),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(await frozen()).toEqual(historical)
      findings.liveWriteSnapshotRace = {
        result: 'FAIL acceptance expectation: A stored full output after B revocation committed',
        timing:
          'A native production writeSnapshot repeatable-read established; B saves rights revision and commits; A production commit executes in existing tx',
        expected: 'FORBIDDEN with no new receipt/artifact/export audit',
        actual:
          'full receipt/artifact/export audit committed from earlier repeatable-read rights snapshot',
        receiptId: liveReceipt.id,
        counts: afterLive,
        subsequentFreshRead: 'FORBIDDEN',
        historicalFixedRunUnchanged: true,
        routeIdempotency:
          'UNRUN for live race; direct use-case commit has no route completed idempotency write',
        limitation:
          'test injects barrier before commit inside supported write ports; no production routes, migrations or locks changed',
      }
      findings.unrun = [
        'real customer data/effect',
        'external sharing',
        'expiry and source correction matrix',
        'TCP HTTP on PostgreSQL',
        'full criterion acceptance matrices',
        'live race inside actual HTTP route idempotency reservation',
      ]
      // 회수 commit 뒤 신규 저장 금지라는 수용 계약을 검사한다. 현재 제품 결함은 RED로 보존한다.
      expect(afterLive).toEqual(baselineCounts)
    } catch (error) {
      findings[findings.liveWriteSnapshotRace ? 'acceptanceAssertionFailure' : 'harnessError'] =
        error instanceof Error ? { name: error.name, message: error.message } : String(error)
      throw error
    } finally {
      const folder = 'docs/operations/enterprise-ai-economics/evidence-acceptance-v1-v2'
      await mkdir(folder, { recursive: true })
      await writeFile(
        `${folder}/evidence-pg-findings.json`,
        JSON.stringify(findings, null, 2) + '\n',
      )
      await f.close()
    }
  }, 120000)
})
