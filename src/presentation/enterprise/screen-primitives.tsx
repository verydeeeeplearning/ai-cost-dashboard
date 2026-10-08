'use client'

import Link from 'next/link'
import { Children, cloneElement, isValidElement, type ReactNode } from 'react'
import { EnterpriseIcon } from './enterprise-shell'
import styles from './screens.module.css'

export function formatScreenAmount(value: string) {
  const [integer, fraction] = value.split('.')
  return `${integer!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`
}
export function ScreenPanel({
  title,
  children,
  className,
  id,
}: {
  readonly title: string
  readonly children: ReactNode
  readonly className?: string
  readonly id?: string
}) {
  return (
    <section id={id} className={`${styles.panel} ${className ?? ''}`} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </section>
  )
}
export function ScreenNotice({
  title,
  children,
  warning = false,
}: {
  readonly title: string
  readonly children?: ReactNode
  readonly warning?: boolean
}) {
  return (
    <div className={warning ? styles.warning : styles.notice}>
      <EnterpriseIcon name={warning ? 'warning' : 'info'} />
      <div>
        <strong>{title}</strong>
        {children && <p>{children}</p>}
      </div>
    </div>
  )
}
export function ScreenLink({
  href,
  children,
  primary = false,
}: {
  readonly href: string
  readonly children: ReactNode
  readonly primary?: boolean
}) {
  return (
    <Link className={primary ? styles.primary : styles.button} href={href}>
      {children}
    </Link>
  )
}
export function ScreenAction({
  children,
  onClick,
  unavailable = false,
  unavailableReason = '서버 기능이 연결되지 않았습니다.',
}: {
  readonly children: ReactNode
  readonly onClick?: () => void
  readonly unavailable?: boolean
  readonly unavailableReason?: string
}) {
  return (
    <button
      className={styles.button}
      type="button"
      onClick={onClick}
      disabled={unavailable}
      title={unavailable ? unavailableReason : undefined}
    >
      {children}
    </button>
  )
}
export function ScreenTable({
  label,
  headings,
  children,
}: {
  readonly label: string
  readonly headings: readonly string[]
  readonly children: ReactNode
}) {
  const rows = Children.map(children, (row) => {
    if (!isValidElement<{ children?: ReactNode }>(row) || row.type !== 'tr') return row
    let column = 0
    return cloneElement(row, {
      children: Children.map(row.props.children, (cell) => {
        if (
          !isValidElement<{ colSpan?: number; 'data-label'?: string }>(cell) ||
          !['td', 'th'].includes(String(cell.type))
        )
          return cell
        const heading = headings[column] ?? ''
        column += cell.props.colSpan ?? 1
        return cloneElement(cell, { 'data-label': heading })
      }),
    })
  })
  return (
    <div
      className={styles.tableScroll}
      tabIndex={0}
      role="region"
      aria-label={`${label} 가로 스크롤`}
    >
      <table className={styles.table} aria-label={label}>
        <thead>
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  )
}
export function ScreenTabs({
  labels,
  current,
  onChange,
  fullWidth = false,
}: {
  readonly labels: readonly string[]
  readonly current: string
  readonly onChange: (label: string) => void
  readonly fullWidth?: boolean
}) {
  return (
    <nav
      className={`${styles.localTabs} ${fullWidth ? styles.topTabs : ''}`}
      aria-label="상세 보기"
    >
      {labels.map((label, index) => (
        <button
          key={label}
          type="button"
          aria-current={label === current ? 'page' : undefined}
          onKeyDown={(event) => {
            const next =
              event.key === 'Home'
                ? 0
                : event.key === 'End'
                  ? labels.length - 1
                  : event.key === 'ArrowRight'
                    ? (index + 1) % labels.length
                    : event.key === 'ArrowLeft'
                      ? (index + labels.length - 1) % labels.length
                      : null
            if (next === null) return
            event.preventDefault()
            const target = event.currentTarget.parentElement?.querySelectorAll('button')[next]
            target?.focus()
            onChange(labels[next]!)
          }}
          onClick={() => onChange(label)}
        >
          {label}
        </button>
      ))}
    </nav>
  )
}
