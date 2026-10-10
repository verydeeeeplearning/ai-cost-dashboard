import { decisionSensitivityDocumentSchema } from './decision-sensitivity-document-schema'
import { decisionCostGraphDocumentSchema } from './decision-cost-graph-document-schema'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import type {
  DecisionAnalysisFixedInput,
  DecisionAnalysisJobRevision,
} from '@/domain/enterprise/analysis-job'
import {
  ANALYSIS_JOB_POLICY,
  ANALYSIS_JOB_MAX_ATTEMPTS,
  ANALYSIS_JOB_STATES,
} from '@/domain/enterprise/analysis-job'
import type { DecisionAnalysisJobResult } from '@/application/enterprise/dtos/decision-analysis-jobs'

const uuid = z.uuid().transform((value) => value.toLowerCase())
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const time = z.iso.datetime({ offset: true }).transform((value) => new Date(value).toISOString())
const scope = { organizationId: uuid, dataMode: z.enum(['demo', 'customer']) }
const decimal = z
  .string()
  .max(40)
  .refine((value) => {
    try {
      return !parseEnterpriseDecimal(value).isNegative()
    } catch {
      return false
    }
  })
  .transform((value) => parseEnterpriseDecimal(value).toString())
export const decisionAnalysisParametersSchema = z.strictObject({
  axis: z.enum(['none', 'monthly_demand']),
  values: z.array(decimal).max(256),
  searchResolution: decimal.nullable(),
})
export const decisionAnalysisFixedInputSchema: z.ZodType<DecisionAnalysisFixedInput> = z
  .strictObject({
    ...scope,
    caseId: uuid,
    caseRevisionId: uuid,
    evaluationRunId: uuid,
    evaluationFingerprint: hash,
    comparisonEvaluationRunId: uuid.nullable(),
    comparisonEvaluationFingerprint: hash.nullable(),
    sourceManifestHash: hash,
    engineArtifactHash: hash,
    engineVersion: z.string().min(1).max(120),
    policyVersion: z.string().min(1).max(120),
    analysisKind: z.enum(['cost_graphs', 'sensitivity']),
    parameters: decisionAnalysisParametersSchema,
  })
  .superRefine((value, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    if (
      (value.comparisonEvaluationRunId === null) !==
      (value.comparisonEvaluationFingerprint === null)
    )
      fail('비교 평가와 지문을 함께 고정해야 합니다.')
    if (value.analysisKind === 'cost_graphs') {
      if (
        value.parameters.axis !== 'none' ||
        value.parameters.values.length ||
        value.parameters.searchResolution !== null
      )
        fail('비용 그래프에는 민감도 값을 넣지 않습니다.')
    } else if (
      value.parameters.axis !== 'monthly_demand' ||
      !value.parameters.values.length ||
      value.parameters.searchResolution === null ||
      parseEnterpriseDecimal(value.parameters.searchResolution).isZero()
    )
      fail('민감도에는 월 수요 값과 양의 탐색 정밀도가 필요합니다.')
    if (new Set(value.parameters.values).size !== value.parameters.values.length)
      fail('시나리오 값을 중복할 수 없습니다.')
  })
