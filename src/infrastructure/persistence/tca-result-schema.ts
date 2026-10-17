import 'server-only'
import {
  KNOWN_TCA_ARTIFACT_HASHES,
  ARCHIVED_11A_TCA_ARTIFACT_HASH,
  ARCHIVED_63_TCA_ARTIFACT_HASH,
  normalizeScenarioForTcaArtifact,
} from '@/infrastructure/tca/engine-artifact-registry'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  TCA_ENGINE_VERSION,
  TCA_POLICY_VERSION,
  type ResultDocument3,
} from '@/application/tca/documents'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  enterpriseCostValueSchema,
  enterpriseUuidSchema,
  enterpriseEvidenceRefSchema,
} from './enterprise-context-schema'
import { parseTcaScenarioInput, tcaOutcomeSchema } from './tca-scenario-schema'
import {
  tcaPublicTailLatencyManifestSchema,
  tcaPublicTailLatencyResultSchema,
} from './tca-public-tail-latency-schema'
import { TCA_ENGINE_ARTIFACT_HASH } from '@/application/tca/engine-artifact'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const fields = z.array(z.string().min(1).max(200)).max(10000)
const node = z.strictObject({ id: enterpriseUuidSchema, hash })
const evidenceBinding = z.strictObject({
  lineRevisionId: enterpriseUuidSchema,
  ref: enterpriseEvidenceRefSchema,
  source: node.extend({ schemaVersion: z.string().min(1).max(200) }),
  capture: node.extend({
    mode: z.enum(['link_only', 'stored']),
    rawBytesHash: hash.nullable(),
    capturedAt: z.iso.datetime({ offset: true }).nullable(),
  }),
  evidence: node.extend({ referenceRevisionId: enterpriseUuidSchema.nullable() }),
  captureRights: node,
  processingRights: node,
  applicability: node,
})
const projectionBinding = z.strictObject({
  lineRevisionId: enterpriseUuidSchema,
  projection: node.extend({ artifactHash: hash }),
  rowKey: hash,
  economicEventId: enterpriseUuidSchema,
  source: z.strictObject({
    runId: enterpriseUuidSchema,
    scenarioRevisionId: enterpriseUuidSchema,
    inputHash: hash,
    resultHash: hash,
    documentHash: hash,
    manifestHash: hash,
  }),
  classifications: z.array(node).min(1).max(10000),
})
const supportBinding = z.strictObject({
  lineRevisionId: enterpriseUuidSchema,
  calculation: node,
  formulaVersion: z.literal('support-charge/1'),
  boundary: node,
  sourceLedger: node,
  policy: node,
  baseLineRevisions: z.array(node).max(10000),
  dependencyCalculations: z.array(node).max(10000),
  sourceCostLineRevisions: z.array(node).max(10000),
  sourceEvidenceBindings: z.array(evidenceBinding).max(10000),
  sourceProjectionBindings: z.array(projectionBinding).max(10000),
})
const manifest = z.strictObject({
  engineArtifactHash: z.enum(KNOWN_TCA_ARTIFACT_HASHES).optional(),
  scenarioHash: hash,
  boundaryRevisionId: enterpriseUuidSchema,
  boundaryHash: hash,
  ledgerRevisionId: enterpriseUuidSchema,
  ledgerHash: hash,
  costLineRevisions: z.array(z.strictObject({ id: enterpriseUuidSchema, hash })).max(10000),
  evidenceBindings: z.array(evidenceBinding).max(10000),
  projectionBindings: z.array(projectionBinding).max(10000).optional(),
  supportBindings: z.array(supportBinding).max(10000).optional(),
  publicTailLatency: tcaPublicTailLatencyManifestSchema.optional(),
  outcomeDefinition: z.strictObject({ id: enterpriseUuidSchema, hash }).nullable(),
  policyVersion: z.literal(TCA_POLICY_VERSION),
})
const resultSchema = z
  .strictObject({
    total: enterpriseCostValueSchema,
    recognitionBasis: z.enum(['nominal_cash', 'period_cost']),
    rows: z
      .array(
        z.strictObject({
          lineRevisionId: enterpriseUuidSchema,
          sourceLineKey: z.string().min(1).max(200),
          economicEventId: enterpriseUuidSchema,
          cost: enterpriseCostValueSchema,
          includedInTotal: z.boolean(),
        }),
      )
      .max(10000),
    completeness: z.strictObject({
      status: z.enum(['complete', 'partial']),
      requiredCount: z.number().int().nonnegative(),
      resolvedCount: z.number().int().nonnegative(),
      missingFields: fields,
    }),
    syntheticDependency: z.boolean(),
    evidenceLevels: z
      .array(z.enum(['observed', 'reported', 'reference', 'assumed', 'mixed']))
      .max(5),
    excludedCategories: fields,
    unallocated: enterpriseCostValueSchema,
    claimEligibility: z.strictObject({
      boundaryTotal: z.boolean(),
      realizedSavings: z.literal(false),
    }),
    unitCost: enterpriseCostValueSchema,
    outcome: tcaOutcomeSchema,
    publicTailLatency: tcaPublicTailLatencyResultSchema.optional(),
  })
  .superRefine((result, context) => {
    if (
      result.completeness.resolvedCount > result.completeness.requiredCount ||
      (result.completeness.status === 'complete') !==
        (result.completeness.missingFields.length === 0) ||
      (result.claimEligibility.boundaryTotal &&
        (result.total.status !== 'calculated' || result.completeness.status !== 'complete'))
    )
      context.addIssue({ code: 'custom', message: '완결성과 허용 비용 결론이 일치해야 합니다.' })
  })
