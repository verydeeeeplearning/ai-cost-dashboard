'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BillingMappingListDto } from '@/application/platform/dtos/actuals'
import type {
  BillingConnectionListDto,
  BillingImportDetailDto,
  BillingImportListDto,
  BillingRecordDto,
} from '@/application/platform/dtos/billing'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { listAllPages } from '@/app/platform-pages'
import { OrganizationBilling } from '@/presentation/components/platform/organization-billing'
import { platformScreenError } from '@/presentation/platform/platform-error'

interface Loaded {
  readonly connections: BillingConnectionListDto
  readonly imports: BillingImportListDto
  readonly mappings: BillingMappingListDto
  readonly projects: readonly { readonly id: string; readonly name: string }[]
}

/**
 * 조직 설정의 실적 자료 탭을 API에 연결한다(2C 7-9). 청구 연결(M1)·배치 목록(M5L)·매핑(M9)·프로젝트 목록을 읽고, 수집(M4),
 * CSV 입력(M5), 상세(M6), 확정(M7), 반려(M8), 매핑(M10) 뒤 다시 읽는다. 정상 행만 확정할 때는 모든 행 쪽을 읽어 문제가
 * 없는 행 번호를 전달한다.
 */
export function OrganizationBillingClient({
  api,
  organizationId,
}: {
  readonly api: PlatformApiClient
  readonly organizationId: string
}) {
  const base = `/api/organizations/${organizationId}/billing`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [detail, setDetail] = useState<BillingImportDetailDto | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [connections, imports, mappings, projects] = await Promise.all([
      api.request<BillingConnectionListDto>(`${base}/connections`),
      api.request<BillingImportListDto>(`${base}/imports`),
      api.request<BillingMappingListDto>(`${base}/mappings`),
      listAllPages<{ id: string; name: string }>(
        api,
        `/api/projects?organizationId=${organizationId}&status=active`,
      ),
    ])
    setLoaded({ connections, imports, mappings, projects })
    setError(null)
  }, [api, base, organizationId])

  useEffect(() => {
    let active = true
    // 첫 조회는 렌더링이 끝난 뒤 시작해, 효과 안에서 상태를 동기적으로 바꾸지 않는다.
    void Promise.resolve()
      .then(load)
      .catch((cause: unknown) => {
        if (active) setError(platformScreenError(cause).message)
      })
    return () => {
      active = false
    }
  }, [load])

  const readDetail = (importId: string) =>
    api.request<BillingImportDetailDto>(`/api/billing/imports/${importId}`)
  /** 동작이 끝났을 때 같은 배치의 상세 창이 열려 있으면 새 상세로 바꾼다. 사용자가 창을 닫았으면 다시 열지 않는다. */
  const refreshDetail = async (importId: string) => {
    const next = await readDetail(importId)
    setDetail((current) => (current?.import.id === importId ? next : current))
  }
  /** 배치의 모든 행을 쪽 단위로 읽는다. 정상 행만 확정할 때 사용한다. */
  const allRecords = async (importId: string): Promise<readonly BillingRecordDto[]> => {
    const records: BillingRecordDto[] = []
    let cursor: number | null = null
    do {
      const page: BillingImportDetailDto = await api.request<BillingImportDetailDto>(
        `/api/billing/imports/${importId}${cursor === null ? '' : `?cursor=${cursor}`}`,
      )
      records.push(...page.records)
      cursor = page.nextCursor
    } while (cursor !== null)
    return records
  }

  if (error !== null) return <p role="alert">{error}</p>
  if (loaded === null) return <p role="status">실적 자료를 불러오는 중이다.</p>
  return (
    <OrganizationBilling
      connections={loaded.connections}
      imports={loaded.imports.items}
      mappings={loaded.mappings}
      projects={loaded.projects}
      detail={detail}
      today={new Date().toISOString().slice(0, 10)}
      onUpload={async (input) => {
        const created = await api.request<BillingImportDetailDto>(`${base}/imports`, {
          method: 'POST',
          body: input,
        })
        setDetail(created)
        await load()
      }}
      onOpenImport={async (importId) => setDetail(await readDetail(importId))}
      onCloseImport={() => setDetail(null)}
      onConfirm={async ({ importId, mode, replace }) => {
        if (detail === null) return
        const selectedRows =
          mode === 'partial'
            ? (await allRecords(importId))
                .filter(({ issues }) => issues.length === 0)
                .map(({ rowNumber }) => rowNumber)
            : undefined
        await api.request(`/api/billing/imports/${importId}/confirm`, {
          method: 'POST',
          body: {
            fileHash: detail.import.fileHash,
            expectedCurrentImportIds: detail.overlap.currentImportIds,
            ...(replace ? { replace: true } : {}),
            ...(selectedRows === undefined ? {} : { selectedRows }),
          },
        })
        await refreshDetail(importId)
        await load()
      }}
      onReject={async (importId, reason) => {
        await api.request(`/api/billing/imports/${importId}/reject`, {
          method: 'POST',
          body: { reason },
        })
        await refreshDetail(importId)
        await load()
      }}
      onSync={async ({ connectionId, ...body }) => {
        const created = await api.request<BillingImportDetailDto>(
          `/api/billing/connections/${connectionId}/sync`,
          { method: 'POST', body },
        )
        setDetail(created)
        await load()
      }}
      onMap={async (input) => {
        await api.request(`${base}/mappings`, { method: 'POST', body: input })
        await load()
      }}
    />
  )
}