export const decisionAnalysisJobRevisionSchema: z.ZodType<DecisionAnalysisJobRevision> = z
  .strictObject({
    ...scope,
    id: uuid,
    entityId: uuid,
    revisionNo: z.number().int().positive(),
    parentRevisionId: uuid.nullable(),
    schemaVersion: z.literal(2),
    payloadHash: hash,
    createdAt: time,
    createdBy: uuid,
    kind: z.literal('analysis_job'),
    caseRevisionId: uuid,
    evaluationRunId: uuid,
    decisionRecordId: z.null(),
    syntheticDependency: z.boolean(),
    fields: z.strictObject({
      state: z.enum(ANALYSIS_JOB_STATES),
      commandId: uuid,
      requestedBy: uuid,
      requestHash: hash,
      inputHash: hash,
      input: decisionAnalysisFixedInputSchema,
      jobPolicyVersion: z.literal(ANALYSIS_JOB_POLICY),
      attempt: z.number().int().min(0).max(ANALYSIS_JOB_MAX_ATTEMPTS),
      maxAttempts: z.literal(ANALYSIS_JOB_MAX_ATTEMPTS),
      availableAt: time,
      leaseOwner: uuid.nullable(),
      leaseUntil: time.nullable(),
      leaseGeneration: z.number().int().min(0).max(ANALYSIS_JOB_MAX_ATTEMPTS),
      errorCode: z
        .string()
        .regex(/^[A-Z][A-Z0-9_]{0,127}$/)
        .nullable(),
      completionLeaseOwner: uuid.nullable(),
      resultRef: z.strictObject({ id: uuid, payloadHash: hash }).nullable(),
    }),
  })
  .superRefine((value, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
    const f = value.fields,
      input = f.input
    if (
      (value.revisionNo === 1) !== (value.parentRevisionId === null) ||
      value.id === value.entityId ||
      value.id === value.parentRevisionId
    )
      fail('개정 메타정보가 맞지 않습니다.')
    if (
      input.organizationId !== value.organizationId ||
      input.dataMode !== value.dataMode ||
      input.caseRevisionId !== value.caseRevisionId ||
      input.evaluationRunId !== value.evaluationRunId
    )
      fail('작업의 조직·모드·안건·평가를 고정해야 합니다.')
    if (
      f.inputHash !== analysisJobHash(input) ||
      f.requestHash !== analysisJobHash({ input, requestedBy: f.requestedBy })
    )
      fail('고정 입력과 명령의 지문이 맞지 않습니다.')
    if (
      f.attempt !== f.leaseGeneration ||
      (f.leaseOwner === null) !== (f.leaseUntil === null) ||
      (f.state === 'running') !== (f.leaseOwner !== null)
    )
      fail('실행 상태와 lease·시도 횟수가 맞지 않습니다.')
    if (f.leaseUntil !== null && Date.parse(f.leaseUntil) <= Date.parse(value.createdAt))
      fail('lease는 현재 시각 이후까지 유효해야 합니다.')
    if (
      (f.state === 'completed') !== (f.completionLeaseOwner !== null) ||
      (f.state === 'completed') !== (f.resultRef !== null) ||
      (f.state === 'completed' && f.errorCode !== null)
    )
      fail('성공 결과는 완료 상태에만 한 번 고정합니다.')
    if (value.dataMode === 'demo' && !value.syntheticDependency)
      fail('시연 작업의 합성 의존을 유지해야 합니다.')
    if (f.state === 'failed' && f.errorCode === null) fail('실패 종류를 남겨야 합니다.')
  })
export function analysisJobHash(value: unknown): string {
  return createHash('sha256').update(canonicalJson(value)).digest('hex')
}
const outputSchema = z.discriminatedUnion('analysisKind', [
  z.strictObject({
    analysisKind: z.literal('cost_graphs'),
    document: decisionCostGraphDocumentSchema,
  }),
  z.strictObject({
    analysisKind: z.literal('sensitivity'),
    document: decisionSensitivityDocumentSchema,
  }),
])
const resultSchema = z.strictObject({
  ...scope,
  format: z.literal('ai-cost-dashboard/decision-analysis-job-result'),
  version: z.literal(1),
  id: uuid,
  jobId: uuid,
  inputHash: hash,
  engineArtifactHash: hash,
  analysisKind: z.enum(['cost_graphs', 'sensitivity']),
  output: outputSchema,
  resultHash: hash,
  payloadHash: hash,
  createdBy: uuid,
  createdAt: time,
})
export function parseDecisionAnalysisJobResult(raw: unknown): DecisionAnalysisJobResult {
  const parsed = resultSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const value = parsed.data,
    { payloadHash, ...payload } = value,
    document = value.output.document
  if (
    value.analysisKind !== value.output.analysisKind ||
    value.engineArtifactHash !== document.engineArtifactHash ||
    analysisJobHash(payload) !== payloadHash ||
    analysisJobHash(value.output) !== value.resultHash ||
    analysisJobHash(document.inputManifest) !== document.inputManifestHash ||
    analysisJobHash(document.result) !== document.resultHash ||
    analysisJobHash({
      ...(value.output.analysisKind === 'sensitivity'
        ? { engineVersion: document.engineVersion }
        : {}),
      inputManifestHash: document.inputManifestHash,
      resultHash: document.resultHash,
    }) !== document.fingerprint
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
