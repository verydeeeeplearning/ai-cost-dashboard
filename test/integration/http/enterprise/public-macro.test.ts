import { beforeAll, afterAll, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createPublicMacroFixture } from '../../../support/public-macro-fixture'
import { callRoute } from '../../../support/http'
import type { DecisionMacroInvestmentPreviewDto } from '@/application/enterprise/dtos/decision-macro-investment'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { PrepareSyntheticCloudGpuAlternative } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-alternative'
import { createPublicGpuCloudPrepareRoutes } from '@/infrastructure/http/routes/enterprise-public-gpu-cloud-prepare-api'
import { ManageEvidenceRetention } from '@/application/enterprise/use-cases/evidence-retention'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
let f: Awaited<ReturnType<typeof createPublicMacroFixture>>
beforeAll(async () => {
  f = await createPublicMacroFixture({ requestAt: new Date() })
}, 60000)
afterAll(async () => {
  await f?.close()
})
it('정상 ECOS capture와 명시 고정 현금흐름 정책을 읽고 새 평가에서도 이전 정책 선택을 보존합니다', async () => {
  const s = f.selection,
    org = { organizationId: s.organizationId }
  const path = `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/macro-investment`
  const read = (selection = s, policyId?: string) =>
    callRoute(
      f.macroRoutes.preview,
      f.f.request(
        `${path}?${new URLSearchParams({ dataMode: selection.dataMode, evaluationRunId: selection.evaluationRunId, fingerprint: selection.evaluationFingerprint, alternativeRevisionId: selection.alternativeRevisionId, ...(policyId ? { policyId } : {}) })}`,
        'GET',
      ),
      { ...org, caseId: s.caseId },
    )
  expect((await read()).body).toMatchObject({
    selectedPolicyId: null,
    cashFlowReady: false,
    npv: { status: 'unknown' },
    financeConfirmed: false,
  })
  const bootstrapPath = `/api/organizations/${s.organizationId}/enterprise/public-economic-references/prepare`
  const bootstrapKey = randomUUID()
  const bootstrapped = await callRoute(
    f.publicBootstrapRoutes.prepare,
    f.f.request(bootstrapPath, 'POST', { dataMode: s.dataMode }, bootstrapKey),
    org,
  )
  expect(bootstrapped.status).toBe(201)
  expect(bootstrapped.body).toMatchObject({
    rightsAndStateOverwritten: false,
    sources: expect.arrayContaining([
      expect.objectContaining({
        revisionId: 'ecos-base-rate-722Y001-0101000-20241128-20261012',
        created: true,
      }),
    ]),
  })
  const bootstrapCount = await f.counts()
  expect(
    (
      await callRoute(
        f.publicBootstrapRoutes.prepare,
        f.f.request(bootstrapPath, 'POST', { dataMode: s.dataMode }, bootstrapKey),
        org,
      )
    ).status,
  ).toBe(201)
  expect(await f.counts()).toEqual(bootstrapCount)
  const captured = await callRoute(
    f.macroRoutes.capturePublic,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/public-macro-reference/from-capture`,
      'POST',
      { dataMode: s.dataMode },
      randomUUID(),
    ),
    org,
  )
  expect(captured.status).toBe(201)
  const policy = await f.recordPolicy()
  const before = await f.counts()
  const unselected = await read()
  expect(unselected.status).toBe(200)
  expect(unselected.body).toMatchObject({
    selectedPolicyId: null,
    cashFlowReady: false,
    npv: { status: 'unknown' },
    candidates: [{ id: policy.saved.id }],
  })
  const selected = await read(s, policy.saved.id)
  expect(selected.status).toBe(200)
  const projected = selected.body as DecisionMacroInvestmentPreviewDto
  expect(projected).toMatchObject({
    selectedPolicyId: policy.saved.id,
    cashFlowReady: true,
    npv: { status: 'calculated' },
    financeConfirmed: false,
    reference: {
      reportedValue: '3',
      adoptedFraction: '0.03',
      currentRateConfirmed: false,
      companyWaccConfirmed: false,
    },
  })
  expect(await f.counts()).toEqual(before)
  expect((await read(s, randomUUID())).status).toBe(404)
  const powerCapture = await callRoute(
    f.routes.capturePublic,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/public-electricity-reference/from-capture`,
      'POST',
      { dataMode: s.dataMode },
      randomUUID(),
    ),
    org,
  )
  expect(powerCapture.status).toBe(201)
  const consumed = await f.observationUow.writeSnapshot((tx) =>
    f.services.costs.execute(f.context, s, tx),
  )
  const next = {
    ...s,
    evaluationRunId: consumed.workflowEvaluationRunId,
    evaluationFingerprint: consumed.workflowFingerprint,
  }
  const noNewPolicy = await read(next)
  expect(noNewPolicy.body).toMatchObject({
    selectedPolicyId: null,
    candidates: [],
    npv: { status: 'unknown' },
  })
  const restored = await read(next, policy.saved.id)
  expect(restored.status).toBe(200)
  expect(restored.body).toMatchObject({
    selectedPolicyId: policy.saved.id,
    candidates: [{ id: policy.saved.id }],
    policySourceContext: {
      evaluationRunId: s.evaluationRunId,
      evaluationFingerprint: s.evaluationFingerprint,
    },
    cashFlowReady: false,
    npv: { status: 'unknown', reasonCode: 'FIXED_CASH_FLOW_EVALUATION_MISMATCH' },
  })
  const cloudRoutes = createPublicGpuCloudPrepareRoutes({
    ...f.deps,
    idempotency: { ...f.deps.idempotency, unitOfWork: f.observationUow },
    company: new PrepareSyntheticCloudGpuAlternative({
      unitOfWork: f.observationUow,
      decisions: f.decisions,
      requestNow: () => f.context.now,
    }),
  })
  const policyBytes = async () =>
    (
      await f.f.database.client.query(
        'select payload::text,payload_hash from enterprise_evidence_revisions where id=$1 and organization_id=$2 and data_mode=$3',
        [policy.saved.id, s.organizationId, s.dataMode],
      )
    ).rows
  const originalPolicyBytes = await policyBytes()
  const cloud = await callRoute(
    cloudRoutes.prepareCloudAlternative,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${next.evaluationRunId}/public-gpu/prepare-cloud-alternative`,
      'POST',
      { dataMode: s.dataMode, evaluationFingerprint: next.evaluationFingerprint },
      randomUUID(),
    ),
    { ...org, caseId: s.caseId, evaluationRunId: next.evaluationRunId },
  )
  expect(cloud.status, JSON.stringify(cloud.body)).toBe(201)
  expect(cloud.body).toHaveProperty('caseRevisionId')
  expect((cloud.body as { caseRevisionId: string }).caseRevisionId).not.toBe(
    projected.policySourceContext!.caseRevisionId,
  )
  const afterRevision = await f.counts()
  const historical = await read(s, policy.saved.id)
  expect(historical.status, JSON.stringify(historical.body)).toBe(200)
  expect(historical.body).toEqual(projected)
  expect(await f.counts()).toEqual(afterRevision)
  expect(await policyBytes()).toEqual(originalPolicyBytes)
  const oldWrite = await callRoute(
    f.macroRoutes.prepareCompany,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${s.evaluationRunId}/macro-investment/from-company-profile`,
      'POST',
      {
        dataMode: s.dataMode,
        evaluationFingerprint: s.evaluationFingerprint,
        alternativeRevisionId: s.alternativeRevisionId,
      },
      randomUUID(),
    ),
    { ...org, caseId: s.caseId, evaluationRunId: s.evaluationRunId },
  )
  expect(oldWrite.status).toBe(409)
  expect(oldWrite.body).toMatchObject({ code: 'STALE_REVISION' })
  expect(await f.counts()).toEqual(afterRevision)
  expect(await policyBytes()).toEqual(originalPolicyBytes)
  const evidenceDeps = {
    uow: { run: f.observationUow.run.bind(f.observationUow) },
    clock: { now: () => f.context.now.toISOString() },
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }
  const cashEvidence = await f.observationUow.readSnapshot(async (tx) => {
    const context = { scope: 'organization' as const, ...f.bootstrap.scope }
    const bytes = await tx.evidence.readCaptureBytes(
      context,
      policy.saved.captureRevisionId,
      f.context.now.toISOString(),
    )
    if (!bytes) throw new Error('고정 정책 원문이 없습니다.')
    const body = JSON.parse(new TextDecoder().decode(bytes)) as {
      cashFlowSource?: { revisionId: string }
    }
    if (!body.cashFlowSource) throw new Error('정상 회사 현금 원천 연결이 없습니다.')
    return tx.evidence.getEvidence(context, body.cashFlowSource.revisionId)
  })
  if (!cashEvidence) throw new Error('고정 회사 현금 원천이 없습니다.')
  const retentionUow = new DrizzleEvidenceRetentionUnitOfWork(f.f.database.db)
  const retention = new ManageEvidenceRetention({
    unitOfWork: retentionUow,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.f.database.db),
    clock: evidenceDeps.clock,
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  })
  await retentionUow.run(async (tx) => {
    const fixed = await retention.setPolicy(
      f.context,
      f.bootstrap.scope,
      cashEvidence.captureRevisionId,
      {
        expiresAt: f.context.now.toISOString(),
        hold: false,
        reasonCode: 'SYNTHETIC_MACRO_CASH_RAW_EXPIRY_TEST',
        expectedGeneration: 0,
      },
      tx,
    )
    await retention.expire(
      f.context,
      f.bootstrap.scope,
      cashEvidence.captureRevisionId,
      fixed.id,
      tx,
    )
  })
  const afterExpiry = await f.counts()
  expect((await read(s, policy.saved.id)).status).not.toBe(200)
  expect(await f.counts()).toEqual(afterExpiry)
  expect(await policyBytes()).toEqual(originalPolicyBytes)
  await f.observationUow.writeSnapshot(async (tx) => {
    const context = { scope: 'organization' as const, ...f.bootstrap.scope }
    const head = await tx.evidence.getSourceControl(context, policy.saved.sourceRevisionId)
    await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
      f.context.actor,
      context,
      policy.saved.sourceRevisionId,
      {
        evidenceLocation: 'document:revoked-fixed-macro-policy',
        permissions: {
          read: 'denied',
          store: 'allowed',
          process: 'denied',
          internal_report: 'denied',
          external_report: 'denied',
          redistribute: 'denied',
        },
        validFrom: null,
        validUntil: null,
        attribution: '합성 검증 권리 회수',
        restrictions: [],
      },
      {
        revisionId: head?.currentRightsRevisionId ?? null,
        generation: head?.rightsGeneration ?? 0,
      },
      tx,
    )
  })
  const afterRights = await f.counts()
  expect((await read(s, policy.saved.id)).status).not.toBe(200)
  expect((await read(next, policy.saved.id)).status).not.toBe(200)
  expect(await f.counts()).toEqual(afterRights)
  expect(await policyBytes()).toEqual(originalPolicyBytes)
}, 180000)
