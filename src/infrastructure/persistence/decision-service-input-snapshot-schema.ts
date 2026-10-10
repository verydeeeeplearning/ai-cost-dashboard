import 'server-only'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { decisionCostDraftId } from '@/application/enterprise/decision-service-costs'
import type { DecisionServiceInputSnapshot } from '@/application/enterprise/ports/decision-service-input-snapshots'
import { DECISION_FACT_KINDS } from '@/domain/enterprise/decision-fact'
import {
  enterprisePeriodSchema,
  enterpriseUuidSchema,
  enterpriseDataModeSchema,
} from './enterprise-context-schema'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const key = z
  .string()
  .min(1)
  .max(512)
  .refine((v) => v.trim().length > 0 && !v.includes('\0') && v.isWellFormed())
const sourceId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/)
const code = z.string().regex(/^[A-Z][A-Z0-9_]{0,99}$/)
const identity = z.strictObject({ sourceRecordKey: key, sourceRevision: key })
const pin = identity.extend({ sourceId, payloadHash: hash })
const mapping = z.strictObject({ id: enterpriseUuidSchema, payloadHash: hash })
const timestamp = z.iso.datetime({ offset: true })
export const decisionServiceInputSnapshotSchema = z.strictObject({
  format: z.literal('ai-cost-dashboard/decision-service-input-snapshot'),
  version: z.union([z.literal(1), z.literal(2)]),
  organizationId: enterpriseUuidSchema,
  dataMode: enterpriseDataModeSchema,
  ledgerRevisionId: enterpriseUuidSchema,
  boundaryRevisionId: enterpriseUuidSchema,
  inputManifest: z.strictObject({
    periodBasis: z.enum(['service', 'cash']),
    policyVersion: z.literal('decision-service-inputs/2'),
    organizationId: enterpriseUuidSchema,
    dataMode: enterpriseDataModeSchema,
    service: z.strictObject({
      id: enterpriseUuidSchema,
      revisionId: enterpriseUuidSchema,
      payloadHash: hash,
    }),
    period: enterprisePeriodSchema,
    mappings: z.array(mapping).max(10000),
    lineages: z
      .array(
        z.strictObject({
          state: z.enum(['current', 'cancelled', 'pending', 'conflicted']),
          kinds: z.array(z.enum(DECISION_FACT_KINDS)).min(1).max(9),
          syntheticDependency: z.boolean(),
          revisions: z.array(pin).min(1).max(256),
          missingParents: z.array(identity).max(256),
          capturedId: enterpriseUuidSchema.nullable(),
          mapping: mapping.nullable(),
          issues: z.array(code).max(100),
        }),
      )
      .max(10000),
    dependencies: z.array(pin.extend({ id: enterpriseUuidSchema })).max(100000),
    backlog: z.array(z.strictObject({ sourceId, hasMore: z.boolean() })).max(64),
  }),
  sourceManifestHash: hash,
  sourceResultHash: hash,
  sourceFingerprint: hash,
  costSelection: z.strictObject({
    currency: z.string().regex(/^[A-Z]{3}$/),
    recognitionBasis: z.enum(['nominal_cash', 'period_cost']),
  }),
  costPolicyVersion: z.enum(['decision-fact-costs/1', 'decision-fact-costs/2']),
  costEngineArtifactHash: hash,
  inputHash: hash,
  lineageIssues: z
    .array(
      z
        .array(
          z.strictObject({
            code: z.enum([
              'MISSING_PARENT',
              'REVISION_BRANCH',
              'UNLINKED_ROOTS',
              'REVISION_CYCLE',
              'KIND_CHANGED',
              'OBSERVATION_TIME_REVERSED',
              'CANCELLED_PARENT',
              'SYNTHETIC_DEPENDENCY_LOST',
            ]),
            refs: z.array(identity).max(256),
          }),
        )
        .max(1000),
    )
    .max(10000),
  missingDependencies: z.array(identity.extend({ sourceId })).max(100000),
  costExclusions: z
    .array(z.strictObject({ sourceId, sourceRecordKey: key, reason: code }))
    .max(10000),
  syntheticDependency: z.boolean(),
  capturedAt: timestamp,
  createdBy: enterpriseUuidSchema,
  payloadHash: hash,
})
const sha = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')
export async function parseDecisionServiceInputSnapshot(
  raw: unknown,
): Promise<DecisionServiceInputSnapshot> {
  const parsed = decisionServiceInputSnapshotSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const value = parsed.data,
    manifest = value.inputManifest
  const { payloadHash, ...body } = value
  const costManifest = {
    policyVersion: value.costPolicyVersion,
    engineArtifactHash: value.costEngineArtifactHash,
    sourceFingerprint: value.sourceFingerprint,
    sourceManifestHash: value.sourceManifestHash,
    ...value.costSelection,
  }
  if (
    (value.version === 1) !== (value.costPolicyVersion === 'decision-fact-costs/1') ||
    value.lineageIssues.length !== manifest.lineages.length ||
    sha(body) !== payloadHash ||
    sha(manifest) !== value.sourceManifestHash ||
    sha({
      policyVersion: manifest.policyVersion,
      inputManifestHash: value.sourceManifestHash,
      resultHash: value.sourceResultHash,
    }) !== value.sourceFingerprint ||
    sha(costManifest) !== value.inputHash ||
    value.organizationId !== manifest.organizationId ||
    value.dataMode !== manifest.dataMode ||
    manifest.periodBasis !==
      (value.costSelection.recognitionBasis === 'nominal_cash' ? 'cash' : 'service') ||
    (value.dataMode === 'demo' && !value.syntheticDependency) ||
    (await decisionCostDraftId(value.inputHash, 'ledger', {
      sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
    })) !== value.ledgerRevisionId ||
    (await decisionCostDraftId(value.inputHash, 'boundary', {
      sha256Hex: async (text) => createHash('sha256').update(text).digest('hex'),
    })) !== value.boundaryRevisionId
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
