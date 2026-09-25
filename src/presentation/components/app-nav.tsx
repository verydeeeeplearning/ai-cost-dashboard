import Link from 'next/link'
import { COPY } from '@/presentation/copy'
import styles from './app-nav.module.css'

export interface NavItem {
  readonly href: string
  readonly label: string
  readonly current: boolean
}

/** 화면 이동 메뉴다. 현재 화면은 aria-current로 표시한다. */
export function AppNav({ items }: { readonly items: readonly NavItem[] }) {
  return (
    <nav aria-label={COPY.nav.label} className={styles.nav}>
      <span className={styles.brand}>{COPY.appTitle}</span>
      <ul className={styles.list}>
        {items.map((item) => (
          <li key={item.label}>
            <Link
              href={item.href}
              className={styles.link}
              aria-current={item.current ? 'page' : undefined}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
