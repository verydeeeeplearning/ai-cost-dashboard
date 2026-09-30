import type { CostValueDto, RatioDto } from '@/application/dtos/common'
import { changeRateText } from '@/presentation/view-models/format'
import { CostValueCell } from '../cost-value-cell'
import { PlatformTable } from './platform-table'

export interface ComparisonAmountRow {
  readonly key: string
  readonly label: string
  readonly baseline: CostValueDto
  readonly target: CostValueDto
  readonly difference: CostValueDto
  readonly changeRate: RatioDto
}

/**
 * 기준 금액, 비교 금액, 차이, 증감률을 표시한다. 승인 예산 비교와 저장 비교가 같은 표를 사용하며, 미산정과 적용 불가는
 * 금액 0으로 채우지 않고 상태와 사유로 표시한다.
 */
export function ComparisonAmountTable(props: {
  readonly label: string
  readonly headers: readonly [baseline: string, target: string]
  readonly rows: readonly ComparisonAmountRow[]
  /** 증감률을 적용할 수 없을 때 괄호 안에 표시하는 사유다. 없으면 증감률의 사유 코드를 사용한다. */
  readonly notApplicableReason?: string
}) {
  return (
    <PlatformTable label={props.label}>
      <thead>
        <tr>
          {['기간', ...props.headers, '차이', '증감률'].map((label) => (
            <th key={label} scope="col">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}</th>
            <td>
              <CostValueCell cost={row.baseline} />
            </td>
            <td>
              <CostValueCell cost={row.target} />
            </td>
            <td>
              <CostValueCell cost={row.difference} signed />
            </td>
            <td>
              {row.changeRate.status === 'not_applicable'
                ? `적용 불가 (${props.notApplicableReason ?? changeRateText(row.changeRate)})`
                : changeRateText(row.changeRate)}
            </td>
          </tr>
        ))}
      </tbody>
    </PlatformTable>
  )
}
