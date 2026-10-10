import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HydrateDecisionServiceQuality } from '@/application/enterprise/use-cases/hydrate-decision-service-quality'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import {
  createDecisionWorkspaceBrowserFixture,
  createDecisionPlanningBrowserFixture,
} from '../../../support/decision-workspace-browser-fixture'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { randomUUID } from 'node:crypto'
import { IngestDecisionFacts } from '@/application/enterprise/use-cases/ingest-decision-facts'
import { parseDecisionFact } from '@/infrastructure/persistence/decision-fact-schema'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import { correctDecisionFact } from '../../../support/decision-facts'

describe('자동 원천의 고정 기준안 품질 조회', () => {
  let fixture: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
  let reader: HydrateDecisionServiceQuality
  let context: Parameters<HydrateDecisionServiceQuality['execute']>[0]
  const binding = {
    definitionKey: 'service-completion/v1',
    definitionRevisionId: measurementDefinition.id,
    requirementRevisionId: measurementRequirement.id,
    policyVersion: 'fixture-binding/1',
  }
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
    const result = await reader.execute(context, fixture.bootstrap, binding)
    expect(result.result.value).toBeNull()
    expect(result.result.reasonCodes).toContain('DEFINITION_NOT_FIXED')
    expect(result.result.manifest.inputSnapshotHash).toMatch(/^[a-f0-9]{64}$/)
    expect(result.result.manifest.binding).toEqual(binding)
    expect(result.fixedSources.workflowEvaluationId).toBe(fixture.bootstrap.evaluationRunId)
    expect(await reader.execute(context, fixture.bootstrap, binding)).toEqual(result)
    expect(result.persisted).toBe(false)
  })
  it('고정 결과도 현재 SQL 역할을 회수하면 조회할 수 없습니다', async () => {
    await reader.execute(context, fixture.bootstrap, binding)
    await fixture.f.database.client.query(
      "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(reader.execute(context, fixture.bootstrap, binding)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('다른 조직과 데이터 모드의 고정 자료를 읽지 않습니다', async () => {
    await expect(
      reader.execute(
        context,
        { ...fixture.bootstrap, scope: { organizationId: SECOND_ORG_ID, dataMode: 'demo' } },
        binding,
      ),
    ).rejects.toThrow()
    await expect(
      reader.execute(
        context,
        { ...fixture.bootstrap, scope: { organizationId: ORG_ID, dataMode: 'customer' } },
        binding,
      ),
    ).rejects.toThrow()
  })
})

describe('계획 안건의 실제 고정 정량 품질', () => {
  it('합성 원천을 SQL에 저장하고 기준안 관측부분 0.93만 조회합니다', async () => {
    const f = await createDecisionPlanningBrowserFixture()
    try {
      const reader = new HydrateDecisionServiceQuality({
        unitOfWork: f.unitOfWork,
        hasher: f.deps.hasher,
        workflowReader: f.decisions,
      })
      const value = await reader.execute(f.context, f.bootstrap, f.planning.qualityBinding)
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
      expect(f.planning.publicSources).toHaveLength(2)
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
              data: { ...original.fact.data, jointPassedCount: '92500' },
            }),
          ],
        },
      })
      expect(ingested.receipt.status).toBe('applied')
      expect(await reader.execute(updatedContext, f.bootstrap, f.planning.qualityBinding)).toEqual(
        value,
      )
      await f.f.database.client.query(
        "update memberships set roles=ARRAY['viewer'] where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
      await expect(
        reader.execute(updatedContext, f.bootstrap, f.planning.qualityBinding),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    } finally {
      await f.close()
    }
  }, 20000)
})
