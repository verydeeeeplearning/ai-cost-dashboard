import type { Metadata } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: 'AI 비용 의사결정 대시보드',
  description: '업무별 조건을 충족하는 AI 배포 방식을 비교하고, 비용 근거를 확인한다.',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
