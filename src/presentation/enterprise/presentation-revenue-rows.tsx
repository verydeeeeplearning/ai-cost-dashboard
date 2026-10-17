'use client'
import { useState } from 'react'
import styles from './screens.module.css'

/** 기존 수입 API의 원시 거래 행을 업무 필드로 편집합니다. 매출을 다시 계산하지 않습니다. */
export function PresentationRevenueRows({
  text,
  onChange,
  busy,
}: {
  readonly text: string
  readonly onChange: (text: string) => void
  readonly busy: boolean
}) {
  const [page, setPage] = useState(0)
  let rows: Record<string, unknown>[]
  try {
    const parsed: unknown = JSON.parse(text)
    if (!Array.isArray(parsed)) throw new Error('거래 목록 필요')
    rows = parsed as Record<string, unknown>[]
  } catch {
    return (
      <p role="alert">
        저장된 거래 입력을 읽지 못했습니다. 현재 권한으로 자료를 다시 조회해 주세요.
      </p>
    )
  }
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / 20) - 1))
  const update = (index: number, key: string, value: string) =>
    onChange(JSON.stringify(rows.map((row, i) => (i === index ? { ...row, [key]: value } : row))))
  const fields = [
    ['gross', '거래 총액'],
    ['discount', '거래 할인'],
    ['refund', '거래 환불'],
    ['recognized', '인식 매출'],
    ['quantity', '제공량'],
  ] as const
  return (
    <div>
      <p>
        거래 {rows.length}건 · {current + 1}/{Math.max(1, Math.ceil(rows.length / 20))}페이지
      </p>
      {rows.slice(current * 20, current * 20 + 20).map((row, i) => {
        const index = current * 20 + i
        return (
          <fieldset key={index} disabled={busy} className={styles.form}>
            <legend>
              {String(row.transactionKey)} · {String(row.currency)}
            </legend>
            <p>거래 시각 {String(row.transactionAt)}</p>
            {fields.map(([key, label]) => (
              <label key={key}>
                {label} · 거래 {index + 1}
                <input
                  inputMode="decimal"
                  value={String(row[key] ?? '')}
                  onChange={(e) => update(index, key, e.target.value)}
                />
              </label>
            ))}
          </fieldset>
        )
      })}
      <button type="button" disabled={busy || current === 0} onClick={() => setPage(current - 1)}>
        이전 거래 행
      </button>
      <button
        type="button"
        disabled={busy || (current + 1) * 20 >= rows.length}
        onClick={() => setPage(current + 1)}
      >
        다음 거래 행
      </button>
      <button
        type="button"
        disabled={busy || !rows.length}
        onClick={() => onChange(JSON.stringify([...rows, rows[0]]))}
      >
        같은 거래 중복 검사
      </button>
    </div>
  )
}
