import type { Money } from '@/domain/value-objects/money'
import type { Decimal } from '@/domain/value-objects/decimal'
import type { TcaLedgerEdit, TcaLedgerView } from '@/application/tca/ledger-commands'
import type { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { EnterpriseInvestmentComparisons } from '@/application/enterprise/use-cases/investment-comparisons'
import type { MeasurementPreviewFields } from '@/application/enterprise/use-cases/observations'
export { TCA_CATEGORIES, type TcaCategory } from '@/domain/tca/cost-boundary-revision'
export { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
/** Application DTO의 직렬화 타입만 투영한다. 제품 필드는 별도로 복제하지 않는다. */
export type UiWire<T> = T extends Money
  ? { readonly amount: string; readonly currency: T['currency'] }
  : T extends Decimal
    ? string
    : T extends readonly (infer Item)[]
      ? readonly UiWire<Item>[]
      : T extends object
        ? { readonly [K in keyof T]: UiWire<T[K]> }
        : T
export type TcaServerLedgerDraft = UiWire<Pick<TcaLedgerEdit, 'boundary' | 'lines'>>
export type PortfolioServerPreview = UiWire<Awaited<ReturnType<EnterpriseInvestments['preview']>>>
export type PortfolioServerEvaluation = UiWire<Awaited<ReturnType<EnterpriseInvestments['freeze']>>>
export type InvestmentComparison = UiWire<
  Awaited<ReturnType<EnterpriseInvestmentComparisons['resourceChange']>>
>
export type MeasurementKind = MeasurementPreviewFields['measurementKind']

export type TcaLedgerDetailDto = UiWire<TcaLedgerView>
