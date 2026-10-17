import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { drizzle as pgliteDrizzle } from 'drizzle-orm/pglite'
import { drizzle as postgresDrizzle } from 'drizzle-orm/node-postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { EnterpriseTransactionalPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { StoredSupplyChainEvaluation } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import {
  createEnterpriseTestPglite,
  enterpriseTestArtifactDirectory,
} from '../../../support/enterprise-test-storage'
import {
  createDecisionWorkflowPostgres,
  postgresBarrier,
  waitForPostgresLock,
} from '../../../support/decision-workflow-postgres'
import {
  createSupplyChainPersistenceFixture,
  completeSupplyChainPersistenceJob,
  freezeSupplyChainPersistenceJob,
  supplyChainPersistenceServices,
  supplyChainCaseRevisionFields,
} from '../../../support/supply-chain-persistence-fixture'
import { callRoute, type RouteResponse } from '../../../support/http'

const owned = vi.hoisted(() => ({
  postgres: false,
  databases: [] as Awaited<ReturnType<typeof createDecisionWorkflowPostgres>>[],
}))
vi.mock('../../../support/db', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../support/db')>()
  return {
    ...original,
    createTestDatabase: async (onQuery?: (query: string) => void) => {
      if (!owned.postgres) return original.createTestDatabase(onQuery)
      const database = await createDecisionWorkflowPostgres(onQuery)
      owned.databases.push(database)
      return database
    },
  }
})
afterEach(async () => {
  vi.restoreAllMocks()
  owned.postgres = false
  for (const database of owned.databases.splice(0)) await database.close()
})

const passphrase = 'synthetic-token-supply-chain-backup-only-2026'
type Fixture = Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>
function servicesAt(f: Fixture, database: PlatformDatabase) {
  const diagnostics: Record<string, unknown>[] = []
  const unitOfWork = new DrizzleEnterpriseUnitOfWork(database, () =>
    f.fixture.context.now.toISOString(),
  )
  const deps = {
    ...f.deps,
    log: (line: string) => {
      const value = JSON.parse(line) as Record<string, unknown>
      diagnostics.push(
        Object.fromEntries(
          ['status', 'errorCode', 'errorName', 'dbCode', 'dbKind']
            .filter((key) => value[key] !== undefined)
            .map((key) => [key, value[key]]),
        ),
      )
    },
    unitOfWork,
    idempotency: {
      ...f.deps.idempotency,
      unitOfWork,
      store: new DrizzleIdempotencyStore(database),
      hasher: f.deps.hasher,
    },
  }
  return { unitOfWork, deps, diagnostics, ...supplyChainPersistenceServices(deps) }
}

const createRestoredStorage = () =>
  createEnterpriseTestPglite('tsc-backup-restored', { durable: true })
