import { z } from 'zod'
import { awsPublicGpuSnapshotSchema } from './aws-public-gpu-snapshot-schema'

const configuration = awsPublicGpuSnapshotSchema.shape.configurations.element.safeExtend({
  instanceType: z.enum(['p5.4xlarge', 'p5.48xlarge']),
  sku: z.string().regex(/^[A-Z0-9]{16}$/),
  capacityStatus: z.literal('Used'),
  marketOption: z.literal('OnDemand'),
  operation: z.literal('RunInstances'),
  effectiveDate: z.iso.date(),
})
export const awsPriceListGpuSchema = z
  .strictObject({
    ...awsPublicGpuSnapshotSchema.shape,
    revisionId: z.literal('aws-ec2-price-list-tokyo-20261009203134'),
    sourceLocation: z.literal(
      'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/AmazonEC2/20261009203134/ap-northeast-1/index.csv',
    ),
    rawBytesHash: z.literal('ef5e6d14a24f6b5141850d81df531aaac5c3c3e22b7e55e1c7033f58f6dcd623'),
    rawByteLength: z.literal(288632157),
    parserVersion: z.literal('aws-price-list-gpu-csv/1'),
    configurations: z.array(configuration).length(2),
    reuseAssessment: z.strictObject({
      policyVersion: z.literal('aws-price-list-purpose-review/1'),
      basis: z.literal('documented_price_list_internal_use'),
      evidenceLocation: z.url(),
      permissions: z.strictObject({
        read: z.literal('allowed'),
        store: z.literal('allowed'),
        process: z.literal('allowed'),
        internal_report: z.literal('allowed'),
        external_report: z.literal('unconfirmed'),
        redistribute: z.literal('unconfirmed'),
      }),
      attribution: z.string().min(1),
      restrictions: z.array(z.string().min(1)).min(1),
    }),
  })
  .superRefine((d, c) => {
    if (
      new Set(d.configurations.map((r) => r.itemId)).size !== d.configurations.length ||
      Date.parse(d.publishedAt) > Date.parse(d.observedAt) ||
      Date.parse(d.observedAt) > Date.parse(d.retrievedAt)
    )
      c.addIssue({ code: 'custom', message: '고정 항목과 원천 시각이 일치해야 합니다.' })
    for (const row of d.configurations)
      if (row.rawLocation !== `SKU:${row.sku}` || !row.rateCode.startsWith(`${row.sku}.`))
        c.addIssue({ code: 'custom', message: 'SKU와 가격행을 정확히 고정해야 합니다.' })
  })
export type AwsPriceListGpuDocument = z.infer<typeof awsPriceListGpuSchema>
