import type { Metadata } from 'next'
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
      <HardwarePage />
    </>
  )
}