it('실제 결과2·고정·선택·capture 원문을 복원하고 원래 receipt와 현재 권리를 다시 검사합니다', async () => {
  const f = await createSupplyChainPersistenceFixture()
  let restored: Awaited<ReturnType<typeof createRestoredStorage>> | undefined
  try {
    const completed = await completeSupplyChainPersistenceJob(f)
    const { frozen, freezeKey } = await freezeSupplyChainPersistenceJob(f, completed)
    expect(frozen.document.inputManifest.input.scenarioSelection).toBe('explicit')
    expect(frozen.document.inputManifest.input.scenarioIds).toEqual([f.registered.scenarioId])
    expect(frozen.document.result.sourceManifest.capacity?.[0]?.sourceHash).toBe(
      f.registered.sourceHash,
    )
    const current = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evaluations.getCurrentDecisionRecord(f.scope, f.caseId),
    )
    const recordKey = randomUUID()
    const recordBody = {
      dataMode: 'demo',
      contractVersion: 'token-supply-chain/1',
      expectedCaseRevisionId: f.view.revision.id,
      expectedCurrentDecisionRecordId: current?.id ?? null,
      evaluationRunId: frozen.id,
      selectionType: 'defer',
      selectedAlternativeRevisionId: null,
      reason: '합성 선언의 미확인 품질을 확인합니다.',
      conditions: [],
    }
    const recordResponse = await callRoute(
      createEnterpriseDecisionRoutes(f.deps).decisionRecord,
      f.fixture.f.request(`${f.base}/decisions`, 'POST', recordBody, recordKey),
      f.params,
    )
    expect(recordResponse.status).toBe(201)
    const archive = await createPgliteBackup(f.fixture.f.database.client, passphrase)
    const payload = decryptBackup(archive, passphrase)
    const directory = enterpriseTestArtifactDirectory('tsc-backup-restore')
    await mkdir(directory, { recursive: true })
    await writeFile(join(directory, 'registered-source-backup.aicdb'), archive, { flag: 'wx' })
    expect(await restoreBackup(archive, passphrase)).toEqual(payload.snapshot)
    restored = await createRestoredStorage()
    await restored.client.exec('DROP SCHEMA public')
    await restored.client.exec(
      payload.sql.replace(/^\\(?:unrestrict|restrict)\b[^\r\n]*(?:\r?\n|$)/gm, ''),
    )
    await restored.client.exec('SET search_path TO public,drizzle')
    const restoredClient = restored.client
    const restarted = servicesAt(f, pgliteDrizzle({ client: restoredClient }))
    const snapshot = async () =>
      decryptBackup(await createPgliteBackup(restoredClient, passphrase), passphrase).snapshot
    expect(await snapshot()).toEqual(payload.snapshot)
    const before = await snapshot()
    const read = await restarted.services.readSupplyChain.execute(f.fixture.context, {
      scope: f.scope,
      caseId: f.caseId,
      evaluationRunId: frozen.id,
    })
    expect(canonicalJson(read)).toBe(canonicalJson(frozen))
    const job = await restarted.services.jobs.read(
      f.fixture.context,
      f.scope,
      completed.queued.jobId,
    )
    expect(canonicalJson(job.result)).toBe(canonicalJson(completed.result))
    const enqueueReplay = await callRoute(
      restarted.routes.supplyChainAnalyses,
      f.fixture.f.request(`${f.base}/supply-chain-analyses`, 'POST', f.body, completed.enqueueKey),
      f.params,
    )
    expect(enqueueReplay.status).toBe(202)
    expect((enqueueReplay.body as DecisionAnalysisJobView).jobId).toBe(completed.queued.jobId)
    const freezeReplay = await callRoute(
      restarted.routes.supplyChainFreeze,
      f.fixture.f.request(
        `${f.base}/evaluations/workflow/supply-chain`,
        'POST',
        completed.freezeBody,
        freezeKey,
      ),
      f.params,
    )
    expect(freezeReplay.status).toBe(201)
    expect(freezeReplay.body).toEqual(frozen)
    const recordReplay = await callRoute(
      createEnterpriseDecisionRoutes(restarted.deps).decisionRecord,
      f.fixture.f.request(`${f.base}/decisions`, 'POST', recordBody, recordKey),
      f.params,
    )
    expect(recordReplay.status).toBe(201)
    expect(recordReplay.body).toEqual(recordResponse.body)
    const context = f.registered.source.context
    const originals = await restarted.unitOfWork.readSnapshot(async (tx) => ({
      old: await tx.evaluations.getWorkflowById(f.scope, f.old.id),
      evidence: await tx.evidence.getEvidence(context, f.registered.evidence.id),
      capture: await tx.evidence.getCapture(context, f.registered.capture.id),
      bytes: await tx.evidence.readCaptureBytes(
        context,
        f.registered.capture.id,
        f.fixture.context.now.toISOString(),
      ),
    }))
    expect(JSON.stringify(originals.old)).toBe(f.oldBytes)
    expect(originals.evidence).toEqual(f.registered.evidence)
    expect(originals.capture).toEqual(f.registered.capture)
    expect(originals.bytes).toEqual(f.registered.bytes)
    expect(await snapshot()).toEqual(before)
    await restarted.unitOfWork.writeSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl(context, f.registered.source.id)
      if (!control?.currentRightsRevisionId)
        throw new Error('복원한 source 권리 head가 필요합니다.')
      const prior = await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
      if (!prior) throw new Error('복원한 source 권리 개정이 필요합니다.')
      const value = {
        ...prior,
        id: randomUUID(),
        parentRevisionId: prior.id,
        revisionNo: prior.revisionNo + 1,
        permissions: { ...prior.permissions, read: 'denied' as const, process: 'denied' as const },
      }
      const revision = { ...value, payloadHash: await enterpriseRevisionHash(value, f.deps.hasher) }
      expect(
        await tx.evidence.saveRightsRevision(context, {
          revision,
          expectedRevisionId: prior.id,
          expectedGeneration: control.rightsGeneration,
        }),
      ).toBe(true)
    })
    const revoked = await snapshot()
    const currentRights = await restarted.unitOfWork.readSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl(context, f.registered.source.id)
      if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head가 필요합니다.')
      const rights = await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
      if (!rights) throw new Error('현재 권리 개정이 필요합니다.')
      return { control, rights }
    })
    expect(currentRights.control.state).toBe('available')
    expect(currentRights.rights.id).not.toBe(f.registered.rights.id)
    for (const purpose of ['read', 'process'] as const)
      expect(
        decideEnterpriseSourceUse(
          currentRights.rights,
          purpose,
          f.fixture.context.now.toISOString(),
        ),
      ).toEqual({ allowed: false, reason: 'denied' })
    await expect(
      restarted.unitOfWork.readSnapshot((tx) =>
        tx.evidence.requireCurrentRights(
          context,
          f.registered.source.id,
          ['read'],
          f.fixture.context.now.toISOString(),
        ),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    await expect(
      restarted.services.readSupplyChain.execute(f.fixture.context, {
        scope: f.scope,
        caseId: f.caseId,
        evaluationRunId: frozen.id,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const deniedReplay = await callRoute(
      restarted.routes.supplyChainFreeze,
      f.fixture.f.request(
        `${f.base}/evaluations/workflow/supply-chain`,
        'POST',
        completed.freezeBody,
        freezeKey,
      ),
      f.params,
    )
    expect(deniedReplay.status).toBe(422)
    expect(deniedReplay.body).toMatchObject({ code: 'VALIDATION_BLOCKED', retryable: false })
    expect(await snapshot()).toEqual(revoked)
    expect(
      await restarted.unitOfWork.readSnapshot((tx) => {
        if (!tx.evaluations.getSupplyChainById) throw new Error('새 고정 reader가 필요합니다.')
        return tx.evaluations.getSupplyChainById(f.scope, frozen.id)
      }),
    ).toEqual(frozen)
    await writeFile(
      join(directory, 'verified-boundaries.json'),
      JSON.stringify(
        {
          fixture: 'synthetic',
          frozenFingerprint: frozen.document.fingerprint,
          originalCaptureHash: f.registered.sourceHash,
          resultVersion: completed.result.version,
          legacyBytesPreserved: true,
          sameReceiptNoWrites: true,
          currentRightsRevocationDenied: true,
          restoredSnapshot: payload.snapshot,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    )
  } finally {
    await restored?.close()
    await f.close()
  }
}, 120_000)

describe.skipIf(!process.env.ENTERPRISE_TEST_POSTGRES_PORT)(
  '실제 격리 PostgreSQL의 새 명령 저장 경쟁',
  () => {
    it('서로 다른 연결의 동일 N06·N07 key와 case CAS가 중복·부분 쓰기를 남기지 않습니다', async () => {
      owned.postgres = true
      const f = await createSupplyChainPersistenceFixture()
      const native = owned.databases.at(-1)
      if (!native) throw new Error('실제 격리 PostgreSQL이 필요합니다.')
      const a = await native.pool.connect(),
        b = await native.pool.connect()
      const sideA = servicesAt(f, postgresDrizzle({ client: a })),
        sideB = servicesAt(f, postgresDrizzle({ client: b }))
      const counts = async () =>
        (
          await native.pool.query(`select
      (select count(*)::int from enterprise_workflow_records where kind='analysis_job') jobs,
      (select count(*)::int from enterprise_workflow_revisions where kind='analysis_job') revisions,
      (select count(*)::int from enterprise_decision_evaluations) evaluations,
      (select count(*)::int from enterprise_decision_evaluation_alternatives) "evaluationLinks",
      (select count(*)::int from enterprise_decision_case_revisions) cases,
      (select count(*)::int from enterprise_decision_alternative_revisions) alternatives,
      (select count(*)::int from audit_events) audits`)
        ).rows[0]
      const initial = await counts()
      const arm = (
        gate: (tx: EnterpriseTransactionalPorts, pause: () => Promise<void>) => void,
      ) => {
        const written = postgresBarrier(),
          release = postgresBarrier()
        const original = sideA.unitOfWork.writeSnapshot.bind(sideA.unitOfWork)
        const spy = vi
          .spyOn(sideA.unitOfWork, 'writeSnapshot')
          .mockImplementation(
            async <T>(work: (tx: EnterpriseTransactionalPorts) => Promise<T>): Promise<T> =>
              original(async (tx) => {
                gate(tx, async () => {
                  written.resolve()
                  await release.promise
                })
                return work(tx)
              }),
          )
        return { written, release, spy }
      }
      const key = randomUUID()
      const enqueue = (side: typeof sideA) =>
        callRoute(
          side.routes.supplyChainAnalyses,
          f.fixture.f.request(`${f.base}/supply-chain-analyses`, 'POST', f.body, key),
          f.params,
        )
      let active: { release: ReturnType<typeof postgresBarrier> } | undefined
      const pending: Promise<unknown>[] = []
      try {
        const pidA = (await a.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid
        const pidB = (await b.query<{ pid: number }>('select pg_backend_pid() pid')).rows[0]!.pid
        expect(pidA).not.toBe(pidB)
        const waitForPendingLock = (stage: string, request: Promise<RouteResponse>) =>
          Promise.race([
            waitForPostgresLock(native.pool, pidB),
            request.then((response) => {
              const code =
                response.body !== null &&
                typeof response.body === 'object' &&
                'code' in response.body
                  ? response.body.code
                  : null
              throw new Error(
                JSON.stringify({
                  stage,
                  pidA,
                  pidB,
                  outcome: 'http_completed_before_lock',
                  status: response.status,
                  code,
                  diagnostics: sideB.diagnostics.slice(-2),
                }),
              )
            }),
          ])
        const queuedGate = arm((tx, pause) => {
          const insert = tx.workflow!.insert.bind(tx.workflow)
          tx.workflow!.insert = async (identity) => {
            await insert(identity)
            if (identity.kind === 'analysis_job') await pause()
          }
        })
        active = queuedGate
        const first = enqueue(sideA)
        pending.push(first)
        await Promise.race([
          queuedGate.written.promise,
          first.then(() => {
            throw new Error('N06 저장 barrier를 확인하지 못했습니다.')
          }),
        ])
        const second = enqueue(sideB)
        pending.push(second)
        await waitForPendingLock('N06', second)
        queuedGate.release.resolve()
        const firstResponse = await first,
          secondResponse = await second
        queuedGate.spy.mockRestore()
        expect(firstResponse.status).toBe(202)
        expect([202, 503]).toContain(secondResponse.status)
        const replay = secondResponse.status === 503 ? await enqueue(sideB) : secondResponse
        expect(replay.status).toBe(202)
        const job = firstResponse.body as DecisionAnalysisJobView
        expect((replay.body as DecisionAnalysisJobView).jobId).toBe(job.jobId)
        const afterQueue = await counts()
        expect(afterQueue.jobs - initial.jobs).toBe(1)
        expect(afterQueue.revisions - initial.revisions).toBe(1)
        const completed = await completeSupplyChainPersistenceJob(f, sideB, key)
        const freezeKey = randomUUID()
        const freeze = (side: typeof sideA) =>
          callRoute(
            side.routes.supplyChainFreeze,
            f.fixture.f.request(
              `${f.base}/evaluations/workflow/supply-chain`,
              'POST',
              completed.freezeBody,
              freezeKey,
            ),
            f.params,
          )
        const beforeFreeze = await counts()
        let uncommittedFrozen: StoredSupplyChainEvaluation | undefined
        const frozenGate = arm((tx, pause) => {
          const insert = tx.evaluations.insertSupplyChain?.bind(tx.evaluations)
          if (!insert) throw new Error('새 고정 writer가 필요합니다.')
          tx.evaluations.insertSupplyChain = async (value) => {
            await insert(value)
            uncommittedFrozen = value
            await pause()
          }
        })
        active = frozenGate
        const freezing = freeze(sideA)
        pending.push(freezing)
        await Promise.race([
          frozenGate.written.promise,
          freezing.then(() => {
            throw new Error('N07 저장 barrier를 확인하지 못했습니다.')
          }),
        ])
        const duplicate = freeze(sideB)
        pending.push(duplicate)
        const duplicateResponse = await duplicate
        expect(duplicateResponse.status).toBe(409)
        expect(duplicateResponse.body).toMatchObject({
          code: 'IDEMPOTENCY_KEY_IN_PROGRESS',
          retryable: true,
        })
        if (!uncommittedFrozen) throw new Error('첫 N07의 미커밋 고정 자료가 필요합니다.')
        expect(
          (
            await native.pool.query('select id from enterprise_decision_evaluations where id=$1', [
              uncommittedFrozen.id,
            ])
          ).rows,
        ).toEqual([])
        expect(await counts()).toEqual(beforeFreeze)
        frozenGate.release.resolve()
        const frozenResponse = await freezing
        frozenGate.spy.mockRestore()
        expect(frozenResponse.status).toBe(201)
        const afterFirstFreeze = await counts()
        const frozenReplay = await freeze(sideB)
        expect(frozenReplay.status).toBe(201)
        expect(frozenReplay.body).toEqual(frozenResponse.body)
        expect(await counts()).toEqual(afterFirstFreeze)
        const beforeEdit = await counts()
        expect(beforeEdit.evaluations - initial.evaluations).toBe(1)
        expect(beforeEdit.evaluationLinks - beforeFreeze.evaluationLinks).toBe(
          f.view.alternatives.length,
        )
        expect(beforeEdit.audits - beforeFreeze.audits).toBe(1)
        const fields = supplyChainCaseRevisionFields(f.view)
        const revise = (side: typeof sideA, purpose: string) =>
          side.services.decisions.revise(f.fixture.context, {
            scope: f.scope,
            caseId: f.caseId,
            expectedRevisionId: f.view.revision.id,
            expectedGeneration: f.view.decisionCase.generation,
            fields: { ...fields, purpose },
            logicalCommandId: randomUUID(),
          })
        const caseGate = arm((tx, pause) => {
          const save = tx.cases.saveRevision.bind(tx.cases)
          tx.cases.saveRevision = async (scope, input) => {
            const saved = await save(scope, input)
            if (saved) await pause()
            return saved
          }
        })
        active = caseGate
        const editing = revise(sideA, '첫 연결의 합성 재검토')
        pending.push(editing)
        await Promise.race([
          caseGate.written.promise,
          editing.then(() => {
            throw new Error('case CAS 저장 barrier를 확인하지 못했습니다.')
          }),
        ])
        const stale = revise(sideB, '두 번째 연결의 오래된 합성 재검토').then(
          (value) => ({ ok: true as const, value }),
          (error) => ({ ok: false as const, error: error as { code?: string } }),
        )
        pending.push(stale)
        await waitForPostgresLock(native.pool, pidB)
        caseGate.release.resolve()
        const edited = await editing,
          rejected = await stale
        caseGate.spy.mockRestore()
        expect(rejected).toMatchObject({ ok: false, error: { code: 'STALE_REVISION' } })
        const afterEdit = await counts()
        expect(afterEdit.cases - beforeEdit.cases).toBe(1)
        expect(afterEdit.alternatives - beforeEdit.alternatives).toBe(f.view.alternatives.length)
        expect(afterEdit.audits - beforeEdit.audits).toBe(1)
        expect(
          (
            await sideB.services.decisions.read(f.fixture.context, {
              scope: f.scope,
              caseId: f.caseId,
            })
          ).revision.id,
        ).toBe(edited.revision.id)
        expect(
          (frozenResponse.body as StoredSupplyChainEvaluation).document.inputManifest.receipt.jobId,
        ).toBe(job.jobId)
      } finally {
        active?.release.resolve()
        await Promise.allSettled(pending)
        a.release()
        b.release()
        await f.close()
      }
    }, 120_000)
  },
)
