import type { Metadata } from 'next'
import { PrivacyNotice } from '@/presentation/components/platform/privacy-notice'

export const metadata: Metadata = { robots: { index: false, follow: false } }

/** 방문자가 로그인 없이 읽는 개인정보 처리 안내다. */
export default function PrivacyPage() {
  return <PrivacyNotice />
}
