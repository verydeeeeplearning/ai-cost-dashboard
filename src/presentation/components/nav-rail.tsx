import Link from 'next/link'
import { COPY } from '@/presentation/copy'
import styles from './nav-rail.module.css'

type RouteIcon = 'summary' | 'mix' | 'crossover' | 'experiments' | 'catalog' | 'report'

/** 이동 막대에 표시하는 화면이다. */
export const NAV_ROUTES: readonly {
  readonly path: string
  readonly label: string
  readonly icon: RouteIcon
}[] = [
  { path: '/', label: COPY.nav.summary, icon: 'summary' },
  { path: '/mix', label: COPY.nav.mix, icon: 'mix' },
  { path: '/crossover', label: COPY.nav.crossover, icon: 'crossover' },
  { path: '/experiments', label: COPY.nav.experiments, icon: 'experiments' },
  { path: '/catalog', label: COPY.nav.catalog, icon: 'catalog' },
  { path: '/report', label: COPY.nav.report, icon: 'report' },
]

interface NavRailProps {
  readonly currentPath: string
  /** 화면 경로에 현재 시나리오 상태를 붙인 주소를 만든다. */
  readonly hrefFor: (path: string) => string
}

/** 왼쪽 이동 막대다. 현재 화면은 aria-current로 표시하고, 이동 링크는 현재 시나리오를 유지한다. */
export function NavRail({ currentPath, hrefFor }: NavRailProps) {
  return (
    <nav aria-label={COPY.nav.label} className={styles.rail}>
      <span className={styles.brand}>{COPY.appTitle}</span>
      <ul className={styles.list}>
        {NAV_ROUTES.map((route) => (
          <li key={route.path}>
            <Link
              href={hrefFor(route.path)}
              className={styles.link}
              aria-current={route.path === currentPath ? 'page' : undefined}
            >
              <RouteGlyph icon={route.icon} />
              <span>{route.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** 화면 종류를 구분하는 16px 기호다. 이름은 옆의 글자로 전달하므로 보조 기술에는 숨긴다. */
function RouteGlyph({ icon }: { readonly icon: RouteIcon }) {
  return (
    <svg className={styles.glyph} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {icon === 'summary' ? (
        <>
          <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1" />
          <rect x="9" y="1.5" width="5.5" height="5.5" rx="1" />
          <rect x="1.5" y="9" width="13" height="5.5" rx="1" />
        </>
      ) : icon === 'mix' ? (
        <>
          <rect x="1.5" y="1.5" width="13" height="13" rx="1.5" />
          <path d="M1.5 6h13M1.5 10.5h13M6 1.5v13" />
        </>
      ) : icon === 'crossover' ? (
        <path d="M1.5 14.5h13M2.5 12l4-5 3 3 4.5-7" />
      ) : icon === 'catalog' ? (
        <>
          <path d="M6 3h8.5M6 8h8.5M6 13h8.5" />
          <circle cx="2.75" cy="3" r="1.1" />
          <circle cx="2.75" cy="8" r="1.1" />
          <circle cx="2.75" cy="13" r="1.1" />
        </>
      ) : icon === 'report' ? (
        <path d="M3.5 1.5h6l3 3v10h-9zM9.5 1.5v3h3M5.5 8h5M5.5 11h5" />
      ) : (
        <path d="M5.5 1.5h5M6.5 1.5v4.5l-4.3 7.1a1 1 0 0 0 .9 1.4h9.8a1 1 0 0 0 .9-1.4L9.5 6V1.5M4.2 10.5h7.6" />
      )}
    </svg>
  )
}
