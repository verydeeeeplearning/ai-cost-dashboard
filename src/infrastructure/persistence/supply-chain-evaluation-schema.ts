import 'server-only'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { SupplyChainEvaluationDocument } from '@/application/enterprise/dtos/supply-chain-evaluation'
import { analysisJobHash, supplyChainDraftInputSchema } from './decision-analysis-job-schema'
import { supplyChainComparisonSchema } from './token-supply-chain-schema'
import { enterpriseUuidSchema as uuid } from './enterprise-context-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const schema = z.strictObject({
  format: z.literal('ai-cost-dashboard/token-supply-chain-evaluation'),
  version: z.literal(1),
  engineVersion: z.literal('token-supply-chain/1'),
  engineArtifactHash: hash,
  inputManifest: z.strictObject({
    input: supplyChainDraftInputSchema,
    receipt: z.strictObject({
      jobId: uuid,
      resultId: uuid,
      resultPayloadHash: hash,
      inputHash: hash,
      resultHash: hash,
      projectionHash: hash,
      sourceManifestHash: hash,
      engineArtifactHash: hash,
    }),
  }),
  inputManifestHash: hash,
  resultHash: hash,
  fingerprint: hash,
  reviewOnly: z.boolean(),
  result: supplyChainComparisonSchema,
})

export function parseSupplyChainEvaluation(raw: unknown): SupplyChainEvaluationDocument {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const doc = parsed.data,
    { input, receipt } = doc.inputManifest
  if (
    analysisJobHash(doc.inputManifest) !== doc.inputManifestHash ||
    analysisJobHash(doc.result) !== doc.resultHash ||
    analysisJobHash({
      engineVersion: doc.engineVersion,
      inputManifestHash: doc.inputManifestHash,
      resultHash: doc.resultHash,
    }) !== doc.fingerprint ||
    analysisJobHash(input) !== receipt.inputHash ||
    analysisJobHash({ analysisKind: 'supply_chain_comparison', document: doc.result }) !==
      receipt.resultHash ||
    input.engineArtifactHash !== receipt.engineArtifactHash ||
    doc.engineArtifactHash !== receipt.engineArtifactHash ||
    input.sourceManifestHash !== receipt.sourceManifestHash ||
    doc.result.sourceManifestHash !== receipt.sourceManifestHash ||
    doc.result.projectionHash !== receipt.projectionHash ||
    doc.result.context.caseRevisionId !== input.caseRevisionId ||
    doc.reviewOnly !== doc.result.rows.some((row) => !row.executionEligible) ||
    canonicalJson(doc.result.sourceManifest.alternatives) !==
      canonicalJson(
        input.canonicalInput.alternatives.map(({ id, payloadHash }) => ({ id, payloadHash })),
      )
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return doc
}
