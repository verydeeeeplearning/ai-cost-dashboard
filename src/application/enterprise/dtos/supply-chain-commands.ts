export interface SupplyChainAnalysisRequest {
  readonly contractVersion: 'token-supply-chain/1'
  readonly expectedCaseRevisionId: string
  readonly expectedCostBasis: 'cash' | 'period_cost'
  readonly scenarioIds?: readonly string[]
}
export interface SupplyChainFreezeRequest {
  readonly contractVersion: 'token-supply-chain/1'
  readonly expectedCaseRevisionId: string
  readonly completedJobId: string
  readonly expectedInputHash: string
  readonly expectedResultHash: string
  readonly expectedProjectionHash: string
  readonly expectedSourceManifestHash: string
}
