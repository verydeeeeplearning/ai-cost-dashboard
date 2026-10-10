import { z } from 'zod'

const text = z.string().min(1)
const period = z.object({ start: text, end: text, timeZone: z.literal('Asia/Seoul') }).strict()
/** 공개 스냅숏의 정의를 바꾸는 미등록 필드를 거부합니다. */
export const moelLaborSnapshotSchema = z
  .object({
    format: z.literal('ai-cost-dashboard/moel-labor-snapshot'),
    version: z.literal(1),
    revisionId: text,
    itemId: text,
    publisher: text,
    evidenceDocumentId: z.string().regex(/^document:[A-Za-z0-9._:-]{1,200}$/),
    sourceLocation: z.url(),
    documentLocation: z.url(),
    rawBytesHash: z.string().regex(/^[a-f0-9]{64}$/),
    publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    retrievedAt: z.iso.datetime(),
    sourcePeriod: period,
    effectivePeriod: z.null(),
    population: z
      .object({ occupation: text, industry: text, companySize: text, region: text })
      .strict(),
    workerPopulation: text,
    wage: z
      .object({
        value: z.string().regex(/^\d+(\.\d+)?$/),
        unit: z.literal('thousand_KRW_per_worker_month'),
        currency: z.literal('KRW'),
        nominal: z.literal(true),
        grossBeforeEmployeeTax: z.literal(true),
        components: z.array(text).min(1),
        employerBurden: z.literal('excluded'),
        documentPage: z.number().int().positive(),
      })
      .strict(),
    hours: z
      .object({
        value: z.string().regex(/^\d+(\.\d+)?$/),
        unit: z.literal('hours_per_worker_month'),
        timeBasis: z.literal('worked'),
        definition: text,
        documentPage: z.number().int().positive(),
      })
      .strict(),
    definitionPages: z.array(z.number().int().positive()).min(1),
    license: z
      .object({
        name: z.literal('공공누리 제1유형(출처표시)'),
        evidenceLocation: z.url(),
        evidenceCapturedAt: text,
        evidenceRawBytesHash: z.string().regex(/^[a-f0-9]{64}$/),
        licenseLocation: z.url(),
        attribution: text,
        restrictions: z.array(text).min(1),
      })
      .strict(),
    limitations: z.array(text).min(1),
  })
  .strict()
