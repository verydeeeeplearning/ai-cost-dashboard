import { decisionAnalysisJobRevisionSchema } from './decision-analysis-job-schema'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type {
  DecisionWorkflowIdentity,
  DecisionWorkflowRevision,
} from '@/domain/enterprise/decision-workflow'
import { WORKFLOW_STATES, ANALYSIS_PARAMETER_AXES } from '@/domain/enterprise/decision-workflow'
import { assertEnterpriseRevision } from '@/domain/enterprise/revision'
import { assertEnterpriseTimestamp, parseEnterpriseDecimal } from '@/domain/enterprise/context'

const uuid = z.uuid().transform((value) => value.toLowerCase())
const timestamp = z
  .string()
  .superRefine((value, ctx) => {
    try {
      assertEnterpriseTimestamp(value, 'timestamp')
    } catch {
      ctx.addIssue({ code: 'custom', message: '유효한 ISO 시각이 필요합니다.' })
    }
  })
  .transform((value) => new Date(value).toISOString())
const text = z.string().trim().min(1).max(2000)
const scope = { organizationId: uuid, dataMode: z.enum(['demo', 'customer']) }
const assignment = { ownerRole: z.string().trim().min(1).max(120), assigneeUserId: uuid.nullable() }
const base = {
  ...scope,
  id: uuid,
  entityId: uuid,
  revisionNo: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  parentRevisionId: uuid.nullable(),
  schemaVersion: z.literal(1),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/),
  createdAt: timestamp,
  createdBy: uuid,
  caseRevisionId: uuid.nullable(),
  evaluationRunId: uuid.nullable(),
  decisionRecordId: uuid.nullable(),
  syntheticDependency: z.boolean(),
}

export const decisionWorkflowIdentitySchema: z.ZodType<DecisionWorkflowIdentity> = z
  .strictObject({
    ...scope,
    id: uuid,
    kind: z.enum(['work_item', 'review_request', 'execution_plan', 'analysis_job']),
    naturalKey: z.string().trim().min(1).max(512),
    currentRevisionId: uuid.nullable(),
    generation: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    createdBy: uuid,
    createdAt: timestamp,
    updatedAt: timestamp,
  })
  .refine(
    (value) =>
      (value.currentRevisionId === null) === (value.generation === 0) &&
      Date.parse(value.updatedAt) >= Date.parse(value.createdAt),
  )

