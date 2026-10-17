import styles from './status-icon.module.css'

/** 상태 기호의 종류다. 확인 필요, 미산정, 적용 불가, 충족, 불충족을 구분한다. */
export type StatusIconKind = 'warn' | 'unknown' | 'na' | 'ok' | 'fail'

/** 같은 선 굵기(1.75)로 그린 16×16 상태 기호의 경로다. */
const PATHS: Readonly<Record<StatusIconKind, string>> = {
  warn: 'M8 2.2 14.3 13.3H1.7Z M8 6.4v3.2 M8 11.4v.1',
  unknown:
    'M8 1.9a6.1 6.1 0 1 0 0 12.2A6.1 6.1 0 0 0 8 1.9Z M6.3 6.4a1.8 1.8 0 1 1 2.4 1.7c-.5.2-.7.6-.7 1.1v.3 M8 11.4v.1',
  na: 'M8 1.9a6.1 6.1 0 1 0 0 12.2A6.1 6.1 0 0 0 8 1.9Z M5.2 8h5.6',
  ok: 'M3.4 8.4 6.6 11.4 12.6 4.8',
  fail: 'M4.5 4.5 11.5 11.5 M11.5 4.5 4.5 11.5',
}

/**
 * 상태 기호다. 색만으로 상태를 구분하지 않도록 상태마다 다른 모양을 사용하며, 기호 옆의 문구가 같은 뜻을 전달하므로
 * 보조 기술에는 숨긴다. 색은 글자 색(currentColor)을 따른다.
 */
export function StatusIcon({
  kind,
  className,
}: {
  readonly kind: StatusIconKind
  readonly className?: string
}) {
  return (
    <svg
      className={className === undefined ? styles.icon : `${styles.icon} ${className}`}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[kind]} />
    </svg>
  )
}
