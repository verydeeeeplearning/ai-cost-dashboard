import { SignIn } from '@clerk/nextjs'
import { notFound } from 'next/navigation'
import { safeReturnPath } from '@/presentation/platform/redirect'
import styles from './page.module.css'

export default async function SignInPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly redirect_url?: string | string[] }>
}) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || !process.env.CLERK_SECRET_KEY) {
    notFound()
  }
  const search = await searchParams
  const destination = safeReturnPath(
    typeof search.redirect_url === 'string' ? search.redirect_url : null,
  )
  return (
    <section className={styles.page} aria-labelledby="sign-in-title">
      <h1 id="sign-in-title" className={styles.title}>
        로그인
      </h1>
      <SignIn
        routing="hash"
        forceRedirectUrl={destination}
        signUpForceRedirectUrl={destination}
        appearance={{
          elements: { rootBox: { width: '100%', maxWidth: '420px' }, cardBox: { width: '100%' } },
        }}
      />
    </section>
  )
}
