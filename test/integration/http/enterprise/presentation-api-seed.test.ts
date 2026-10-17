import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { PublishedPublicEconomicRegistry } from '@/infrastructure/enterprise/published-public-economic-registry'
import { DrizzlePublishedPublicEconomicBindingReader } from '@/infrastructure/db/repositories/published-public-economic-binding-reader'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { seedPresentationApiCases } from '@/infrastructure/enterprise/presentation-api-seed'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'

describe('공개 API 가격의 업무별 저장·고정 평가', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('A01·03·04·05·06의 서로 다른 입력과 품질·응답 제약을 고정한다', async () => {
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
    expect(
      await callRoute(
        createPublicEconomicBootstrapRoutes({
          ...observations,
          evidence: {
            uow: { run: observations.unitOfWork.run.bind(observations.unitOfWork) },
            clock,
            ids: f.deps.ids,
            hasher: f.deps.hasher,
          },
        }).prepare,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/public-economic-references/prepare`,
          'POST',
          { dataMode: 'demo' },
        ),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 201 })
    const deps = { ...f.tcaDeps, requestNow },
      evidence = { ...f.evidenceDeps, requestNow, clock }
    const publicDeps = {
      ...f.deps,
      requestNow,
      reader: new PublishedPublicEconomicRegistry(
        new DrizzlePublishedPublicEconomicBindingReader(f.database.db),
      ),
      access: new ReadPublicEconomicAccess(f.deps.unitOfWork),
      clock,
    }
    const value = await seedPresentationApiCases(deps, publicDeps, evidence, captureDeps, f.input)
    expect(value.map((row) => row.catalogKey)).toEqual([
      'CS-A01',
      'CS-A03',
      'CS-A04',
      'CS-A05',
      'CS-A06',
    ])
    const totals = value.map((row) =>
      row.variants.map((variant) => variant.tca.evaluation.document.result.total),
    )
    expect(totals).toEqual(
      [
        ['11', '33'],
        ['120', '525'],
        ['450', '295.5'],
        ['66', '33'],
        ['44', '132'],
      ].map((amounts) =>
        amounts.map((amount) => ({ status: 'calculated', value: { amount, currency: 'USD' } })),
      ),
    )
    for (const row of value) {
      expect(row.evaluation.document.result).toMatchObject({
        fullTcaRanking: null,
        selectionRecommended: false,
      })
      expect(row.evaluation.document.result.inputManifest.tcaInputs).toHaveLength(2)
    }
    const cache = value.find((row) => row.catalogKey === 'CS-A04')!
    const quality = value.find((row) => row.catalogKey === 'CS-A06')!
    expect(quality.draft.alternatives.map((row) => row.responseTime?.valueMs)).toEqual([
      '4000',
      '2500',
    ])
    expect(
      quality.evaluation.document.result.alternativeResults.map((row) =>
        row.constraintResults.map((check) => check.status),
      ),
    ).toEqual([
      ['violated', 'violated'],
      ['satisfied', 'satisfied'],
    ])
    expect(cache.variants[0]!.preview.volume).toEqual(cache.variants[1]!.preview.volume)
    const count = async () =>
      (
        await f.database.client.query<{ cases: number; workflows: number; audits: number }>(
          'select (select count(*)::int from enterprise_decision_cases) cases,(select count(*)::int from enterprise_decision_evaluations) workflows,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ cases: 5, workflows: 5 })
    expect(
      await seedPresentationApiCases(deps, publicDeps, evidence, captureDeps, f.input),
    ).toEqual(value)
    expect(await count()).toEqual(before)
    const publicRef = value[0]!.draft.alternatives[0]!.evidence.find(
      (row) => row.scope === 'public',
    )!
    const binding = await deps.unitOfWork.readSnapshot(async (tx) => {
      const document = await tx.evidence.getEvidence({ scope: 'public' }, publicRef.revisionId)
      const capture = await tx.evidence.getCapture({ scope: 'public' }, document!.captureRevisionId)
      const bytes = await tx.evidence.readCaptureBytes(
        { scope: 'public' },
        capture!.id,
        clock.now(),
      )
      const control = await tx.evidence.getSourceControl(
        { scope: 'public' },
        document!.sourceRevisionId,
      )
      const rights = await tx.evidence.getRightsRevision(
        { scope: 'public' },
        control!.currentRightsRevisionId!,
      )
      return { document, capture, bytes, rights }
    })
    expect(binding.document!.provenance.syntheticDependency).toBe(false)
    expect(binding.capture!.storage.kind).toBe('native')
    expect(JSON.parse(new TextDecoder().decode(binding.bytes!))).toMatchObject({
      format: 'ai-cost-dashboard/public-api-numeric-reference',
      originalPageBytesPreserved: false,
      price: { rate: '1' },
    })
    const rights = binding.rights!,
      sourceRevisionId = binding.document!.sourceRevisionId
    expect(
      await callRoute(
        createEnterpriseEvidenceRoutes(evidence).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${sourceRevisionId}/rights`, 'POST', {
          context: { scope: 'public' },
          expected: { revisionId: rights.id, generation: rights.revisionNo },
          review: {
            evidenceLocation: rights.evidenceLocation,
            permissions: { ...rights.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: rights.attribution,
            restrictions: rights.restrictions,
          },
        }),
        { sourceRevisionId },
      ),
    ).toMatchObject({ status: 201 })
    const fixed = value[0]!.variants[0]!.tca.evaluation
    const tca = createEnterpriseTcaRoutes(deps)
    expect(
      await callRoute(
        tca.tcaPreview,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/tca-evaluations/preview`,
          'POST',
          investmentToJson({ scenario: fixed.document.scenario }),
        ),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    await expect(
      seedPresentationApiCases(deps, publicDeps, evidence, captureDeps, f.input),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(
      await callRoute(
        tca.tcaRead,
        f.request(
          `/api/organizations/${f.input.organizationId}/enterprise/tca-evaluations/${fixed.id}?dataMode=demo`,
        ),
        { organizationId: f.input.organizationId, runId: fixed.id },
      ),
    ).toMatchObject({
      status: 200,
      body: { document: { fingerprint: fixed.document.fingerprint } },
    })
    expect(await count()).toMatchObject({ ...before, audits: before!.audits + 1 })
  }, 240000)
})
