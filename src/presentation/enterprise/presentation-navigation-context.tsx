'use client'

import { createContext, useContext, type ReactNode } from 'react'
interface Navigation {
  readonly homeHref: string
  readonly caseHref?: string
  readonly discloseInputOrigin?: boolean
}
const context = createContext<Navigation | null>(null)
export const usePresentationNavigation = () => useContext(context)
export function PresentationNavigationProvider({
  value,
  children,
}: {
  readonly value: Navigation
  readonly children: ReactNode
}) {
  return <context.Provider value={value}>{children}</context.Provider>
}
