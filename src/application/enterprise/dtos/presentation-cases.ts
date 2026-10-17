import type { EnterprisePeriod, EnterpriseScope } from '@/domain/enterprise/context'

export type PresentationCaseFamily = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J'
export type PresentationScreen =
  | 'workspace'
  | 'operations'
  | 'economics'
  | 'resources'
  | 'contracts'
  | 'portfolio'
  | 'actuals'
  | 'commercial'
  | 'review'
  | 'followup'

export interface PresentationCaseDefinition {
  readonly key: string
  readonly family: PresentationCaseFamily
  readonly title: string
  readonly serviceKey: string
  readonly primaryScreen: PresentationScreen
  readonly conditionSummary: string
}

export interface PresentationServiceDefinition {
  readonly key: string
  readonly name: string
  readonly departmentKey: string
  readonly purpose: string
  readonly monthlyDemand: string
  readonly demandUnit: 'item' | 'request'
  readonly ownerRole: string
}

export interface PresentationDataset {
  readonly format: 'enterprise-presentation-dataset/1'
  readonly version: string
  readonly organizationName: string
  readonly referenceAt: string
  readonly planningPeriod: EnterprisePeriod
  readonly observationPeriod: EnterprisePeriod
  readonly comparisonPlanPeriod: EnterprisePeriod
  readonly observationMonths: readonly string[]
  readonly provenance: { readonly dataMode: 'demo'; readonly syntheticDependency: true }
  readonly departments: readonly { readonly key: string; readonly name: string }[]
  readonly families: readonly { readonly key: PresentationCaseFamily; readonly name: string }[]
  readonly services: readonly PresentationServiceDefinition[]
  readonly cases: readonly PresentationCaseDefinition[]
}

export interface PresentationCaseContext extends EnterpriseScope {
  readonly sessionId: string
  readonly datasetVersion: string
  readonly catalogKey: string
  readonly serviceId: string
}

export interface PresentationTarget {
  readonly kind:
    | 'service'
    | 'decision'
    | 'resource'
    | 'contract'
    | 'portfolio'
    | 'commercial_plan'
    | 'measurement'
    | 'tca_ledger'
  readonly entityId: string
  readonly revisionId: string
}

export interface PresentationCaseBinding {
  readonly catalogKey: string
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly target: PresentationTarget
  readonly reads?: readonly PresentationReadPlan[]
  readonly workspace?: {
    readonly caseId: string
    readonly evaluationRunId: string | null
    readonly fingerprint?: string
  }
  readonly costVariants?: readonly {
    readonly key: string
    readonly ledgerId: string
    readonly ledgerRevisionId: string
    readonly ledgerHash: string
    readonly evaluationRunId: string
    readonly fingerprint: string
  }[]
}

/** 고정 결과를 기존 보호 API에서 다시 읽기 위한 서버 참조입니다. 결과 금액은 저장하지 않습니다. */
export interface PresentationReadPlan {
  readonly key: string
  readonly title: string
  readonly path: string
  readonly method: 'GET' | 'POST'
  readonly body?: Record<string, unknown>
  readonly view: 'records' | 'tca' | 'portfolio'
  readonly expectedStatus?: 403
  readonly report?: { readonly path: string; readonly body: Record<string, unknown> }
}

export interface PresentationSeedReceipt extends EnterpriseScope {
  readonly format: 'enterprise-presentation-seed/1'
  readonly sessionId: string
  readonly datasetVersion: string
  readonly createdAt: string
  readonly state: 'preparing' | 'ready' | 'failed'
  readonly completedSteps: readonly string[]
  readonly services: readonly {
    readonly key: string
    readonly entityId: string
    readonly revisionId: string
  }[]
  readonly bindings: readonly PresentationCaseBinding[]
}

export interface PresentationTargetView extends EnterpriseScope, PresentationTarget {
  readonly state: string
  readonly serviceId?: string | null
}

export interface PresentationCaseListItem {
  readonly key: string
  readonly family: PresentationCaseFamily
  readonly title: string
  readonly conditionSummary: string
  readonly serviceName: string
  readonly departmentKey: string
  readonly departmentName: string
  readonly period: EnterprisePeriod
  readonly state: string
  readonly href: string
}

export interface PresentationCaseList {
  readonly items: readonly PresentationCaseListItem[]
  readonly total: number
  readonly page: number
  readonly limit: number
  readonly datasetVersion: string
  readonly sessionId: string
}
