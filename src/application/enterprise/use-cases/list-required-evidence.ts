import { PlatformError } from '@/application/platform/platform-errors'
import type { Actor } from '@/domain/platform/access/authorize'
import { assertEnterpriseScope, type EnterpriseScope } from '@/domain/enterprise/context'
import type {
  ReadEnterpriseEvidenceState,
  EnterpriseFixedEvidenceQuery,
} from './read-evidence-state'
import type { EnterpriseCurrentReadAccessReader } from '../ports/current-access-reader'
export interface EnterpriseEvidenceRequirement {
  readonly key: string
  readonly question: string
  readonly ownerRole: string
  readonly missingReason: string
  readonly requiredFields: readonly string[]
  readonly fixed: EnterpriseFixedEvidenceQuery | null
  readonly disposition: 'required' | 'not_applicable'
  readonly supportedZero?: boolean
}
export interface EnterpriseRequiredEvidenceView {
  readonly key: string
  readonly question: string
  readonly ownerRole: string
  readonly requiredFields: readonly string[]
  readonly status:
    'available' | 'missing' | 'unknown' | 'restricted' | 'withdrawn' | 'not_applicable'
  readonly reason: string
  readonly allowedAnalyses: readonly string[]
  readonly blockedConclusions: readonly string[]
  readonly supportedZero: boolean
  readonly reference: {
    readonly evidenceRevisionId: string
    readonly publisher: string
    readonly checkedAt: string | null
    readonly currentState: string
    readonly applicability: string
    readonly sourceLocation: string
  } | null
}
/** 원가·차액·비율·순위를 반환하지 않아 제한된 자료의 금액을 역산할 수 없습니다. */
export class ListEnterpriseRequiredEvidence {
  constructor(
    private readonly deps: {
      readonly evidence: ReadEnterpriseEvidenceState
      readonly currentAccess: EnterpriseCurrentReadAccessReader
    },
  ) {}
  async execute(
    actor: Actor,
    scope: EnterpriseScope,
    requirements: readonly EnterpriseEvidenceRequirement[],
  ): Promise<readonly EnterpriseRequiredEvidenceView[]> {
    assertEnterpriseScope(scope)
    const access = {
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
    }
    await this.deps.currentAccess.requireReadAccess(access)
    const rows: EnterpriseRequiredEvidenceView[] = []
    for (const requirement of requirements) {
      const row: EnterpriseRequiredEvidenceView = {
        key: requirement.key,
        question: requirement.question,
        ownerRole: requirement.ownerRole,
        requiredFields: requirement.requiredFields,
        status: requirement.disposition === 'not_applicable' ? 'not_applicable' : 'missing',
        reason: requirement.missingReason,
        supportedZero: false,
        reference: null,
        allowedAnalyses: ['data_need_review'],
        blockedConclusions: ['complete_evaluation', 'actual_customer_effect'],
      }
      if (requirement.disposition === 'not_applicable' || requirement.fixed === null) {
        rows.push(row)
        continue
      }
      try {
        const view = await this.deps.evidence.execute(actor, scope, requirement.fixed)
        const restricted =
          view.current.state === 'access_restricted' ||
          (!view.current.uses.read.allowed && view.current.uses.read.reason !== 'unconfirmed')
        const status =
          view.current.state === 'unavailable'
            ? 'unknown'
            : ['withdrawn', 'superseded'].includes(view.current.state)
              ? 'withdrawn'
              : restricted
                ? 'restricted'
                : !view.current.newAdoptionAllowed ||
                    view.fixed.evidence.completeness !== 'complete'
                  ? 'unknown'
                  : 'available'
        rows.push({
          ...row,
          status,
          reason:
            view.current.reasonCode ??
            (status === 'available'
              ? '고정 근거를 사용할 수 있습니다.'
              : requirement.missingReason),
          allowedAnalyses:
            status === 'available' ? ['fixed_reference_review'] : ['data_need_review'],
          supportedZero: status === 'available' && requirement.supportedZero === true,
          reference: restricted
            ? null
            : {
                evidenceRevisionId: view.fixed.evidence.id,
                publisher: view.fixed.source.publisher,
                checkedAt: view.fixed.rights.checkedAt,
                currentState: view.current.state,
                applicability: view.fixed.applicability.status,
                sourceLocation: view.fixed.source.sourceLocation,
              },
        })
      } catch (error) {
        if (
          !(error instanceof PlatformError) ||
          !['FORBIDDEN', 'NOT_FOUND', 'EVIDENCE_ACCESS_REVOKED'].includes(error.code)
        )
          throw error
        rows.push({
          ...row,
          status: 'restricted',
          reason: '현재 접근 권한으로 확인할 수 없습니다.',
        })
      }
    }
    await this.deps.currentAccess.requireReadAccess(access)
    return rows
  }
}
