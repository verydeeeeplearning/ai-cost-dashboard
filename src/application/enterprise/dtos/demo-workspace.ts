import type { DemoTcPreview } from './demo-tc-detail'
import type {
  DemoDemandPreview,
  DemoTransitionPreview,
  DemoRedeploymentEvent,
} from './demo-planning'
export type DemoWorkspaceScope =
  'B-CASH' | 'P-PRODUCT' | 'OPS-MONTH' | 'CONTRACT-TRANSITION' | 'TC-DETAIL'
export type DemoActualsKind = 'billing' | 'labor' | 'quality' | 'revenue'
export interface DemoActualsPreview {
  readonly measurementKind: DemoActualsKind
  readonly fixtureId: string
  readonly period: '2026-10'
  readonly dataMode: 'demo'
  readonly sourceText: string
  readonly rows: readonly { readonly sourceRecordKey: string; readonly value: string }[]
  readonly errors: readonly { readonly row: number; readonly message: string }[]
  readonly total: string
  readonly unit: string
  readonly claim: 'partial' | 'assumed'
}
export interface DemoProductConditions {
  readonly price: string
  readonly quantity: string
  readonly totalCost: string
  readonly included: string
  readonly limit: string
  readonly support: string
  readonly refund: string
  readonly quality: string
}
export type DemoWorkspaceCommand =
  | {
      readonly kind: 'tc-review'
      readonly data: {
        readonly preview: DemoTcPreview
        readonly providerId: 'DEMO-A' | 'DEMO-B'
        readonly snapshotId: 'inferencex-2026-09-29'
      }
    }
  | { readonly kind: 'contract-transition'; readonly data: DemoTransitionPreview }
  | { readonly kind: 'demand-policy'; readonly data: DemoDemandPreview }
  | { readonly kind: 'redeployment-event'; readonly data: DemoRedeploymentEvent }
  | {
      readonly kind: 'actuals'
      readonly data: DemoActualsPreview
      readonly supersedesId: string | null
      readonly reason: string
    }
  | { readonly kind: 'product'; readonly data: DemoProductConditions }
  | {
      readonly kind: 'measurement-plan'
      readonly data: { readonly firstCheck: string; readonly ownerRole: string }
    }
  | {
      readonly kind: 'follow-up'
      readonly data: { readonly sourceDocumentId: string; readonly reason: string }
    }
export interface DemoWorkspaceDocument {
  readonly id: string
  readonly operationId: string
  readonly savedAt: string
  readonly command: DemoWorkspaceCommand
  readonly fingerprint: string
  readonly documentHash: string
}
export interface DemoWorkspaceState {
  readonly format: 'ai-cost-dashboard/browser-demo-workspace'
  readonly version: 1
  readonly scope: DemoWorkspaceScope
  readonly generation: number
  readonly documents: readonly DemoWorkspaceDocument[]
}
export interface DemoWorkspaceFeedback {
  readonly state: DemoWorkspaceState | null
  readonly initialized?: boolean
  readonly loading: boolean
  readonly saving: boolean
  readonly error: string
  readonly message: string
  readonly save: (command: DemoWorkspaceCommand) => Promise<boolean>
  readonly reload: () => Promise<void>
}
