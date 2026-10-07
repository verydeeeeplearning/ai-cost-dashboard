import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { DecisionTarget } from '@/domain/enterprise/decision-case'
import { decisionTargetSchema } from './decision-case-schema'
import { enterpriseUuidSchema } from './enterprise-context-schema'

/** 유형별 nullable 복합 FK 행을 strict DTO로 해석하며 미지원 필드는 거부합니다. */
export const externalDecisionTargetRowSchema = z
  .strictObject({
    target_type: z.enum(['resource', 'contract', 'portfolio']),
    target_id: enterpriseUuidSchema,
    resource_revision_id: enterpriseUuidSchema.nullable(),
    contract_revision_id: enterpriseUuidSchema.nullable(),
    portfolio_revision_id: enterpriseUuidSchema.nullable(),
  })
  .superRefine((row, ctx) => {
    const revisions = [
      row.resource_revision_id,
      row.contract_revision_id,
      row.portfolio_revision_id,
    ]
    const expected = ['resource', 'contract', 'portfolio'].indexOf(row.target_type)
    if (revisions.some((id, index) => (id !== null) !== (index === expected)))
      ctx.addIssue({ code: 'custom', message: '대상 유형에 대응하는 고정 개정 하나가 필요합니다.' })
  })
export function externalDecisionTargetRow(target: DecisionTarget) {
  const value = decisionTargetSchema.parse(target)
  if (value.type === 'service') throw new PlatformError('VALIDATION_FAILED')
  return {
    target_type: value.type,
    target_id:
      value.type === 'resource'
        ? value.resourceId
        : value.type === 'contract'
          ? value.contractId
          : value.portfolioId,
    resource_revision_id: value.type === 'resource' ? value.resourceRevisionId : null,
    contract_revision_id: value.type === 'contract' ? value.contractRevisionId : null,
    portfolio_revision_id: value.type === 'portfolio' ? value.portfolioRevisionId : null,
  }
}
export function parseExternalDecisionTargetRow(
  scope: EnterpriseScope,
  raw: unknown,
): DecisionTarget {
  const parsed = externalDecisionTargetRowSchema.safeParse(raw)
  if (!parsed.success) throw new PlatformError('INTEGRITY_VIOLATION')
  const row = parsed.data
  return decisionTargetSchema.parse(
    row.target_type === 'resource'
      ? {
          organizationId: scope.organizationId,
          dataMode: scope.dataMode,
          type: row.target_type,
          resourceId: row.target_id,
          resourceRevisionId: row.resource_revision_id,
        }
      : row.target_type === 'contract'
        ? {
            organizationId: scope.organizationId,
            dataMode: scope.dataMode,
            type: row.target_type,
            contractId: row.target_id,
            contractRevisionId: row.contract_revision_id,
          }
        : {
            organizationId: scope.organizationId,
            dataMode: scope.dataMode,
            type: row.target_type,
            portfolioId: row.target_id,
            portfolioRevisionId: row.portfolio_revision_id,
          },
  )
}
