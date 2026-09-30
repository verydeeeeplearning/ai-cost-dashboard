import type { MeasuredThroughputDto, ThroughputDto } from '@/application/dtos/scenario-overview'
import { COPY } from '@/presentation/copy'
import { formatSpeed, formatTokens } from '@/presentation/view-models/format'
import styles from './throughput-source-banner.module.css'

interface ThroughputSourceBannerProps {
  readonly throughput: ThroughputDto
  /**
   * 분석한 자체 운영 대안이 하드웨어 대안이면, 측정 출처 이름과 측정 곡선의 처리량이다. 처리량을 산정하지 못했으면,
   * measured가 없다.
   */
  readonly hardware?: { readonly sourceName: string; readonly measured?: MeasuredThroughputDto }
}

/**
 * GPU당 월 처리량의 출처를 표시한다. 추정값이면 결론이 처리량 가정에 따라 달라질 수 있다고 경고하고,
 * 측정값이면 출처와 측정일을 표시한다. 처리량 곡선을 적용했으면 측정점 수와 최대 응답 속도를 함께 표시한다.
 * 하드웨어 대안은 공통 처리량 대신 업무별 측정 곡선의 처리량과 측정 출처를 표시한다.
 */
export function ThroughputSourceBanner({ throughput, hardware }: ThroughputSourceBannerProps) {
  const tokens = formatTokens(throughput.tokensPerGpuPerMonth)
  const copy = COPY.throughputBanner
  if (hardware !== undefined) {
    const { measured } = hardware
    return (
      <aside
        role="note"
        aria-label={copy.label}
        data-tone={measured === undefined ? 'warning' : 'info'}
        className={styles.banner}
      >
        <span className={styles.icon} aria-hidden="true">
          {measured === undefined ? '!' : 'i'}
        </span>
        <p>
          <strong>
            {measured === undefined
              ? copy.hardwareUnknown
              : copy.hardwareMeasured(
                  formatTokens(measured.tokensPerGpuPerMonth),
                  measured.approximated,
                )}
          </strong>{' '}
          {copy.hardwareDetail(hardware.sourceName)}
          {measured === undefined ? ` ${copy.hardwareUnknownDetail}` : null}
        </p>
      </aside>
    )
  }
  if (throughput.source === 'measured') {
    const fastest = throughput.curve?.at(-1)
    return (
      <aside role="note" aria-label={copy.label} data-tone="info" className={styles.banner}>
        <span className={styles.icon} aria-hidden="true">
          i
        </span>
        <p>
          <strong>{copy.measured(tokens)}</strong>{' '}
          {copy.measuredSource(
            throughput.sourceRef ?? copy.notRecorded,
            throughput.measuredAt ?? copy.notRecorded,
          )}
          {fastest === undefined ? null : (
            <span className={styles.curve}>
              {copy.measuredCurve(
                String(throughput.curve?.length ?? 0),
                formatSpeed(fastest.interactivity),
              )}
            </span>
          )}
        </p>
      </aside>
    )
  }
  return (
    <aside role="note" aria-label={copy.label} data-tone="warning" className={styles.banner}>
      <span className={styles.icon} aria-hidden="true">
        !
      </span>
      <p>
        <strong>{copy.estimated(tokens)}</strong> {copy.estimatedDetail}
        {throughput.sourceRef === undefined ? null : (
          <span className={styles.source}> {copy.sourceRef(throughput.sourceRef)}</span>
        )}
      </p>
    </aside>
  )
}
