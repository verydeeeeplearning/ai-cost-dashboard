import 'server-only'
import { z } from 'zod'
import { assertEnterprisePeriod, assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import type {
  PresentationDataset,
  PresentationSeedReceipt,
} from '@/application/enterprise/dtos/presentation-cases'
import type { PresentationCaseCatalog } from '@/application/enterprise/ports/presentation-case-catalog'
import dataset from '@/infrastructure/reference-data/enterprise-presentation/2026-10-v1/catalog.json'

const text = z.string().trim().min(1)
const period = z
  .strictObject({
    start: text,
    end: text,
    timeZone: text,
  })
  .superRefine((value, context) => {
    try {
      assertEnterprisePeriod(value)
    } catch {
      context.addIssue({ code: 'custom', message: '업무 기간을 확인해 주세요.' })
    }
  })
const family = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'])
const screen = z.enum([
  'workspace',
  'operations',
  'economics',
  'resources',
  'contracts',
  'portfolio',
  'actuals',
  'commercial',
  'review',
  'followup',
])
const schema = z
  .strictObject({
    format: z.literal('enterprise-presentation-dataset/1'),
    version: z.string().regex(/^enterprise-presentation\/[a-z0-9][a-z0-9-]{0,79}$/),
    organizationName: text.max(100),
    referenceAt: text,
    planningPeriod: period,
    observationPeriod: period,
    comparisonPlanPeriod: period,
    observationMonths: z.array(z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)).length(3),
    provenance: z.strictObject({
      dataMode: z.literal('demo'),
      syntheticDependency: z.literal(true),
    }),
    departments: z.array(z.strictObject({ key: text.max(40), name: text.max(100) })).length(8),
    families: z.array(z.strictObject({ key: family, name: text.max(100) })).length(10),
    services: z
      .array(
        z.strictObject({
          key: z.string().regex(/^U(0[1-9]|1[0-2])$/),
          name: text.max(100),
          departmentKey: text.max(40),
          purpose: text.max(1000),
          monthlyDemand: z.string().regex(/^(0|[1-9]\d{0,8})$/),
          demandUnit: z.enum(['item', 'request']),
          ownerRole: text.max(100),
        }),
      )
      .length(12),
    cases: z
      .array(
        z.strictObject({
          key: z.string().regex(/^CS-[A-J]0[1-6]$/),
          family,
          title: text.max(160),
          serviceKey: z.string().regex(/^U(0[1-9]|1[0-2])$/),
          primaryScreen: screen,
          conditionSummary: text.max(2000),
        }),
      )
      .length(60),
  })
  .superRefine((value, context) => {
    const issue = (message: string) => context.addIssue({ code: 'custom', message })
    const unique = (rows: readonly { readonly key: string }[], field: string) => {
      if (new Set(rows.map((row) => row.key)).size !== rows.length)
        issue(`${field} 식별자가 중복되었습니다.`)
    }
    unique(value.departments, '부서')
    unique(value.services, '업무')
    unique(value.families, '유형')
    unique(value.cases, '사례')
    try {
      assertEnterpriseTimestamp(value.referenceAt, 'referenceAt')
    } catch {
      issue('기준일을 확인해 주세요.')
    }
    const departments = new Set(value.departments.map((row) => row.key))
    const services = new Set(value.services.map((row) => row.key))
    for (const row of value.services)
      if (!departments.has(row.departmentKey)) issue('업무의 부서가 없습니다.')
    for (const row of value.cases) {
      if (!services.has(row.serviceKey)) issue('사례의 업무가 없습니다.')
      if (row.family !== row.key.slice(3, 4)) issue('사례와 유형이 다릅니다.')
    }
    for (const row of value.families)
      if (value.cases.filter((item) => item.family === row.key).length !== 6)
        issue('유형별 사례는 6개여야 합니다.')
    if (Date.parse(value.observationPeriod.end) > Date.parse(value.planningPeriod.start))
      issue('관측 기간과 향후 계획 기간이 겹칩니다.')
    if (
      value.observationPeriod.start !== value.comparisonPlanPeriod.start ||
      value.observationPeriod.end !== value.comparisonPlanPeriod.end ||
      value.observationPeriod.timeZone !== value.comparisonPlanPeriod.timeZone
    )
      issue('실적 비교 계획은 같은 기간과 시간대를 사용해야 합니다.')
    if (new Set(value.observationMonths).size !== value.observationMonths.length)
      issue('관측 월이 중복되었습니다.')
  })

export function parsePresentationDataset(value: unknown): PresentationDataset {
  return schema.parse(value)
}

const fixedDataset = parsePresentationDataset(dataset)

export function readPresentationDataset(): PresentationDataset {
  return structuredClone(fixedDataset)
}

