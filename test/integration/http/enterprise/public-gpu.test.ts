import { beforeAll, afterAll, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createPublicGpuFixture } from '../../../support/public-gpu-fixture'
import { callRoute } from '../../../support/http'
import type {
  PublicGpuPreviewDto,
  PublicGpuConsumptionDto,
} from '@/application/enterprise/dtos/public-gpu-profile'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ManageEvidenceRetention } from '@/application/enterprise/use-cases/evidence-retention'
import { DrizzleEvidenceRetentionUnitOfWork } from '@/infrastructure/db/evidence-retention-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'

let f: Awaited<ReturnType<typeof createPublicGpuFixture>>
beforeAll(async () => {
  f = await createPublicGpuFixture({ requestAt: new Date() })
}, 60000)
afterAll(async () => {
  await f?.close()
})
it('정상 회사 설정이 별도 클라우드 대안과 고정 공개 가격 후보를 만들고 GET은 저장하지 않습니다', async () => {
  const initial = f.selection
  const powerCapture = await callRoute(
    f.routes.capturePublic,
    f.f.request(
      `/api/organizations/${initial.organizationId}/enterprise/public-electricity-reference/from-capture`,
      'POST',
      { dataMode: initial.dataMode },
      randomUUID(),
    ),
    { organizationId: initial.organizationId },
  )
  expect(powerCapture.status, JSON.stringify(powerCapture.body)).toBe(201)
  const power = await callRoute(
    f.routes.fromProfile,
    f.f.request(
      `/api/organizations/${initial.organizationId}/enterprise/decision-cases/${initial.caseId}/evaluations/${initial.evaluationRunId}/public-electricity/from-profile`,
      'POST',
      {
        dataMode: initial.dataMode,
        evaluationFingerprint: initial.evaluationFingerprint,
        alternativeRevisionId: initial.alternativeRevisionId,
      },
      randomUUID(),
    ),
    {
      organizationId: initial.organizationId,
      caseId: initial.caseId,
      evaluationRunId: initial.evaluationRunId,
    },
  )
  expect(power.status, JSON.stringify(power.body)).toBe(201)
  const powerPin = power.body as {
    workflowEvaluationRunId: string
    workflowFingerprint: string
    profile: { caseRevisionId: string }
  }
  const s = {
      ...initial,
      evaluationRunId: powerPin.workflowEvaluationRunId,
      evaluationFingerprint: powerPin.workflowFingerprint,
    },
    params = {
      organizationId: s.organizationId,
      caseId: s.caseId,
      evaluationRunId: s.evaluationRunId,
    }
  const key = randomUUID()
  const cloud = await callRoute(
    f.gpuCloudRoutes.prepareCloudAlternative,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${s.evaluationRunId}/public-gpu/prepare-cloud-alternative`,
      'POST',
      { dataMode: s.dataMode, evaluationFingerprint: s.evaluationFingerprint },
      key,
    ),
    params,
  )
  expect(cloud.status, JSON.stringify(cloud.body)).toBe(201)
  const pin = cloud.body as typeof s
  expect(pin.alternativeRevisionId).not.toBe(s.alternativeRevisionId)
  const original = await f.observationUow.readSnapshot((tx) =>
    tx.cases.getAlternativeRevision(s, s.alternativeRevisionId),
  )
  expect(original?.changeType).toBe('self_hosted')
  const revised = await f.observationUow.readSnapshot(async (tx) => {
    const evalDoc = await tx.evaluations.getWorkflowById(s, pin.evaluationRunId)
    return evalDoc ? tx.cases.listAlternativeRevisions(s, evalDoc.caseRevisionId) : []
  })
  const oldEnergy = revised.find((v) => v.entityId === original!.entityId)!
  const fixedEnergy = await f.observationUow.readSnapshot((tx) =>
    f.services.source.readInSnapshot(
      f.context,
      {
        ...s,
        evaluationRunId: pin.evaluationRunId,
        evaluationFingerprint: pin.evaluationFingerprint,
        alternativeRevisionId: oldEnergy!.id,
      },
      tx,
      'read',
    ),
  )
  expect(fixedEnergy?.profile).toMatchObject({
    caseRevisionId: (power.body as { profile: { caseRevisionId: string } }).profile.caseRevisionId,
    alternativeRevisionId: initial.alternativeRevisionId,
  })
  const energyPreview = await callRoute(
    f.routes.preview,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/public-electricity?${new URLSearchParams({ dataMode: s.dataMode, evaluationRunId: pin.evaluationRunId, fingerprint: pin.evaluationFingerprint, alternativeRevisionId: oldEnergy.id })}`,
      'GET',
    ),
    { organizationId: s.organizationId, caseId: s.caseId },
  )
  expect(energyPreview.status, JSON.stringify(energyPreview.body)).toBe(200)
  expect(energyPreview.body).toMatchObject({
    prepared: true,
    canCreateEvaluation: false,
    source: {
      caseRevisionId: powerPin.profile.caseRevisionId,
      alternativeRevisionId: initial.alternativeRevisionId,
    },
    cost: { status: 'unknown', knownPartial: { amount: '2309010', currency: 'KRW' } },
  })
  const captured = await callRoute(
    f.gpuRoutes.capturePublic,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/public-gpu-reference/from-capture`,
      'POST',
      { dataMode: s.dataMode },
      randomUUID(),
    ),
    { organizationId: s.organizationId },
  )
  expect(captured.status, JSON.stringify(captured.body)).toBe(201)
  const fxKey = randomUUID(),
    fxPath = `/api/organizations/${s.organizationId}/enterprise/public-fx-reference/from-fixed-capture`
  const fx = await callRoute(
    f.fixedFxRoutes.prepare,
    f.f.request(fxPath, 'POST', { dataMode: s.dataMode }, fxKey),
    { organizationId: s.organizationId },
  )
  expect(fx.status, JSON.stringify(fx.body)).toBe(201)
  expect(fx.body).toMatchObject({
    scope: 'public',
    rate: '1341.486703551669',
    asOf: '2026-10-09',
    actualTransactionRateConfirmed: false,
  })
  const afterFx = await f.counts()
  expect(
    (
      await callRoute(
        f.fixedFxRoutes.prepare,
        f.f.request(fxPath, 'POST', { dataMode: s.dataMode }, fxKey),
        { organizationId: s.organizationId },
      )
    ).status,
  ).toBe(200)
  expect(await f.counts()).toEqual(afterFx)
  const before = await f.counts()
  const preview = await callRoute(
    f.gpuRoutes.preview,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/public-gpu?${new URLSearchParams({ dataMode: s.dataMode, evaluationRunId: pin.evaluationRunId, fingerprint: pin.evaluationFingerprint, alternativeRevisionId: pin.alternativeRevisionId })}`,
      'GET',
    ),
    { organizationId: s.organizationId, caseId: s.caseId },
  )
  expect(preview.status, JSON.stringify(preview.body)).toBe(200)
  expect((preview.body as PublicGpuPreviewDto).candidates).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        instanceType: 'p5.48xlarge',
        gpusPerInstance: 8,
        instanceCount: '1',
        billedHoursPerInstance: '120',
        billingUnit: 'instance_hour',
        electricityPricing: 'not_separately_priced',
        cost: expect.objectContaining({
          status: 'unknown',
          knownPartial: { amount: '8256', currency: 'USD' },
          missingFields: expect.any(Array),
        }),
      }),
    ]),
  )
  expect(await f.counts()).toEqual(before)
  const selected = (preview.body as PublicGpuPreviewDto).candidates.find(
    (v) => v.instanceType === 'p5.48xlarge',
  )!
  expect(selected.available).toBe(true)
  const consumptionKey = randomUUID(),
    consumptionPath = `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${pin.evaluationRunId}/public-gpu/from-profile`
  const consumeBody = {
    dataMode: s.dataMode,
    evaluationFingerprint: pin.evaluationFingerprint,
    alternativeRevisionId: pin.alternativeRevisionId,
    profileCandidateId: selected.id,
  }
  const consumed = await callRoute(
    f.gpuRoutes.fromProfile,
    f.f.request(consumptionPath, 'POST', consumeBody, consumptionKey),
    { ...params, evaluationRunId: pin.evaluationRunId },
  )
  expect(consumed.status, JSON.stringify(consumed.body)).toBe(201)
  const next = consumed.body as PublicGpuConsumptionDto
  expect(next.cost).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '11075314.224522579264', currency: 'KRW' },
  })
  const afterConsume = await f.counts()
  const restored = await callRoute(
    f.gpuRoutes.preview,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/public-gpu?${new URLSearchParams({ dataMode: s.dataMode, evaluationRunId: next.workflowEvaluationRunId, fingerprint: next.workflowFingerprint, alternativeRevisionId: pin.alternativeRevisionId })}`,
      'GET',
    ),
    { organizationId: s.organizationId, caseId: s.caseId },
  )
  expect(restored.status, JSON.stringify(restored.body)).toBe(200)
  expect(restored.body).toMatchObject({
    candidates: [
      { id: selected.id, available: false, reasonCode: 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER' },
    ],
  })
  expect(await f.counts()).toEqual(afterConsume)
  const replayConsumption = () =>
    callRoute(
      f.gpuRoutes.fromProfile,
      f.f.request(consumptionPath, 'POST', consumeBody, consumptionKey),
      { ...params, evaluationRunId: pin.evaluationRunId },
    )
  expect((await replayConsumption()).status).toBe(201)
  expect(await f.counts()).toEqual(afterConsume)
  const rightsDeps = {
    uow: { run: f.observationUow.run.bind(f.observationUow) },
    clock: { now: () => f.context.now.toISOString() },
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }
  const changeProcess = async (
    context: EnterpriseEvidenceContext,
    sourceId: string,
    denied: boolean,
  ) =>
    f.observationUow.writeSnapshot(async (tx) => {
      const head = await tx.evidence.getSourceControl(context, sourceId),
        prior = head?.currentRightsRevisionId
          ? await tx.evidence.getRightsRevision(context, head.currentRightsRevisionId)
          : null
      if (!head || !prior) throw new Error('현재 고정 권리 근거가 없습니다.')
      const original = {
        evidenceLocation: prior.evidenceLocation,
        permissions: prior.permissions,
        validFrom: prior.validFrom,
        validUntil: prior.validUntil,
        attribution: prior.attribution,
        restrictions: prior.restrictions,
      }
      await new ReviewEnterpriseSourceRights(rightsDeps).execute(
        f.context.actor,
        context,
        sourceId,
        {
          ...original,
          permissions: { ...original.permissions, process: denied ? 'denied' : 'allowed' },
        },
        { revisionId: head.currentRightsRevisionId, generation: head.rightsGeneration },
        tx,
      )
    })
  const publicPrice = await f.observationUow.readSnapshot((tx) =>
    f.gpuServices.source.readInSnapshot(f.context, tx, 'read'),
  )
  if (!publicPrice) throw new Error('공개 가격 근거가 없습니다.')
  await changeProcess({ scope: 'public' }, publicPrice.sourceRevisionId, true)
  let restrictedCounts = await f.counts()
  expect((await replayConsumption()).status).not.toBe(201)
  expect(await f.counts()).toEqual(restrictedCounts)
  await changeProcess({ scope: 'public' }, publicPrice.sourceRevisionId, false)
  const fxSourceId = await f.observationUow.readSnapshot(async (tx) => {
    const point = await f.fixedFxServices.source.read(f.context, tx, 'read')
    return point
      ? (await tx.evidence.getEvidence({ scope: 'public' }, point.id))?.sourceRevisionId
      : null
  })
  if (!fxSourceId) throw new Error('고정 FX 근거가 없습니다.')
  await changeProcess({ scope: 'public' }, fxSourceId, true)
  restrictedCounts = await f.counts()
  expect((await replayConsumption()).status).not.toBe(201)
  expect(await f.counts()).toEqual(restrictedCounts)
  await changeProcess({ scope: 'public' }, fxSourceId, false)
  const privateProfile = await f.observationUow.readSnapshot((tx) =>
    tx.evidence.getEvidence(
      { scope: 'organization', ...f.bootstrap.scope },
      next.profileEvidence.id,
    ),
  )
  if (!privateProfile) throw new Error('고정 회사 설정이 없습니다.')
  const retentionUow = new DrizzleEvidenceRetentionUnitOfWork(f.f.database.db)
  const retention = new ManageEvidenceRetention({
    unitOfWork: retentionUow,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.f.database.db),
    clock: rightsDeps.clock,
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  })
  await retentionUow.run(async (tx) => {
    const policy = await retention.setPolicy(
      f.context,
      f.bootstrap.scope,
      privateProfile.captureRevisionId,
      {
        expiresAt: f.context.now.toISOString(),
        hold: false,
        reasonCode: 'SYNTHETIC_GPU_RAW_EXPIRY_TEST',
        expectedGeneration: 0,
      },
      tx,
    )
    await retention.expire(
      f.context,
      f.bootstrap.scope,
      privateProfile.captureRevisionId,
      policy.id,
      tx,
    )
  })
  restrictedCounts = await f.counts()
  expect((await replayConsumption()).status).not.toBe(201)
  expect(await f.counts()).toEqual(restrictedCounts)
  await f.observationUow.writeSnapshot(async (tx) => {
    const context = { scope: 'organization' as const, ...f.bootstrap.scope }
    const originalPowerEvidence = await tx.evidence.getEvidence(
      context,
      fixedEnergy!.pins.profile.ref.revisionId,
    )
    if (!originalPowerEvidence) throw new Error('원래 평가의 전력 설정 근거가 없습니다.')
    const sourceId = originalPowerEvidence.sourceRevisionId
    const head = await tx.evidence.getSourceControl(context, sourceId)
    await new ReviewEnterpriseSourceRights({
      uow: { run: f.observationUow.run.bind(f.observationUow) },
      clock: { now: () => f.context.now.toISOString() },
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    }).execute(
      f.context.actor,
      context,
      sourceId,
      {
        evidenceLocation: 'document:revoked-cloud-replay-source',
        permissions: {
          read: 'allowed',
          store: 'allowed',
          process: 'denied',
          internal_report: 'denied',
          external_report: 'denied',
          redistribute: 'denied',
        },
        validFrom: null,
        validUntil: null,
        attribution: '합성 검증의 원천 처리 권리 회수',
        restrictions: [],
      },
      {
        revisionId: head?.currentRightsRevisionId ?? null,
        generation: head?.rightsGeneration ?? 0,
      },
      tx,
    )
  })
  const afterRevoke = await f.counts()
  const replay = await callRoute(
    f.gpuCloudRoutes.prepareCloudAlternative,
    f.f.request(
      `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${s.evaluationRunId}/public-gpu/prepare-cloud-alternative`,
      'POST',
      { dataMode: s.dataMode, evaluationFingerprint: s.evaluationFingerprint },
      key,
    ),
    params,
  )
  expect(replay.status).not.toBe(201)
  expect(await f.counts()).toEqual(afterRevoke)
}, 180000)
