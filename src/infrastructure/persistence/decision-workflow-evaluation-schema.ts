import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionWorkflowEvaluationDocument } from '@/application/enterprise/dtos/decision-workflow-evaluation'
import {
  decisionAlternativeResultSchema,
  decisionInputManifestSchema,
} from './enterprise-evaluation-schema'
import {
  enterprisePeriodSchema,
  enterpriseScopeSchema,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/),
  engine = z.literal('decision-workflow/1')
const schema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-workflow-evaluation'),
  version: z.literal(1),
  engineVersion: engine,
  engineArtifactHash: hash,
  inputManifestHash: hash,
  resultHash: hash,
  fingerprint: hash,
  result: z.strictObject({
    ...enterpriseScopeSchema.shape,
    syntheticDependency: z.boolean(),
    inputManifest: z.strictObject({
      engineVersion: engine,
      engineArtifactHash: hash,
      caseInput: decisionInputManifestSchema,
      comparisonScope: z.strictObject({
        period: enterprisePeriodSchema,
        currency: z.string().regex(/^[A-Z]{3}$/),
        costBasis: z.enum(['cash', 'period_cost', 'commitment', 'incremental', 'avoidable']),
        outcomeDefinitionRevisionId: uuid.nullable(),
        requirementRevisionId: uuid.nullable(),
      }),
      tcaInputs: z
        .array(
          z.strictObject({
            alternativeRevisionId: uuid,
            runId: uuid,
            fingerprint: hash,
            inputHash: hash,
            resultHash: hash,
            engineVersion: z.literal('tca-1.0.0'),
            engineArtifactHash: hash.nullable(),
            policyVersion: z.literal('tca-recognition/1'),
            boundaryRevisionId: uuid,
            boundaryHash: hash,
          }),
        )
        .max(100),
    }),
    alternativeResults: z.array(decisionAlternativeResultSchema).min(2).max(1000),
    completeness: z.enum(['complete', 'partial']),
    fullTcaRanking: z.array(z.array(uuid).min(1).max(1000)).max(1000).nullable(),
    selectionRecommended: z.literal(false),
  }),
})
const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export function parseDecisionWorkflowEvaluation(raw: unknown): DecisionWorkflowEvaluationDocument {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const doc = parsed.data,
    manifest = doc.result.inputManifest
  const ids = manifest.caseInput.alternativeRevisions.map((v) => v.id)
  if (
    doc.engineArtifactHash !== manifest.engineArtifactHash ||
    new Set(ids).size !== ids.length ||
    !ids.includes(manifest.caseInput.baselineAlternativeRevisionId) ||
    ids.length !== doc.result.alternativeResults.length ||
    ids.some((id, index) => id !== doc.result.alternativeResults[index]?.alternativeRevisionId) ||
    manifest.tcaInputs.some((v) => !ids.includes(v.alternativeRevisionId)) ||
    new Set(manifest.tcaInputs.map((v) => `${v.alternativeRevisionId}:${v.runId}`)).size !==
      manifest.tcaInputs.length ||
    sha(manifest) !== doc.inputManifestHash ||
    sha(doc.result) !== doc.resultHash ||
    sha({
      engineVersion: doc.engineVersion,
      inputManifestHash: doc.inputManifestHash,
      resultHash: doc.resultHash,
    }) !== doc.fingerprint
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return doc
}
