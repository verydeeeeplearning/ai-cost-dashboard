import type { Metadata } from 'next'
import { COPY } from '@/presentation/copy'
import { ReportPage } from './report-page'

export const metadata: Metadata = {
  title: `${COPY.reportPage.title} · ${COPY.appTitle}`,
  description: COPY.reportPage.description,
}

/** 보고서 문서의 제목이 화면 제목이므로, 다른 화면과 달리 화면 제목 막대를 두지 않는다. */
export default function Page() {
  return <ReportPage />
}
