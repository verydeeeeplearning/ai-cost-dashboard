export interface DemoInvestmentPanelsDto {
  readonly prepayment: {
    readonly monthly: string
    readonly unused: string
    readonly futurePayments: string
    readonly refundable: string
  }
  readonly capital: {
    readonly purchaseCost: string
    readonly purchaseCash: string
    readonly leaseCost: string
  }
  readonly discount: {
    readonly npv: string
    readonly cashTotal: string
    readonly paybackAt: string | null
  }
  readonly allocation: {
    readonly total: string
    readonly first: string
    readonly second: string
    readonly unallocated: string
  }
}
