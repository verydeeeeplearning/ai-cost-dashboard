import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/pglite'
import { expect, it, vi } from 'vitest'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createDecisionQualityBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import {
  createEnterpriseTestPglite,
  enterpriseTestArtifactDirectory,
} from '../../../support/enterprise-test-storage'
import { ManageDecisionExecution } from '@/application/enterprise/use-cases/manage-decision-execution'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { USER_ID } from '../../../support/platform-db'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { createDecisionAnalysisServices } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { HydrateDecisionCostGraphs } from '@/application/enterprise/use-cases/hydrate-decision-cost-graphs'

const state = vi.hoisted(() => ({ folder: '' }))
const axisValidatorSql = `SELECT prosrc AS definition FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='validate_decision_axis_job_input'`
vi.mock('@/infrastructure/db/migrate', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/infrastructure/db/migrate')>()
  return {
    ...original,
    migratePglite: (db: Parameters<typeof original.migratePglite>[0]) =>
      original.migratePglite(db, state.folder),
  }
})

it('추가 이행 전 0076의 고정 workflow·품질 원천을 기존 복원 명령으로 재현합니다', async () => {
  const directory = enterpriseTestArtifactDirectory('dwi46-before-0077')
  state.folder = join(directory, 'migrations')
  await mkdir(join(state.folder, 'meta'), { recursive: true })
  const journal = JSON.parse(await readFile('drizzle/meta/_journal.json', 'utf8')) as {
    entries: { idx: number; tag: string }[]
  }
  const entries = journal.entries.filter((row) => row.idx <= 76)
  expect(entries).toHaveLength(77)
  expect(entries.at(-1)?.tag).toMatch(/^0076_/)
  const files = []
  for (const entry of entries) {
    const name = `${entry.tag}.sql`,
      data = await readFile(join('drizzle', name))
    await copyFile(join('drizzle', name), join(state.folder, name))
    expect(await readFile(join(state.folder, name))).toEqual(data)
    files.push({ name, sha256: createHash('sha256').update(data).digest('hex') })
  }
  await writeFile(
    join(state.folder, 'meta/_journal.json'),
    JSON.stringify({ ...journal, entries }),
    { flag: 'wx' },
  )
  await writeFile(join(directory, 'source-hashes.json'), JSON.stringify(files, null, 2), {
    flag: 'wx',
  })
  const f = await createDecisionQualityBrowserFixture()
  try {
    expect((await f.f.database.client.query(axisValidatorSql)).rows).toEqual([])
    const passphrase = 'synthetic-decision-workflow-backup-only-2026'
    const archive = await createPgliteBackup(f.f.database.client, passphrase)
    await writeFile(join(directory, 'before-0077.aicdb'), archive, { flag: 'wx' })
    const payload = decryptBackup(archive, passphrase)
    expect(
      payload.snapshot.tables.find((row) => row.name === 'enterprise_decision_evaluations')?.count,
    ).toBe(1)
    const restored = await restoreBackup(archive, passphrase)
    expect(restored).toEqual(payload.snapshot)
    const workflow = await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)
    const selection = {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      expectedCaseRevisionId: workflow.caseRevisionId,
      logicalCommandId: randomUUID(),
      evaluationRunId: workflow.id,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select' as const,
      selectedAlternativeRevisionId:
        workflow.document.result.inputManifest.caseInput.baselineAlternativeRevisionId,
      reason: '복원 시험용 합성 실행 선택',
      conditions: [],
    }
    const record = await f.decisions.record(f.context, selection)
    const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.f.database.db, {
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: f.deps.capabilities,
      decisions: f.decisions,
    })
    const executions = new ManageDecisionExecution({
      ...f.deps,
      unitOfWork,
      decisions: f.decisions,
    })
    const period = f.qualitySetup.definition.period
    let execution = await executions.create(f.context, {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      decisionRecordId: record.id,
      evaluationFingerprint: workflow.document.fingerprint,
      fields: {
        ownerRole: 'admin',
        assigneeUserId: USER_ID,
        plannedStart: period.start,
        plannedEnd: period.end,
        targetDescription: '합성 실행의 백업 복원',
        successCriteria: ['고정 관측 유지'],
        rollbackCriteria: ['원천 철회'],
      },
    })
    execution = await executions.transition(f.context, {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      planId: execution.planId,
      expectedRevisionId: execution.revisionId,
      expectedGeneration: execution.generation,
      state: 'in_progress',
    })
    await executions.recordObservation(f.context, {
      scope: f.bootstrap.scope,
      caseId: f.bootstrap.caseId,
      planId: execution.planId,
      expectedRevisionId: execution.revisionId,
      expectedGeneration: execution.generation,
      observation: {
        occurredAt: period.start,
        outcome: 'partial',
        description: '복원 검증을 위한 합성 부분 적용',
        correctsObservationRevisionId: null,
      },
    })
    const executionArchive = await createPgliteBackup(f.f.database.client, passphrase)
    await writeFile(join(directory, 'with-execution.aicdb'), executionArchive, { flag: 'wx' })
    const executionSnapshot = await restoreBackup(executionArchive, passphrase)
    expect(executionSnapshot).toEqual(decryptBackup(executionArchive, passphrase).snapshot)
    expect(
      executionSnapshot.tables.find((row) => row.name === 'observation_revisions')?.count,
    ).toBe(1)
    const migrate = await vi.importActual<typeof import('@/infrastructure/db/migrate')>(
      '@/infrastructure/db/migrate',
    )
    const newEntries = journal.entries.filter((row) => row.idx > 76)
    expect(newEntries.slice(0, 2).map((row) => row.idx)).toEqual([77, 78])
    expect(newEntries.map((row) => row.idx)).toEqual(
      Array.from({ length: journal.entries.length - 77 }, (_, index) => 77 + index),
    )
    const failedFolder = join(directory, 'interrupted-migrations')
    await mkdir(join(failedFolder, 'meta'), { recursive: true })
    for (const entry of journal.entries) {
      const name = `${entry.tag}.sql`
      await copyFile(join('drizzle', name), join(failedFolder, name))
    }
    const newMigration = join(failedFolder, `${newEntries[0]!.tag}.sql`)
    await writeFile(
      newMigration,
      `${await readFile(newMigration, 'utf8')}\n--> statement-breakpoint\nSELECT 1/0;\n`,
    )
    await writeFile(join(failedFolder, 'meta/_journal.json'), JSON.stringify(journal), {
      flag: 'wx',
    })
    await expect(migrate.migratePglite(f.f.database.db, failedFolder)).rejects.toThrow()
    const failedSnapshot = decryptBackup(
      await createPgliteBackup(f.f.database.client, passphrase),
      passphrase,
    ).snapshot
    expect(failedSnapshot).toEqual(executionSnapshot)
    await migrate.migratePglite(f.f.database.db)
    const axisValidator = (
      await f.f.database.client.query<{ definition: string }>(axisValidatorSql)
    ).rows
    expect(axisValidator).toHaveLength(1)
    expect(axisValidator[0]!.definition).toContain("pin jsonb:=j->'axisPolicyPin'")
    const upgradedArchive = await createPgliteBackup(f.f.database.client, passphrase)
    const upgradedPayload = decryptBackup(upgradedArchive, passphrase)
    await writeFile(join(directory, 'after-0078.aicdb'), upgradedArchive, { flag: 'wx' })
    for (const oldTable of executionSnapshot.tables.filter((row) => row.schema === 'public')) {
      expect(upgradedPayload.snapshot.tables.find((row) => row.name === oldTable.name)).toEqual(
        oldTable,
      )
    }
    await migrate.migratePglite(f.f.database.db)
    expect(
      decryptBackup(await createPgliteBackup(f.f.database.client, passphrase), passphrase).snapshot,
    ).toEqual(upgradedPayload.snapshot)
    expect(await restoreBackup(upgradedArchive, passphrase)).toEqual(upgradedPayload.snapshot)
    const analysis = createDecisionAnalysisServices(f.deps)
    const queued = await analysis.jobs.enqueue(f.context, {
      scope: f.bootstrap.scope,
      commandId: randomUUID(),
      caseId: f.bootstrap.caseId,
      expectedCaseRevisionId: workflow.caseRevisionId,
      evaluationRunId: workflow.id,
      evaluationFingerprint: workflow.document.fingerprint,
      analysisKind: 'cost_graphs',
      parameters: { axis: 'none', values: [], searchResolution: null },
    })
    let entered!: () => void, failed!: (error: unknown) => void, release!: () => void
    const computing = new Promise<void>((resolve, reject) => {
      entered = resolve
      failed = reject
    })
    const blocked = new Promise<void>((resolve) => {
      release = resolve
    })
    const execute = HydrateDecisionCostGraphs.prototype.execute
    const spy = vi
      .spyOn(HydrateDecisionCostGraphs.prototype, 'execute')
      .mockImplementationOnce(async function (this: HydrateDecisionCostGraphs, ...args) {
        const result = await execute.apply(this, args)
        entered()
        await blocked
        return result
      })
    const running = analysis.jobs.run(f.context, f.bootstrap.scope, queued.job.jobId, randomUUID())
    void running.then(() => failed(new Error('lease 백업 전에 실행이 완료됐습니다.')), failed)
    let leaseArchive: Buffer
    try {
      await computing
      expect(
        await analysis.jobs.read(f.context, f.bootstrap.scope, queued.job.jobId),
      ).toMatchObject({ state: 'running', attempt: 1 })
      leaseArchive = await createPgliteBackup(f.f.database.client, passphrase)
      await writeFile(join(directory, 'running-lease-after-0078.aicdb'), leaseArchive, {
        flag: 'wx',
      })
    } finally {
      release()
      await running
      spy.mockRestore()
    }
    const leasePayload = decryptBackup(leaseArchive, passphrase)
    expect(await restoreBackup(leaseArchive, passphrase)).toEqual(leasePayload.snapshot)
    const restoredStorage = await createEnterpriseTestPglite('dwi46-after-0078', { durable: true })
    try {
      await restoredStorage.client.exec('DROP SCHEMA public')
      await restoredStorage.client.exec(
        leasePayload.sql.replace(/^\\(?:unrestrict|restrict)\b[^\r\n]*(?:\r?\n|$)/gm, ''),
      )
      await restoredStorage.client.exec('SET search_path TO public,drizzle')
      expect((await restoredStorage.client.query(axisValidatorSql)).rows).toEqual(axisValidator)
      const restoredDb = drizzle({ client: restoredStorage.client })
      const restoredUow = new DrizzleEnterpriseUnitOfWork(restoredDb)
      const restoredDecisions = new EnterpriseDecisions({ ...f.deps, unitOfWork: restoredUow })
      expect(
        await restoredDecisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock),
      ).toEqual(workflow)
      const beforeReplay = decryptBackup(
        await createPgliteBackup(restoredStorage.client, passphrase),
        passphrase,
      ).snapshot
      expect(await restoredDecisions.record(f.context, selection)).toEqual(record)
      expect(
        decryptBackup(await createPgliteBackup(restoredStorage.client, passphrase), passphrase)
          .snapshot,
      ).toEqual(beforeReplay)
      const resumedAt = new Date(f.context.now.getTime() + 31_000)
      const resumedAnalysis = createDecisionAnalysisServices({
        ...f.deps,
        unitOfWork: restoredUow,
        requestNow: () => resumedAt,
      })
      const resumed = await resumedAnalysis.jobs.run(
        { ...f.context, now: resumedAt },
        f.bootstrap.scope,
        queued.job.jobId,
        randomUUID(),
      )
      expect(resumed).toMatchObject({ state: 'completed', attempt: 2 })
      expect(resumed.result).not.toBeNull()
      const beforeRepeatedCompletion = decryptBackup(
        await createPgliteBackup(restoredStorage.client, passphrase),
        passphrase,
      ).snapshot
      expect(
        await resumedAnalysis.jobs.run(
          { ...f.context, now: resumedAt },
          f.bootstrap.scope,
          queued.job.jobId,
          randomUUID(),
        ),
      ).toEqual(resumed)
      expect(
        decryptBackup(await createPgliteBackup(restoredStorage.client, passphrase), passphrase)
          .snapshot,
      ).toEqual(beforeRepeatedCompletion)
      const completedArchive = await createPgliteBackup(restoredStorage.client, passphrase)
      await writeFile(join(directory, 'recovered-lease.aicdb'), completedArchive, { flag: 'wx' })
      expect(await restoreBackup(completedArchive, passphrase)).toEqual(beforeRepeatedCompletion)
      await restoredStorage.client.query(
        "update memberships set status='removed',removed_at=$3 where organization_id=$1 and user_id=$2",
        [f.bootstrap.scope.organizationId, USER_ID, f.context.now],
      )
      await expect(restoredDecisions.record(f.context, selection)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      })
      await expect(
        restoredDecisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
      const restoredWorkflow = await restoredUow.readSnapshot((tx) =>
        tx.evaluations.getWorkflowById(f.bootstrap.scope, workflow.id),
      )
      expect(restoredWorkflow).toEqual(workflow)
      await restoredStorage.client.exec(
        'ALTER TABLE enterprise_analysis_job_results DISABLE TRIGGER USER',
      )
      await restoredStorage.client.query(
        `UPDATE enterprise_analysis_job_results SET document = document || '{"undeclared":true}'::jsonb WHERE job_id=$1`,
        [queued.job.jobId],
      )
      await restoredStorage.client.exec(
        'ALTER TABLE enterprise_analysis_job_results ENABLE TRIGGER USER',
      )
      const tampered = await createPgliteBackup(restoredStorage.client, passphrase)
      await writeFile(join(directory, 'invalid-analysis-receipt.aicdb'), tampered, { flag: 'wx' })
      await expect(restoreBackup(tampered, passphrase)).rejects.toThrow()
    } finally {
      await restoredStorage.close()
    }
    await writeFile(
      join(directory, 'result.json'),
      JSON.stringify(
        {
          status: 'pass',
          workflowId: f.bootstrap.evaluationRunId,
          archiveHash: createHash('sha256').update(archive).digest('hex'),
          executionArchiveHash: createHash('sha256').update(executionArchive).digest('hex'),
          upgradedArchiveHash: createHash('sha256').update(upgradedArchive).digest('hex'),
          runningLeaseArchiveHash: createHash('sha256').update(leaseArchive).digest('hex'),
          expiredLeaseRecoveredOnce: true,
          undeclaredAnalysisReceiptRejected: true,
          migrationFailureRolledBack: true,
          migrationReplayUnchanged: true,
          additionalMigrationIndices: [77, 78],
          multiAxisValidatorRestored: true,
          selectionReplayUnchanged: true,
          restoredCurrentMembershipRevocationDenied: true,
          tables: restored.tables,
          constraintsHash: restored.constraintsHash,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    )
    console.log(
      JSON.stringify({
        evidenceDirectory: directory,
        archiveHash: createHash('sha256').update(archive).digest('hex'),
      }),
    )
  } finally {
    vi.restoreAllMocks()
    await f.close()
  }
}, 180000)
