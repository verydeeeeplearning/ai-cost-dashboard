import type { Metadata } from 'next'
import { Suspense } from 'react'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { HardwarePage } from './hardware-page'

export const metadata: Metadata = {
  title: `${COPY.hardwarePage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.hardwarePage.title} description={COPY.hardwarePage.description} />
      <Suspense fallback={<p role="status">GPU 비교 조건을 불러오는 중이다.</p>}>
        <HardwarePage />
      </Suspense>
    </>
  )
}
