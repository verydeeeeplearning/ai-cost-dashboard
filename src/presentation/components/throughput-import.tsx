'use client'

import { useId, useRef, useState, type ChangeEvent } from 'react'
import type { ThroughputInput } from '@/application/dtos/scenario-input'
import type {
  MeasurementRowErrorDto,
  ThroughputCurveImportDto,
  ThroughputImportDto,
  ThroughputMeasurementDto,
} from '@/application/dtos/throughput-import'
import type { FieldIssue, Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import {
  compactNumber,
  formatPercent,
  formatSpeed,
  formatTokens,
  groupDigits,
} from '@/presentation/view-models/format'
import { settle, type ScreenErrorDto } from '@/presentation/view-models/screen-result'
import { ScrollRegion } from './scroll-region'
import styles from './throughput-import.module.css'

type ImportState =
  | { readonly status: 'idle' }
  | { readonly status: 'reading' }
  | { readonly status: 'unreadable' }
  | { readonly status: 'done'; readonly result: ThroughputImportDto }
  | { readonly status: 'failed'; readonly error: ScreenErrorDto }

interface ThroughputImportProps {
  readonly importMeasurements: (text: string) => Promise<Result<ThroughputImportDto>>
  /** 시나리오에 적용한 처리량이다. 측정값이면 해제 버튼을 보여준다. */
  readonly applied?: ThroughputInput
  readonly onApply: (throughput: ThroughputInput) => void
  readonly onClear: () => void
}

/** 측정값 행이 처리량 곡선에 들어갔는지 여부다. 측정점이 너무 많아 곡선을 만들지 못한 행은 none이다. */
type CurveUse = 'used' | 'excluded' | 'none'

/**
 * 처리량 측정값(CSV)을 가져와 시나리오의 GPU 처리량으로 적용한다. 같은 모델, 하드웨어, 출처의 측정값을 응답
 * 속도별 처리량 곡선 하나로 묶어 곡선 단위로 적용한다. 잘못된 행은 행 번호와 함께 보여주고 나머지 행만 사용한다.
 */
export function ThroughputImport(props: ThroughputImportProps) {
  const { importMeasurements, applied } = props
  const [state, setState] = useState<ImportState>({ status: 'idle' })
  const [fileName, setFileName] = useState<string>()
  // 마지막으로 고른 파일의 순번이다. 파일을 연달아 고르면 먼저 고른 파일의 늦게 도착한 결과를 버린다.
  const latest = useRef(0)
  const inputId = useId()
  const copy = COPY.throughputImport

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file === undefined) {
      return
    }
    // 브라우저는 파일 선택이 바뀌지 않으면 change 이벤트를 보내지 않는다. 따라서 파일 선택을 비워, 읽기에 실패하거나
    // 파일을 고친 뒤 같은 파일을 다시 골라도 다시 읽는다. 고른 파일 이름은 fileName으로 계속 표시한다.
    event.target.value = ''
    latest.current += 1
    const request = latest.current
    setFileName(file.name)
    setState({ status: 'reading' })
    // 파일을 읽지 못하면 새로 고침으로 해결되지 않으므로 파일을 다시 고르도록 안내한다.
    const text = await file.text().catch(() => undefined)
    if (request !== latest.current) {
      return
    }
    if (text === undefined) {
      setState({ status: 'unreadable' })
      return
    }
    // 유스케이스가 예외를 던져도 읽는 중 상태에 남지 않도록 실패 결과로 바꾼다.
    const result = await settle(importMeasurements(text))
    if (request !== latest.current) {
      return
    }
    setState(
      result.ok
        ? { status: 'done', result: result.value }
        : { status: 'failed', error: result.error },
    )
  }

  return (
    <section aria-labelledby={`${inputId}-heading`} className={styles.panel}>
      <h2 id={`${inputId}-heading`} className={styles.heading}>
        {copy.heading}
      </h2>
      <p className={styles.description}>{copy.description}</p>
      <div className={styles.fileRow}>
        <label htmlFor={inputId} className={styles.fileLabel}>
          {copy.fileLabel}
        </label>
        <span className={styles.picker}>
          <input
            id={inputId}
            type="file"
            accept=".csv,text/csv"
            className={styles.fileInput}
            aria-describedby={`${inputId}-name`}
            onChange={(event) => void onFile(event)}
          />
          <span className={styles.fileButton} aria-hidden="true">
            {copy.chooseFile}
          </span>
        </span>
        <span id={`${inputId}-name`} className={styles.fileName}>
          {fileName ?? copy.noFile}
        </span>
        {applied?.source === 'measured' ? (
          <button type="button" className={styles.button} onClick={props.onClear}>
            {copy.clear}
          </button>
        ) : null}
      </div>
      <p className={styles.hint}>{copy.columnsHint}</p>
      {state.status === 'reading' ? <p role="status">{copy.reading}</p> : null}
      {state.status === 'unreadable' ? <p role="alert">{copy.unreadable}</p> : null}
      {state.status === 'failed' ? <p role="alert">{failureText(state.error)}</p> : null}
      {state.status === 'done' ? (
        <ImportResult result={state.result} applied={applied} onApply={props.onApply} />
      ) : null}
    </section>
  )
}

