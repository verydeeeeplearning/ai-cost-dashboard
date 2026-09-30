import { useId } from 'react'
import type { VendorPriceComparisonDto, VendorPriceRowDto } from '@/application/dtos/vendor-prices'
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

function marksOf(row: VendorPriceRowDto): string[] {
  return [
    ...(row.isLowest ? [copy.marks.lowest] : []),
    ...(row.isCurrent ? [copy.marks.current] : []),
    ...(row.label === 'aggregator' ? [copy.marks.aggregator] : []),
    ...(row.label === 'openrouter' ? [copy.marks.openrouter] : []),
    ...(row.label === 'contract' ? [copy.marks.contract] : []),
  ]
}

/**
 * 같은 모델의 공급업체별 가격을 비교한다. 행 순서와 최저가·현재 계산 가격 판단은 유스케이스의 결과를 그대로 사용하고,
 * 신선도는 색 외에 문구로도 표시한다. 산정하지 못한 단가는 0으로 채우지 않는다.
 */
export function VendorPriceTable({
  comparison,
}: {
  readonly comparison: VendorPriceComparisonDto
}) {
  const titleId = useId()
  if (comparison.rows.length === 0) return null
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
            </tr>
          </thead>
          <tbody>
            {comparison.rows.map((row) => (
              <tr key={row.key} data-selected={row.isCurrent ? 'true' : undefined}>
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
                <td>{marksOf(row).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className={styles.note}>{copy.note}</p>
    </div>
  )
}
