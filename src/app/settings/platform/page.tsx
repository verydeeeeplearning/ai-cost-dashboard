import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PlatformRolesClient } from './platform-roles-client'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function PlatformSettingsPage() {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) notFound()
  return <PlatformRolesClient />
}
