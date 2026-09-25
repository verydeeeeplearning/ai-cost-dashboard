import type { CalculationRecordDto } from '@/application/dtos/common'
import { COPY } from '@/presentation/copy'
import styles from './record-line.module.css'

/** 계산 결과의 기준정보 버전, 가격 기준, 검증 상태, 계산 실행 ID를 표시한다. */
export function RecordLine({ record }: { readonly record: CalculationRecordDto }) {
  const verification =
    record.verification === 'verified' ? COPY.record.verified : COPY.record.unverified
  return (
    <p className={styles.record}>
      {COPY.record.line(record.releaseTitle, record.priceAsOf, verification, record.runId)}
    </p>
  )
}
