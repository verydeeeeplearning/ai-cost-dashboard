import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { AppShell } from '@/presentation/components/app-shell'
import { COPY } from '@/presentation/copy'
import '@/presentation/styles/tokens.css'
import { ScenarioStoreClient } from './scenario-store-client'
import { ContextBarClient, NavRailClient } from './shell-client'

export const metadata: Metadata = {
  title: COPY.appTitle,
  description: COPY.appDescription,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <ScenarioStoreClient>
          <AppShell nav={<NavRailClient />} bar={<ContextBarClient />}>
            {children}
          </AppShell>
        </ScenarioStoreClient>
      </body>
    </html>
  )
}
