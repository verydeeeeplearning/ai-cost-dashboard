import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { createEvidenceAcceptancePg } from '../../../support/enterprise-evidence-acceptance-pg'
import { crossContext } from '../../../support/enterprise-ui-export-fixture'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'

const enabled = process.env.ENTERPRISE_EVIDENCE_NATIVE_PG === '1'
/** 기존 EE-DATA-10 반례와 같은 두 실제 연결·제품 writer를 사용한다. B는 한 번만 commit한다. */
describe.skipIf(!enabled)('권리 writer 수리 후 독립 native PG 재검증', () => {
  it('A snapshot 뒤 B 권리 회수가 commit되면 새 snapshot에서 거부하고 출력·감사·성공 key를 남기지 않습니다', async () => {
    const f = await createEvidenceAcceptancePg()
    const proof: Record<string, unknown> = {
      productBase: '4100210013e64103328e4c6eef8b3bf8d2f8f419',
      appliedOwnerFix: '8b692ba9f76935ea76950640252714dd51396938',
      verificationHead: 'b40be4c1063eae21d8d5757efe581bec4d72489e',
      data: 'synthetic demo; canonical source/capture/captureRights/evidence/applicability',
      database: 'actual PostgreSQL on this verifier localhost:5549/acdb_integration',
      connectionA: f.infoA,
      connectionB: f.infoB,
      transport:
        'production Route Handler with Request; live race inside production writeSnapshot; no TCP HTTP',
      criterionOverallPass: false,
    }
    try {
      expect(f.infoA.pid).not.toBe(f.infoB.pid)
      expect(f.infoA.server_version).toMatch(/^16\./)
      const routes = createEnterpriseReviewExportRoutes(f.exportDeps)
      const base = '/api/organizations/' + ORG_ID + '/enterprise/review-exports'
      const input = {
        dataMode: 'demo' as const,
        logicalCommandId: randomUUID(),
        kind: 'portfolio' as const,
        runId: f.portfolio.fixed.id,
        expectedFingerprint: f.portfolio.fixed.document.fingerprint,
        projection: 'full' as const,
        artifactFormat: 'csv' as const,
      }
      const key = randomUUID()
      const request = (command: object, idempotencyKey: string) =>
        new Request('http://127.0.0.1:3188' + base, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            Origin: 'http://127.0.0.1:3188',
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(command),
        })
      const first = await callRoute(routes.create, request(input, key), { organizationId: ORG_ID })
      expect(first.status, JSON.stringify(first.body)).toBe(201)
      const receipt = first.body as { id: string; contentHash: string }
      expect(
        (await callRoute(routes.create, request(input, key), { organizationId: ORG_ID })).body,
      ).toEqual(first.body)
      const counts = async () =>
        (
          await f.b.query(
            `select
          (select count(*)::int from enterprise_review_export_receipts where portfolio_evaluation_id=$1) receipts,
          (select count(*)::int from enterprise_review_export_artifacts a join enterprise_review_export_receipts r on r.id=a.receipt_id where r.portfolio_evaluation_id=$1) artifacts,
          (select count(*)::int from audit_events where action='enterprise.evaluation_exported' and target_id=$1::text) audits,
          (select count(*)::int from idempotency_keys where route like '%review-exports%' and status='completed' and response_body->'fixed'->>'runId'=$1::text) completed`,
            [input.runId],
          )
        ).rows[0]
      const storage = async () =>
        (
          await f.b.query(
            'select r.payload,r.payload_hash,a.artifact_base64 from enterprise_review_export_receipts r join enterprise_review_export_artifacts a on a.receipt_id=r.id where r.portfolio_evaluation_id=$1 order by r.id',
            [input.runId],
          )
        ).rows
      const fixed = async () =>
        (
          await f.b.query('select * from enterprise_portfolio_evaluations where id=$1', [
            input.runId,
          ])
        ).rows
      const before = { counts: await counts(), storage: await storage(), fixed: await fixed() }
      expect(before.counts).toEqual({ receipts: 1, artifacts: 1, audits: 1, completed: 1 })
      const commands = new EnterpriseReviewExports(f.exportDeps)
      const next = { ...input, scope: f.portfolio.scope, logicalCommandId: randomUUID() }
      const prepared = await commands.prepare(crossContext, next)
      expect(prepared.artifact?.bytes.length).toBeGreaterThan(0)
      let attempts = 0
      let revocationCommitted = false
      const timeline: { event: string; attempt: number; at: string }[] = []
      const commit = f.exportUow.writeSnapshot(async (tx) => {
        attempts++
        await tx.currentAccess.requireReadAccess({
          actor: crossContext.actor,
          organizationId: ORG_ID,
          action: 'enterprise.read',
        })
        timeline.push({
          event: 'A repeatable-read snapshot established',
          attempt: attempts,
          at: new Date().toISOString(),
        })
        if (!revocationCommitted) {
          const denied = await f.reportPermission('denied')
          revocationCommitted = true
          proof.revocationRevision = { id: denied.id, hash: denied.payloadHash }
          timeline.push({
            event: 'B independent source rights commit',
            attempt: attempts,
            at: new Date().toISOString(),
          })
        }
        return commands.commit(crossContext, next, prepared, tx)
      })
      await expect(commit).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(revocationCommitted).toBe(true)
      expect(attempts).toBe(2)
      const after = { counts: await counts(), storage: await storage(), fixed: await fixed() }
      expect(after).toEqual(before)
      const replay = await callRoute(routes.create, request(input, key), { organizationId: ORG_ID })
      const fresh = await callRoute(
        routes.create,
        request({ ...input, logicalCommandId: randomUUID() }, randomUUID()),
        { organizationId: ORG_ID },
      )
      const download = await routes.download(
        new Request('http://127.0.0.1:3188' + base + '/' + receipt.id + '/download?dataMode=demo', {
          headers: { Authorization: 'Bearer synthetic-session' },
        }),
        { params: Promise.resolve({ organizationId: ORG_ID, exportId: receipt.id }) },
      )
      expect([replay.status, fresh.status, download.status]).toEqual([403, 403, 403])
      expect(await counts()).toEqual(before.counts)
      expect(await storage()).toEqual(before.storage)
      expect(await fixed()).toEqual(before.fixed)
      proof.result = 'PASS same counterexample closed'
      proof.liveRace = {
        expected: 'FORBIDDEN; zero new receipt/artifact/export-audit/success key',
        error: 'FORBIDDEN',
        attempts,
        independentBCommits: 1,
        before: before.counts,
        after: after.counts,
        timeline,
      }
      proof.freshAccess = { replay: replay.status, create: fresh.status, download: download.status }
      proof.historicalStorageAndFixedRunUnchanged = true
      proof.remaining = [
        'native HTTP reservation race independently unrun',
        'other mutation native races unrun',
        'real customer data deferred',
        'full EE-DATA-10 matrix incomplete',
      ]
    } catch (error) {
      proof.result = 'FAIL'
      proof.error =
        error instanceof Error ? { name: error.name, message: error.message } : String(error)
      throw error
    } finally {
      const folder = '.data/evidence-acceptance-v1-v2-followup/native-postfix'
      await mkdir(folder, { recursive: true })
      await writeFile(
        folder + '/independent-postfix-findings.json',
        JSON.stringify(proof, null, 2) + '\n',
      )
      await f.close()
    }
  }, 120000)
})
