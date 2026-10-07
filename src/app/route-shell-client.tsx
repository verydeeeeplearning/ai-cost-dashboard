'use client'

import { usePathname } from 'next/navigation'
import type { ComponentProps } from 'react'
import { AppShell } from '@/presentation/components/app-shell'

/** 전사 화면은 자체 메뉴와 본문을 사용하며, 기존 화면은 시나리오 검토 틀을 유지합니다. */
export function RouteShellClient(props: ComponentProps<typeof AppShell>) {
  const pathname = usePathname()
  if (pathname === '/enterprise' || pathname.startsWith('/enterprise/')) return props.children
  return <AppShell {...props} />
}
