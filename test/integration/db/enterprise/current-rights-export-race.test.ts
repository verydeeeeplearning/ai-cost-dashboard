import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { createRightsGuardPg } from '../../../support/enterprise-rights-guard-pg'
import { crossContext } from '../../../support/enterprise-ui-export-fixture'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const enabled = process.env.ENTERPRISE_RIGHTS_GUARD_NATIVE_PG === '1'
/** 두 실제 PostgreSQL 연결의 관측이다. 전체 acceptance 기준을 PASS로 승격하지 않는다. */
describe.skipIf(!enabled)('정식 PG 두 연결 · 현재 권리 head 잠금과 출력 저장', () => {
  it('B 회수 commit이 먼저인 경우 fresh snapshot으로 재검사하고 모든 출력 저장을 rollback한다', async () => {
    const f = await createRightsGuardPg()
    const findings: Record<string, unknown> = {
      data: 'synthetic demo customer stand-ins; no real customer records',
      database: 'actual native PostgreSQL; localhost:5551/acdb_rights_guard',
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
      let attempts = 0
      await expect(
        f.exportUow.writeSnapshot(async (tx) => {
          attempts++
          await tx.currentAccess.requireReadAccess({
            actor: crossContext.actor,
            organizationId: ORG_ID,
            action: 'enterprise.read',
          })
          if (!rightsCommittedBeforeACommit) {
            await f.reportPermission('denied')
            rightsCommittedBeforeACommit = true
          }
          return commands.commit(crossContext, liveInput, livePrepared, tx)
        }),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(rightsCommittedBeforeACommit).toBe(true)
      expect(attempts).toBe(2)
      const afterLive = await counts()
      expect(await saved()).toEqual(originalStorage)
      expect(await frozen()).toEqual(historical)
      findings.liveWriteSnapshotRace = {
        result:
          'PASS scoped repair: B revocation commits first; A old snapshot conflicts; fresh retry is FORBIDDEN',
        attempts,
        timing:
          'A establishes repeatable-read snapshot; B rights head update commits; A locks that head and receives40001; the complete write callback retries in a fresh transaction',
        expected: 'FORBIDDEN with no new receipt/artifact/export audit/completed key',
        actual: 'FORBIDDEN; receipt/artifact/export audit/completed key remain at baseline',
        counts: afterLive,
        historicalFixedRunAndStorageUnchanged: true,
        routeIdempotency:
          'UNRUN for this direct use-case barrier; existing route retry tests remain separate',
      }
      // The opposite order: A has guarded the current source head. B must not revoke
      // between that check and A's atomic insert. A commits first, then B can commit.
      await f.reportPermission('allowed')
      const firstInput = { ...next, logicalCommandId: randomUUID() }
      const firstPrepared = await commands.prepare(crossContext, firstInput)
      let blockedRevocation = false
      const firstReceipt = await f.exportUow.writeSnapshot(async (tx) => {
        const repository = tx.reviewExports
        return commands.commit(crossContext, firstInput, firstPrepared, {
          ...tx,
          reviewExports: {
            getById: repository.getById.bind(repository),
            getByCommand: repository.getByCommand.bind(repository),
            insert: async (stored) => {
              await f.b.query("set lock_timeout = '200ms'")
              try {
                await f.reportPermission('denied')
                throw new Error('B must wait while A holds the current rights head')
              } catch (error) {
                const e = error as { code?: string; cause?: { code?: string } }
                expect(e.cause?.code ?? e.code).toBe('55P03')
                blockedRevocation = true
              } finally {
                await f.b.query("set lock_timeout = '0'")
              }
              return repository.insert(stored)
            },
          },
        })
      })
      expect(blockedRevocation).toBe(true)
      expect(firstReceipt.id).toBeTruthy()
      const beforeLaterRevoke = await counts()
      expect(beforeLaterRevoke).toEqual({ receipts: 2, artifacts: 2, audits: 2, completed: 1 })
      await f.reportPermission('denied')
      await expect(
        commands.read(crossContext, f.portfolio.scope, firstReceipt.id),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
      expect(await counts()).toEqual(beforeLaterRevoke)
      expect(await frozen()).toEqual(historical)
      findings.guardedStoreThenRevoke = {
        result:
          'PASS scoped linearization: A guarded first; B lock timeout55P03; A commits output before B revokes',
        lockTimeoutMs: 200,
        blockedRevocation,
        receiptId: firstReceipt.id,
        counts: beforeLaterRevoke,
        laterFreshRead: 'FORBIDDEN',
        historicalFixedRunUnchanged: true,
      }
      // Real defineMutationRoute -> reserve -> supported UoW. The barrier is inside
      // the actual reserved business transaction, before its handle callback.
      await f.reportPermission('allowed')
      let reservedRevoked = false
      let routeAttempts = 0
      const reservedRoutes = createEnterpriseReviewExportRoutes({
        ...f.exportDeps,
        idempotency: {
          ...f.exportDeps.idempotency,
          unitOfWork: {
            run: (work) =>
              f.exportUow.run(async (tx) => {
                routeAttempts++
                await tx.currentAccess.requireReadAccess({
                  actor: crossContext.actor,
                  organizationId: ORG_ID,
                  action: 'enterprise.read',
                })
                if (!reservedRevoked) {
                  await f.reportPermission('denied')
                  reservedRevoked = true
                }
                return work(tx)
              }),
          },
        },
      })
      const reservedKey = randomUUID()
      const reservedResponse = await callRoute(
        reservedRoutes.create,
        request({ ...command, logicalCommandId: randomUUID() }, reservedKey),
        { organizationId: ORG_ID },
      )
      findings.routeReservationRace = {
        responseStatus: reservedResponse.status,
        attempts: routeAttempts,
        counts: await counts(),
        expected: '403 after a complete40001 retry; no new output/audit/success key',
        transport: 'actual production Route Handler with Request; no TCP HTTP server',
      }
      expect(reservedRevoked).toBe(true)
      expect(reservedResponse.status).toBe(403)
      expect(routeAttempts).toBe(2)
      expect(await counts()).toEqual(beforeLaterRevoke)
      const rejectedKey = (
        await f.b.query(
          'select status,response_status,response_body from idempotency_keys where key=$1',
          [reservedKey],
        )
      ).rows[0]
      expect(rejectedKey?.response_status).toBe(403)
      expect(rejectedKey?.response_body.code).toBe('FORBIDDEN')
      expect(await frozen()).toEqual(historical)
      await f.reportPermission('allowed')
      const memberInput = { ...next, logicalCommandId: randomUUID() }
      const memberPrepared = await commands.prepare(crossContext, memberInput)
      let membershipRemoved = false
      let memberAttempts = 0
      await expect(
        f.exportUow.writeSnapshot(async (tx) => {
          memberAttempts++
          await tx.currentAccess.requireReadAccess({
            actor: crossContext.actor,
            organizationId: ORG_ID,
            action: 'enterprise.read',
          })
          if (!membershipRemoved) {
            await f.b.query('delete from memberships where organization_id=$1 and user_id=$2', [
              ORG_ID,
              USER_ID,
            ])
            membershipRemoved = true
          }
          return commands.commit(crossContext, memberInput, memberPrepared, tx)
        }),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      expect(memberAttempts).toBe(2)
      expect(membershipRemoved).toBe(true)
      expect(await counts()).toEqual(beforeLaterRevoke)
      expect(await frozen()).toEqual(historical)
      findings.membershipRemovalRace = {
        result:
          'PASS scoped repair: B membership removal commits first; A old locking snapshot conflicts; fresh retry hides target with NOT_FOUND',
        attempts: memberAttempts,
        counts: await counts(),
        data: 'synthetic identity in this dedicated local DB',
      }
      findings.unrun = [
        'real customer data/effect',
        'external sharing',
        'expiry and source correction matrix',
        'TCP HTTP on PostgreSQL',
        'full criterion acceptance matrices',
      ]
      // The original RED is retained separately; the repaired guard must preserve baseline storage.
      expect(afterLive).toEqual(baselineCounts)
    } catch (error) {
      findings[findings.liveWriteSnapshotRace ? 'acceptanceAssertionFailure' : 'harnessError'] =
        error instanceof Error ? { name: error.name, message: error.message } : String(error)
      throw error
    } finally {
      const folder = '.data/rights-guard-verification'
      await mkdir(folder, { recursive: true })
      await writeFile(
        `${folder}/evidence-pg-findings.json`,
        JSON.stringify(findings, null, 2) + '\n',
      )
      await f.close()
    }
  }, 120000)
})
