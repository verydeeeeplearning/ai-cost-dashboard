import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDecisionMultiAxisRestoreFixture } from '../../../support/decision-multi-axis-restore'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import {
  analysisJobHash,
  parseDecisionAnalysisJobResult,
} from '@/infrastructure/persistence/decision-analysis-job-schema'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createPublicGpuFixture, recordPublicGpuFixture } from '../../../support/public-gpu-fixture'
import { callRoute } from '../../../support/http'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  createDecisionAnalysisJobRoutes,
  createDecisionAnalysisServices,
} from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import {
  createDecisionSensitivityAxesRoutes,
  createDecisionSensitivityAxesService,
} from '@/infrastructure/http/routes/enterprise-decision-sensitivity-axes-api'
import { HydrateDecisionMultiAxisSensitivity } from '@/application/enterprise/use-cases/hydrate-decision-multi-axis-sensitivity'
import { DbReferenceDataRepository } from '@/infrastructure/db/repositories/db-reference-data-repository'
import type { DecisionAnalysisJobView } from '@/application/enterprise/dtos/decision-analysis-jobs'
import type { FixedDecisionAxisPolicy } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import { decisionMultiAxisSensitivityDocumentSchema } from '@/infrastructure/persistence/decision-multi-axis-sensitivity-document-schema'

