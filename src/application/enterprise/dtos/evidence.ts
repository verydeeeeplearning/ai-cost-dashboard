import type {
  EnterpriseFixedEvidenceBinding,
  EnterpriseSourceControl,
} from '@/domain/enterprise/evidence-source'
import type {
  EnterpriseSourceUse,
  EnterpriseSourceUseDecision,
} from '@/domain/enterprise/source-rights'
export interface EnterpriseEvidenceHead {
  readonly revisionId: string | null
  readonly generation: number
}
export interface EnterpriseFixedEvidenceView {
  readonly fixed: EnterpriseFixedEvidenceBinding
  readonly current: {
    readonly state: EnterpriseSourceControl['state'] | 'unavailable'
    readonly rightsRevisionId: string | null
    readonly uses: Readonly<Record<EnterpriseSourceUse, EnterpriseSourceUseDecision>>
    readonly newAdoptionAllowed: boolean
    readonly reproduction: 'stored' | 'link_only' | 'restricted' | 'unavailable'
    readonly reasonCode: string | null
    readonly replacementRevisionId: string | null
    readonly checkedAt: string
  }
  readonly syntheticDependency: boolean
}