const decisionWorkflowRevisionV1Schema = z
  .discriminatedUnion('kind', [
    z.strictObject({
      ...base,
      kind: z.literal('work_item'),
      fields: z.strictObject({
        state: z.enum(WORKFLOW_STATES.work_item),
        title: text,
        ...assignment,
        dueAt: timestamp.nullable(),
        deferUntil: timestamp.nullable(),
        reason: text,
        signalKeys: z.array(z.string().min(1).max(512)).max(128),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('review_request'),
      fields: z.strictObject({
        state: z.enum(WORKFLOW_STATES.review_request),
        ...assignment,
        reason: text,
        supersedesRequestId: uuid.nullable(),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('execution_plan'),
      fields: z.strictObject({
        state: z.enum(WORKFLOW_STATES.execution_plan),
        ...assignment,
        plannedStart: timestamp,
        plannedEnd: timestamp,
        targetDescription: text,
        successCriteria: z.array(text).min(1).max(32),
        rollbackCriteria: z.array(text).max(32),
        observationRevisionIds: z.array(uuid).max(128),
      }),
    }),
    z.strictObject({
      ...base,
      kind: z.literal('analysis_job'),
      fields: z.strictObject({
        state: z.enum(WORKFLOW_STATES.analysis_job),
        analysisKind: z.enum(['decision', 'sensitivity']),
        inputManifestHash: z.string().regex(/^[a-f0-9]{64}$/),
        engineVersion: text,
        policyVersion: text,
        parameters: z.strictObject({
          axis: z.enum(ANALYSIS_PARAMETER_AXES),
          values: z
            .array(
              z
                .string()
                .max(40)
                .refine((value) => {
                  try {
                    return !parseEnterpriseDecimal(value).isNegative()
                  } catch {
                    return false
                  }
                }, '0 이상의 정밀한 수량이 필요합니다.')
                .transform((value) => parseEnterpriseDecimal(value).toString()),
            )
            .max(256),
        }),
        attempt: z.number().int().nonnegative().max(1000),
        leaseOwner: uuid.nullable(),
        leaseUntil: timestamp.nullable(),
        leaseGeneration: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
        errorCode: z
          .string()
          .regex(/^[A-Z][A-Z0-9_]{0,127}$/)
          .nullable(),
      }),
    }),
  ])
  .superRefine((value, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    try {
      assertEnterpriseRevision(value)
    } catch {
      fail('고정 개정 메타정보가 유효하지 않습니다.')
    }
    if (value.dataMode === 'demo' && !value.syntheticDependency)
      fail('시연 개정은 합성 의존을 유지해야 합니다.')
    if (
      (value.evaluationRunId !== null ||
        value.decisionRecordId !== null ||
        value.kind !== 'work_item') &&
      value.caseRevisionId === null
    )
      fail('고정 안건 개정이 필요합니다.')
    if (value.decisionRecordId !== null && value.evaluationRunId === null)
      fail('결정의 고정 평가가 필요합니다.')
    if (value.kind === 'review_request' && value.evaluationRunId === null)
      fail('검토 요청은 고정 평가가 필요합니다.')
    if (value.kind === 'execution_plan') {
      if (
        value.decisionRecordId === null ||
        Date.parse(value.fields.plannedEnd) <= Date.parse(value.fields.plannedStart)
      )
        fail('실행 계획은 고정 결정과 유효한 기간이 필요합니다.')
      if (
        ['applied', 'observing', 'completed', 'rolled_back'].includes(value.fields.state) &&
        value.fields.observationRevisionIds.length === 0
      )
        fail('실제 적용 상태에는 관측 참조가 필요합니다.')
    }
    if (value.kind === 'analysis_job') {
      const fields = value.fields
      if (
        fields.analysisKind === 'decision'
          ? fields.parameters.axis !== 'none' || fields.parameters.values.length !== 0
          : fields.parameters.axis === 'none' || fields.parameters.values.length === 0
      )
        fail('분석 종류에 맞는 고정 시나리오 입력이 필요합니다.')
      for (const value of fields.parameters.values) {
        let amount
        try {
          amount = parseEnterpriseDecimal(value)
        } catch {
          continue
        }
        if (
          fields.parameters.axis === 'gpu_utilization' &&
          amount.compare(parseEnterpriseDecimal('1')) > 0
        )
          fail('GPU 이용률은0과1 사이여야 합니다.')
        if (fields.parameters.axis === 'fx_rate' && amount.isZero())
          fail('환율은0보다 커야 합니다.')
      }
      if (
        (fields.leaseOwner === null) !== (fields.leaseUntil === null) ||
        (fields.state === 'running') !== (fields.leaseOwner !== null)
      )
        fail('실행 중인 작업에만 lease가 필요합니다.')
      if (fields.state === 'completed' && value.evaluationRunId === null)
        fail('완료 작업은 결과 평가를 참조해야 합니다.')
    }
  })

export const decisionWorkflowRevisionSchema: z.ZodType<DecisionWorkflowRevision> = z.union([
  decisionWorkflowRevisionV1Schema,
  decisionAnalysisJobRevisionSchema,
])

export function decisionWorkflowRevisionHash(value: DecisionWorkflowRevision): string {
  const { payloadHash: omitted, ...payload } = decisionWorkflowRevisionSchema.parse(value)
  void omitted
  return createHash('sha256').update(canonicalJson(payload)).digest('hex')
}
