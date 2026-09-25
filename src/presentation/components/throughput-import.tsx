'use client'

import { useId, useState, type ChangeEvent } from 'react'
import type { ThroughputInput } from '@/application/dtos/scenario-input'
import type {
  MeasurementRowErrorDto,
  ThroughputImportDto,
  ThroughputMeasurementDto,
} from '@/application/dtos/throughput-import'
import type { ApplicationErrorDto, FieldIssue, Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { formatPercent, formatTokens, groupDigits } from '@/presentation/view-models/format'
import styles from './throughput-import.module.css'

type ImportState =
  | { readonly status: 'idle' }
  | { readonly status: 'reading' }
  | { readonly status: 'done'; readonly result: ThroughputImportDto }
  | { readonly status: 'failed'; readonly error: ApplicationErrorDto }

interface ThroughputImportProps {
  readonly importMeasurements: (text: string) => Promise<Result<ThroughputImportDto>>
  /** 시나리오에 적용한 처리량이다. 측정값이면 해제 버튼을 보여준다. */
  readonly applied?: ThroughputInput
  readonly onApply: (throughput: ThroughputInput) => void
  readonly onClear: () => void
}

/**
 * 처리량 측정값(CSV)을 가져와 시나리오의 GPU 처리량으로 적용한다. 잘못된 행은 행 번호와 함께 보여주고
 * 나머지 행만 적용할 수 있다.
 */
export function ThroughputImport(props: ThroughputImportProps) {
  const { importMeasurements, applied } = props
  const [state, setState] = useState<ImportState>({ status: 'idle' })
  const inputId = useId()
  const copy = COPY.throughputImport

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file === undefined) {
      return
    }
    setState({ status: 'reading' })
    const result = await importMeasurements(await file.text())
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
        <input
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          onChange={(event) => void onFile(event)}
        />
        {applied?.source === 'measured' ? (
          <button type="button" className={styles.button} onClick={props.onClear}>
            {copy.clear}
          </button>
        ) : null}
      </div>
      <p className={styles.hint}>{copy.columnsHint}</p>
      {state.status === 'reading' ? <p role="status">{copy.reading}</p> : null}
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
  const { utilization } = result
  return (
    <div className={styles.result}>
      <p className={styles.hint}>
        {copy.conversionHint(
          formatPercent(utilization.value),
          utilization.sourceRef === undefined ? '' : `(${utilization.sourceRef})`,
        )}
      </p>
      {result.measurements.length === 0 ? (
        <p>{copy.empty}</p>
      ) : (
        <div className={styles.tableWrap}>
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
                <th scope="col">{copy.columns.action}</th>
              </tr>
            </thead>
            <tbody>
              {result.measurements.map((measurement) => (
                <MeasurementRow
                  key={measurement.rowNumber}
                  measurement={measurement}
                  applied={isApplied(measurement, applied)}
                  onApply={onApply}
                />
              ))}
            </tbody>
          </table>
        </div>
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

function MeasurementRow({
  measurement,
  applied,
  onApply,
}: {
  readonly measurement: ThroughputMeasurementDto
  readonly applied: boolean
  readonly onApply: (throughput: ThroughputInput) => void
}) {
  const copy = COPY.throughputImport
  return (
    <tr>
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
        <button
          type="button"
          className={styles.button}
          aria-pressed={applied}
          aria-label={copy.applyLabel(String(measurement.rowNumber))}
          onClick={() => onApply(measurement.throughput)}
        >
          {applied ? copy.applied : copy.apply}
        </button>
      </td>
    </tr>
  )
}

function isApplied(
  measurement: ThroughputMeasurementDto,
  applied: ThroughputInput | undefined,
): boolean {
  const { throughput } = measurement
  return (
    applied?.source === 'measured' &&
    applied.tokensPerGpuPerMonth === throughput.tokensPerGpuPerMonth &&
    applied.sourceRef === throughput.sourceRef &&
    applied.measuredAt === throughput.measuredAt
  )
}

function rowErrorText(error: MeasurementRowErrorDto): string {
  const copy = COPY.throughputImport
  const row = String(error.rowNumber)
  return error.field === undefined
    ? copy.rowErrorWithoutField(row, error.message)
    : copy.rowError(row, copy.fields[error.field] ?? error.field, error.message)
}

function failureText(error: ApplicationErrorDto): string {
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
