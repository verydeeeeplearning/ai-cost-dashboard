export interface DemoTransitionFields {
  readonly transitionMonth: string
  readonly termination: 'non_cancellable' | 'cancellable' | 'unknown'
  readonly renewal: 'no_auto_renewal' | 'unknown'
  readonly cancellationFee: string
  readonly overlap: '0' | '1'
}
export interface DemoTransitionPreview {
  readonly fixtureId: 'DEMO-CONTRACT-TRANSITION-r1'
  readonly status: 'ready' | 'unknown'
  readonly fields: DemoTransitionFields
  readonly keepCash: string
  readonly switchCash: string | null
  readonly incrementalCash: string | null
  readonly periodCost: string | null
  readonly remainingObligation: string | null
  readonly overlapMonths: string | null
  readonly rows: readonly {
    readonly month: string
    readonly keep: string
    readonly change: string
  }[]
  readonly missing: readonly string[]
}
export interface DemoDemandFields {
  readonly requested: string
  readonly limit: string
  readonly disposition: 'rejected' | 'queued' | 'alternative'
  readonly alternativeQuality: 'equivalent' | 'different' | 'unknown' | null
}
export interface DemoDemandPreview {
  readonly fixtureId: 'DEMO-OPS-DEMAND-r1'
  readonly fields: DemoDemandFields
  readonly requested: string
  readonly served: string
  readonly rejected: string
  readonly queued: string
  readonly alternative: string
  readonly qualityImpact: 'unchanged' | 'different' | 'unknown'
  readonly servedBaselineMinutes: string
}
export type DemoRedeploymentStage = 'planned' | 'assignment_confirmed' | 'executed' | 'observed'
export interface DemoRedeploymentEvent {
  readonly id: string
  readonly sourceService: string
  readonly targetService: string
  readonly roleId: string
  readonly ownerRole: string
  readonly completionRule: string
  readonly minutes: string
  readonly stage: DemoRedeploymentStage
  readonly previousEventId: string | null
  readonly evidenceRevisionId: string | null
  readonly syntheticObservation: boolean
}
export interface DemoRedeploymentPreview {
  readonly fixtureId: 'DEMO-OPS-CAPACITY-100H-r1'
  readonly availableMinutes: '6000'
  readonly totals: Readonly<Record<DemoRedeploymentStage, string>>
  readonly events: readonly DemoRedeploymentEvent[]
}
