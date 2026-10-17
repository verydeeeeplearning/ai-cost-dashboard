import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { USER_ID } from '../../../support/platform-db'
import { callRoute } from '../../../support/http'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { seedPresentationContractFxCase } from '@/infrastructure/enterprise/presentation-contract-fx-seed'
import { createPublicFixedFxServices } from '@/infrastructure/db/public-fixed-fx-services'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createPublicFixedFxRoutes } from '@/infrastructure/http/routes/enterprise-public-fixed-fx-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import {
  fixedPublicEcbCatalogSourceId,
  FIXED_PUBLIC_ECB_CONNECTOR,
  FIXED_PUBLIC_ECB_PARSER,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'

describe('USD 계약과 KRW 예산의 두 고정 공개 환율 개정', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  beforeAll(async () => {
    f = await createPresentationFixture()
  })
  afterAll(async () => {
    await f?.database.close()
  })
  it('같은 지급 사건을 두 환율로 평가하고 원본·과거 평가·각 출처의 권리를 보존한다', async () => {
    const requestNow = () => new Date()
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow,
      clock: { now: () => requestNow().toISOString() },
    }
    const tcaDeps = { ...f.tcaDeps, requestNow },
      observationDeps = { ...f.observationDeps, requestNow }
    await f.database.client.query(
      "insert into platform_roles(user_id,role,source) values($1,'price_publisher','environment')",
      [USER_ID],
    )
    const services = await createPublicFixedFxServices({
      database: f.database.db,
      observationUnitOfWork: observationDeps.unitOfWork,
      evidence: {
        uow: evidenceDeps.evidenceUow,
        clock: evidenceDeps.clock,
        ids: evidenceDeps.ids,
        hasher: evidenceDeps.hasher,
      },
      hasher: f.deps.hasher,
      requestNow,
    })
    const fxDeps = { ...observationDeps, services }
    const contracts = await seedPresentationContractCases(
      { ...f.deps, requestNow },
      evidenceDeps,
      f.input,
    )
    const input = { ...f.input, contracts }
    const policyBefore = (
      await f.database.client.query(
        'select * from organization_fx_policies where organization_id=$1',
        [f.input.organizationId],
      )
    ).rows
    const value = await seedPresentationContractFxCase(tcaDeps, evidenceDeps, fxDeps, input)
    expect(value.catalogKey).toBe('CS-E05')
    expect(value.costScope).toBe('direct_only')
    expect(value.evaluations).toHaveLength(2)
    const [old, latest] = value.evaluations
    expect(old!.fx).toMatchObject({
      asOf: '2026-10-09',
      rate: '1341.486703551669',
      actualTransactionRateConfirmed: false,
    })
    expect(latest!.fx).toMatchObject({
      asOf: '2026-10-15',
      rate: '1345.895788722341',
      actualTransactionRateConfirmed: false,
    })
    expect(investmentToJson(old!.evaluation.document.result.total)).toEqual({
      status: 'calculated',
      value: { amount: '4024460.110655007', currency: 'KRW' },
    })
    expect(investmentToJson(latest!.evaluation.document.result.total)).toEqual({
      status: 'calculated',
      value: { amount: '4037687.366167023', currency: 'KRW' },
    })
    expect(old!.ledger.ledgerId).toBe(latest!.ledger.ledgerId)
    expect(latest!.ledger.revision.parentRevisionId).toBe(old!.ledger.revision.id)
    expect(old!.ledger.revision.lines.map((row) => row.economicEventId)).toEqual(
      latest!.ledger.revision.lines.map((row) => row.economicEventId),
    )
    expect(old!.evaluation.document.fingerprint).not.toBe(latest!.evaluation.document.fingerprint)
    expect(latest!.ledger.revision.lines).toHaveLength(3)
    expect(
      latest!.ledger.revision.lines.every(
        (row) =>
          row.originalAmount.status === 'calculated' &&
          row.originalAmount.value.currency === 'USD' &&
          row.originalAmount.value.amount.toString() === '1000',
      ),
    ).toBe(true)
    const count = async () =>
      (
        await f.database.client.query<{
          ledgers: number
          revisions: number
          evaluations: number
          audits: number
        }>(
          'select (select count(*)::int from tca_ledgers) ledgers,(select count(*)::int from tca_ledger_revisions) revisions,(select count(*)::int from tca_evaluations) evaluations,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ ledgers: 1, revisions: 2, evaluations: 2 })
    expect(await seedPresentationContractFxCase(tcaDeps, evidenceDeps, fxDeps, input)).toEqual(
      value,
    )
    expect(await count()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select * from organization_fx_policies where organization_id=$1',
          [f.input.organizationId],
        )
      ).rows,
    ).toEqual(policyBefore)
    const sources = await f.database.client.query<{ id: string; auto_publish: boolean }>(
      'select id,auto_publish from catalog_sources where id=any($1::uuid[])',
      [
        [
          fixedPublicEcbCatalogSourceId('ecb-fx-2026-10-09'),
          fixedPublicEcbCatalogSourceId('ecb-fx-2026-10-15'),
        ],
      ],
    )
    expect(sources.rows).toHaveLength(2)
    for (const [index, revision] of ['ecb-fx-2026-10-09', 'ecb-fx-2026-10-15'].entries()) {
      const id = fixedPublicEcbCatalogSourceId(
        revision as 'ecb-fx-2026-10-09' | 'ecb-fx-2026-10-15',
      )
      expect(sources.rows.find((row) => row.id === id)?.auto_publish).toBe(false)
      const connector = new RegisteredSourceConnectors().connectorFor({
        id,
        kind: 'fx',
        scope: { kind: 'public' },
        connectorType: FIXED_PUBLIC_ECB_CONNECTOR,
        parserVersion: FIXED_PUBLIC_ECB_PARSER,
        enabled: true,
        autoPublish: false,
      })!
      expect((await connector.fetchPage(null)).fxRows![0]!.date).toBe(
        index === 0 ? '2026-10-09' : '2026-10-15',
      )
    }
    const { organizationId } = f.input,
      base = `/api/organizations/${organizationId}/enterprise`
    const tca = createEnterpriseTcaRoutes(tcaDeps)
    const read = (runId: string) =>
      callRoute(tca.tcaRead, f.request(`${base}/tca-evaluations/${runId}?dataMode=demo`), {
        organizationId,
        runId,
      })
    expect(await read(old!.evaluation.id)).toMatchObject({
      status: 200,
      body: { document: { fingerprint: old!.evaluation.document.fingerprint } },
    })
    expect(
      await callRoute(
        createPublicFixedFxRoutes(fxDeps).prepare,
        f.request(`${base}/public-fx-reference/from-fixed-capture`, 'POST', {
          dataMode: 'demo',
          referenceRevisionId: 'unregistered',
        }),
        { organizationId },
      ),
    ).toMatchObject({ status: 422 })
    const binding = latest!.evaluation.document.inputManifest.evidenceBindings.find(
      (row) => row.ref.scope === 'public',
    )!
    const context = { scope: 'public' as const }
    const captured = await tcaDeps.unitOfWork.readSnapshot(async (tx) => {
      const evidence = await tx.evidence.getEvidence(context, latest!.fx.referenceEvidence.id)
      if (!evidence) throw Error('evidence')
      return tx.evidence.readCaptureBytes(
        context,
        evidence.captureRevisionId,
        requestNow().toISOString(),
      )
    })
    expect(captured).not.toBeNull()
    const rawDocument = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(captured!))
    const xml = Buffer.from(rawDocument.originalReference.rawCapture.bytesBase64, 'base64')
    expect(createHash('sha256').update(xml).digest('hex')).toBe(
      '7916554da9262b7b328e60aebe05e80d21ba2bfde257a8b6179c8c34277475d4',
    )
    expect(rawDocument.originalReference.observedAt).toBe('2026-10-15')
    const rights = await tcaDeps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.requireCurrentRights(
        context,
        binding.source.id,
        ['read'],
        requestNow().toISOString(),
      ),
    )
    expect(
      await callRoute(
        createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${binding.source.id}/rights`, 'POST', {
          context,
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
        { sourceRevisionId: binding.source.id },
      ),
    ).toMatchObject({ status: 201 })
    expect(
      await callRoute(
        tca.tcaPreview,
        f.request(
          `${base}/tca-evaluations/preview`,
          'POST',
          investmentToJson({ scenario: latest!.evaluation.document.scenario }),
        ),
        { organizationId },
      ),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    expect(
      await callRoute(
        tca.tcaPreview,
        f.request(
          `${base}/tca-evaluations/preview`,
          'POST',
          investmentToJson({ scenario: old!.evaluation.document.scenario }),
        ),
        { organizationId },
      ),
    ).toMatchObject({ status: 200 })
    expect(await read(latest!.evaluation.id)).toMatchObject({ status: 200 })
    expect(await read(old!.evaluation.id)).toMatchObject({ status: 200 })
    await f.role('viewer')
    await expect(
      seedPresentationContractFxCase(tcaDeps, evidenceDeps, fxDeps, input),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await count()).toMatchObject({ ...before, audits: before!.audits + 1 })
  }, 120000)
})
