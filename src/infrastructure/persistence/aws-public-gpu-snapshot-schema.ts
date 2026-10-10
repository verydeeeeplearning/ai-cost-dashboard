import { z } from 'zod'
import { Decimal } from '@/domain/value-objects/decimal'

const text = z.string().min(1).max(2000)
const timestamp = z.iso.datetime({ offset: true })
const positiveDecimal = z
  .string()
  .regex(/^\d+(?:\.\d+)?$/)
  .max(80)
  .refine((value) => {
    try {
      return Decimal.parse(value).compare(Decimal.ZERO) > 0
    } catch {
      return false
    }
  })
const configuration = z
  .strictObject({
    itemId: text,
    instanceType: z.enum(['p5.4xlarge', 'p5.48xlarge']),
    region: z.literal('ap-northeast-1'),
    regionName: z.literal('Asia Pacific (Tokyo)'),
    gpuModel: z.literal('h100'),
    gpusPerUnit: z.union([z.literal(1), z.literal(8)]),
    gpuMemoryGb: positiveDecimal,
    vcpus: z.number().int().positive(),
    instanceMemory: text,
    localStorage: text,
    networkPerformance: text,
    rawRate: positiveDecimal,
    rateCode: text,
    operatingSystem: z.literal('Linux'),
    preInstalledSoftware: z.literal('NA'),
    licenseModel: z.literal('No License required'),
    rawLocation: text,
  })
  .superRefine((value, context) => {
    const single = value.instanceType === 'p5.4xlarge'
    if (
      value.itemId !== `${value.instanceType}:linux:on_demand` ||
      value.gpusPerUnit !== (single ? 1 : 8) ||
      value.vcpus !== (single ? 16 : 192) ||
      value.gpuMemoryGb !== (single ? '80' : '640')
    )
      context.addIssue({ code: 'custom', message: '확인한 P5 구성과 일치해야 합니다.' })
  })
export const awsPublicGpuSnapshotSchema = z
  .strictObject({
    revisionId: z.literal('aws-ec2-tokyo-gpu-2026-10-11'),
    kind: z.literal('gpu_price'),
    publisher: z.literal('Amazon Web Services'),
    provider: z.literal('AWS'),
    channel: z.literal('aws_ec2'),
    currency: z.literal('USD'),
    unit: z.literal('USD/instance-hour'),
    pricingCondition: z.literal('on_demand'),
    sourceLocation: z.url(),
    configurationEvidenceLocation: z.url(),
    pricingTermsLocation: z.url(),
    rawBytesHash: z.string().regex(/^[a-f0-9]{64}$/),
    rawByteLength: z
      .number()
      .int()
      .positive()
      .max(5 * 1024 * 1024),
    publishedAt: timestamp,
    observedAt: timestamp,
    retrievedAt: timestamp,
    effectivePeriod: z.null(),
    parserVersion: z.literal('aws-ec2-ondemand/1'),
    billing: z.strictObject({
      rateBasis: z.literal('instance_hour'),
      minimumSeconds: z.literal(60),
      incrementSeconds: z.literal(1),
      commitmentMonths: z.literal(0),
      capacityReservation: z.literal('not_confirmed'),
    }),
    components: z.strictObject({
      gpu: z.literal('included'),
      vcpus: z.literal('included'),
      instanceMemory: z.literal('included'),
      localNvme: z.literal('included'),
      electricity: z.literal('not_separately_priced'),
      support: z.literal('not_confirmed'),
      taxes: z.literal('excluded'),
      networkTransfer: z.literal('excluded'),
      ebsStorage: z.literal('excluded'),
    }),
    configurations: z.array(configuration).min(1).max(2),
    excludedCostComponents: z.array(text).min(1).max(20),
    reuseAssessment: z.strictObject({
      policyVersion: z.literal('aws-price-page-reuse-review/1'),
      basis: z.literal('source_scope_unconfirmed'),
      evidenceLocation: z.url(),
      permissions: z.strictObject({
        read: z.literal('allowed'),
        store: z.literal('unconfirmed'),
        process: z.literal('unconfirmed'),
        internal_report: z.literal('unconfirmed'),
        external_report: z.literal('unconfirmed'),
        redistribute: z.literal('unconfirmed'),
      }),
      attribution: text,
      restrictions: z.array(text).min(1).max(20),
    }),
  })
  .superRefine((value, context) => {
    if (
      new Set(value.configurations.map((row) => row.itemId)).size !== value.configurations.length ||
      Date.parse(value.publishedAt) > Date.parse(value.observedAt) ||
      Date.parse(value.observedAt) > Date.parse(value.retrievedAt)
    )
      context.addIssue({ code: 'custom', message: '고정 항목이나 원천 시각이 일치하지 않습니다.' })
  })
export type AwsPublicGpuSnapshot = z.infer<typeof awsPublicGpuSnapshotSchema>
export const parseAwsGpuSnapshot = (value: unknown): AwsPublicGpuSnapshot =>
  awsPublicGpuSnapshotSchema.parse(value)
