import type { Metadata } from 'next'
import localFont from 'next/font/local'
import Script from 'next/script'
import type { ReactNode } from 'react'
import { ClerkProvider } from '@clerk/nextjs'
import { koKR } from '@clerk/localizations'
import { COPY } from '@/presentation/copy'
import '@/presentation/styles/tokens.css'
import { ScenarioStoreClient } from './scenario-store-client'
import { ContextBarClient, NavRailClient, NextStepClient } from './shell-client'
import { RouteShellClient } from './route-shell-client'
import { THEME_BOOTSTRAP_SCRIPT } from '@/presentation/components/acp-theme'

/** 화면 글꼴이다. 공식 배포본(orioncactus/pretendard v1.3.9)을 저장소에 포함해 같은 출처에서 제공한다. */
const pretendard = localFont({
  src: './fonts/PretendardVariable.woff2',
  variable: '--font-pretendard',
  weight: '45 920',
  display: 'swap',
})

export const metadata: Metadata = {
  title: COPY.appTitle,
  description: COPY.appDescription,
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const authEnabled = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
  )
  const shell = (
    <ScenarioStoreClient authEnabled={authEnabled}>
      <RouteShellClient
        nav={<NavRailClient authEnabled={authEnabled} />}
        bar={<ContextBarClient authEnabled={authEnabled} />}
        next={<NextStepClient />}
      >
        {children}
      </RouteShellClient>
    </ScenarioStoreClient>
  )
  return (
    <html lang="ko" className={pretendard.variable} suppressHydrationWarning>
      <head>
        <Script id="acp-theme-bootstrap" strategy="beforeInteractive">
          {THEME_BOOTSTRAP_SCRIPT}
        </Script>
      </head>
      <body>
        {authEnabled ? <ClerkProvider localization={koKR}>{shell}</ClerkProvider> : shell}
      </body>
    </html>
  )
}
