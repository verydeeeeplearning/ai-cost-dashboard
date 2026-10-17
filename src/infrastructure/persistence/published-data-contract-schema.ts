import { z } from 'zod'
export const sourcePipelinePolicySchema = z.strictObject({
  sourceKey: z.string().min(1).max(200),
  researchGroupId: z.string().nullable(),
  kind: z.enum(['catalog', 'model_performance', 'fx', 'economic', 'terms']),
  intervalDays: z.number().int().min(1).max(366),
  nextReleaseAt: z.iso.datetime({ offset: true }).nullable(),
  extraction: z.enum(['connector', 'verified_extractor', 'change_notice']),
  autoPublish: z.boolean(),
  rights: z.strictObject({
    store: z.boolean(),
    publish: z.boolean(),
    redistribute: z.boolean(),
    offline: z.boolean(),
    requiresCurrentCheck: z.boolean(),
    evidence: z.string().min(1).max(2000).nullable(),
    checkedAt: z.iso.datetime({ offset: true }).nullable(),
    validUntil: z.iso.datetime({ offset: true }).nullable(),
  }),
  fields: z.array(z.string()).max(100),
  consumers: z.array(z.string()).max(100),
  holdReason: z.string().nullable(),
})
const time = z.iso.datetime({ offset: true })
const sourceTime = z.string().min(10).nullable()
export const publishedDataAssetSchema = z.strictObject({
  key: z.string().min(1).max(200),
  kind: z.enum(['catalog', 'model_performance', 'fx', 'economic', 'terms']),
  revisionId: z.string().min(1).max(200),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  sourceKey: z.string().min(1).max(200),
  runId: z.uuid().nullable(),
  validationPolicy: z.string(),
  evidenceHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)),
  times: z.strictObject({
    announcedAt: sourceTime,
    observationStart: sourceTime,
    observationEnd: sourceTime,
    effectiveFrom: sourceTime,
    effectiveUntil: sourceTime,
    collectedAt: time,
    verifiedAt: time,
    publishedAt: time,
  }),
  rights: sourcePipelinePolicySchema.shape.rights.extend({
    evidence: z.string().min(1).max(128000).nullable(),
  }),
  content: z.unknown(),
})
export const publishedDataManifestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  snapshotId: z.uuid(),
  generation: z.number().int().positive(),
  previousSnapshotId: z.uuid().nullable(),
  createdAt: time,
  policyVersion: z.string(),
  assets: z.array(publishedDataAssetSchema).min(1).max(1000),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
})
