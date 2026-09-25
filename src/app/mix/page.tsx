import type { Metadata } from 'next'
import { COPY } from '@/presentation/copy'
import { PageHeader } from '@/presentation/components/page-header'
import { MixPage } from './mix-page'

export const metadata: Metadata = {
  title: `${COPY.mixPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.mixPage.title} description={COPY.mixPage.description} />
      <MixPage />
    </>
  )
}
