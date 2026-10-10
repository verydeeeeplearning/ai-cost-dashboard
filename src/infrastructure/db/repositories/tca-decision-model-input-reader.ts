import 'server-only'
import { sql } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { operatingToJson } from '@/application/enterprise/dtos/operating-records'
import { projectDecisionModelCostsAtArtifact } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { sameEnterprisePeriod } from '@/domain/enterprise/alternative'
import {
  assertCostBoundaryRevision,
  type CostBoundaryRevision,
} from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import {
  costLineRevisionSchema,
  toTcaRevisionPayload,
} from '@/infrastructure/persistence/tca-ledger-schema'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import {
  decisionCaseRevisionSchema,
  alternativeRevisionSchema,
  computeDecisionCaseRevisionHash,
  computeAlternativeRevisionHash,
} from '@/infrastructure/persistence/decision-case-schema'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { DrizzleDecisionAnalysisModelRepository } from './decision-analysis-model-repository'
import type { PlatformDatabase } from './platform-database'

/** 정합성만 검증합니다. 호출자는 반환된 모델의 현재 접근 권한을 같은 transaction에서 확인합니다. */
export class DrizzleTcaDecisionModelInputReader {
  constructor(private readonly database: PlatformDatabase) {}
  async validate(
    boundary: CostBoundaryRevision,
    lines: readonly CostLineRevision[],
  ): Promise<readonly DecisionAnalysisModel[]> {
    const native = lines.filter(
      (line) => line.schemaVersion === 4 || line.sourceDecisionModel !== undefined,
    )
    if (!native.length) return []
    assertCostBoundaryRevision(boundary)
    const targetBoundary = boundary.target
    const fail = () => {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const models = new Map<string, DecisionAnalysisModel>()
    const repository = new DrizzleDecisionAnalysisModelRepository(this.database)
    for (const raw of native) {
      const line = costLineRevisionSchema.parse(toTcaRevisionPayload(raw))
      const source = line.sourceDecisionModel
      if (
        !source ||
        line.organizationId !== boundary.organizationId ||
        line.dataMode !== boundary.dataMode ||
        line.boundaryRevisionId !== boundary.id
      )
        return fail()
      const model = await repository.getByManifestHash(boundary, source.model.sourceManifestHash)
      if (
        !model ||
        model.id !== source.model.id ||
        model.payloadHash !== source.model.hash ||
        boundary.recognitionBasis !== 'period_cost' ||
        boundary.reportingCurrency !== model.policy.currency ||
        !sameEnterprisePeriod(boundary.period, model.policy.period)
      )
        return fail()
      const evaluationRows = await this.database.execute(
        sql`select * from enterprise_decision_evaluations where id=${model.selection.evaluationRunId}::uuid and organization_id=${boundary.organizationId}::uuid and data_mode=${boundary.dataMode}`,
      )
      const e = evaluationRows.rows[0]
      if (!e) return fail()
      const evaluation = parseDecisionWorkflowEvaluation(e.payload)
      if (
        e.format !== evaluation.format ||
        e.fingerprint !== evaluation.fingerprint ||
        e.input_manifest_hash !== evaluation.inputManifestHash ||
        e.result_hash !== evaluation.resultHash ||
        e.case_revision_id !== model.selection.caseRevisionId ||
        evaluation.fingerprint !== model.evaluationFingerprint ||
        evaluation.result.organizationId !== boundary.organizationId ||
        evaluation.result.dataMode !== boundary.dataMode
      )
        return fail()
      const caseRows = await this.database.execute(
        sql`select * from enterprise_decision_case_revisions where id=${model.selection.caseRevisionId}::uuid and organization_id=${boundary.organizationId}::uuid and data_mode=${boundary.dataMode}`,
      )
      const c = caseRows.rows[0]
      if (!c) return fail()
      const decisionCase = decisionCaseRevisionSchema.parse(c.payload)
      const caseHash = computeDecisionCaseRevisionHash(decisionCase)
      const manifest = evaluation.result.inputManifest.caseInput
      if (
        decisionCase.id !== c.id ||
        decisionCase.entityId !== c.case_id ||
        decisionCase.payloadHash !== c.payload_hash ||
        caseHash !== c.payload_hash ||
        decisionCase.organizationId !== boundary.organizationId ||
        decisionCase.dataMode !== boundary.dataMode ||
        decisionCase.entityId !== model.selection.caseId ||
        manifest.caseRevisionId !== decisionCase.id ||
        manifest.casePayloadHash !== caseHash ||
        decisionCase.costBasis !== 'period_cost' ||
        decisionCase.currency !== boundary.reportingCurrency ||
        !sameEnterprisePeriod(decisionCase.period, boundary.period) ||
        targetBoundary.type !== 'service' ||
        !decisionCase.targets.some(
          (target) =>
            target.type === 'service' &&
            target.serviceId === targetBoundary.serviceId &&
            target.serviceRevisionId === targetBoundary.serviceRevisionId,
        )
      )
        return fail()
      const alternativeRows = await this.database.execute(
        sql`select * from enterprise_decision_alternative_revisions where id=${source.alternativeRevisionId}::uuid and organization_id=${boundary.organizationId}::uuid and data_mode=${boundary.dataMode}`,
      )
      const a = alternativeRows.rows[0]
      if (!a) return fail()
      const alternative = alternativeRevisionSchema.parse(a.payload)
      const alternativeHash = computeAlternativeRevisionHash(alternative)
      if (
        alternative.id !== a.id ||
        alternative.entityId !== a.alternative_id ||
        alternative.payloadHash !== a.payload_hash ||
        alternativeHash !== a.payload_hash ||
        alternative.organizationId !== boundary.organizationId ||
        alternative.dataMode !== boundary.dataMode ||
        a.case_revision_id !== decisionCase.id ||
        alternative.caseRevisionId !== decisionCase.id ||
        !decisionCase.alternativeRevisionIds.includes(alternative.id) ||
        manifest.alternativeRevisions.find((ref) => ref.id === alternative.id)?.payloadHash !==
          alternativeHash ||
        !sameEnterprisePeriod(alternative.period, boundary.period) ||
        alternative.currency !== boundary.reportingCurrency
      )
        return fail()
      const projected = await projectDecisionModelCostsAtArtifact(
        source.analysisEngineArtifactHash,
        model,
        {
          recognitionBasis: 'period_cost',
          fixedCostClassifications: source.fixedCostClassification
            ? [
                {
                  alternativeRevisionId: source.alternativeRevisionId,
                  ...source.fixedCostClassification,
                },
              ]
            : [],
        },
        new NodeSha256Hasher(),
      )
      const candidate = projected.alternatives.find(
        (value) => value.alternativeRevisionId === source.alternativeRevisionId,
      )
      const expected = candidate?.rows.find(
        (value) => value.sourceDecisionModel.rowKind === source.rowKind,
      )
      if (
        !candidate?.eligibleForMaterialization ||
        !expected ||
        candidate.projectionHash !== source.projectionHash
      )
        return fail()
      const actual = Object.fromEntries(
        Object.keys(expected).map((key) => [key, line[key as keyof CostLineRevision]]),
      )
      if (canonicalJson(operatingToJson(actual)) !== canonicalJson(operatingToJson(expected)))
        return fail()
      models.set(model.id, model)
    }
    return [...models.values()]
  }
}
