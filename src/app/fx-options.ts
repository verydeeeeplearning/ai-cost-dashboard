import type { FxRevisionDto, OrganizationFxDto } from '@/application/platform/dtos/exchange-rates'
import type { FxOptions } from '@/presentation/components/fx-selector'

interface OrganizationFxSource {
  /** 현재 선택한 조직 ID다. 선택한 조직이 없으면 null이다. */
  readonly currentId: () => string | null
  /** 조직 환율(L2)을 읽는다. */
  readonly read: (organizationId: string) => Promise<OrganizationFxDto>
}

/**
 * 문맥 막대의 환율 선택지를 읽는다(2C 6-5). 공개 ECB 개정(L1)에 현재 조직의 수동 기준과 기본 환율(L2)을 합친다. 조직
 * 환율 조회가 실패하면 공개 개정만 반환하고, 공개 환율 조회가 실패하면 선택지 조회 전체가 실패한다.
 */
export function fxOptionsLoader({
  publicList,
  organization,
}: {
  readonly publicList: () => Promise<readonly FxRevisionDto[]>
  readonly organization?: OrganizationFxSource
}): () => Promise<FxOptions> {
  return async () => {
    const organizationId = organization?.currentId() ?? null
    const [items, organizationFx] = await Promise.all([
      publicList(),
      organizationId === null || organization === undefined
        ? null
        : organization.read(organizationId).catch(() => null),
    ])
    if (organizationFx === null) return { items, organizationDefault: null }
    const merged = [...items, ...organizationFx.items].sort((left, right) =>
      right.asOf.localeCompare(left.asOf),
    )
    return { items: merged, organizationDefault: organizationFx.defaultRevision }
  }
}
