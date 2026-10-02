import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { CrossoverPage } from './crossover-page'

export const metadata: Metadata = {
  title: `${COPY.crossoverPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.crossoverPage.title} description={COPY.crossoverPage.description} />
      <Suspense fallback={<p role="status">전환 지점의 비교 조건을 불러오는 중이다.</p>}>
        <CrossoverPage />
      </Suspense>
    </>
  )
}
