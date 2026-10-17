import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/pglite'
import { expect } from 'vitest'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import {
  createEnterpriseTestPglite,
  enterpriseTestArtifactDirectory,
} from './enterprise-test-storage'
import type { createPublicGpuFixture } from './public-gpu-fixture'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { FixedDecisionAxisPolicy } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ManageEvidenceRetention } from '@/application/enterprise/use-cases/evidence-retention'
import { HydrateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-multi-axis-sensitivity'
import {
  createDecisionAnalysisJobRoutes,
  createDecisionAnalysisServices,
} from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { createDecisionSensitivityAxesService } from '@/infrastructure/http/routes/enterprise-decision-sensitivity-axes-api'
import { callRoute } from './http'

/** 원래 양수 fixture의 두 receipt를 그대로 복원합니다. 새 평가·원장·정책을 만들지 않습니다. */
export async function createDecisionMultiAxisRestoreFixture(
  f: Awaited<ReturnType<typeof createPublicGpuFixture>>,
  completed: readonly DecisionAnalysisJobView[],
  policy: FixedDecisionAxisPolicy,
) {
  expect(completed).toHaveLength(2)
  const passphrase = 'synthetic-multi-axis-backup-test-only',
    directory = enterpriseTestArtifactDirectory('dbe40-multi-axis'),
    archive = await createPgliteBackup(f.f.database.client, passphrase),
    payload = decryptBackup(archive, passphrase)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'completed-gpu-fx.aicdb'), archive, { flag: 'wx' })
  expect(await restoreBackup(archive, passphrase)).toEqual(payload.snapshot)
  const storage = await createEnterpriseTestPglite('dbe40-multi-axis', { durable: true })
  try {
    await storage.client.exec('DROP SCHEMA public')
    await storage.client.exec(
      payload.sql.replace(/^\\(?:unrestrict|restrict)\b[^\r\n]*(?:\r?\n|$)/gm, ''),
    )
    await storage.client.exec('SET search_path TO public,drizzle')
    const db = drizzle({ client: storage.client }),
      uow = new DrizzleEnterpriseUnitOfWork(db),
      obs = new DrizzleEnterpriseObservationUnitOfWork(db),
      common = {
        ...f.deps,
        unitOfWork: uow,
        requestNow: () => new Date(f.context.now),
        idempotency: { ...f.deps.idempotency, unitOfWork: uow },
      },
      decisions = new EnterpriseDecisions(common),
      evidence = {
        uow: { run: obs.run.bind(obs) },
        clock: { now: () => f.context.now.toISOString() },
        ids: common.ids,
        hasher: common.hasher,
      },
      axesDeps = {
        ...common,
        unitOfWork: obs,
        idempotency: { ...common.idempotency, unitOfWork: obs },
        evidence,
        decisions,
        sensitivity: createDecisionAnalysisServices(common).sensitivity,
        referenceData: new DbReferenceDataRepository(db),
      },
      multiAxis = new HydrateDecisionMultiAxisSensitivity({
        ...common,
        axes: createDecisionSensitivityAxesService(axesDeps),
      }),
      routes = createDecisionAnalysisJobRoutes(common, { multiAxis }),
      scope = {
        organizationId: policy.document.organizationId,
        dataMode: policy.document.dataMode,
      },
      sourceContext = { scope: 'organization' as const, ...scope }
    const snapshot = async () =>
      decryptBackup(await createPgliteBackup(storage.client, passphrase), passphrase).snapshot
    const read = (view: DecisionAnalysisJobView) =>
      callRoute(
        routes.analysisJobsRead,
        new Request(
          `http://localhost/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${view.jobId}?dataMode=${scope.dataMode}`,
        ),
        { organizationId: scope.organizationId, jobId: view.jobId },
      )
    const run = (view: DecisionAnalysisJobView) =>
      createDecisionAnalysisServices(common, { multiAxis }).jobs.run(
        f.context,
        scope,
        view.jobId,
        randomUUID(),
      )
    const changeRead = async (allowed: boolean) => {
      const control = await obs.readSnapshot((tx) =>
        tx.evidence.getSourceControl(sourceContext, policy.sourceRevisionId),
      )
      await new ReviewEnterpriseSourceRights(evidence).execute(
        f.context.actor,
        sourceContext,
        policy.sourceRevisionId,
        {
          evidenceLocation: 'document:restored-multi-axis-read-test',
          permissions: {
            read: allowed ? 'allowed' : 'denied',
            store: 'allowed',
            process: allowed ? 'allowed' : 'denied',
            internal_report: 'denied',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: null,
          validUntil: null,
          attribution: '복원된 정책의 현재 권리 회수 시험',
          restrictions: [],
        },
        { revisionId: control!.currentRightsRevisionId, generation: control!.rightsGeneration },
      )
    }
    const expire = async () => {
      const record = await obs.readSnapshot((tx) =>
        tx.evidence.getEvidence(sourceContext, policy.evidenceRevisionId),
      )
      if (!record) throw new Error('복원한 정책 E02가 필요합니다.')
      const retentionUow = new DrizzleEvidenceRetentionUnitOfWork(db),
        retention = new ManageEvidenceRetention({
          unitOfWork: retentionUow,
          currentAccess: new DrizzleEnterpriseCurrentAccessReader(db),
          clock: evidence.clock,
          ids: common.ids,
          hasher: common.hasher,
        })
      await retentionUow.run(async (tx) => {
        const saved = await retention.setPolicy(
          f.context,
          scope,
          record.captureRevisionId,
          {
            expiresAt: f.context.now.toISOString(),
            hold: false,
            reasonCode: 'RESTORED_AXIS_RAW_EXPIRED',
            expectedGeneration: 0,
          },
          tx,
        )
        await retention.expire(f.context, scope, record.captureRevisionId, saved.id, tx)
      })
    }
    return {
      storage,
      directory,
      completed,
      policy,
      snapshot,
      read,
      run,
      changeRead,
      expire,
      passphrase,
      archive,
      originalSnapshot: payload.snapshot,
      close: () => storage.close(),
    }
  } catch (error) {
    await storage.close()
    throw error
  }
}
