import { beforeAll, afterAll, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createPublicElectricityFixture } from '../../../support/public-electricity-fixture'
import { callRoute } from '../../../support/http'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { DrizzleTcaPublicElectricityInputReader } from '@/infrastructure/db/repositories/tca-public-electricity-input-reader'
import { unknownCost } from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'

let f: Awaited<ReturnType<typeof createPublicElectricityFixture>>
beforeAll(async () => {
  f = await createPublicElectricityFixture()
}, 60000)
afterAll(async () => {
  await f?.close()
})
it('고정 공개 HWPX와 시스템 전력 설정을 정상 API로 저장하고 부분 TCA·새 안건 평가로 소비합니다', async () => {
  const { selection: s, routes } = f,
    org = { organizationId: s.organizationId }
  const capturePath = `/api/organizations/${s.organizationId}/enterprise/public-electricity-reference/from-capture`
  const capture = await callRoute(
    routes.capturePublic,
    f.f.request(capturePath, 'POST', { dataMode: s.dataMode }, randomUUID()),
    org,
  )
  expect(capture.status).toBe(201)
  const source = await f.decisions.readWorkflowEvaluation(
    f.context,
    { scope: f.bootstrap.scope, caseId: s.caseId, evaluationRunId: s.evaluationRunId },
    { now: () => f.context.now.toISOString() },
  )
  const path = `/api/organizations/${s.organizationId}/enterprise/decision-cases/${s.caseId}/evaluations/${s.evaluationRunId}/public-electricity/from-profile`
  const params = { ...org, caseId: s.caseId, evaluationRunId: s.evaluationRunId }
  const body = {
      dataMode: s.dataMode,
      evaluationFingerprint: s.evaluationFingerprint,
      alternativeRevisionId: s.alternativeRevisionId,
    },
    key = randomUUID()
  const posted = await callRoute(routes.fromProfile, f.f.request(path, 'POST', body, key), params)
  expect(posted.status).toBe(201)
  const result = posted.body as Awaited<ReturnType<typeof f.services.costs.execute>>
  expect(result.cost).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '2309010', currency: 'KRW' },
  })
  expect(result.billingReference).toMatchObject({
    status: 'unknown',
    knownPartial: { amount: '2846760', currency: 'KRW' },
  })
  expect(result.profile.billingCycle.kind).toBe('synthetic_utc_calendar_month')
  const next = await f.decisions.readWorkflowEvaluation(
    f.context,
    { scope: f.bootstrap.scope, caseId: s.caseId, evaluationRunId: result.workflowEvaluationRunId },
    { now: () => f.context.now.toISOString() },
  )
  expect(next.document.fingerprint).toBe(result.workflowFingerprint)
  const stored = await f.unitOfWork.readSnapshot(async (tx) => {
    const boundary = await tx.costLedgers.getBoundaryRevision(s, result.boundaryRevisionId)
    const ledger = await tx.costLedgers.getLedgerRevision(s, result.ledgerRevisionId)
    if (!boundary || !ledger) throw new Error('고정 전력 원장 누락')
    return { boundary, ledger }
  })
  await expect(
    new DrizzleTcaPublicElectricityInputReader(f.f.database.db).validate(stored.boundary, [
      {
        ...stored.ledger.lines[0]!,
        originalAmount: unknownCost('TAMPERED', ['amount'], Money.zero('KRW')),
      },
    ]),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  expect(next.document.result.fullTcaRanking).toBeNull()
  const originalRefs = source.document.result.inputManifest.tcaInputs
  expect(
    next.document.result.inputManifest.tcaInputs.filter(
      (ref) => ref.alternativeRevisionId !== s.alternativeRevisionId,
    ),
  ).toEqual(originalRefs)
  expect(next.document.result.inputManifest.tcaInputs).toContainEqual(
    expect.objectContaining({
      alternativeRevisionId: s.alternativeRevisionId,
      runId: result.tcaEvaluationRunId,
      fingerprint: result.tcaFingerprint,
    }),
  )
  const count = await f.counts()
  expect(
    (await callRoute(routes.fromProfile, f.f.request(path, 'POST', body, key), params)).body,
  ).toEqual(posted.body)
  expect(await f.counts()).toEqual(count)
  const nextGetPath = `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/public-electricity?dataMode=${s.dataMode}&evaluationRunId=${result.workflowEvaluationRunId}&fingerprint=${result.workflowFingerprint}&alternativeRevisionId=${s.alternativeRevisionId}`
  const nextGet = await callRoute(routes.preview, f.f.request(nextGetPath), {
    ...org,
    caseId: s.caseId,
  })
  expect(nextGet.status).toBe(200)
  expect(nextGet.body).toMatchObject({
    prepared: true,
    source: result.profile,
    evidence: result.evidence,
    cost: result.cost,
    canCreateEvaluation: false,
    reasonCode: 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER',
  })
  expect(await f.counts()).toEqual(count)
  const getPath = `/api/organizations/${s.organizationId}/enterprise/views/decision-cases/${s.caseId}/public-electricity?dataMode=${s.dataMode}&evaluationRunId=${s.evaluationRunId}&fingerprint=${s.evaluationFingerprint}&alternativeRevisionId=${s.alternativeRevisionId}`
  const got = await callRoute(routes.preview, f.f.request(getPath), { ...org, caseId: s.caseId })
  expect(got.status).toBe(200)
  expect(got.body).toMatchObject({
    prepared: true,
    cost: result.cost,
    currentTariffConfirmed: false,
    actualInvoiceConfirmed: false,
  })
  expect(await f.counts()).toEqual(count)
  const tariffEvidence = await f.unitOfWork.readSnapshot((tx) =>
    tx.evidence.getEvidence({ scope: 'public' }, result.evidence.tariff.ref.revisionId),
  )
  if (!tariffEvidence) throw new Error('공개 원문 근거 누락')
  const control = await f.unitOfWork.readSnapshot((tx) =>
    tx.evidence.getSourceControl({ scope: 'public' }, tariffEvidence.sourceRevisionId),
  )
  const rights = control?.currentRightsRevisionId
    ? await f.unitOfWork.readSnapshot((tx) =>
        tx.evidence.getRightsRevision({ scope: 'public' }, control.currentRightsRevisionId!),
      )
    : null
  if (!rights || !control) throw new Error('공개 현재 권리 누락')
  await new ReviewEnterpriseSourceRights({
    uow: { run: f.observationUow.run.bind(f.observationUow) },
    clock: { now: () => f.context.now.toISOString() },
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }).execute(
    f.context.actor,
    { scope: 'public' },
    tariffEvidence.sourceRevisionId,
    {
      evidenceLocation: rights.evidenceLocation,
      permissions: { ...rights.permissions, read: 'denied' },
      validFrom: rights.validFrom,
      validUntil: rights.validUntil,
      attribution: rights.attribution,
      restrictions: rights.restrictions,
    },
    { revisionId: rights.id, generation: control.rightsGeneration },
  )
  expect(
    (await callRoute(routes.preview, f.f.request(getPath), { ...org, caseId: s.caseId })).status,
  ).toBeGreaterThanOrEqual(400)
  expect(
    (await callRoute(routes.fromProfile, f.f.request(path, 'POST', body, key), params)).status,
  ).toBeGreaterThanOrEqual(400)
}, 60000)
