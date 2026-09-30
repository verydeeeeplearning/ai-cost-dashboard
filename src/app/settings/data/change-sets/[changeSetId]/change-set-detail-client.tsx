'use client'
import { useEffect, useRef, useState } from 'react'
import type { ChangeSetDetailDto } from '@/application/platform/dtos/catalog-management'
import { ChangeSetDetail } from '@/presentation/components/platform/change-set-detail'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { usePlatformOrganization } from '@/app/use-platform-organization'

const TITLE = '가격 변경 세트'

/**
 * 변경 세트 상세 화면이다. 같은 동작과 같은 개정의 재시도는 같은 멱등 키를 사용하므로, 응답을 받지 못한 요청을 다시
 * 보내도 서버는 한 번만 처리한다.
 */
export function ChangeSetDetailClient({ changeSetId }: { readonly changeSetId: string }) {
  const { api, isLoaded, isSignedIn, me, error: accountError } = usePlatformOrganization()
  const [detail, setDetail] = useState<ChangeSetDetailDto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const keys = useRef(new Map<string, string>())
  const path = `/api/catalog/change-sets/${encodeURIComponent(changeSetId)}`

  useEffect(() => {
    if (me === null) return
    let active = true
    void api.request<ChangeSetDetailDto>(path).then(
      (value) => {
        if (active) setDetail(value)
      },
      (cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      },
    )
    return () => {
      active = false
    }
  }, [api, me, path, version])

  const reload = () => {
    setError(null)
    setVersion((value) => value + 1)
  }
  /** 동작과 개정마다 멱등 키를 1개 사용하고, 성공하면 키를 버리고 최신 상세를 다시 읽는다. */
  async function command<T>(action: string, revisionId: string, body: object): Promise<T> {
    const id = `${action}:${revisionId}`
    const key = keys.current.get(id) ?? crypto.randomUUID()
    keys.current.set(id, key)
    const result = await api.request<T>(`${path}/${action}`, {
      method: 'POST',
      body,
      idempotencyKey: key,
    })
    keys.current.delete(id)
    reload()
    return result
  }

  const scope = detail?.scope ?? null
  const organization =
    scope?.kind === 'organization'
      ? (me?.organizations.find((item) => item.id === scope.organizationId) ?? null)
      : null
  const canManage =
    scope?.kind === 'public'
      ? (me?.platformRoles.includes('price_publisher') ?? false)
      : (organization?.permissions.includes('contract.manage') ?? false)
  return (
    <PlatformPageGate
      title={TITLE}
      path={`/settings/data/change-sets/${changeSetId}`}
      loaded={isLoaded}
      signedIn={isSignedIn}
      error={accountError ?? error}
      loading={detail === null}
      onRetry={reload}
    >
      {detail === null ? null : (
        <ChangeSetDetail
          changeSet={detail}
          canEdit={canManage}
          canPublish={canManage}
          evidenceHref={(id) => `/api/catalog/evidence/${encodeURIComponent(id)}/file`}
          onValidate={() =>
            command('validate', detail.revision.id, { expectedRevisionId: detail.revision.id })
          }
          onSubmit={() =>
            command('submit', detail.revision.id, { expectedRevisionId: detail.revision.id })
          }
          onApprove={({ acknowledgedWarnings, comment }) =>
            command('approve', detail.revision.id, {
              expectedRevisionId: detail.revision.id,
              contentHash: detail.revision.contentHash,
              validationHash: detail.revision.validation?.validationHash ?? '',
              acknowledgedWarnings,
              ...(comment === '' ? {} : { comment }),
            })
          }
          onReject={(reason) =>
            command('reject', detail.revision.id, {
              expectedRevisionId: detail.revision.id,
              reason,
            })
          }
          onPublish={() =>
            command<{ readonly releaseId: string }>('publish', detail.revision.id, {
              expectedRevisionId: detail.revision.id,
              expectedCurrentReleaseId: detail.currentReleaseId,
            })
          }
          onReload={reload}
          backHref="/settings/data"
        />
      )}
    </PlatformPageGate>
  )
}
