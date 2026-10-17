import { z } from 'zod'
const ref = z
  .string()
  .min(1)
  .max(500)
  .regex(/^[^\u0000-\u001f]+$/)
const hash = z.string().regex(/^[a-f0-9]{64}$/)
export const supplyChainEvidenceSelectionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('model_endpoint'),
    performance: z.strictObject({
      sourceKey: z.enum(['epoch', 'artificial-analysis']),
      snapshotId: ref,
      snapshotHash: hash,
    }),
    catalog: z.strictObject({
      releaseId: ref,
      modelId: ref,
      sourceOptionId: ref,
      priceRevisionId: ref,
    }),
  }),
  z.strictObject({
    kind: z.literal('gpu_recipe'),
    benchmark: z.strictObject({
      snapshotId: ref,
      contentHash: hash,
      modelKey: ref,
      scenarioId: ref,
      precision: ref,
      hardwareId: ref,
      curveId: ref,
    }),
    price: z.strictObject({ catalogId: ref, entryId: ref }).nullable(),
  }),
])
export const publicEvidenceTransferSchema = z.strictObject({
  format: z.literal('token-supply-chain-evidence-transfer'),
  version: z.literal(1),
  selection: supplyChainEvidenceSelectionSchema,
  selectionHash: hash,
  previewHash: hash,
  referenceManifestHash: hash,
})
