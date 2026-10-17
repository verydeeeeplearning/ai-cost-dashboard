import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HydrateDecisionServiceQuality } from '@/application/enterprise/use-cases/hydrate-decision-service-quality'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import {
  createDecisionWorkspaceBrowserFixture,
  createDecisionPlanningBrowserFixture,
} from '../../../support/decision-workspace-browser-fixture'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { randomUUID } from 'node:crypto'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import { correctDecisionFact } from '../../../support/decision-facts'
import { AutomaticDecisionWorkflow } from '@/application/enterprise/use-cases/automatic-decision-workflow'
import { ReadDecisionWorkspace } from '@/application/enterprise/use-cases/read-decision-workspace'
import { createDecisionComparisonGraphRoutes } from '@/infrastructure/http/routes/enterprise-decision-comparison-graphs-api'
import { callRoute } from '../../../support/http'
import type { DecisionComparisonGraphsDto } from '@/application/enterprise/mappers/decision-comparison-graphs'

describe('자동 원천의 고정 기준안 품질 조회', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
  let reader: HydrateDecisionServiceQuality
  let context: Parameters<HydrateDecisionServiceQuality['execute']>[0]
  beforeEach(async () => {
    fixture = await createDecisionWorkspaceBrowserFixture(true)
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.f.database.db)
    context = {
      actor: await fixture.f.deps.currentActor.current(),
      requestId: 'quality-read',
      now: new Date('2026-10-10T00:00:00Z'),
    }
    reader = new HydrateDecisionServiceQuality({
      unitOfWork,
      hasher: fixture.f.deps.hasher,
      requestNow: () => new Date(context.now),
      workflowReader: new EnterpriseDecisions({
        ...fixture.f.deps,
        unitOfWork,
        capabilities: enterpriseCapabilities({
          services: true,
          tca: true,
          decisions: true,
          decision_evaluations: true,
        }),
      }),
    })
  })
  afterEach(async () => {
    if (fixture) await fixture.close()
  })
  it('실제 SQL 고정 평가를 읽고 정의가 없는 기존 안건의 품질은 미확인으로 보존합니다', async () => {
    const result = await reader.execute(context, fixture.bootstrap)
    expect(result.result.value).toBeNull()
    expect(result.result.reasonCodes).toContain('DEFINITION_NOT_FIXED')
    expect(result.result.manifest.inputSnapshotHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result.result.manifest.binding).toBeNull()
    expect(result.fixedSources.workflowEvaluationId).toBe(fixture.bootstrap.evaluationRunId)
    expect(await reader.execute(context, fixture.bootstrap)).toEqual(result)
    expect(result.persisted).toBe(false)
  })
  it('고정 결과도 현재 SQL 역할을 회수하면 조회할 수 없습니다', async () => {
    await reader.execute(context, fixture.bootstrap)
    await fixture.f.database.client.query(
      "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(reader.execute(context, fixture.bootstrap)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('다른 조직과 데이터 모드의 고정 자료를 읽지 않습니다', async () => {
    await expect(
      reader.execute(context, {
        ...fixture.bootstrap,
        scope: { organizationId: SECOND_ORG_ID, dataMode: 'demo' },
      }),
    ).rejects.toThrow()
    await expect(
      reader.execute(context, {
        ...fixture.bootstrap,
        scope: { organizationId: ORG_ID, dataMode: 'customer' },
      }),
    ).rejects.toThrow()
  })
})

