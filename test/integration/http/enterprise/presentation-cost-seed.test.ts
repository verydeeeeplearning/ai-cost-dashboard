import { afterEach, describe, expect, it } from 'vitest'
import { seedPresentationCostCases } from '@/infrastructure/enterprise/presentation-cost-seed'
import { createPresentationCostBindings } from '@/infrastructure/enterprise/presentation-cost-bindings'
import { FilePresentationCaseCatalog } from '@/infrastructure/enterprise/file-presentation-case-catalog'
import { enterpriseTestArtifactDirectory } from '../../../support/enterprise-test-storage'
import { TcaLedgerCommands } from '@/application/tca/ledger-commands'
import { ExistingPresentationTargetReader } from '@/infrastructure/enterprise/presentation-case-target-reader'
import { seedPresentationResourceCases } from '@/infrastructure/enterprise/presentation-resource-seed'
import { seedPresentationContractCases } from '@/infrastructure/enterprise/presentation-contract-seed'
import { createPublicFixedFxServices } from '@/infrastructure/db/public-fixed-fx-services'
import { createPresentationFixture } from '../../../support/enterprise-presentation'
import { USER_ID } from '../../../support/platform-db'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { callRoute } from '../../../support/http'

describe('전체 비용의 경계·인식·원천·누락 사례 저장', () => {
  let f: Awaited<ReturnType<typeof createPresentationFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('여섯 사례를 기존 원장·평가에 저장하고 같은 준비를 반복해도 기록이 늘지 않는다', async () => {
    f = await createPresentationFixture()
    const now = () => new Date('2026-10-16T00:00:00.000Z')
    const evidenceDeps = {
      ...f.evidenceDeps,
      requestNow: now,
      clock: { now: () => now().toISOString() },
    }
    const tcaDeps = { ...f.tcaDeps, requestNow: now }
    const observationDeps = { ...f.observationDeps, requestNow: now }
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
      requestNow: now,
    })
    const fxDeps = { ...observationDeps, services }
    const resources = await seedPresentationResourceCases(f.deps, f.evidenceDeps, f.input)
    const contracts = await seedPresentationContractCases(f.deps, f.evidenceDeps, f.input)
    const input = { ...f.input, resources, contracts }
    const prepared = await seedPresentationCostCases(tcaDeps, evidenceDeps, fxDeps, input)
    expect(prepared).toHaveLength(6)
    const bindings = createPresentationCostBindings(f.input, prepared)
    expect(bindings).toHaveLength(6)
    expect(bindings.flatMap((row) => row.costVariants ?? [])).toHaveLength(
      prepared.reduce((sum, row) => sum + row.evaluations.length, 0),
    )
    const catalogRoot = enterpriseTestArtifactDirectory('cost-case-bindings')
    const catalog = new FilePresentationCaseCatalog(catalogRoot)
    await catalog.save(
      {
        format: 'enterprise-presentation-seed/1',
        organizationId: f.input.organizationId,
        dataMode: 'demo',
        sessionId: f.input.sessionId,
        datasetVersion: f.input.datasetVersion,
        createdAt: now().toISOString(),
        state: 'preparing',
        completedSteps: ['services', 'costs'],
        services: f.input.services,
        bindings,
      },
      0,
    )
    expect((await new FilePresentationCaseCatalog(catalogRoot).get(f.input))?.bindings).toEqual(
      bindings,
    )
    for (const binding of bindings) {
      expect(binding.target.kind).toBe('tca_ledger')
      const source = prepared.find((row) => row.catalogKey === binding.catalogKey)!
      for (const ref of binding.costVariants!) {
        const variant = source.evaluations.find((row) => row.key === ref.key)!
        expect(ref).toEqual({
          key: variant.key,
          ledgerId: variant.ledger.ledgerId,
          ledgerRevisionId: variant.ledger.revision.id,
          ledgerHash: variant.ledger.revision.payloadHash,
          evaluationRunId: variant.evaluation.id,
          fingerprint: variant.evaluation.document.fingerprint,
        })
      }
    }
    const wrongHash = prepared.map((row, index) =>
      index
        ? row
        : {
            ...row,
            evaluations: row.evaluations.map((variant) => ({
              ...variant,
              evaluation: {
                ...variant.evaluation,
                document: {
                  ...variant.evaluation.document,
                  inputManifest: {
                    ...variant.evaluation.document.inputManifest,
                    ledgerHash: '0'.repeat(64),
                  },
                },
              },
            })),
          },
    )
    expect(() => createPresentationCostBindings(f.input, wrongHash)).toThrow()
    const wrongScope = prepared.map((row, index) =>
      index
        ? row
        : {
            ...row,
            evaluations: row.evaluations.map((variant) => ({
              ...variant,
              evaluation: {
                ...variant.evaluation,
                document: {
                  ...variant.evaluation.document,
                  scenario: {
                    ...variant.evaluation.document.scenario,
                    tca: {
                      ...variant.evaluation.document.scenario.tca,
                      organizationId: '00000000-0000-4000-8000-000000000999',
                    },
                  },
                },
              },
            })),
          },
    )
    expect(() => createPresentationCostBindings(f.input, wrongScope)).toThrow()
    const get = (key: string) => prepared.find((row) => row.catalogKey === key)!
    const result = (key: string, label: string) =>
      get(key).evaluations.find((row) => row.key === label)!.evaluation.document.result
    const unused = async (): Promise<never> => {
      throw new Error('이 시험의 대상이 아닙니다.')
    }
    const targetReader = new ExistingPresentationTargetReader({
      services: { read: unused },
      decisions: { read: unused },
      investments: { read: unused },
      observations: { read: unused, readMeasurement: unused },
      tcaLedgers: new TcaLedgerCommands(tcaDeps),
    })
    const targetContext = {
      actor: await f.deps.currentActor.current(),
      requestId: 'fixed-cost-case-target',
      now: now(),
    }
    const scope = { organizationId: f.input.organizationId, dataMode: 'demo' as const }
    for (const row of prepared)
      for (const item of row.evaluations) {
        expect(
          await targetReader.read(targetContext, scope, {
            kind: 'tca_ledger',
            entityId: item.ledger.ledgerId,
            revisionId: item.ledger.revision.id,
          }),
        ).toEqual({
          ...scope,
          kind: 'tca_ledger',
          entityId: item.ledger.ledgerId,
          revisionId: item.ledger.revision.id,
          state: 'saved',
          serviceId: row.serviceId,
        })
      }
    await expect(
      targetReader.read(targetContext, scope, {
        kind: 'tca_ledger',
        entityId: get('CS-C01').evaluations[0]!.ledger.ledgerId,
        revisionId: get('CS-C02').evaluations[0]!.ledger.revision.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(
      targetReader.read(
        targetContext,
        {
          organizationId: '00000000-0000-4000-8000-000000000999',
          dataMode: 'demo',
        },
        {
          kind: 'tca_ledger',
          entityId: get('CS-C01').evaluations[0]!.ledger.ledgerId,
          revisionId: get('CS-C01').evaluations[0]!.ledger.revision.id,
        },
      ),
    ).rejects.toBeInstanceOf(Error)
    expect(result('CS-C01', 'partial').total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '350000' },
    })
    expect(result('CS-C02', 'cash').total).toMatchObject({
      status: 'calculated',
      value: { amount: '12000000' },
    })
    expect(result('CS-C02', 'period').total).toMatchObject({
      status: 'calculated',
      value: { amount: '500000' },
    })
    expect(result('CS-C02', 'no-policy').total).toMatchObject({ status: 'unknown' })
    expect(result('CS-C03', 'transition').total).toMatchObject({
      status: 'calculated',
      value: { amount: '3900000' },
    })
    expect(result('CS-C03', 'steady').total).toMatchObject({
      status: 'calculated',
      value: { amount: '700000' },
    })
    expect(result('CS-C04', 'reconciled').total).toMatchObject({
      status: 'calculated',
      value: { amount: '1000000' },
    })
    expect(result('CS-C04', 'reconciled').rows.map((row) => row.includedInTotal)).toEqual([
      true,
      false,
    ])
    expect(result('CS-C05', 'no-fx').total).toMatchObject({ status: 'unknown' })
    expect(result('CS-C05', 'fixed-fx').total).toMatchObject({
      status: 'calculated',
      value: { amount: '1341486.703551669' },
    })
    expect(result('CS-C06', 'missing').total).toMatchObject({
      status: 'unknown',
      knownPartial: { amount: '500000' },
    })
    expect(result('CS-C06', 'completed').total).toMatchObject({
      status: 'calculated',
      value: { amount: '700000' },
    })
    for (const row of prepared)
      for (const item of row.evaluations) {
        expect(item.evaluation.document.result.claimEligibility.realizedSavings).toBe(false)
        expect(item.evaluation.document.result.outcome).toMatchObject({ status: 'unknown' })
      }
    const count = async () =>
      (
        await f.database.client.query(
          'select (select count(*)::int from tca_ledgers) ledgers,(select count(*)::int from tca_evaluations) evaluations,(select count(*)::int from audit_events) audits',
        )
      ).rows[0]
    const before = await count()
    expect(before).toMatchObject({ ledgers: 11, evaluations: 11 })
    expect(await seedPresentationCostCases(tcaDeps, evidenceDeps, fxDeps, input)).toEqual(prepared)
    expect(await count()).toEqual(before)
    const getEvaluation = (key: string, label: string) =>
      get(key).evaluations.find((row) => row.key === label)!
    const shared = getEvaluation('CS-C04', 'reconciled').ledger
    const first = shared.revision.lines[0]!,
      second = shared.revision.lines[1]!
    expect(first.economicEventId).toBe(
      resources.find((row) => row.catalogKey === 'CS-D05')!.pool.revision.costLines[0]!
        .economicEventId,
    )
    expect(second.economicEventId).toBe(first.economicEventId)
    expect(second.includedInLineId).toBe(first.entityId)
    const complete = getEvaluation('CS-C06', 'completed')
    const missing = getEvaluation('CS-C06', 'missing')
    expect(complete.ledger.ledgerId).toBe(missing.ledger.ledgerId)
    expect(complete.ledger.revision.parentRevisionId).toBe(missing.ledger.revision.id)
    const tca = createEnterpriseTcaRoutes(tcaDeps)
    const base = `/api/organizations/${f.input.organizationId}/enterprise`
    const read = (runId: string) =>
      callRoute(tca.tcaRead, f.request(`${base}/tca-evaluations/${runId}?dataMode=demo`), {
        organizationId: f.input.organizationId,
        runId,
      })
    expect(await read(missing.evaluation.id)).toMatchObject({
      status: 200,
      body: {
        document: {
          fingerprint: missing.evaluation.document.fingerprint,
          result: { total: { status: 'unknown', knownPartial: { amount: '500000' } } },
        },
      },
    })
    const metadata = new Set([
      'organizationId',
      'dataMode',
      'id',
      'entityId',
      'revisionNo',
      'parentRevisionId',
      'schemaVersion',
      'payloadHash',
      'createdAt',
      'createdBy',
    ])
    const draft = (ledger: typeof shared) => ({
      dataMode: 'demo',
      expectedRevisionId: ledger.revision.id,
      expectedGeneration: ledger.generation,
      boundary: Object.fromEntries(
        Object.entries(ledger.boundary).filter(([key]) => !metadata.has(key)),
      ),
      lines: ledger.revision.lines.map((line): Record<string, unknown> => ({
        ...Object.fromEntries(
          Object.entries(line).filter(
            ([key]) =>
              !metadata.has(key) &&
              ![
                'boundaryRevisionId',
                'economicEventId',
                'origin',
                'provenance',
                'evidenceLevel',
                'includedInLineId',
                'unitCharge',
                'sourceDecisionFact',
              ].includes(key),
          ),
        ),
        includedInLineKey: line.includedInLineId
          ? ledger.revision.lines.find((row) => row.entityId === line.includedInLineId)!
              .sourceLineKey
          : null,
      })),
    })
    const ledgerRoutes = createEnterpriseTcaLedgerRoutes(tcaDeps)
    const revise = (ledger: typeof shared, body: unknown) =>
      callRoute(
        ledgerRoutes.tcaLedgerRevise,
        f.request(
          `${base}/tca-ledgers/${ledger.ledgerId}/revisions`,
          'POST',
          investmentToJson(body),
        ),
        { organizationId: f.input.organizationId, ledgerId: ledger.ledgerId },
      )
    const duplicate = draft(shared)
    duplicate.lines[1] = {
      ...duplicate.lines[1],
      inclusion: 'separate',
      includedInLineKey: null,
      originalAmount: first.originalAmount,
    }
    expect(await revise(shared, duplicate)).toMatchObject({ status: 422 })
    expect(await revise(missing.ledger, draft(missing.ledger))).toMatchObject({ status: 409 })
    const fx = getEvaluation('CS-C05', 'fixed-fx')
    const publicBinding = fx.evaluation.document.inputManifest.evidenceBindings.find(
      (row) => row.ref.scope === 'public',
    )!
    expect(publicBinding.capture.rawBytesHash).not.toBeNull()
    const publicContext = { scope: 'public' as const }
    const control = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getSourceControl(publicContext, publicBinding.source.id),
    )
    const rights = await f.deps.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getRightsRevision(publicContext, control!.currentRightsRevisionId!),
    )
    expect(
      await callRoute(
        createEnterpriseEvidenceRoutes(evidenceDeps).evidenceReviewRights,
        f.request(`/api/enterprise/evidence/sources/${publicBinding.source.id}/rights`, 'POST', {
          context: publicContext,
          expected: { revisionId: rights!.id, generation: control!.rightsGeneration },
          review: {
            evidenceLocation: rights!.evidenceLocation,
            permissions: { ...rights!.permissions, process: 'denied' },
            validFrom: null,
            validUntil: null,
            attribution: rights!.attribution,
            restrictions: rights!.restrictions,
          },
        }),
        { sourceRevisionId: publicBinding.source.id },
      ),
    ).toMatchObject({ status: 201 })
    expect(await read(fx.evaluation.id)).toMatchObject({
      status: 200,
      body: { document: { fingerprint: fx.evaluation.document.fingerprint } },
    })
    expect(
      await callRoute(
        tca.tcaPreview,
        f.request(
          `${base}/tca-evaluations/preview`,
          'POST',
          investmentToJson({ scenario: fx.evaluation.document.scenario }),
        ),
        { organizationId: f.input.organizationId },
      ),
    ).toMatchObject({ status: 403, body: { code: 'EVIDENCE_ACCESS_REVOKED' } })
    await f.role('viewer')
    expect(await revise(complete.ledger, draft(complete.ledger))).toMatchObject({ status: 403 })
  }, 120000)
})
