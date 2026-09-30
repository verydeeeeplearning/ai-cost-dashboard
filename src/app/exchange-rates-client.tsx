'use client'

import { useCallback, useEffect, useState } from 'react'
import type {
  FxRevisionDto,
  OrganizationFxDto,
  PublicFxRevisionsDto,
} from '@/application/platform/dtos/exchange-rates'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { OrganizationExchangeRates } from '@/presentation/components/platform/organization-exchange-rates'
import { platformScreenError } from '@/presentation/platform/platform-error'

const PUBLIC_RATES = '/api/exchange-rates?from=USD&to=KRW&limit=10'

interface Loaded {
  readonly organization: OrganizationFxDto
  readonly publicItems: readonly FxRevisionDto[] | null
}

/**
 * 조직 설정의 환율 탭을 API에 연결한다(2C 6-4). 공개 ECB 개정(L1)과 조직 환율(L2)을 읽고, 수동 기준 추가(L3)와 기본
 * 환율 변경(L4) 뒤 다시 읽는다. 공개 환율 조회가 실패해도 조직 자료는 표시한다.
 */
export function OrganizationExchangeRatesClient({
  api,
  organizationId,
}: {
  readonly api: Pick<PlatformApiClient, 'request'>
  readonly organizationId: string
}) {
  const path = `/api/organizations/${organizationId}/exchange-rates`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [organization, publicItems] = await Promise.all([
      api.request<OrganizationFxDto>(path),
      api.request<PublicFxRevisionsDto>(PUBLIC_RATES).then(
        (result) => result.items,
        () => null,
      ),
    ])
    setLoaded({ organization, publicItems })
    setError(null)
  }, [api, path])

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

  if (error !== null) return <p role="alert">{error}</p>
  if (loaded === null) return <p role="status">조직 환율을 불러오는 중이다.</p>
  return (
    <OrganizationExchangeRates
      data={loaded.organization}
      publicItems={loaded.publicItems}
      today={new Date().toISOString().slice(0, 10)}
      onCreate={async (input) => {
        await api.request(path, { method: 'POST', body: { from: 'USD', to: 'KRW', ...input } })
        await load()
      }}
      onSetDefault={async (expectedRevisionId, revisionId) => {
        await api.request(`/api/organizations/${organizationId}/exchange-rate-policy`, {
          method: 'PATCH',
          body: { expectedRevisionId, revisionId },
        })
        await load()
      }}
    />
  )
}