let f: Awaited<ReturnType<typeof createPublicGpuFixture>>
let exercise: () => Promise<void>
const completedReceipts: DecisionAnalysisJobView[] = []
let fixedAxisPolicy: FixedDecisionAxisPolicy
beforeAll(async () => {
  f = await createPublicGpuFixture({ requestAt: new Date() })
})
beforeAll(async () => {
  try {
    expect(f.deps.requestNow()).toEqual(f.context.now)
    const originalModel = canonicalJson(f.model)
    const native = await recordPublicGpuFixture(f)
    const { caseRevision, ledger, tca } = native
    if (!caseRevision || !ledger || !tca) throw new Error('정상 native 고정 근거가 필요합니다.')
    const scope = {
      organizationId: native.selection.organizationId,
      dataMode: native.selection.dataMode,
    }
    const nativePins = { ledger: ledger.payloadHash, tca: tca.document.fingerprint }
    const bindings = await f.unitOfWork.readSnapshot(async (tx) => {
      const old = await Promise.all(
        f.model.selection.alternatives.map(async (binding) => ({
          binding,
          alternative: await tx.cases.getAlternativeRevision(scope, binding.alternativeRevisionId),
        })),
      )
      return Promise.all(
        caseRevision.alternativeRevisionIds.map(async (id) => {
          const alt = await tx.cases.getAlternativeRevision(scope, id)
          if (!alt) throw new Error('고정 대안이 필요합니다.')
          if (alt.id === native.selection.alternativeRevisionId)
            return {
              alternativeRevisionId: alt.id,
              operatingRevisionId: null,
              inputPriceRevisionId: null,
              outputPriceRevisionId: null,
            }
          const parent = old.find((entry) => entry.alternative?.entityId === alt.entityId)
          if (!parent) throw new Error('대안 이름 대신 불변 entity 연결이 필요합니다.')
          return { ...parent.binding, alternativeRevisionId: alt.id }
        }),
      )
    })
    const modelInput = {
      ...f.model.selection,
      scope,
      caseRevisionId: native.caseRevisionId,
      evaluationRunId: native.selection.evaluationRunId,
      alternatives: bindings,
    }
    const fixed = await f.hydrator.fix(f.context, modelInput)
    const logs: string[] = []
    const common = {
      ...f.deps,
      requestNow: () => new Date(f.context.now),
      unitOfWork: f.unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.unitOfWork },
      log: (line: string) => logs.push(line),
    }
    const evidence = {
      uow: { run: f.observationUow.run.bind(f.observationUow) },
      clock: { now: () => f.context.now.toISOString() },
      hasher: common.hasher,
      ids: common.ids,
    }
    const axesDeps = {
      ...common,
      unitOfWork: f.observationUow,
      idempotency: { ...common.idempotency, unitOfWork: f.observationUow },
      evidence,
      decisions: f.decisions,
      sensitivity: createDecisionAnalysisServices(common).sensitivity,
      referenceData: new DbReferenceDataRepository(f.f.database.db),
    }
    const axes = createDecisionSensitivityAxesRoutes(axesDeps)
    const multiAxis = new HydrateDecisionMultiAxisSensitivity({
      ...common,
      axes: createDecisionSensitivityAxesService(axesDeps),
    })
    const jobs = createDecisionAnalysisJobRoutes(common, { multiAxis })
    const params = { organizationId: scope.organizationId, caseId: native.selection.caseId }
    const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${params.caseId}`
    const prepared = await callRoute(
      axes.sensitivityAxesPrepare,
      f.f.request(`${path}/sensitivity-axes`, 'POST', {
        dataMode: 'demo',
        caseRevisionId: native.caseRevisionId,
        evaluationRunId: native.selection.evaluationRunId,
        evaluationFingerprint: native.selection.evaluationFingerprint,
        modelSourceManifestHash: fixed.sourceManifestHash,
      }),
      params,
    )
    expect(prepared.status, `${logs.join('\n')}\n${canonicalJson(prepared.body)}`).toBe(200)
    const policy = prepared.body as FixedDecisionAxisPolicy
    fixedAxisPolicy = policy
    const declaration = policy.document.gpuCapacity.find(
      (d) => d.alternativeRevisionId === native.selection.alternativeRevisionId,
    )!
    expect(declaration.nativeTcaPin).toMatchObject({
      runId: tca.id,
      fingerprint: nativePins.tca,
      inputHash: tca.document.inputHash,
      resultHash: tca.document.resultHash,
    })
    // 사전에 선언한 가용 160시간입니다. 임대 청구 120시간과 GPU 8개에서 처리량을 역산하지 않습니다.
    expect(declaration.availableHours).toBe('160')
    expect(declaration.throughputPerInstanceHour).toBe('1000')
    expect(declaration.instanceCount).toBe('1')
    const axisPolicyPin = {
      evidenceRevisionId: policy.evidenceRevisionId,
      payloadHash: policy.payloadHash,
      modelSourceManifestHash: fixed.sourceManifestHash,
    }
    exercise = async () => {
      for (const axis of ['gpu_utilization', 'fx_rate'] as const) {
        const descriptor = policy.document.axes.find((d) => d.axis === axis)!
        expect(descriptor.allowed).toBe(true)
        const queued = await callRoute(
          jobs.analysisJobsEnqueue,
          f.f.request(`${path}/analysis-jobs`, 'POST', {
            dataMode: 'demo',
            expectedCaseRevisionId: native.caseRevisionId,
            evaluationRunId: native.selection.evaluationRunId,
            evaluationFingerprint: native.selection.evaluationFingerprint,
            analysisKind: 'sensitivity',
            axisPolicyPin,
            parameters: {
              axis,
              values: [descriptor.low!, descriptor.base!, descriptor.high!],
              searchResolution: axis === 'fx_rate' ? '1' : '0.001',
            },
          }),
          params,
        )
        expect(queued.status, logs.join('\n')).toBe(202)
        const job = queued.body as DecisionAnalysisJobView
        const jobParams = { ...params, jobId: job.jobId },
          jobPath = `/api/organizations/${scope.organizationId}/enterprise/analysis-jobs/${job.jobId}`
        const done = await callRoute(
          jobs.analysisJobsRun,
          f.f.request(`${jobPath}/run`, 'POST', { dataMode: 'demo' }),
          jobParams,
        )
        if (done.status === 500) {
          // HTTP가 가린 저장 검증의 정확한 오류를 같은 정상 서비스 경계에서 확인합니다.
          await createDecisionAnalysisServices(common, { multiAxis }).jobs.run(
            f.context,
            scope,
            job.jobId,
            common.ids.next(),
          )
        }
        expect(done.status, logs.join('\n')).toBe(200)
        const view = done.body as DecisionAnalysisJobView
        expect(view.state).toBe('completed')
        completedReceipts.push(view)
        const output = view.result!.output
        if (
          output.analysisKind !== 'sensitivity' ||
          output.document.format !== 'ai-cost-dashboard/decision-multi-axis-sensitivity'
        )
          throw new Error('새 GPU 분석 receipt가 필요합니다.')
        const doc = output.document
        expect(canonicalJson(decisionMultiAxisSensitivityDocumentSchema.parse(doc))).toBe(
          canonicalJson(doc),
        )
        const high = doc.result.points
          .find((p) => p.value === descriptor.high)!
          .alternatives.find((a) => a.id === native.selection.alternativeRevisionId)!
        expect(high.capacity).toBe('feasible')
        expect(high.cost.status).toBe('unknown')
        expect(high.costComparison).toBe('unknown')
        if (axis === 'fx_rate') {
          const low = doc.result.points
            .find((p) => p.value === descriptor.low)!
            .alternatives.find((a) => a.id === native.selection.alternativeRevisionId)!
          // 정상 공개 USD 임대 부분합 8256 × 선언 환율입니다. 다른 원가와 KRW 임금은 합산·환산하지 않습니다.
          expect(low.cost).toMatchObject({
            status: 'unknown',
            knownPartial: { amount: '9907200', currency: 'KRW' },
          })
          expect(high.cost).toMatchObject({
            status: 'unknown',
            knownPartial: { amount: '14860800', currency: 'KRW' },
          })
        }
        const before = await f.counts()
        const read = await callRoute(
          jobs.analysisJobsRead,
          new Request(`http://localhost${jobPath}?dataMode=demo`),
          jobParams,
        )
        expect(read.body).toEqual(done.body)
        expect(await f.counts()).toEqual(before)
      }
      const unchanged = await f.unitOfWork.readSnapshot(async (tx) => ({
        model: await tx.analysisModels!.getByEvaluation(scope, f.bootstrap.evaluationRunId),
        ledger: await tx.costLedgers.getLedgerRevision(scope, ledger.id),
        tca: await tx.tcaEvaluations.getById(scope, tca.id),
      }))
      expect(canonicalJson(unchanged.model)).toBe(originalModel)
      expect(unchanged.ledger!.payloadHash).toBe(nativePins.ledger)
      expect(unchanged.tca!.document.fingerprint).toBe(nativePins.tca)
    }
  } catch (error) {
    await f.close()
    throw error
  }
})
afterAll(async () => {
  await f.close()
})
it('정상 native GPU·FX 원천과 별도 선언 용량을 새 job에 연결하고 미확인 전체 원가는 유지합니다', async () => {
  await exercise()
}, 120_000)
describe('신규 GPU·FX receipt의 격리 복원', () => {
  let restored: Awaited<ReturnType<typeof createDecisionMultiAxisRestoreFixture>>
  beforeAll(async () => {
    restored = await createDecisionMultiAxisRestoreFixture(f, completedReceipts, fixedAxisPolicy)
  })
  afterAll(async () => {
    if (restored) await restored.close()
  })
  it('0078 함수·정책·원장·TCA·두 receipt를 보존하고 복원 뒤 GET·완료 재전송은 쓰지 않습니다', async () => {
    expect(await restored.snapshot()).toEqual(restored.originalSnapshot)
    const query =
      "SELECT p.proname,p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('validate_decision_axis_job_input','analysis_job_validate_result_roles_v3') ORDER BY p.proname"
    const original = await f.f.database.client.query(query)
    expect((await restored.storage.client.query(query)).rows).toEqual(original.rows)
    expect(original.rows).toHaveLength(2)
    const before = await restored.snapshot()
    for (const view of completedReceipts) {
      const read = await restored.read(view)
      expect(read.status).toBe(200)
      expect(canonicalJson(read.body)).toBe(canonicalJson(view))
      expect(canonicalJson(await restored.run(view))).toBe(canonicalJson(view))
    }
    expect(await restored.snapshot()).toEqual(before)
  })
  it('자기 일치 hash를 붙인 미등록 receipt 필드도 백업 복원에서 거절합니다', async () => {
    const view = completedReceipts[0]!,
      original = view.result!,
      { payloadHash: _hash, ...body } = original
    const tamperedBody = { ...body, undeclared: true },
      tampered = { ...tamperedBody, payloadHash: analysisJobHash(tamperedBody) }
    expect(() => parseDecisionAnalysisJobResult(tampered)).toThrow()
    await restored.storage.client.exec(
      'ALTER TABLE enterprise_analysis_job_results DISABLE TRIGGER USER',
    )
    try {
      await restored.storage.client.query(
        'UPDATE enterprise_analysis_job_results SET document=$2::jsonb,payload_hash=$3 WHERE job_id=$1',
        [view.jobId, JSON.stringify(tampered), tampered.payloadHash],
      )
      const archive = await createPgliteBackup(restored.storage.client, restored.passphrase)
      await writeFile(join(restored.directory, 'invalid-undeclared-receipt.aicdb'), archive, {
        flag: 'wx',
      })
      await expect(restoreBackup(archive, restored.passphrase)).rejects.toThrow()
    } finally {
      await restored.storage.client.query(
        'UPDATE enterprise_analysis_job_results SET document=$2::jsonb,payload_hash=$3 WHERE job_id=$1',
        [view.jobId, JSON.stringify(original), original.payloadHash],
      )
      await restored.storage.client.exec(
        'ALTER TABLE enterprise_analysis_job_results ENABLE TRIGGER USER',
      )
    }
  })
  it('복원한 정책의 현재 읽기 권리 회수는 두 receipt의 금액 반환과 재전송을 차단합니다', async () => {
    await restored.changeRead(false)
    const before = await restored.snapshot()
    for (const view of completedReceipts) {
      const read = await restored.read(view)
      expect(read.status).toBe(403)
      expect(JSON.stringify(read.body)).not.toMatch(/9907200|14860800|sourceManifest|inputManifest/)
      await expect(restored.run(view)).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    }
    expect(await restored.snapshot()).toEqual(before)
    await restored.changeRead(true)
  })
  it('복원한 정책 원문 만료 뒤 기존 금액을 재사용하거나 새 receipt를 쓰지 않습니다', async () => {
    await restored.expire()
    const before = await restored.snapshot()
    for (const view of completedReceipts) {
      const read = await restored.read(view)
      expect(read.status).toBeGreaterThanOrEqual(400)
      expect(JSON.stringify(read.body)).not.toMatch(/9907200|14860800|sourceManifest|inputManifest/)
      await expect(restored.run(view)).rejects.toThrow()
    }
    expect(await restored.snapshot()).toEqual(before)
  })
})