describe('계획 안건의 실제 고정 정량 품질', () => {
  it('각 대안에 명시 고정한 SQL 원천만 읽고 이전 품질·분모·권한을 보존합니다', async () => {
    const f = await createDecisionPlanningBrowserFixture()
    try {
      const reader = new HydrateDecisionServiceQuality({
        unitOfWork: f.unitOfWork,
        hasher: f.deps.hasher,
        workflowReader: f.decisions,
        requestNow: () => new Date(f.context.now),
      })
      const value = await reader.execute(f.context, f.bootstrap)
      expect(value.result.value, JSON.stringify(value.result)).toBe('0.93')
      expect(value.result.counts).toMatchObject({
        eligible: '100000',
        missing: '1000',
        evaluated: '99000',
        jointPassed: '92070',
      })
      expect(value.result.confidence).toBe('assumed')
      expect(value.result.reasonCodes).toContain('PARTIAL_MEASUREMENT')
      expect(value.result.populationOutcome).toBe('not_derived')
      expect(value.result.alternativeRevisionId).toBe(f.planning.alternatives.baseline.id)
      expect(f.planning.alternatives.api.qualityRatio).toBeNull()
      expect(f.planning.alternatives.gpu.qualityRatio).toBeNull()
      expect(f.model.selection.alternatives).toHaveLength(3)
      const storedOperating = f.planning.operatingModels[0]!.revision
      if (storedOperating.kind !== 'operating_model' || !storedOperating.pricing)
        throw new Error('고정 운영 모델')
      expect(storedOperating.pricing.inputPricePerMillion.amount.isPositive()).toBe(true)
      expect(storedOperating.pricing.outputPricePerMillion.amount.isPositive()).toBe(true)
      const modelOperating = f.model.model.segments[0]!.alternatives.find(
        (a) => a.id === f.planning.alternatives.baseline.id,
      )!.operating!
      expect(modelOperating.inputPricePerMillion.amount.toString()).toBe(
        storedOperating.pricing.inputPricePerMillion.amount.toString(),
      )
      expect(modelOperating.outputPricePerMillion.amount.toString()).toBe(
        storedOperating.pricing.outputPricePerMillion.amount.toString(),
      )
      expect(f.planning.publicSources.map((source) => source.revisionId)).toEqual(
        expect.arrayContaining(['gemini-api-2026-10-11', 'ecb-fx-2026-10-09']),
      )
      expect(
        f.model.publicSources.every(
          (source) => source.sourceRevisionId && source.licenseName && source.observedAt,
        ),
      ).toBe(true)
      expect(
        f.model.model.segments[0]!.alternatives.find((a) => a.id === f.planning.alternatives.gpu.id)
          ?.operating,
      ).toBeNull()
      const ref = value.result.manifest.facts[0]!
      const original = await f.unitOfWork.readSnapshot((tx) =>
        tx.facts!.getFact(f.bootstrap.scope, ref.sourceId, ref),
      )
      if (!original || original.fact.kind !== 'outcome') throw new Error('고정 outcome 원천')
      const checkpoint = await f.unitOfWork.readSnapshot((tx) =>
        tx.facts!.getCheckpoint(f.bootstrap.scope, ref.sourceId),
      )
      const at = '2026-10-11T02:00:00.000Z'
      const collector = new IngestDecisionFacts({
        unitOfWork: f.unitOfWork,
        ids: f.deps.ids,
        hasher: f.deps.hasher,
        codec: { parse: parseDecisionFact },
        clock: { now: () => at },
        delay: { wait: async () => {} },
        feed: {
          adapterKind: 'synthetic',
          describe: async () => ({
            source: {
              id: ref.sourceId,
              connectionId: ref.sourceId,
              factKinds: [...DECISION_FACT_KINDS],
            },
            connection: {
              id: ref.sourceId,
              adapterKind: 'synthetic',
              availability: 'available',
              effort: null,
            },
          }),
          readBatch: async () => {
            throw new Error('격리 합성 push fixture입니다.')
          },
        },
      })
      const updatedContext = { ...f.context, now: new Date(at) }
      const ingested = await collector.ingestBatch(updatedContext, {
        scope: f.bootstrap.scope,
        sourceId: ref.sourceId,
        batch: {
          format: 'ai-cost-dashboard/decision-fact-batch',
          version: 1,
          scope: f.bootstrap.scope,
          sourceId: ref.sourceId,
          cursor: checkpoint!.cursor,
          nextCursor: randomUUID(),
          watermark: at,
          dataThrough: at,
          hasMore: false,
          records: [
            correctDecisionFact(original.fact, '2', {
              observedAt: at,
              data: {
                ...original.fact.data,
                qualityPassedCount: '96000',
                jointPassedCount: '94545',
              },
            }),
          ],
        },
      })
      expect(ingested.receipt.status, JSON.stringify(ingested.receipt)).toBe('applied')
      expect(await reader.execute(updatedContext, f.bootstrap)).toEqual(value)
      await expect(
        reader.execute(updatedContext, {
          ...f.bootstrap,
          alternativeRevisionId: f.planning.alternatives.api.id,
        }),
      ).rejects.toMatchObject({ code: 'VALIDATION_REQUIRED' })
      const clock = { now: () => at }
      const originalWorkflow = await f.decisions.readWorkflowEvaluation(
        updatedContext,
        f.bootstrap,
        clock,
      )
      const command = {
        scope: f.bootstrap.scope,
        caseId: f.bootstrap.caseId,
        expectedCaseRevisionId: originalWorkflow.caseRevisionId,
        logicalCommandId: randomUUID(),
        tcaEvaluations: [],
      }
      const next = await f.unitOfWork.writeSnapshot((tx) =>
        new AutomaticDecisionWorkflow(f.deps).execute(updatedContext, command, clock, tx),
      )
      const currentTca = next.document.result.inputManifest.tcaInputs[0]!
      const originalTca = originalWorkflow.document.result.inputManifest.tcaInputs[0]!
      // 두 시점의 합성 원천을 각 대안에 명시 고정합니다. 최신 품질을 다른 대안에 복사하지 않습니다.
      const comparisonInput = {
        ...command,
        logicalCommandId: randomUUID(),
        tcaEvaluations: [
          {
            alternativeRevisionId: f.planning.alternatives.baseline.id,
            runId: originalTca.runId,
            fingerprint: originalTca.fingerprint,
          },
          {
            alternativeRevisionId: f.planning.alternatives.api.id,
            runId: currentTca.runId,
            fingerprint: currentTca.fingerprint,
          },
        ],
      }
      const preview = await f.decisions.previewWorkflow(updatedContext, comparisonInput, clock)
      const comparison = await f.decisions.freezeWorkflow(
        updatedContext,
        { ...comparisonInput, previewFingerprint: preview.previewFingerprint },
        clock,
      )
      const target = { ...f.bootstrap, evaluationRunId: comparison.id }
      const count = async () =>
        (await f.f.database.client.query<{ n: number }>('select count(*)::int n from audit_events'))
          .rows[0]!.n
      const before = await count()
      const values = await reader.executeAll(updatedContext, target)
      expect(values.map((item) => item.result.value)).toEqual(['0.93', '0.955'])
      expect(values[0]!.fixedSources.tcaEvaluationId).not.toBe(
        values[1]!.fixedSources.tcaEvaluationId,
      )
      const workspace = await new ReadDecisionWorkspace(f.deps).execute(
        updatedContext,
        target,
        clock,
      )
      expect(workspace.table.map((point) => point.quality.value)).toEqual(['0.93', '0.955', null])
      expect(workspace.table[1]!.quality.measurement?.counts?.jointPassed).toBe('94545')
      const routes = createDecisionComparisonGraphRoutes({
        ...f.deps,
        requestNow: () => new Date(at),
      })
      const graphs = await callRoute(
        routes.decisionComparisonGraphsRead,
        f.f.request(
          `/api/organizations/${ORG_ID}/enterprise/decision-cases/${target.caseId}/evaluations/workflow/${comparison.id}/comparison-graphs?dataMode=demo`,
        ),
        { organizationId: ORG_ID, caseId: target.caseId, evaluationRunId: comparison.id },
      )
      expect(graphs.status, JSON.stringify(graphs.body)).toBe(200)
      expect(
        (graphs.body as DecisionComparisonGraphsDto).table.map((point) => point.quality),
      ).toEqual(workspace.table.map((point) => point.quality))
      expect(await count()).toBe(before)
      await f.f.database.client.query(
        "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      await expect(reader.execute(updatedContext, f.bootstrap)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      })
    } finally {
      await f.close()
    }
  }, 60000)
})
