import { ServerReviewOutputClient } from '@/app/enterprise/server/server-review-output-client'
export default function ReviewOutputPage() {
  return (
    <main style={{ maxWidth: 1100, margin: '0 auto', padding: 16 }}>
      <h1>P01 서버 고정 검토 출력</h1>
      <ServerReviewOutputClient />
    </main>
  )
}
