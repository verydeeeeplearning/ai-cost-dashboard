import type { Metadata } from 'next'
import { SharedPageClient } from './shared-page-client'
export const metadata: Metadata = {
  title: '공개 개정본',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}
export default function SharedPage() {
  return (
    <SharedPageClient
      authEnabled={Boolean(
        process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
      )}
    />
  )
}
