import { useId } from 'react'
import type {
  VendorPriceComparisonDto,
  VendorPriceOptionDto,
  VendorPriceRowDto,
} from '@/application/dtos/vendor-prices'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull } from '@/presentation/view-models/format'
import { ScrollRegion } from './scroll-region'
import styles from './catalog-screen.module.css'

const copy = COPY.vendorPrices

function money(amount: string | null): string {
  return amount === null ? copy.notEstimated : formatMoneyFull({ amount, currency: 'USD' })
}

function conditionOf(row: VendorPriceRowDto): string {
  return [
    copy.channel[row.vendorChannel],
    row.quantization ?? copy.fullPrecision,
    row.serviceTier,
    row.region ?? copy.globalRegion,
  ].join(' · ')
}

function marksOf(row: VendorPriceRowDto, current: boolean): string[] {
  return [
    ...(row.isLowest ? [copy.marks.lowest] : []),
    ...(current ? [copy.marks.current] : []),
    ...(row.label === 'aggregator' ? [copy.marks.aggregator] : []),
    ...(row.label === 'openrouter' ? [copy.marks.openrouter] : []),
    ...(row.label === 'contract' ? [copy.marks.contract] : []),
  ]
}

/** 현재 시나리오의 공급업체 가격 선택과 변경 동작이다(2D 7-5). 없으면 비교표는 선택 열을 표시하지 않는다. */
export interface VendorPriceChoice {
  readonly selections: readonly VendorPriceOptionDto[]
  readonly onSelect: (selections: readonly VendorPriceOptionDto[]) => void
  readonly onClear: (optionIds: readonly string[]) => void
  readonly onModelSelect?: (modelId: string, selections: readonly VendorPriceOptionDto[]) => void
  readonly onModelClear?: (modelId: string, optionIds: readonly string[]) => void
  readonly singleOption?: boolean
  readonly disabled?: boolean
}

/** 행의 선택 가능한 대안 중 하나라도 시나리오가 이 행의 개정을 선택했는지 확인한다. */
function isChosen(row: VendorPriceRowDto, choice: VendorPriceChoice | undefined): boolean {
  return (row.selectableOptions ?? []).some((option) =>
    (choice?.selections ?? []).some(
      (selection) =>
        selection.optionId === option.optionId &&
        selection.priceRevisionId === option.priceRevisionId,
    ),
  )
}

/**
 * 같은 모델의 공급업체별 가격을 비교한다. 행 순서와 최저가 판단은 유스케이스의 결과를 그대로 사용하고, 신선도는 색 외에
 * 문구로도 표시한다. 산정하지 못한 단가는 0으로 채우지 않는다. 시나리오가 공급업체 가격을 선택했으면 그 행을 현재 계산
 * 가격으로 표시하고, 선택하지 않았으면 유스케이스의 기본 계산 가격을 표시한다.
 */
export function VendorPriceTable({
  comparison,
  choice,
}: {
  readonly comparison: VendorPriceComparisonDto
  readonly choice?: VendorPriceChoice
}) {
  const titleId = useId()
  if (comparison.rows.length === 0) return null
  const anyChosen = comparison.rows.some((row) => isChosen(row, choice))
  return (
    <div className={styles.block}>
      <h3 id={titleId} className={styles.blockTitle}>
        {copy.title}
      </h3>
      <ScrollRegion label={COPY.scrollRegion.table(copy.title)} className={styles.tableWrap}>
        <table aria-labelledby={titleId} className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{copy.columns.provider}</th>
              <th scope="col">{copy.columns.condition}</th>
              <th scope="col" className={styles.number}>
                {copy.columns.input}
              </th>
              <th scope="col" className={styles.number}>
                {copy.columns.output}
              </th>
              <th scope="col" className={styles.number}>
                {copy.columns.blended}
              </th>
              <th scope="col">{copy.columns.checkedOn}</th>
              <th scope="col">{copy.columns.marks}</th>
              {choice === undefined ? null : <th scope="col">{copy.columns.choice}</th>}
            </tr>
          </thead>
          <tbody>
            {comparison.rows.map((row) => {
              const chosen = isChosen(row, choice)
              const current = anyChosen ? chosen : row.isCurrent
              const options = row.selectableOptions ?? []
              return (
                <tr key={row.key} data-selected={current ? 'true' : undefined}>
                  <th scope="row">{row.provider}</th>
                  <td>{conditionOf(row)}</td>
                  <td className={styles.number}>{money(row.inputPerMillion)}</td>
                  <td className={styles.number}>{money(row.outputPerMillion)}</td>
                  <td className={styles.number}>{money(row.blendedPerMillion)}</td>
                  <td>
                    {row.checkedOn === null || row.freshness === null ? (
                      copy.noDate
                    ) : (
                      <>
                        <span>{row.checkedOn}</span>
                        <span className={styles.sub} data-freshness={row.freshness}>
                          {copy.freshness[row.freshness]}
                        </span>
                      </>
                    )}
                  </td>
                  <td>{marksOf(row, current).join(', ')}</td>
                  {choice === undefined ? null : (
                    <td>
                      {options.length === 0 ? null : chosen ? (
                        <button
                          type="button"
                          className={styles.rowAction}
                          disabled={choice.disabled}
                          onClick={() => choice.onClear(options.map(({ optionId }) => optionId))}
                        >
                          {copy.reset}
                        </button>
                      ) : choice.singleOption ? (
                        options.map((option) => (
                          <button
                            key={option.optionId}
                            type="button"
                            className={styles.rowAction}
                            disabled={choice.disabled}
                            onClick={() => choice.onSelect([option])}
                          >
                            {copy.choose}
                            {options.length > 1 ? ` (${option.optionId})` : ''}
                          </button>
                        ))
                      ) : (
                        <button
                          type="button"
                          className={styles.rowAction}
                          onClick={() => choice.onSelect(options)}
                          disabled={choice.disabled}
                        >
                          {copy.choose}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={styles.note}>{copy.note}</p>
      {choice === undefined ? null : <p className={styles.note}>{copy.choiceNote}</p>}
    </div>
  )
}
