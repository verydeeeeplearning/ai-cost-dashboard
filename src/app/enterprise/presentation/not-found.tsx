import { headers } from 'next/headers'
import { resolvePresentationHubEntry } from '@/infrastructure/enterprise/presentation-hub-runtime'

export default async function NotFound() {
  const entry = resolvePresentationHubEntry((await headers()).get('host'))
  const query = entry
    ? new URLSearchParams({
        organizationId: entry.organizationId,
        dataMode: entry.dataMode,
        presentationSession: entry.sessionId,
        dataset: entry.datasetVersion,
      })
    : null
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-6 py-16">
      <h1 className="text-2xl font-semibold">이 화면의 연결을 확인할 수 없습니다</h1>
      <p>
        연결이 만료됐거나 현재 열린 업무 자료와 주소가 다릅니다. 목록에서 확인할 사례를 다시 선택해
        주세요.
      </p>
      {query && (
        <a className="underline" href={`/enterprise/presentation?${query}`}>
          현재 업무 목록에서 다시 선택
        </a>
      )}
    </main>
  )
}