export const tcaResultDocumentSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/result'),
  version: z.literal(3),
  engineVersion: z.literal(TCA_ENGINE_VERSION),
  engineArtifactHash: z.enum(KNOWN_TCA_ARTIFACT_HASHES).optional(),
  policyVersion: z.literal(TCA_POLICY_VERSION),
  scenario: z.unknown().transform((value, context) => {
    try {
      return parseTcaScenarioInput(value)
    } catch {
      context.addIssue({ code: 'custom', message: '고정 TC 입력7이 유효해야 합니다.' })
      return z.NEVER
    }
  }),
  inputManifest: manifest,
  inputHash: hash,
  resultHash: hash,
  fingerprint: hash,
  result: resultSchema,
})
const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export function parseTcaResultDocument(raw: unknown): ResultDocument3 {
  const parsed = tcaResultDocumentSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const document = parsed.data
  const refs = document.inputManifest.costLineRevisions
  const plan = document.scenario.tca
  const bindings = document.inputManifest.evidenceBindings
  const tail = document.result.publicTailLatency
  const tailManifest = document.inputManifest.publicTailLatency
  if (plan.publicTailLatency === undefined) {
    if (tail || tailManifest) throw new PlatformError('INTEGRITY_VIOLATION')
  } else if (
    !tail ||
    !tailManifest ||
    ![
      TCA_ENGINE_ARTIFACT_HASH,
      ARCHIVED_11A_TCA_ARTIFACT_HASH,
      ARCHIVED_63_TCA_ARTIFACT_HASH,
    ].includes(document.engineArtifactHash ?? '') ||
    canonicalJson(plan.publicTailLatency) !== canonicalJson(tailManifest.request) ||
    canonicalJson(tail.source) !== canonicalJson(tailManifest.source) ||
    tail.source.revisionId !== plan.publicTailLatency.revisionId ||
    tail.source.normalizedHash !== plan.publicTailLatency.normalizedHash ||
    tail.conditions.model !== plan.publicTailLatency.model ||
    tail.conditions.inputTokens !== plan.publicTailLatency.inputTokens ||
    tail.conditions.outputTokens !== plan.publicTailLatency.outputTokens ||
    tail.evaluation.row.rowId !== plan.publicTailLatency.rowId ||
    tailManifest.rawRow.rowId !== tail.evaluation.row.rowId ||
    tailManifest.rawRow.hash !== tail.evaluation.row.rawRowHash ||
    tailManifest.rawRow.hashVersion !== tail.rawRowHashVersion ||
    sha(tail.evaluation) !== tailManifest.evaluationHash ||
    createHash('sha256').update(tail.rawRowCanonicalJson).digest('hex') !==
      tailManifest.rawRow.hash ||
    canonicalJson({
      ttft: tail.evaluation.checks.ttft.limit,
      itl: tail.evaluation.checks.itl.limit,
    }) !== canonicalJson(plan.publicTailLatency.limits) ||
    (tail.source.syntheticDependency && !document.result.syntheticDependency)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  if (
    document.engineArtifactHash !== document.inputManifest.engineArtifactHash ||
    sha(normalizeScenarioForTcaArtifact(document.engineArtifactHash, document.scenario)) !==
      document.inputManifest.scenarioHash ||
    plan.boundaryRevisionId !== document.inputManifest.boundaryRevisionId ||
    plan.boundaryHash !== document.inputManifest.boundaryHash ||
    plan.ledgerRevisionId !== document.inputManifest.ledgerRevisionId ||
    plan.ledgerHash !== document.inputManifest.ledgerHash ||
    plan.outcomeDefinitionRevisionId !== (document.inputManifest.outcomeDefinition?.id ?? null) ||
    canonicalJson(plan.outcome) !== canonicalJson(document.result.outcome) ||
    new Set(refs.map((ref) => ref.id)).size !== refs.length ||
    new Set(bindings.map((binding) => canonicalJson([binding.lineRevisionId, binding.ref])))
      .size !== bindings.length ||
    bindings.some(
      (binding) =>
        !refs.some((ref) => ref.id === binding.lineRevisionId) ||
        binding.ref.revisionId !== binding.evidence.id ||
        binding.ref.applicabilityRevisionId !== binding.applicability.id ||
        (binding.ref.scope === 'organization' &&
          (binding.ref.organizationId !== plan.organizationId ||
            binding.ref.dataMode !== plan.dataMode)) ||
        (binding.capture.mode === 'stored' &&
          (binding.capture.rawBytesHash === null || binding.capture.capturedAt === null)) ||
        (binding.capture.mode === 'link_only' && binding.capture.rawBytesHash !== null),
    ) ||
    refs.length !== document.result.rows.length ||
    refs.some((ref, index) => ref.id !== document.result.rows[index]?.lineRevisionId) ||
    sha(document.inputManifest) !== document.inputHash ||
    sha(document.result) !== document.resultHash ||
    sha({
      engineVersion: document.engineVersion,
      ...(document.engineArtifactHash === undefined
        ? {}
        : { engineArtifactHash: document.engineArtifactHash }),
      policyVersion: document.policyVersion,
      inputHash: document.inputHash,
      resultHash: document.resultHash,
    }) !== document.fingerprint
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return document
}
