import { expect } from 'vitest'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createInvestmentFixture } from './enterprise-investments'
import { measurementDefinition, measurementRequirement } from './enterprise-measurements'
import { fixture as ledgerFixture } from '../unit/domain/tca/ledger-fixture'
import { callRoute } from './http'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migratePglite } from '@/infrastructure/db/migrate'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { createEnterpriseEvidenceFlow } from './enterprise-evidence-flow'
import { createEnterpriseReviewFixture } from './enterprise-reviews'
import { fixedEvidenceRevision, evidenceRights } from './enterprise-evidence'
import { ORG_ID, USER_ID } from './platform-db'
import type { TestDatabase } from './db'
import type { RouteHandler } from './http'

export const mutationHash = (value: string) => createHash('sha256').update(value).digest('hex')
let archive: Promise<Blob> | undefined
/** DB 경로만 대체하며 제품 route·UoW·repository·migration은 실제 구현을 실행합니다. */
export async function createMutationDiskDatabase(): Promise<TestDatabase> {
  archive ??= (async () => {
    const dir = resolve('.data/evidence-mutation-full-oracle/template', randomUUID())
    await mkdir(dir, { recursive: true })
    const client = new PGlite(dir)
    await client.waitReady
    await migratePglite(drizzle({ client }))
    const saved = await client.dumpDataDir()
    await client.close()
    return saved
  })()
  const dir = resolve('.data/evidence-mutation-full-oracle/cases', randomUUID())
  await mkdir(dir, { recursive: true })
  const client = new PGlite(dir, { loadDataDir: await archive })
  await client.waitReady
  return { client, db: drizzle({ client }), close: () => client.close() }
}
export interface MutationSpec {
  name: string
  handler: RouteHandler
  path: string
  params: Record<string, string>
  body: Record<string, unknown>
  differentBody: Record<string, unknown>
  staleBody?: Record<string, unknown>
  status: number
  businessTables: string[]
}
export async function mutationRows(database: TestDatabase, tables: string[]) {
  const rows: Record<string, unknown[]> = {}
  for (const name of [...new Set(tables)]) {
    if (!/^[a-z_]+$/.test(name)) throw new Error('고정 테이블 이름 필요')
    rows[name] = (
      await database.client.query(
        `select row_to_json(t) as row from ${name} t order by row_to_json(t)::text`,
      )
    ).rows
  }
  return { rows, hash: mutationHash(JSON.stringify(rows)) }
}
export async function revokeMutationRole(database: TestDatabase, kind: 'membership' | 'role') {
  await database.client.query(
    kind === 'membership'
      ? 'delete from memberships where organization_id=$1 and user_id=$2'
      : "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
    [ORG_ID, USER_ID],
  )
}
export async function createEvidenceMutationFixture() {
  const f = await createEnterpriseEvidenceFlow()
  await f.seed()
  const config = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:3180/integration?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!config.ok) throw new Error('합성 설정 오류')
  const uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const routes = createEnterpriseEvidenceRoutes({
    config: config.config,
    requestId: randomUUID,
    now: () => 1000,
    log: () => undefined,
    currentActor: { current: async () => f.actor },
    requestNow: () => new Date(f.deps.clock.now()),
    evidenceUow: uow,
    evidenceReadUow: uow,
    currentAccess: f.currentAccess,
    ...f.deps,
    evidenceWriterEnabled: true,
    idempotency: {
      store: new DrizzleIdempotencyStore(f.database.db),
      unitOfWork: uow,
      hasher: f.deps.hasher,
    },
    publicEvidence: new BundledEnterprisePublicEvidenceReader(),
    recordEvidenceAudit: recordAuditEvent,
  })
  const head = { revisionId: null, generation: 0 }
  const fields = {
    sourceKind: 'synthetic_fixture',
    publisher: '독립 합성 mutation fixture',
    sourceLocation: 'document:mutation-oracle',
    accessMethod: 'link',
    sourceUnit: null,
    sourceSchemaVersion: 'fixture/1',
    catalogSourceId: null,
  }
  const sourceBody = {
    context: f.context,
    sourceId: null,
    expected: head,
    correction: null,
    fields,
  }
  const stateBody = {
    context: f.context,
    expected: { revisionId: f.state.id, generation: 1 },
    state: 'access_restricted',
    reasonCode: 'SYNTHETIC_ORACLE',
  }
  const rightsBody = {
    context: f.context,
    expected: { revisionId: evidenceRights.id, generation: 1 },
    review: {
      evidenceLocation: evidenceRights.evidenceLocation,
      permissions: evidenceRights.permissions,
      validFrom: null,
      validUntil: null,
      attribution: null,
      restrictions: ['합성 권리 검증'],
    },
  }
  const applicabilityBody = {
    context: f.context,
    review: {
      evidenceContext: f.context,
      evidenceRevisionId: f.evidence.id,
      target: f.applicability.target,
      status: 'exact',
      reviewedAs: 'general_reference',
      differences: [],
      reason: '합성 적용 검증',
    },
  }
  const recordBody = {
    context: f.context,
    sourceRevisionId: f.source.id,
    rightsRevisionId: evidenceRights.id,
    capture: {
      mode: 'link_only',
      sourceLocation: f.source.sourceLocation,
      bodyStored: false,
      rawBytesHash: null,
      capturedAt: null,
    },
    storage: { kind: 'none' },
    fields: {
      obtainedBy: 'unknown',
      method: null,
      population: null,
      measurementBoundary: null,
      originalUnit: null,
      completeness: 'unknown',
      missingScope: null,
      referenceRevisionId: null,
      syntheticDependency: true,
    },
  }
  const spec = (
    name: string,
    handler: RouteHandler,
    path: string,
    body: Record<string, unknown>,
    differentBody: Record<string, unknown>,
    businessTables: string[],
    params: Record<string, string> = {},
    staleBody?: Record<string, unknown>,
  ): MutationSpec => ({
    name,
    handler,
    path,
    body,
    differentBody,
    businessTables,
    params,
    status: 201,
    ...(staleBody ? { staleBody } : {}),
  })
  const sourceParams = { sourceRevisionId: f.source.id }
  const specs = [
    spec(
      'evidence.source.create',
      routes.evidenceRevise,
      '/api/enterprise/evidence/sources',
      sourceBody,
      { ...sourceBody, fields: { ...fields, publisher: '다른 합성 명령' } },
      ['enterprise_evidence_sources', 'enterprise_evidence_source_revisions'],
    ),
    spec(
      'evidence.state',
      routes.evidenceChangeState,
      `/api/enterprise/evidence/sources/${f.source.id}/state`,
      stateBody,
      { ...stateBody, reasonCode: 'DIFFERENT_COMMAND' },
      ['enterprise_evidence_source_states', 'enterprise_evidence_source_controls'],
      sourceParams,
      { ...stateBody, expected: head },
    ),
    spec(
      'evidence.rights',
      routes.evidenceReviewRights,
      `/api/enterprise/evidence/sources/${f.source.id}/rights`,
      rightsBody,
      { ...rightsBody, review: { ...rightsBody.review, restrictions: ['다른 조건'] } },
      ['enterprise_evidence_source_controls', 'enterprise_evidence_rights_revisions'],
      sourceParams,
      { ...rightsBody, expected: head },
    ),
    spec(
      'evidence.applicability',
      routes.evidenceRecordApplicability,
      '/api/enterprise/evidence/applicability',
      applicabilityBody,
      { ...applicabilityBody, review: { ...applicabilityBody.review, reason: '다른 적용 명령' } },
      ['enterprise_applicability_revisions'],
    ),
    spec(
      'evidence.record',
      routes.evidenceRecord,
      '/api/enterprise/evidence/revisions',
      recordBody,
      {
        ...recordBody,
        fields: { ...recordBody.fields, completeness: 'partial', missingScope: '합성 누락' },
      },
      [
        'enterprise_evidence_capture_revisions',
        'enterprise_evidence_revisions',
        'enterprise_evidence_raw_blobs',
      ],
    ),
  ]
  return { ...f, specs }
}
export async function createReviewMutationFixture() {
  const f = await createEnterpriseReviewFixture('demo')
  const uow = f.writeUnitOfWork
  const dependencies = {
    ...f.deps,
    unitOfWork: uow,
    idempotency: { ...f.deps.idempotency, unitOfWork: uow },
    capabilities: enterpriseCapabilities({
      services: true,
      decisions: true,
      decision_evaluations: true,
      resources: true,
      commercial_contracts: true,
      portfolios: true,
    }),
    requestNow: () => f.context.now,
  }
  const decisions = createEnterpriseDecisionRoutes(dependencies),
    investments = createEnterpriseInvestmentRoutes(dependencies)
  const exportUow = new DrizzleEnterpriseReviewExportUnitOfWork(f.database.db)
  const exports = createEnterpriseReviewExportRoutes({
    ...f.dependencies,
    unitOfWork: exportUow,
    exportWriterEnabled: true,
    pdfRenderer: {
      render: async () => {
        throw new Error('CSV 시험에서 PDF 호출 금지')
      },
    },
    artifactHasher: {
      sha256Bytes: async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex'),
    },
    idempotency: { ...f.deps.idempotency, unitOfWork: exportUow },
  })
  const r = f.decision.revision
  const target = (value: (typeof r.targets)[number]) => {
    return Object.fromEntries(
      Object.entries(value).filter(([key]) => !['organizationId', 'dataMode'].includes(key)),
    )
  }
  const fields = {
    name: r.name,
    purpose: r.purpose,
    decisionType: r.decisionType,
    ownerRole: r.ownerRole,
    targets: r.targets.map(target),
    period: r.period,
    currency: r.currency,
    costBasis: r.costBasis,
    outcomeDefinitionRevisionId: r.outcomeDefinitionRevisionId,
    requirementRevisionId: r.requirementRevisionId,
    costBoundaryRevisionId: r.costBoundaryRevisionId,
    deadline: r.deadline,
    reviewPolicyRevisionId: r.reviewPolicyRevisionId,
    constraints: r.constraints,
    baselineKey: 'base',
    candidates: f.decision.alternatives.map((a, index) => ({
      key: index ? 'api' : 'base',
      name: a.name,
      changeType: a.changeType,
      period: a.period,
      costCoverage: a.costCoverage,
      missingCostFields: a.missingCostFields,
      qualityRatio: a.qualityRatio,
      outcome: a.outcome,
      components: a.components.map((c) => ({
        target: c.target ? target(c.target) : null,
        execution: c.execution,
        period: c.period,
        humanMinutes: c.humanMinutes,
        costLines: c.costLines.map((l) => ({
          economicEventKey: l.economicEventId,
          sourceLineKey: l.sourceLineKey,
          recognitionBasis: l.recognitionBasis,
          period: l.period,
          inclusion: l.inclusion,
          exclusionReason: l.exclusionReason,
          includedInEconomicEventKey: l.includedInEconomicEventId,
          cost: l.cost,
        })),
      })),
      assumptions: a.assumptions,
      evidence: a.evidence,
    })),
  }
  const casePath = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${f.decision.decisionCase.id}`,
    params = { organizationId: ORG_ID, caseId: f.decision.decisionCase.id }
  const create = { dataMode: 'demo', ...fields },
    revise = { ...create, expectedRevisionId: r.id, expectedGeneration: 1 },
    evaluate = { dataMode: 'demo', expectedCaseRevisionId: r.id }
  const preview = await new EnterpriseDecisions(dependencies).preview(f.context, {
    scope: f.scope,
    caseId: f.decision.decisionCase.id,
    expectedCaseRevisionId: r.id,
  })
  const freeze = { ...evaluate, previewFingerprint: preview.previewFingerprint }
  const record = {
    ...evaluate,
    evaluationRunId: f.evaluation.id,
    expectedCurrentDecisionRecordId: null,
    selectionType: 'defer',
    selectedAlternativeRevisionId: null,
    reason: '합성 결정 기록',
    conditions: [],
  }
  const exported = {
    dataMode: 'demo',
    logicalCommandId: randomUUID(),
    kind: 'portfolio',
    runId: f.frozen.id,
    expectedFingerprint: f.frozen.document.fingerprint,
    projection: 'full',
    artifactFormat: 'csv',
    returnPath: '/enterprise/synthetic-server/screens/reviews',
  }
  const specs: MutationSpec[] = [
    {
      name: 'decision.create',
      handler: decisions.casesCreate,
      path: `/api/organizations/${ORG_ID}/enterprise/decision-cases`,
      params: { organizationId: ORG_ID },
      body: create,
      differentBody: { ...create, name: '다른 안건' },
      status: 201,
      businessTables: [
        'enterprise_decision_cases',
        'enterprise_decision_case_revisions',
        'enterprise_decision_alternative_revisions',
      ],
    },
    {
      name: 'decision.revise',
      handler: decisions.caseRevise,
      path: casePath + '/revisions',
      params,
      body: revise,
      differentBody: { ...revise, name: '다른 개정' },
      staleBody: { ...revise, expectedGeneration: 99 },
      status: 201,
      businessTables: [
        'enterprise_decision_cases',
        'enterprise_decision_case_revisions',
        'enterprise_decision_alternative_revisions',
      ],
    },
    {
      name: 'decision.preview',
      handler: decisions.decisionPreview,
      path: casePath + '/evaluations/preview',
      params,
      body: evaluate,
      differentBody: { ...evaluate, expectedCaseRevisionId: randomUUID() },
      status: 200,
      businessTables: ['enterprise_decision_evaluations', 'enterprise_decision_records'],
    },
    {
      name: 'decision.freeze',
      handler: decisions.decisionFreeze,
      path: casePath + '/evaluations',
      params,
      body: freeze,
      differentBody: { ...freeze, previewFingerprint: '0'.repeat(64) },
      staleBody: { ...freeze, expectedCaseRevisionId: randomUUID() },
      status: 201,
      businessTables: ['enterprise_decision_evaluations', 'enterprise_decision_records'],
    },
    {
      name: 'decision.record',
      handler: decisions.decisionRecord,
      path: casePath + '/decisions',
      params,
      body: record,
      differentBody: { ...record, reason: '다른 결정' },
      staleBody: { ...record, expectedCurrentDecisionRecordId: randomUUID() },
      status: 201,
      businessTables: ['enterprise_decision_records', 'enterprise_decision_cases'],
    },
    {
      name: 'review.export',
      handler: exports.create,
      path: `/api/organizations/${ORG_ID}/enterprise/review-exports`,
      params: { organizationId: ORG_ID },
      body: exported,
      differentBody: { ...exported, projection: 'restricted' },
      staleBody: {
        ...exported,
        logicalCommandId: randomUUID(),
        expectedFingerprint: '0'.repeat(64),
      },
      status: 201,
      businessTables: ['enterprise_review_export_receipts', 'enterprise_review_export_artifacts'],
    },
    {
      name: 'portfolio.decision',
      handler: investments.portfolioDecide,
      path: `/api/organizations/${ORG_ID}/enterprise/portfolios/${f.portfolio.identity.id}/decisions`,
      params: { organizationId: ORG_ID, portfolioId: f.portfolio.identity.id },
      body: {
        dataMode: 'demo',
        evaluationRunId: f.frozen.id,
        fingerprint: f.frozen.document.fingerprint,
        disposition: 'deferred',
        reason: '합성 보류',
        expectedCurrentDecisionId: null,
      },
      differentBody: {
        dataMode: 'demo',
        evaluationRunId: f.frozen.id,
        fingerprint: f.frozen.document.fingerprint,
        disposition: 'deferred',
        reason: '다른 보류',
        expectedCurrentDecisionId: null,
      },
      status: 201,
      businessTables: ['enterprise_portfolio_decisions', 'enterprise_portfolios'],
    },
  ]
  async function revokeRights() {
    const revision = fixedEvidenceRevision({
      ...f.rights,
      id: randomUUID(),
      parentRevisionId: f.rights.id,
      revisionNo: 2,
      permissions: {
        ...f.rights.permissions,
        read: 'denied' as const,
        process: 'denied' as const,
        internal_report: 'denied' as const,
      },
    })
    await uow.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(f.evidenceContext, {
        revision,
        expectedRevisionId: f.rights.id,
        expectedGeneration: 1,
      }),
    )
  }
  async function rightsProof() {
    return uow.readSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl(f.evidenceContext, f.source.id)
      if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head 필요')
      const source = await tx.evidence.getSourceRevision(f.evidenceContext, f.source.id)
      const capture = await tx.evidence.getCapture(f.evidenceContext, f.evidence.captureRevisionId)
      const rights = await tx.evidence.getRightsRevision(
        f.evidenceContext,
        control.currentRightsRevisionId,
      )
      const evidence = await tx.evidence.getEvidence(f.evidenceContext, f.evidence.id)
      const binding = await tx.evidence.readFixedEvidenceBinding(
        f.evidenceContext,
        f.evidence.id,
        f.applicability.id,
        f.service.revision.id,
      )
      const applicability = binding?.applicability
      expect(source?.id).toBe(capture?.sourceRevisionId)
      expect(capture?.id).toBe(evidence?.captureRevisionId)
      expect(f.rights.id).toBe(capture?.rightsRevisionId)
      expect(evidence?.id).toBe(applicability?.evidenceRevisionId)
      expect(applicability?.target.revisionId).toBe(f.service.revision.id)
      return {
        control,
        source,
        capture,
        rights,
        evidence,
        applicability,
        decisionRevisionId: f.decision.revision.id,
      }
    })
  }
  return { ...f, specs, revokeRights, exports, rightsProof }
}

export async function createApprovalMutationFixture() {
  const f = await createInvestmentFixture('USD', 'demo')
  const routes = createEnterpriseInvestmentRoutes({
    ...f.dependencies,
    idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
    requestNow: () => new Date(f.time),
  })
  const base = '/api/organizations/' + ORG_ID + '/enterprise'

  const definitionInput = {
    ...measurementDefinition,
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.service.id,
    period: f.period,
    reworkDeadline: f.period.end,
    createdAt: f.time,
    createdBy: USER_ID,
  }
  const definition = {
    ...definitionInput,
    payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
  }
  const requirementInput = {
    ...measurementRequirement,
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.service.id,
    definitionRevisionId: definition.id,
    period: f.period,
    populationId: definition.populationId,
    createdAt: f.time,
    createdBy: USER_ID,
  }
  const requirement = {
    ...requirementInput,
    payloadHash: enterpriseMeasurementRevisionHash(requirementInput),
  }
  const boundaryInput = {
    ...ledgerFixture().boundary,
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    createdAt: f.time,
    createdBy: USER_ID,
    reportingCurrency: 'USD',
    period: f.period,
    target: {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    },
    categoryScope: ledgerFixture().boundary.categoryScope.map((row) => ({
      ...row,
      status: row.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
      reason: row.categoryId === 'model_api' ? null : '합성 단일 API 가정의 명시적 제외',
    })),
    expectedInputs: [{ key: 'synthetic-api', categoryId: 'model_api' as const, required: true }],
  }
  const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
  await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
    await tx.measurements.insertOutcomeDefinition(definition)
    await tx.measurements.insertRequirement(requirement)
    await tx.costLedgers.insertBoundaryRevision(boundary)
  })
  const target = {
    type: 'service' as const,
    serviceId: f.service.service.id,
    serviceRevisionId: f.service.revision.id,
  }
  const decisions = new EnterpriseDecisions(f.dependencies)
  const caseView = await decisions.create(f.context, {
    scope: f.scope,
    logicalCommandId: randomUUID(),
    fields: {
      name: '합성 완전 경계 안건',
      purpose: '실현 성과로 확대하지 않는 승인 시험',
      decisionType: 'operating_model',
      ownerRole: '운영',
      targets: [target],
      period: f.period,
      currency: 'USD',
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
      costBoundaryRevisionId: boundary.id,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: ['baseline', 'api'].map((key, index) => ({
        key,
        name: key,
        changeType: 'api' as const,
        period: f.period,
        costCoverage: 'full_tca' as const,
        missingCostFields: [],
        qualityRatio: '1',
        outcome: {
          status: 'calculated' as const,
          quantity: {
            value: '100',
            unit: 'item',
            period: f.period,
            populationId: definition.populationId,
          },
          definitionRevisionId: definition.id,
          cohortComplete: true,
          measurementKind: 'joint_quality_slo' as const,
        },
        components: [
          {
            target,
            execution: null,
            period: f.period,
            humanMinutes: '40',
            costLines: [
              {
                economicEventKey: `synthetic-api-${index}`,
                sourceLineKey: 'synthetic-api',
                recognitionBasis: 'period_cost' as const,
                period: f.period,
                inclusion: 'included' as const,
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: {
                  status: 'calculated' as const,
                  value: { amount: index === 0 ? '2000' : '1000', currency: 'USD' },
                },
              },
            ],
          },
        ],
        assumptions: [
          { field: 'all', statement: '명시적 합성 가정이며 실제 고객이나 관측 성과가 아닙니다.' },
        ],
        evidence: [
          {
            scope: 'public' as const,
            dataType: 'synthetic_fixture' as const,
            revisionId: 'synthetic-complete-boundary-v1',
            applicabilityRevisionId: 'demo-only-v1',
          },
        ],
      })),
    },
  })
  const command = {
    scope: f.scope,
    caseId: caseView.decisionCase.id,
    expectedCaseRevisionId: caseView.revision.id,
  }
  const dp = await decisions.preview(f.context, command)
  const de = await decisions.freeze(f.context, {
    ...command,
    previewFingerprint: dp.previewFingerprint,
    logicalCommandId: randomUUID(),
  })
  expect(de.document.result.syntheticDependency).toBe(true)
  const choice = {
    ...f.choice,
    caseRevisionId: caseView.revision.id,
    alternativeRevisionId: caseView.alternatives[1]!.id,
    evaluationRunId: de.id,
    evaluationFingerprint: de.document.fingerprint,
  }
  const created = await callRoute(
    routes.portfolioCreate,
    f.request(`${base}/portfolios`, 'POST', {
      dataMode: 'demo',
      fields: investmentToJson({
        name: '합성 정상 조합',
        purpose: '선택과 승인 분리',
        period: f.period,
        currency: 'USD',
        baselineRevisionId: null,
        choices: [choice],
        selectedChoiceIds: [choice.id],
        resourcePoolRevisionIds: [],
        constraints: [],
      }),
    }),
    { organizationId: ORG_ID },
  )
  expect(created.status).toBe(201)
  const view = created.body as { identity: { id: string }; revision: { id: string } }
  const params = { organizationId: ORG_ID, portfolioId: view.identity.id }
  const post = (
    handler: Parameters<typeof callRoute>[0],
    path: string,
    body: object,
    key?: string,
  ) =>
    callRoute(
      handler,
      f.request(
        `${base}/portfolios/${view.identity.id}/${path}`,
        'POST',
        { dataMode: 'demo', ...body },
        key,
      ),
      params,
    )
  const preview = await post(routes.portfolioPreview, 'previews', {
    revisionId: view.revision.id,
  })
  expect(preview).toMatchObject({
    status: 200,
    body: {
      result: {
        status: 'feasible',
        costScope: 'full_tca',
        syntheticDependency: true,
        costs: {
          period_cost: { status: 'calculated', value: { amount: '1000', currency: 'USD' } },
        },
        claimEligibility: { realizedRoi: false, technicalSloValidated: false },
      },
    },
  })
  const frozen = await post(routes.portfolioFreeze, 'evaluations', {
    revisionId: view.revision.id,
    expectedGeneration: 1,
    previewFingerprint: (preview.body as { fingerprint: string }).fingerprint,
  })
  expect(frozen.status).toBe(201)
  const e = frozen.body as { id: string; document: { fingerprint: string } }
  const fixed = { evaluationRunId: e.id, fingerprint: e.document.fingerprint }
  const selected = await post(routes.portfolioDecide, 'decisions', {
    ...fixed,
    reason: '합성 승인 전 선택',
    expectedCurrentDecisionId: null,
  })
  expect(selected.status).toBe(201)
  const approved = {
    dataMode: 'demo',
    ...fixed,
    decisionRecordId: (selected.body as { id: string }).id,
    expectedCurrentAuthorizationId: null,
    limit: { amount: '1000000000', currency: 'USD' },
    budgetBasis: 'period_cost',
    reason: '합성 계획 승인',
    conditions: [],
  }
  const path = base + '/portfolios/' + view.identity.id
  const specs = [
    {
      name: 'portfolio.authorization',
      handler: routes.portfolioAuthorize,
      path: path + '/authorizations',
      params,
      body: approved,
      differentBody: { ...approved, reason: '다른 합성 승인' },
      staleBody: { ...approved, expectedCurrentAuthorizationId: randomUUID() },
      status: 201,
      businessTables: [
        'enterprise_portfolio_authorizations',
        'enterprise_portfolio_authorization_heads',
        'enterprise_portfolios',
      ],
    },
  ]
  const budgetFixture = async () => {
    const authorization = await post(routes.portfolioAuthorize, 'authorizations', approved)
    expect(authorization.status).toBe(201)
    const body = {
      dataMode: 'demo',
      command: 'reserve',
      expectedAuthorizationId: (authorization.body as { id: string }).id,
      allocationId: randomUUID(),
      expectedCurrentLinkId: null,
      amount: { amount: '400000000', currency: 'USD' },
    }
    return {
      name: 'portfolio.budget',
      handler: routes.portfolioBudget,
      path: path + '/budget-links',
      params,
      body,
      differentBody: { ...body, amount: { amount: '1', currency: 'USD' } },
      staleBody: { ...body, expectedAuthorizationId: randomUUID() },
      status: 201,
      businessTables: [
        'enterprise_budget_links',
        'enterprise_portfolio_authorizations',
        'enterprise_portfolio_authorization_heads',
      ],
    }
  }
  return { ...f, specs, budgetFixture }
}
