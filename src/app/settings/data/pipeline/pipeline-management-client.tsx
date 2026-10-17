'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type {
  SourcePipelineStatusDto,
  SourcePipelinePolicy,
  InitialFxReviewDto,
} from '@/application/dtos/reference-pipeline'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { ReferencePipelineStatus } from '@/presentation/components/platform/reference-pipeline-status'
import styles from '@/presentation/components/platform/platform-projects.module.css'

interface Management {
  readonly items: readonly SourcePipelineStatusDto[]
  readonly snapshotId: string | null
  readonly generation: number
}
export function PipelineManagementClient() {
  const { api, isLoaded, isSignedIn, me } = usePlatformOrganization()
  const [data, setData] = useState<Management | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const canManage =
    me?.platformRoles.some((role) => ['price_publisher', 'platform_admin'].includes(role)) ?? false
  useEffect(() => {
    if (!canManage) return
    let active = true
    api
      .request<Management>('/api/reference-data/management')
      .then((value) => {
        if (active) {
          setData(value)
          setError(null)
        }
      })
      .catch(() => {
        if (active) setError('자료 상태를 불러오지 못했습니다.')
      })
    return () => {
      active = false
    }
  }, [api, canManage, version])
  return (
    <PlatformPageGate
      title="공개 자료 파이프라인"
      path="/settings/data/pipeline"
      loaded={isLoaded}
      signedIn={isSignedIn}
      loading={canManage && data === null && error === null}
      onRetry={() => setVersion((v) => v + 1)}
    >
      <div className={styles.page}>
        <h1>공개 자료 파이프라인</h1>
        <Link href="/settings/data">자료 관리로 이동</Link>
        {!canManage && <p>가격 게시자 또는 플랫폼 관리 권한이 필요합니다.</p>}
        {error && <p role="alert">{error}</p>}
        {data && (
          <>
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.request('/api/reference-data/publish', { method: 'POST', body: {} })
                  setVersion((v) => v + 1)
                  setError(null)
                } catch {
                  setError(
                    '검증한 공개 자료 묶음을 발행하지 못했습니다. 출처별 이용 조건과 검증 상태를 확인해 주세요.',
                  )
                }
              }}
            >
              검증한 공개 자료 묶음 발행
            </button>
            <ReferencePipelineStatus
              rows={data.items}
              snapshotId={data.snapshotId}
              generation={data.generation}
              onRetry={async (runId, reason) => {
                await api.request(`/api/reference-data/runs/${encodeURIComponent(runId)}/retry`, {
                  method: 'POST',
                  body: { reason },
                })
                setVersion((v) => v + 1)
              }}
              fxReview={{
                read: (runId) =>
                  api.request<InitialFxReviewDto>(
                    `/api/reference-data/runs/${encodeURIComponent(runId)}/review-fx`,
                  ),
                approve: async (runId, expectedDigest, reason) => {
                  await api.request(
                    `/api/reference-data/runs/${encodeURIComponent(runId)}/review-fx`,
                    { method: 'POST', body: { expectedDigest, reason } },
                  )
                  setVersion((v) => v + 1)
                },
              }}
            />
            <details>
              <summary>출처 이용 조건 검토</summary>
              <p>
                공식 이용 조건에서 확인한 권한만 선택합니다. 등록이 운영 수집 설정을 활성화하지는
                않습니다.
              </p>
              <form
                onSubmit={async (event) => {
                  event.preventDefault()
                  const form = new FormData(event.currentTarget)
                  const sourceKey = String(form.get('sourceKey'))
                  const existing = data.items.find((row) => row.sourceKey === sourceKey)?.policy
                  if (!existing) {
                    setError('등록한 출처를 선택해 주세요.')
                    return
                  }
                  const policy: SourcePipelinePolicy = {
                    ...existing,
                    autoPublish: form.has('automatic'),
                    holdReason:
                      form.has('store') && form.has('publish') ? null : 'RIGHTS_UNCONFIRMED',
                    rights: {
                      store: form.has('store'),
                      publish: form.has('publish'),
                      redistribute: form.has('redistribute'),
                      offline: form.has('offline'),
                      requiresCurrentCheck: !form.has('offlineConfirmed'),
                      evidence: String(form.get('evidence')).trim(),
                      checkedAt: new Date().toISOString(),
                      validUntil: existing.rights.validUntil,
                    },
                  }
                  try {
                    await api.request('/api/reference-data/policies', {
                      method: 'POST',
                      body: policy,
                    })
                    setVersion((v) => v + 1)
                    setError(null)
                  } catch {
                    setError('이용 조건 검토를 저장하지 못했습니다.')
                  }
                }}
              >
                <label>
                  출처
                  <select name="sourceKey" required>
                    {data.items
                      .filter(
                        (row, index, rows) =>
                          row.policy &&
                          rows.findIndex((candidate) => candidate.sourceKey === row.sourceKey) ===
                            index,
                      )
                      .map((row) => (
                        <option key={row.sourceKey} value={row.sourceKey}>
                          {row.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  이용 조건 근거 URL 또는 문서 위치
                  <input name="evidence" type="text" required maxLength={2000} />
                </label>
                {(
                  [
                    ['store', '원문 저장 허용'],
                    ['publish', '제품 내 공개 이용 허용'],
                    ['redistribute', '공개 재배포 허용'],
                    ['offline', '오프라인 재사용 허용'],
                    ['offlineConfirmed', '현재 권리 조회 없이 오프라인 재사용할 수 있음을 확인'],
                    ['automatic', '검증된 정상 변경의 자동 발행 허용'],
                  ] as const
                ).map(([name, label]) => (
                  <label key={name}>
                    <input name={name} type="checkbox" />
                    {label}
                  </label>
                ))}
                <button type="submit">검토 기록 저장</button>
              </form>
            </details>
          </>
        )}
      </div>
    </PlatformPageGate>
  )
}
