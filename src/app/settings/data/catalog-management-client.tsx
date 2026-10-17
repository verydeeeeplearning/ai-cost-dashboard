'use client'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { BenchmarkGroupPageDto } from '@/application/platform/dtos/benchmarks'
import type {
  ChangeSetPageDto,
  ChangeSetSummaryDto,
  IngestionRunDetailDto,
  IngestionSourceDto,
} from '@/application/platform/dtos/catalog-management'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import type { ModelSourceHealthDto } from '@/application/platform/use-cases/catalog/model-source-health'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import {
  CatalogManagement,
  type CatalogReleaseSummary,
} from '@/presentation/components/platform/catalog-management'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { PlatformPageGate } from '@/app/platform-page-gate'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PublicEconomicPreparation } from './public-economic-preparation'

const TITLE = '가격 관리'
const PUBLIC = 'public'

interface ReleasePage {
  readonly items: readonly {
    readonly releaseId: string
    readonly title: string
    readonly publishedAt: string
  }[]
  readonly nextCursor: string | null
  readonly currentReleaseId: string | null
}

interface ScopeData {
  readonly scopeId: string
  readonly changeSets: readonly ChangeSetSummaryDto[]
  readonly currentReleaseId: string | null
  readonly sources: readonly IngestionSourceDto[]
  readonly releases: readonly CatalogReleaseSummary[] | null
  /** 공개 가격의 현재 버전이다. 조직 계약의 첫 변경 세트는 이 버전을 기반으로 만든다. */
  readonly publicReleaseId: string | null
  /** 공개 현재 버전의 발행 성능 곡선이다. 조직 계약 범위는 null이다. */
  readonly benchmarks: BenchmarkGroupPageDto | null
}

/** 관리 범위(공개 가격 또는 조직 계약)의 조회 조건이다. */
export function scopeQuery(scopeId: string): string {
  return scopeId === PUBLIC
    ? 'scope=public'
    : `scope=organization&organizationId=${encodeURIComponent(scopeId)}`
}
function scopeBody(scopeId: string) {
  return scopeId === PUBLIC
    ? { scope: 'public' as const }
    : { scope: 'organization' as const, organizationId: scopeId }
}

async function allPages<T extends { readonly nextCursor: string | null }>(
  api: PlatformApiClient,
  path: string,
): Promise<readonly T[]> {
  const pages: T[] = []
  let cursor: string | null = null
  do {
    const url: string = cursor === null ? path : `${path}&cursor=${encodeURIComponent(cursor)}`
    const page: T = await api.request<T>(url)
    pages.push(page)
    cursor = page.nextCursor
  } while (cursor !== null && pages.length < 50)
  return pages
}

async function loadScope(api: PlatformApiClient, scopeId: string): Promise<ScopeData> {
  const query = scopeQuery(scopeId)
  const [changeSetPages, sources, releasePages, benchmarkPages] = await Promise.all([
    allPages<ChangeSetPageDto>(api, `/api/catalog/change-sets?${query}`),
    api.request<{ readonly items: readonly IngestionSourceDto[] }>(
      `/api/ingestion/sources?${query}`,
    ),
    allPages<ReleasePage>(api, '/api/catalog/releases?limit=100'),
    scopeId === PUBLIC
      ? allPages<BenchmarkGroupPageDto>(api, '/api/benchmarks?limit=200')
      : Promise.resolve(null),
  ])
  const releases = releasePages.flatMap((page) => page.items)
  return {
    scopeId,
    changeSets: changeSetPages.flatMap((page) => page.items),
    currentReleaseId: changeSetPages[0]?.currentReleaseId ?? null,
    sources: sources.items,
    releases:
      scopeId === PUBLIC
        ? releases.map(({ releaseId, title, publishedAt }) => ({ releaseId, title, publishedAt }))
        : null,
    publicReleaseId: releasePages[0]?.currentReleaseId ?? null,
    benchmarks:
      benchmarkPages === null || benchmarkPages[0] === undefined
        ? null
        : {
            releaseId: benchmarkPages[0].releaseId,
            items: benchmarkPages.flatMap((page) => page.items),
            nextCursor: null,
          },
  }
}

