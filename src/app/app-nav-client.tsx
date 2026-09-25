'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { AppNav } from '@/presentation/components/app-nav'
import { COPY } from '@/presentation/copy'
import { SCENARIO_PARAM } from './app-services'

const ROUTES = [
  { path: '/', label: COPY.nav.summary },
  { path: '/mix', label: COPY.nav.mix },
  { path: '/crossover', label: COPY.nav.crossover },
] as const

/** 화면을 옮겨도 시나리오를 유지하도록 주소의 시나리오 상태를 이동 링크에 붙인다. */
export function AppNavClient() {
  const pathname = usePathname()
  const encoded = useSearchParams().get(SCENARIO_PARAM)
  const query = encoded === null ? '' : `?${new URLSearchParams({ [SCENARIO_PARAM]: encoded })}`
  return (
    <AppNav
      items={ROUTES.map((route) => ({
        href: `${route.path}${query}`,
        label: route.label,
        current: pathname === route.path,
      }))}
    />
  )
}