function ImportResult({
  result,
  applied,
  onApply,
}: {
  readonly result: ThroughputImportDto
  readonly applied: ThroughputInput | undefined
  readonly onApply: (throughput: ThroughputInput) => void
}) {
  const copy = COPY.throughputImport
  const curvesId = useId()
  const { utilization } = result
  const rowCurveUse = curveUseOf(result.curves)
  return (
    <div className={styles.result}>
      <p className={styles.hint}>
        {copy.conversionHint(
          formatPercent(utilization.value),
          utilization.sourceRef === undefined ? '' : `(${utilization.sourceRef})`,
        )}
      </p>
      {result.curves.length === 0 ? null : (
        <div className={styles.curves}>
          <h3 id={curvesId} className={styles.subheading}>
            {copy.curvesLabel}
          </h3>
          <p className={styles.hint}>{copy.curvesHint}</p>
          <ul aria-labelledby={curvesId} className={styles.curveList}>
            {result.curves.map((curve) => (
              <CurveItem
                key={curve.throughput.sourceRef}
                curve={curve}
                applied={isApplied(curve.throughput, applied)}
                onApply={onApply}
              />
            ))}
          </ul>
        </div>
      )}
      {result.measurements.length === 0 ? (
        <p>{copy.empty}</p>
      ) : (
        <ScrollRegion
          label={COPY.scrollRegion.table(copy.tableCaption)}
          className={styles.tableWrap}
        >
          <table className={styles.table}>
            <caption className={styles.caption}>{copy.tableCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{copy.columns.row}</th>
                <th scope="col">{copy.columns.model}</th>
                <th scope="col">{copy.columns.hardware}</th>
                <th scope="col">{copy.columns.interactivity}</th>
                <th scope="col">{copy.columns.perSecond}</th>
                <th scope="col">{copy.columns.perMonth}</th>
                <th scope="col">{copy.columns.source}</th>
                <th scope="col">{copy.columns.measuredAt}</th>
                <th scope="col">{copy.columns.curve}</th>
              </tr>
            </thead>
            <tbody>
              {result.measurements.map((measurement) => (
                <MeasurementRow
                  key={measurement.rowNumber}
                  measurement={measurement}
                  curveUse={rowCurveUse(measurement.rowNumber)}
                />
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      )}
      {result.errors.length === 0 ? null : (
        <ul aria-label={copy.errorsLabel} className={styles.errors}>
          {result.errors.map((error, index) => (
            <li key={`${error.rowNumber}-${error.field ?? ''}-${index}`}>{rowErrorText(error)}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 처리량 곡선 하나다. 측정점 수, 제외한 행, 응답 속도와 처리량의 범위를 보여주고 곡선 단위로 적용한다. */
function CurveItem({
  curve,
  applied,
  onApply,
}: {
  readonly curve: ThroughputCurveImportDto
  readonly applied: boolean
  readonly onApply: (throughput: ThroughputInput) => void
}) {
  const copy = COPY.throughputImport
  const name = copy.curveName(curve.model, curve.hardware, curve.source)
  const points = curve.throughput.curve ?? []
  const slowest = points[0]
  const fastest = points.at(-1)
  const details = [
    copy.curvePoints(String(curve.rowNumbers.length)),
    ...(curve.excludedRowNumbers.length === 0
      ? []
      : [
          copy.curveExcluded(
            String(curve.excludedRowNumbers.length),
            curve.excludedRowNumbers.join(', '),
          ),
        ]),
    ...(slowest === undefined || fastest === undefined
      ? []
      : [
          points.length === 1
            ? copy.curveSingle(formatSpeed(fastest.interactivity))
            : copy.curveRange(
                formatSpeed(slowest.interactivity),
                formatSpeed(fastest.interactivity),
              ),
          copy.curveThroughput(
            compactNumber(slowest.tokensPerGpuPerMonth),
            compactNumber(fastest.tokensPerGpuPerMonth),
          ),
        ]),
  ]
  return (
    <li className={styles.curve} data-applied={applied}>
      <span className={styles.curveName}>{name}</span>
      <span className={styles.curveDetails}>
        {details.map((detail) => (
          <span key={detail}>{detail}</span>
        ))}
      </span>
      <button
        type="button"
        className={styles.button}
        aria-pressed={applied}
        aria-label={copy.applyLabel(name)}
        onClick={() => onApply(curve.throughput)}
      >
        {applied ? copy.applied : copy.apply}
      </button>
    </li>
  )
}

function MeasurementRow({
  measurement,
  curveUse,
}: {
  readonly measurement: ThroughputMeasurementDto
  readonly curveUse: CurveUse
}) {
  const copy = COPY.throughputImport
  return (
    <tr data-curve-use={curveUse}>
      <th scope="row">{measurement.rowNumber}</th>
      <td>{measurement.model}</td>
      <td>{measurement.hardware}</td>
      <td className={styles.number}>{groupDigits(measurement.interactivity)}</td>
      <td className={styles.number}>{groupDigits(measurement.tokensPerSecondPerGpu)}</td>
      <td className={styles.number} title={groupDigits(measurement.tokensPerGpuPerMonth)}>
        {formatTokens(measurement.tokensPerGpuPerMonth)}
      </td>
      <td>{measurement.source}</td>
      <td>{measurement.measuredAt}</td>
      <td>
        {curveUse === 'used'
          ? copy.usedInCurve
          : curveUse === 'excluded'
            ? copy.excludedFromCurve
            : copy.notInCurve}
      </td>
    </tr>
  )
}

function curveUseOf(curves: readonly ThroughputCurveImportDto[]): (rowNumber: number) => CurveUse {
  const used = new Set(curves.flatMap(({ rowNumbers }) => rowNumbers))
  const excluded = new Set(curves.flatMap(({ excludedRowNumbers }) => excludedRowNumbers))
  return (rowNumber) =>
    used.has(rowNumber) ? 'used' : excluded.has(rowNumber) ? 'excluded' : 'none'
}

/** 시나리오에 적용한 처리량이 이 곡선의 처리량과 같은지 확인한다. 곡선의 측정점까지 비교한다. */
function isApplied(throughput: ThroughputInput, applied: ThroughputInput | undefined): boolean {
  if (
    applied?.source !== 'measured' ||
    applied.tokensPerGpuPerMonth !== throughput.tokensPerGpuPerMonth ||
    applied.sourceRef !== throughput.sourceRef ||
    applied.measuredAt !== throughput.measuredAt
  ) {
    return false
  }
  const points = throughput.curve ?? []
  const appliedPoints = applied.curve ?? []
  return (
    points.length === appliedPoints.length &&
    points.every(
      (point, index) =>
        point.interactivity === appliedPoints[index]?.interactivity &&
        point.tokensPerGpuPerMonth === appliedPoints[index]?.tokensPerGpuPerMonth,
    )
  )
}

function rowErrorText(error: MeasurementRowErrorDto): string {
  const copy = COPY.throughputImport
  const row = String(error.rowNumber)
  return error.field === undefined
    ? copy.rowErrorWithoutField(row, error.message)
    : copy.rowError(row, copy.fields[error.field] ?? error.field, error.message)
}

function failureText(error: ScreenErrorDto): string {
  const detail =
    error.issues.length === 0 ? error.message : error.issues.map(fileIssueText).join(', ')
  return COPY.throughputImport.failed(error.code, detail)
}

function fileIssueText(issue: FieldIssue): string {
  const copy = COPY.throughputImport
  const field = copy.fields[issue.path] ?? issue.path
  if (issue.code === 'MISSING_COLUMN') {
    return copy.missingColumn(field)
  }
  if (issue.code === 'DUPLICATE_COLUMN') {
    return copy.duplicateColumn(field)
  }
  if (issue.code === 'UNTERMINATED_QUOTE') {
    return copy.unterminatedQuote(issue.path.replace(/^row\./, ''))
  }
  return copy.fileIssues[issue.code] ?? issue.message
}
