import { afterAll, beforeAll, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { seedPresentationGpuCase } from '@/infrastructure/enterprise/presentation-gpu-seed'
import { seedPresentationApiCases } from '@/infrastructure/enterprise/presentation-api-seed'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'

let f: Awaited<ReturnType<typeof createPresentationFixture>>
beforeAll(async () => {
  f = await createPresentationFixture()
})
afterAll(async () => {
  await f?.database.close()
})
it('A02의 같은 업무량 API·피크 GPU를 정상 원장/TCA와 workflow에 고정하고 반복 저장하지 않습니다', async () => {
  const requestNow = () => new Date(),
    clock = { now: () => requestNow().toISOString() }
  await f.database.client.query(
    "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
    [USER_ID],
  )
  const observations = { ...f.observationDeps, requestNow }
  const captureDeps = {
    ...observations,
    evidence: {
      uow: { run: observations.unitOfWork.run.bind(observations.unitOfWork) },
      clock,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
    },
  }
  const params = { organizationId: f.input.organizationId }
  expect(
    await callRoute(
      createPublicEconomicBootstrapRoutes(captureDeps).prepare,
      f.request(
        `/api/organizations/${params.organizationId}/enterprise/public-economic-references/prepare`,
        'POST',
        { dataMode: 'demo' },
      ),
      params,
    ),
  ).toMatchObject({ status: 201 })
  const deps = { ...f.tcaDeps, requestNow },
    evidence = { ...f.evidenceDeps, requestNow, clock }
  const publicDeps = {
    ...f.deps,
    requestNow,
    clock,
    reader: new PublishedPublicEconomicRegistry(
      new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
    ),
    access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
  }
  const result = await seedPresentationGpuCase(deps, publicDeps, evidence, captureDeps, f.input)
  expect(result.catalogKey).toBe('CS-A02')
  expect(result.variants.map((v) => v.tca.evaluation.document.result.total)).toEqual(
    ['2662.4', '3890227.2'].map((amount) => ({
      status: 'calculated',
      value: { amount, currency: 'USD' },
    })),
  )
  expect(result.evaluation.document.result).toMatchObject({
    fullTcaRanking: null,
    selectionRecommended: false,
  })
  expect(result.evaluation.document.result.inputManifest.tcaInputs).toHaveLength(2)
  expect(result.draft.alternatives.map((a) => a.qualityRatio)).toEqual([null, null])
  expect(result.variants[1]!.preview).toMatchObject({
    capacity: {
      monthly: { provisionedGpus: '8' },
      peak: { provisionedGpus: '608' },
      provisionedGpus: '608',
    },
  })
  const count = async () =>
    (
      await f.database.client.query<{
        cases: number
        tca: number
        workflow: number
        audits: number
      }>(
        'select (select count(*)::int from enterprise_decision_cases) cases,(select count(*)::int from tca_evaluations) tca,(select count(*)::int from enterprise_decision_evaluations) workflow,(select count(*)::int from audit_events) audits',
      )
    ).rows[0]
  const before = await count()
  expect(before).toMatchObject({ cases: 1, tca: 2, workflow: 1 })
  expect(await seedPresentationGpuCase(deps, publicDeps, evidence, captureDeps, f.input)).toEqual(
    result,
  )
  expect(await count()).toEqual(before)
  const apiCases = await seedPresentationApiCases(deps, publicDeps, evidence, captureDeps, f.input)
  expect([...apiCases.map((c) => c.catalogKey), result.catalogKey].sort()).toEqual([
    'CS-A01',
    'CS-A02',
    'CS-A03',
    'CS-A04',
    'CS-A05',
    'CS-A06',
  ])
  const combined = await count()
  expect(combined).toMatchObject({ cases: 6, tca: 12, workflow: 6 })
  const price = await publicDeps.reader.readFixed({
    kind: 'gpu_price',
    revisionId: 'aws-ec2-price-list-tokyo-20261009203134',
    itemId: 'p5.48xlarge:linux:on_demand',
  })
  const current = await deps.unitOfWork.readSnapshot(async (tx) => {
    const control = await tx.evidence.getSourceControl(
      { scope: 'public' },
      price!.sourceRevisionId!,
    )
    return tx.evidence.getRightsRevision({ scope: 'public' }, control!.currentRightsRevisionId!)
  })
  const sourceRevisionId = price!.sourceRevisionId!
  expect(
    await callRoute(
      createEnterpriseEvidenceRoutes(evidence).evidenceReviewRights,
      f.request(`/api/enterprise/evidence/sources/${sourceRevisionId}/rights`, 'POST', {
        context: { scope: 'public' },
        expected: { revisionId: current!.id, generation: current!.revisionNo },
        review: {
          evidenceLocation: current!.evidenceLocation,
          permissions: { ...current!.permissions, process: 'denied' },
          validFrom: null,
          validUntil: null,
          attribution: current!.attribution,
          restrictions: current!.restrictions,
        },
      }),
      { sourceRevisionId },
    ),
  ).toMatchObject({ status: 201 })
  await expect(
    seedPresentationGpuCase(deps, publicDeps, evidence, captureDeps, f.input),
  ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
  const saved = result.variants[1]!.tca.evaluation,
    tca = createEnterpriseTcaRoutes(deps)
  expect(
    await callRoute(
      tca.tcaPreview,
      f.request(
        `/api/organizations/${params.organizationId}/enterprise/tca-evaluations/preview`,
        'POST',
        investmentToJson({ scenario: saved.document.scenario }),
      ),
      params,
    ),
  ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
  expect(
    await callRoute(
      tca.tcaRead,
      f.request(
        `/api/organizations/${params.organizationId}/enterprise/tca-evaluations/${saved.id}?dataMode=demo`,
      ),
      { ...params, runId: saved.id },
    ),
  ).toMatchObject({ status: 200, body: { document: { fingerprint: saved.document.fingerprint } } })
  expect(await count()).toEqual({ ...combined, audits: combined!.audits + 1 })
}, 240000)
