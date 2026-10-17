import type { ResultDocument3 } from '@/application/tca/documents'
import { formatTcaCost } from './tca-result-detail'
import { ScreenNotice, ScreenTable } from './screen-primitives'
import styles from './screens.module.css'

/** 서버가 현재 읽기를 허용한 비용만 표시한다. 조직 원천을 배부액과 다시 합산하지 않는다. */
export function SharedResourceAllocationDetail({
  sourceRevisionId,
  allocationRevisionId,
  original,
  unallocated,
  rows,
  capacityStatus,
}: {
  readonly sourceRevisionId: string
  readonly allocationRevisionId: string
  readonly original: ResultDocument3['result']['total']
  readonly unallocated: ResultDocument3['result']['total']
  readonly rows: readonly {
    readonly serviceRevisionId: string
    readonly cost: ResultDocument3['result']['total']
  }[]
  readonly capacityStatus: string
}) {
  return (
    <section aria-label="고정 공유 원천과 배부 상세" className={styles.stack}>
      <p>
        원천 자원 고정 개정 {sourceRevisionId} · 배부 고정 개정 {allocationRevisionId}
      </p>
      <p data-testid="shared-resource-original">조직 원천 총액 {formatTcaCost(original)}</p>
      <ScreenTable
        label="서버 고정 공유 원천 배부"
        headings={['업무 고정 개정', '해당 업무 배부액']}
      >
        {rows.map((row) => (
          <tr key={row.serviceRevisionId}>
            <th scope="row">{row.serviceRevisionId}</th>
            <td>{formatTcaCost(row.cost)}</td>
          </tr>
        ))}
      </ScreenTable>
      <p data-testid="shared-resource-unallocated">미배분 {formatTcaCost(unallocated)}</p>
      <p>용량 {capacityStatus} · 기술 SLO 검증 미완료</p>
      <ScreenNotice title="비용 책임과 조직 지출은 별도">
        원천은 조직 합계에 한 번만 포함합니다. 배부 감소로 실현 절감 주장 불가 · 인력이나 남는 계약
        부담을 자동 제거하지 않습니다.
      </ScreenNotice>
    </section>
  )
}
