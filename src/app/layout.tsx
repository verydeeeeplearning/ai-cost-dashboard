import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'
import { AppNav } from '@/presentation/components/app-nav'
import { COPY } from '@/presentation/copy'
import '@/presentation/styles/tokens.css'
import { AppNavClient } from './app-nav-client'
import styles from './layout.module.css'

export const metadata: Metadata = {
  title: COPY.appTitle,
  description: COPY.appDescription,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <Suspense fallback={<AppNav items={[]} />}>
          <AppNavClient />
        </Suspense>
        <main className={styles.main}>{children}</main>
      </body>
    </html>
  )
}
