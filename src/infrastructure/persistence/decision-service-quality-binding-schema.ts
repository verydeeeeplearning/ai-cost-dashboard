import { createHash } from 'node:crypto'
import { z } from 'zod'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  DECISION_SERVICE_QUALITY_BINDING_POLICY,
  type StoredDecisionServiceQualityBinding,
  type DecisionServiceQualityBindingState,
} from '@/application/enterprise/dtos/decision-service-quality-binding'
import {
  enterpriseScopeSchema as scope,
  enterprisePeriodSchema as period,
  enterpriseUuidSchema as uuid,
} from './enterprise-context-schema'
const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z
  .string()
  .min(1)
  .max(200)
  .refine((v) => v.trim().length > 0 && v.isWellFormed() && !v.includes('\0'))
const timestamp = z.iso.datetime({ offset: true })
export const decisionServiceQualityBindingRegistrationSchema = z.strictObject({
  serviceRevisionId: uuid,
  definitionKey: text,
  definitionRevisionId: uuid,
  requirementRevisionId: uuid,
  reason: text,
})
const bindingSchema = z.strictObject({
  ...scope.shape,
  ...decisionServiceQualityBindingRegistrationSchema.shape,
  format: z.literal('ai-cost-dashboard/service-quality-binding'),
  version: z.literal(1),
  id: uuid,
  serviceId: uuid,
  definitionHash: hash,
  requirementHash: hash,
  policyVersion: z.literal(DECISION_SERVICE_QUALITY_BINDING_POLICY),
  unit: z.enum(['item', 'request']),
  populationId: text,
  period,
  createdBy: uuid,
  createdAt: timestamp,
  payloadHash: hash,
})
const stateSchema = z
  .strictObject({
    ...scope.shape,
    format: z.literal('ai-cost-dashboard/service-quality-binding-state'),
    version: z.literal(1),
    id: uuid,
    bindingRevisionId: uuid,
    revisionNo: z.number().int().positive().max(2).safe(),
    parentRevisionId: uuid.nullable(),
    state: z.enum(['active', 'withdrawn']),
    reason: text,
    createdBy: uuid,
    createdAt: timestamp,
    payloadHash: hash,
  })
  .superRefine((v, c) => {
    if (
      (v.revisionNo === 1) !== (v.parentRevisionId === null) ||
      (v.revisionNo === 1 ? v.state !== 'active' : v.state !== 'withdrawn') ||
      v.id === v.parentRevisionId ||
      v.id === v.bindingRevisionId
    )
      c.addIssue({ code: 'custom', message: '등록과 철회의 명시적 이전 상태 개정이 필요합니다.' })
  })
function checked<T extends { payloadHash: string }>(value: T): T {
  const { payloadHash, ...body } = value
  if (createHash('sha256').update(canonicalJson(body)).digest('hex') !== payloadHash)
    throw new PlatformError('INTEGRITY_VIOLATION')
  return value
}
export const normalizeDecisionServiceQualityBindingRegistration = (value: unknown) =>
  decisionServiceQualityBindingRegistrationSchema.parse(value)
export const parseDecisionServiceQualityBinding = (
  value: unknown,
): StoredDecisionServiceQualityBinding => checked(bindingSchema.parse(value))
export const parseDecisionServiceQualityBindingState = (
  value: unknown,
): DecisionServiceQualityBindingState => checked(stateSchema.parse(value))
export const decisionServiceQualityBindingCodec = {
  normalizeRegistration: normalizeDecisionServiceQualityBindingRegistration,
  parseBinding: parseDecisionServiceQualityBinding,
  parseState: parseDecisionServiceQualityBindingState,
}
