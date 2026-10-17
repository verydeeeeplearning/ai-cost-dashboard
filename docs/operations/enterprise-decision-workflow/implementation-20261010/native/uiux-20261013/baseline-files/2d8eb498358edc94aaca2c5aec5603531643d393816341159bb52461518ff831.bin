import Link from 'next/link'
import { COPY } from '@/presentation/copy'
import styles from './not-found-screen.module.css'

/** 없는 경로의 안내 화면이다. 로그인 설정 전에는 플랫폼 화면도 이 화면을 표시하므로, 사용 조건을 함께 안내한다. */
export function NotFoundScreen() {
  const copy = COPY.notFound
  return (
    <section className={styles.screen}>
      <h1 className={styles.title}>{copy.title}</h1>
      <p>{copy.body}</p>
      <p>{copy.platform}</p>
      <p>
        <Link href="/" className={styles.home}>
          {copy.home}
        </Link>
      </p>
    </section>
  )
}
