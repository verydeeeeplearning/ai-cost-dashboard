import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_NORMALIZED_HASH,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import { DrizzleCostLedgerStore } from '@/infrastructure/db/repositories/tca-ledger-store'
import {
  computeTcaRevisionHash,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import { decisionCostDraftId } from '@/application/enterprise/decision-service-costs'
import { TCA_CATEGORIES, type CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import { Decimal } from '@/domain/value-objects/decimal'
import type { DecisionModelAlternativeCostProjection } from '@/application/enterprise/dtos/decision-model-cost-projection'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'

const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
describe('공개 임금 native source2의 직접 SQL 금액·원천 대사', () => {
  let f: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>,
    model: DecisionAnalysisModel,
    boundary: CostBoundaryRevision,
    lines: CostLineRevision[],
    projectionAlternative: DecisionModelAlternativeCostProjection
  beforeAll(async () => {
    f = await createDecisionModelWorkflowFixture()
    const first = await f.workflow.execute(f.f.context, f.input, f.f.clock)
    const original = f.f.model,
      binding = original.selection.alternatives.find(
        (a) =>
          a.operatingRevisionId &&
          a.alternativeRevisionId !== original.policy.baselineAlternativeId,
      )!
    const op = await f.f.unitOfWork.readSnapshot((tx) =>
      tx.operations!.getRevision(f.input.scope, binding.operatingRevisionId!),
    )
    if (!op || op.kind !== 'operating_model') throw new Error('고정 운영 개정이 필요합니다.')
    const reference = (await new MoelPublishedLaborReference({
      bindings: { findSourceRevision: async () => null },
    }).readInput({
      kind: 'labor_statistics',
      revisionId: MOEL_LABOR_REVISION_ID,
      itemId: MOEL_LABOR_ITEM_ID,
    }))!.reference
    model = await f.f.hydrator.fix(f.f.context, {
      ...original.selection,
      evaluationRunId: first.id,
      laborSelections: [
        {
          alternativeRevisionId: binding.alternativeRevisionId,
          reference: {
            revisionId: MOEL_LABOR_REVISION_ID,
            itemId: MOEL_LABOR_ITEM_ID,
            normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
          },
          roleId: op.model.steps.find((step) => step.executionMode !== 'automated')!.roleId!,
          population: reference.population,
          timeBasis: 'worked',
          reason: '직접 SQL 대사용 전체 직무 대표 공개 임금 참조입니다.',
        },
      ],
    })
    const projection = await f.writer.preview(f.f.context, {
      ...f.input,
      evaluationRunId: first.id,
      modelSourceManifestHash: model.sourceManifestHash,
    })
    const actor = f.f.context.actor
    if (actor.kind !== 'user') throw new Error('사용자 actor가 있는 SQL fixture가 필요합니다.')
    const raw: CostBoundaryRevision = {
      ...f.input.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.f.context.now.toISOString(),
      createdBy: actor.userId,
      target: { type: 'service', serviceId: op.serviceId, serviceRevisionId: op.serviceRevisionId },
      period: model.policy.period,
      reportingCurrency: 'KRW',
      recognitionBasis: 'period_cost',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'reported',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: 'included',
        reason: null,
        ownerRole: '원가 담당자',
      })),
      expectedInputs: [],
    }
    boundary = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
    await new DrizzleCostLedgerStore(f.f.f.database.db, true).insertBoundaryRevision(boundary)
    lines = []
    projectionAlternative = projection.alternatives.find(
      (a) => a.alternativeRevisionId === binding.alternativeRevisionId,
    )!
    for (const row of projectionAlternative.rows) {
      const line: CostLineRevision = {
        ...f.input.scope,
        id: randomUUID(),
        entityId: randomUUID(),
        revisionNo: 1,
        parentRevisionId: null,
        payloadHash: '0'.repeat(64),
        createdAt: f.f.context.now.toISOString(),
        createdBy: actor.userId,
        ...row,
        boundaryRevisionId: boundary.id,
        economicEventId: await decisionCostDraftId(
          model.sourceManifestHash,
          `decision-model:event:${binding.alternativeRevisionId}:${row.sourceDecisionModel.rowKind}`,
          f.f.deps.hasher,
        ),
        ownerRole: '원가 담당자',
      }
      lines.push({ ...line, payloadHash: computeTcaRevisionHash(line) })
    }
  }, 60000)
  afterAll(async () => {
    await f?.f.close()
  })
  const wire = (line: CostLineRevision) => toTcaRevisionPayload(line)
  async function insert(p: Record<string, unknown>) {
    const body: Record<string, unknown> = { ...p, id: randomUUID(), entityId: randomUUID() }
    delete body.payloadHash
    const value = { ...body, payloadHash: hash(body) } as Record<string, unknown>
    const amount = value.originalAmount as {
        status: string
        value?: { amount: string; currency: string }
        knownPartial?: { amount: string; currency: string }
      },
      money = amount.status === 'calculated' ? amount.value! : amount.knownPartial!
    await f.f.f.database.client.query(
      'insert into tca_cost_line_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_by,created_at,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency,projection_id,projection_row_key) values($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,null,null)',
      [
        value.id,
        value.organizationId,
        value.dataMode,
        value.entityId,
        value.revisionNo,
        value.parentRevisionId,
        value.schemaVersion,
        value.payloadHash,
        JSON.stringify(value),
        value.createdBy,
        value.createdAt,
        value.boundaryRevisionId,
        value.economicEventId,
        value.sourceLineKey,
        value.categoryId,
        value.inclusion,
        value.includedInLineId,
        amount.status,
        money.amount,
        money.currency,
      ],
    )
  }
  it('큰 금액의 마지막 12자리 반올림과 half-even을 보존한다', async () => {
    const rows = await f.f.f.database.client.query<{ value: string }>(
      'select tca_service_decimal_text(tca_model_rational12(4205000::numeric*754800,153.8*60)) value',
    )
    expect(rows.rows[0]!.value).toBe('343946033.810143042913')
    const ties = await f.f.f.database.client.query<{ even: string; odd: string }>(
      'select tca_service_decimal_text(tca_model_rational12(1,2000000000000)) even,tca_service_decimal_text(tca_model_rational12(3,2000000000000)) odd',
    )
    expect(ties.rows[0]).toEqual({ even: '0', odd: '0.000000000002' })
  })
  it('실제 통계의 personnel unknown 부분합과 다른 calculated 행을 SQL trigger로 저장한다', async () => {
    expect(lines).toHaveLength(3)
    expect(
      lines.find((line) => line.sourceDecisionModel!.rowKind === 'personnel')!.originalAmount
        .status,
    ).toBe('unknown')
    for (const line of lines) await insert(wire(line))
    const rows = await f.f.f.database.client.query<{ amount_state: string }>(
      'select amount_state from tca_cost_line_revisions where boundary_revision_id=$1 order by amount_state',
      [boundary.id],
    )
    expect(rows.rows.map((row) => row.amount_state)).toEqual([
      'calculated',
      'calculated',
      'unknown',
    ])
  })
  it('payload 재해시 뒤에도 임금 부분합 증감과 calculated 승격을 차단한다', async () => {
    const p = wire(lines.find((line) => line.sourceDecisionModel!.rowKind === 'personnel')!)
    const amount = p.originalAmount as {
      status: string
      knownPartial: { amount: string; currency: string }
    }
    for (const changed of [
      { ...amount, knownPartial: { ...amount.knownPartial, amount: '1' } },
      { status: 'calculated', value: amount.knownPartial },
      { ...amount, missingFields: [] },
      { ...amount, reasonCode: 'CONFIRMED_EMPLOYER_COST' },
    ])
      await expect(insert({ ...p, originalAmount: changed })).rejects.toThrow(
        'exact model projection amount source and classification required',
      )
  })
  it('금액·projection 전체 hash·payload hash를 함께 바꿔도 원값 대사를 통과하지 못한다', async () => {
    const p = wire(lines.find((line) => line.sourceDecisionModel!.rowKind === 'personnel')!)
    const original = p.originalAmount as {
      status: string
      knownPartial: { amount: string; currency: string }
    }
    const amounts = lines.map((line) => {
      const value = wire(line).originalAmount as {
        status: string
        value?: { amount: string; currency: string }
        knownPartial?: { amount: string; currency: string }
      }
      return {
        kind: line.sourceDecisionModel!.rowKind,
        categoryId: line.categoryId,
        amount:
          line.sourceDecisionModel!.rowKind === 'personnel'
            ? { amount: '1', currency: 'KRW' }
            : value.status === 'calculated'
              ? value.value!
              : value.knownPartial!,
      }
    })
    const direct = amounts.reduce(
      (sum, row) => sum.plus(Decimal.parse(row.amount.amount)),
      Decimal.ZERO,
    )
    const fixed = projectionAlternative.unclassifiedFixedCost!
    const total = {
      status: 'unknown',
      reasonCode: 'INCOMPLETE_COMPONENTS',
      missingFields: ['employerBurden', 'fixedCostClassification'],
      knownPartial: { amount: direct.toString(), currency: 'KRW' },
    }
    const oracleTotal = {
      status: 'unknown',
      reasonCode: 'EMPLOYER_BURDEN_UNCONFIRMED',
      missingFields: ['employerBurden'],
      knownPartial: { amount: direct.plus(fixed.amount).toString(), currency: 'KRW' },
    }
    const source = structuredClone(p.sourceDecisionModel) as Record<string, unknown>
    for (const key of ['format', 'version', 'projectionHash', 'rowKind']) delete source[key]
    const forgedHash = hash({
      ...source,
      period: model.policy.period,
      currency: 'KRW',
      amounts,
      total,
      oracleTotal,
      unclassifiedFixedCost: operatingToJson(fixed),
      missingFields: ['employerBurden', 'fixedCostClassification'],
    })
    await expect(
      insert({
        ...p,
        sourceDecisionModel: {
          ...(p.sourceDecisionModel as Record<string, unknown>),
          projectionHash: forgedHash,
        },
        sourceLineKey: `decision-model:${forgedHash}:personnel`,
        originalAmount: { ...original, knownPartial: { amount: '1', currency: 'KRW' } },
      }),
    ).rejects.toThrow('exact model projection amount source and classification required')
  })
  it('보존한 2bfe 산식의 source1은 저장하고 source2의 구 artifact 치환은 거부한다', async () => {
    const oldHash = '2bfe763cd658eba67f9ddcd9f7219275b230ec6fd57b9dbc1442b35415f3c2cd'
    const original = f.f.model
    const projection = await projectDecisionModelCostsAtArtifact(
      oldHash,
      original,
      { recognitionBasis: 'period_cost', fixedCostClassifications: [] },
      f.f.deps.hasher,
    )
    const alternative = projection.alternatives.find(
      (a) => a.alternativeRevisionId !== original.policy.baselineAlternativeId && a.rows.length,
    )!
    for (const draft of alternative.rows) {
      const line: CostLineRevision = {
        ...lines[0]!,
        ...draft,
        id: randomUUID(),
        entityId: randomUUID(),
        economicEventId: await decisionCostDraftId(
          original.sourceManifestHash,
          `decision-model:event:${alternative.alternativeRevisionId}:${draft.sourceDecisionModel.rowKind}`,
          f.f.deps.hasher,
        ),
      }
      await insert(wire(line))
    }
    const current = wire(lines[0]!)
    await expect(
      insert({
        ...current,
        sourceDecisionModel: {
          ...(current.sourceDecisionModel as Record<string, unknown>),
          analysisEngineArtifactHash: oldHash,
        },
      }),
    ).rejects.toThrow('strict supported model cost source required')
  })
  it('model·manifest를 재해시한 통계값·기간·역할·공개 source 위조를 차단한다', async () => {
    const raw = operatingToJson(model) as Record<string, unknown>
    for (const kind of ['wage', 'period', 'role', 'source']) {
      const p = structuredClone(raw)
      p.id = randomUUID()
      const demand = p.model as {
          segments: { alternatives: { id: string; laborBasis?: Record<string, unknown> }[] }[]
        },
        basis = demand.segments[0]!.alternatives.find((a) => a.laborBasis)!.laborBasis!
      if (kind === 'wage')
        ((basis.reference as Record<string, unknown>).values as Record<string, unknown>).base = '1'
      if (kind === 'period')
        (
          (basis.reference as Record<string, unknown>).sourcePeriod as Record<string, unknown>
        ).start = '2024-01-01T00:00:00+09:00'
      if (kind === 'role') {
        const selections = (p.selection as Record<string, unknown>).laborSelections as Record<
          string,
          unknown
        >[]
        Object.assign(basis.selection as Record<string, unknown>, { roleId: 'other-role' })
        Object.assign(selections[0]!, { roleId: 'other-role' })
      }
      if (kind === 'source') {
        basis.sourceRevisionId = f.f.planning.publicSources.find(
          (source) => source.revisionId !== MOEL_LABOR_REVISION_ID,
        )!.source.source.id
        Object.assign(basis.source as Record<string, unknown>, {
          sourceRevisionId: basis.sourceRevisionId,
        })
      }
      const { pinHash: ignored, ...body } = basis
      void ignored
      basis.pinHash = hash({ policyVersion: 'decision-analysis-public-labor/1', ...body })
      const pins = p.sourcePins as { kind: string; id: string; hash: string }[]
      pins.find((pin) => pin.kind === 'public_labor')!.hash = basis.pinHash as string
      const keys = [
        'selection',
        'evaluationFingerprint',
        'sourcePins',
        'publicSnapshotHash',
        'publicSources',
        'publicConversion',
        'modelPolicy',
        'model',
        'policy',
      ]
      p.sourceManifestHash = hash(Object.fromEntries(keys.map((key) => [key, p[key]])))
      delete p.payloadHash
      p.payloadHash = hash(p)
      await expect(
        f.f.f.database.client.query(
          'insert into enterprise_analysis_models(id,organization_id,data_mode,case_revision_id,evaluation_run_id,source_manifest_hash,payload_hash,document,created_by,created_at) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10)',
          [
            p.id,
            p.organizationId,
            p.dataMode,
            model.selection.caseRevisionId,
            model.selection.evaluationRunId,
            p.sourceManifestHash,
            p.payloadHash,
            JSON.stringify(p),
            p.createdBy,
            p.createdAt,
          ],
        ),
      ).rejects.toThrow(
        kind === 'wage' || kind === 'period'
          ? 'exact public wage reference source population and pin required'
          : 'scoped operating role and exact public source registration required',
      )
    }
  })
})