const uuid = z.uuid().transform((value) => value.toLowerCase())
const seedReceiptSchema = z
  .strictObject({
    format: z.literal('enterprise-presentation-seed/1'),
    organizationId: uuid,
    dataMode: z.literal('demo'),
    sessionId: uuid,
    datasetVersion: schema.shape.version,
    createdAt: z.iso.datetime({ offset: true }),
    state: z.enum(['preparing', 'ready', 'failed']),
    completedSteps: z.array(z.string().min(1).max(100)).max(200),
    services: z
      .array(
        z.strictObject({
          key: schema.shape.services.element.shape.key,
          entityId: uuid,
          revisionId: uuid,
        }),
      )
      .max(12),
    bindings: z
      .array(
        z.strictObject({
          catalogKey: schema.shape.cases.element.shape.key,
          serviceId: uuid,
          period,
          target: z.strictObject({
            kind: z.enum([
              'service',
              'decision',
              'resource',
              'contract',
              'portfolio',
              'commercial_plan',
              'measurement',
              'tca_ledger',
            ]),
            entityId: uuid,
            revisionId: uuid,
          }),
          costVariants: z
            .array(
              z.strictObject({
                key: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/),
                ledgerId: uuid,
                ledgerRevisionId: uuid,
                ledgerHash: z.string().regex(/^[a-f0-9]{64}$/),
                evaluationRunId: uuid,
                fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
              }),
            )
            .min(1)
            .max(20)
            .optional(),
          reads: z
            .array(
              z.strictObject({
                key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/),
                title: text.max(200),
                path: text.max(4000),
                method: z.enum(['GET', 'POST']),
                body: z.record(z.string(), z.unknown()).optional(),
                view: z.enum(['records', 'tca', 'portfolio']),
                expectedStatus: z.literal(403).optional(),
                report: z
                  .strictObject({ path: text.max(4000), body: z.record(z.string(), z.unknown()) })
                  .optional(),
              }),
            )
            .min(1)
            .max(60)
            .optional(),
          workspace: z
            .strictObject({
              caseId: uuid,
              evaluationRunId: uuid.nullable(),
              fingerprint: z
                .string()
                .regex(/^[a-f0-9]{64}$/)
                .optional(),
            })
            .optional(),
        }),
      )
      .max(60),
  })
  .superRefine((value, context) => {
    const issue = (message: string) => context.addIssue({ code: 'custom', message })
    if (new Set(value.services.map((row) => row.key)).size !== value.services.length)
      issue('업무 참조가 중복되었습니다.')
    if (new Set(value.services.map((row) => row.entityId)).size !== value.services.length)
      issue('서로 다른 업무의 저장 대상이 같습니다.')
    if (new Set(value.bindings.map((row) => row.catalogKey)).size !== value.bindings.length)
      issue('사례 참조가 중복되었습니다.')
    if (value.datasetVersion !== fixedDataset.version) issue('자료판이 일치하지 않습니다.')
    for (const binding of value.bindings) {
      if (binding.costVariants) {
        if (
          new Set(binding.costVariants.map((row) => row.key)).size !== binding.costVariants.length
        )
          issue('비용 변형의 식별자가 중복되었습니다.')
        if (
          binding.target.kind === 'tca_ledger' &&
          !binding.costVariants.some(
            (row) =>
              row.ledgerId === binding.target.entityId &&
              row.ledgerRevisionId === binding.target.revisionId,
          )
        )
          issue('비용 사례의 주 원장이 변형 참조에 없습니다.')
      }
      const definition = fixedDataset.cases.find((row) => row.key === binding.catalogKey)
      const service = value.services.find((row) => row.key === definition?.serviceKey)
      if (!service || service.entityId !== binding.serviceId)
        issue('사례와 업무의 참조가 다릅니다.')
      const screenKinds: Readonly<Record<string, string>> = {
        operations: 'service',
        resources: 'resource',
        contracts: 'contract',
        portfolio: 'portfolio',
        actuals: 'measurement',
        commercial: 'commercial_plan',
      }
      if (
        definition &&
        !(
          definition.primaryScreen === 'economics'
            ? ['decision', 'tca_ledger']
            : definition.primaryScreen === 'followup'
              ? ['decision', 'measurement']
              : definition.primaryScreen === 'actuals'
                ? ['measurement', 'decision']
                : [screenKinds[definition.primaryScreen] ?? 'decision']
        ).includes(binding.target.kind)
      )
        issue('화면과 저장 대상의 종류가 다릅니다.')
      if (
        binding.target.kind === 'service' &&
        (binding.target.entityId !== service?.entityId ||
          binding.target.revisionId !== service?.revisionId)
      )
        issue('업무 화면의 고정 개정이 다릅니다.')
      if (binding.target.entityId === binding.target.revisionId)
        issue('개정과 영속 ID를 구분해야 합니다.')
    }
    if (value.state === 'ready' && (value.services.length !== 12 || value.bindings.length !== 60))
      issue('준비된 자료에 필수 업무와 사례가 누락되었습니다.')
  })

export function parsePresentationSeedReceipt(value: unknown): PresentationSeedReceipt {
  return seedReceiptSchema.parse(value)
}

export function createFixedPresentationCaseCatalog(
  values: readonly PresentationSeedReceipt[],
): PresentationCaseCatalog {
  const rows = values.map(parsePresentationSeedReceipt)
  const key = (
    value: Pick<
      PresentationSeedReceipt,
      'organizationId' | 'dataMode' | 'sessionId' | 'datasetVersion'
    >,
  ) =>
    [
      value.organizationId.toLowerCase(),
      value.dataMode,
      value.sessionId.toLowerCase(),
      value.datasetVersion,
    ].join(':')
  if (new Set(rows.map(key)).size !== rows.length)
    throw new TypeError('동일한 조직·세션·자료판이 중복되었습니다.')
  return {
    async get(input) {
      const row = rows.find((value) => key(value) === key(input))
      return row ? structuredClone(row) : null
    },
  }
}
