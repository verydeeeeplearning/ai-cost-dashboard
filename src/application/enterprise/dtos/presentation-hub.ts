import type {
  PresentationCaseListItem,
  PresentationDataset,
  PresentationReadPlan,
} from './presentation-cases'
export interface PresentationHubBootstrap {
  readonly organizationId: string
  readonly dataMode: 'demo'
  readonly sessionId: string
  readonly datasetVersion: string
  readonly organizationName: string
  readonly families: PresentationDataset['families']
  readonly departments: PresentationDataset['departments']
}
export interface PresentationHubDetail {
  readonly item: PresentationCaseListItem
  readonly editing?: {
    readonly target: import('./presentation-cases').PresentationTarget
    readonly serviceId: string
    readonly serviceRevisionId: string
    readonly services: readonly {
      readonly entityId: string
      readonly revisionId: string
      readonly name: string
    }[]
    readonly requests: readonly PresentationReadPlan[]
  }
  readonly sections: readonly {
    readonly key: string
    readonly title: string
    readonly view: PresentationReadPlan['view']
    readonly status: number
    readonly value: unknown
  }[]
  readonly workspaceHref?: string
}