/** /settings/data 화면이다. 가격 게시 역할은 공개 가격을, 계약 관리 권한은 현재 조직의 계약 단가를 관리한다. */
export function CatalogManagementClient() {
  const {
    api,
    isLoaded,
    isSignedIn,
    me,
    organization,
    error: accountError,
  } = usePlatformOrganization()
  const router = useRouter()
  const [scopeChoice, setScopeChoice] = useState<string | null>(null)
  const [data, setData] = useState<ScopeData | null>(null)
  const [error, setError] = useState<{ scopeId: string; message: string } | null>(null)
  const [version, setVersion] = useState(0)
  const isPublisher =
    me?.platformRoles.some((role) => role === 'price_publisher' || role === 'platform_admin') ??
    false
  const contract =
    organization !== null && organization.permissions.includes('contract.manage')
      ? organization
      : null
  const scopes = [
    ...(isPublisher ? [{ id: PUBLIC, label: '공개 가격' }] : []),
    ...(contract === null ? [] : [{ id: contract.id, label: `${contract.name} 계약 단가` }]),
  ]
  const scopeId = scopes.find((scope) => scope.id === scopeChoice)?.id ?? scopes[0]?.id ?? null

  useEffect(() => {
    if (scopeId === null) return
    let active = true
    void loadScope(api, scopeId).then(
      (value) => {
        if (active) setData(value)
      },
      (cause: unknown) => {
        if (active) setError({ scopeId, message: platformScreenError(cause).message })
      },
    )
    return () => {
      active = false
    }
  }, [api, scopeId, version])

  const current = data !== null && data.scopeId === scopeId ? data : null
  const currentError = error !== null && error.scopeId === scopeId ? error.message : null
  const reload = () => {
    setError(null)
    setVersion((value) => value + 1)
  }
  return (
    <PlatformPageGate
      title={TITLE}
      path="/settings/data"
      loaded={isLoaded}
      signedIn={isSignedIn}
      error={accountError ?? currentError}
      loading={me === null || (scopeId !== null && current === null)}
      onRetry={reload}
    >
      {scopeId === null || current === null ? (
        <div>
          <h1>{TITLE}</h1>
          <p>
            가격 관리는 가격 게시 역할 또는 현재 조직의 계약 관리 권한이 있는 사용자만 사용할 수
            있다.
          </p>
        </div>
      ) : (
        <CatalogManagement
          key={scopeId}
          scopes={scopes}
          scopeId={scopeId}
          onScopeChange={setScopeChoice}
          canPublish={scopeId === PUBLIC ? isPublisher : contract !== null}
          current={currentRelease(current)}
          releases={current.releases}
          changeSets={current.changeSets}
          sources={current.sources}
          benchmarks={current.benchmarks}
          onLoadSourceHealth={(sourceId) =>
            api.request<ModelSourceHealthDto>(
              `/api/catalog/sources/${encodeURIComponent(sourceId)}/health`,
            )
          }
          performance={{
            validate: ({ sourceId, runId, ...body }) =>
              api.request(
                `/api/catalog/model-performance/sources/${encodeURIComponent(sourceId)}/runs/${encodeURIComponent(runId)}/validate`,
                { method: 'POST', body },
              ),
            publish: async ({ sourceId, runId, ...body }) => {
              const result = await api.request<{ id: string; snapshotId: string }>(
                `/api/catalog/model-performance/sources/${encodeURIComponent(sourceId)}/runs/${encodeURIComponent(runId)}/publish`,
                { method: 'POST', body },
              )
              reload()
              return result
            },
            mapping: async ({ sourceId, ...body }) => {
              const result = await api.request(
                `/api/catalog/model-performance/sources/${encodeURIComponent(sourceId)}/mappings`,
                { method: 'POST', body },
              )
              reload()
              return result
            },
            withdraw: async ({ sourceId, publicationId, ...body }) => {
              const result = await api.request(
                `/api/catalog/model-performance/sources/${encodeURIComponent(sourceId)}/publications/${encodeURIComponent(publicationId)}/withdraw`,
                { method: 'POST', body },
              )
              reload()
              return result
            },
          }}
          evidenceHref={(id) => `/api/catalog/evidence/${encodeURIComponent(id)}/file`}
          changeSetHref={changeSetPath}
          onImport={async (input) => {
            // I3는 실행 요약만 반환하므로, 후보를 포함한 실행 상세(I4)를 다시 읽는다.
            const imported = await api.request<{ readonly runId: string }>(
              '/api/ingestion/imports',
              { method: 'POST', body: input },
            )
            return api.request<IngestionRunDetailDto>(
              `/api/ingestion/runs/${encodeURIComponent(imported.runId)}`,
            )
          }}
          onLoadRun={(runId) =>
            api.request<IngestionRunDetailDto>(`/api/ingestion/runs/${encodeURIComponent(runId)}`)
          }
          onStartRun={async (sourceId) => {
            // 수집 결과와 관계없이 출처의 마지막 실행 상태가 바뀌었을 수 있으므로 목록을 다시 읽는다.
            try {
              return await api.request<IngestionRunDto>('/api/ingestion/runs', {
                method: 'POST',
                body: { sourceId },
              })
            } finally {
              reload()
            }
          }}
          onResumeRun={async (runId) => {
            try {
              return await api.request<IngestionRunDto>(
                `/api/ingestion/runs/${encodeURIComponent(runId)}/resume`,
                { method: 'POST', body: {} },
              )
            } finally {
              reload()
            }
          }}
          onCreateChangeSet={async ({ candidateIds, note, changes }) => {
            const baseReleaseId = current.currentReleaseId ?? current.publicReleaseId
            if (baseReleaseId === null) return
            const created = await api.request<{ readonly id: string }>('/api/catalog/change-sets', {
              method: 'POST',
              body: {
                ...scopeBody(scopeId),
                baseReleaseId,
                ...(scopeId === PUBLIC ? {} : { contractPolicy: 'contract_then_public' }),
                ...(note === '' ? {} : { note }),
                changes:
                  changes ??
                  candidateIds.map((candidateId) => ({ kind: 'candidate', candidateId })),
              },
            })
            router.push(changeSetPath(created.id))
          }}
          onWithdraw={async ({ releaseId, replacementReleaseId, reason }) => {
            await api.request(`/api/catalog/releases/${encodeURIComponent(releaseId)}/withdraw`, {
              method: 'POST',
              body: { ...scopeBody(scopeId), replacementReleaseId, reason },
            })
            reload()
          }}
        />
      )}
      {scopeId === PUBLIC && (
        <p>
          <Link href="/settings/data/pipeline">공개 자료 파이프라인 상태·이용 조건·재시도</Link>
        </p>
      )}
      {scopeId === PUBLIC && current && organization && (
        <PublicEconomicPreparation
          key={`${me?.user?.id}:${organization.id}`}
          api={api}
          organizationId={organization.id}
          canPublish={me?.platformRoles.includes('price_publisher') ?? false}
        />
      )}
    </PlatformPageGate>
  )
}

/** 범위의 현재 버전이다. 계약 버전이 없는 조직은 공개 현재 버전을 기반으로 첫 계약을 만든다. */
function currentRelease(data: ScopeData): CatalogReleaseSummary | null {
  if (data.currentReleaseId === null) {
    if (data.scopeId === PUBLIC || data.publicReleaseId === null) return null
    return {
      releaseId: data.publicReleaseId,
      title: '계약 버전 없음, 공개 가격 적용',
      publishedAt: null,
    }
  }
  const releaseId = data.currentReleaseId
  const release = data.releases?.find((item) => item.releaseId === releaseId)
  return release ?? { releaseId, title: '조직 계약 버전', publishedAt: null }
}

function changeSetPath(changeSetId: string): string {
  return `/settings/data/change-sets/${encodeURIComponent(changeSetId)}`
}
