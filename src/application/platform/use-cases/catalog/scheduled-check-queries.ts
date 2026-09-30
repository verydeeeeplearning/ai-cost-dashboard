import { PlatformError } from '@/application/platform/platform-errors'
import type {
  ScheduledCheckStore,
  ScheduledCheckType,
} from '@/application/platform/ports/scheduled-checks'
import type { RequestContext } from '@/application/platform/request-context'
import { requireCatalogManager } from '../publication/catalog-queries'

const CHECK_TYPES: readonly ScheduledCheckType[] = [
  'aggregator_cross_check',
  'model_performance_source',
]

export interface ScheduledCheckListDto {
  readonly items: readonly {
    readonly checkType: ScheduledCheckType
    readonly latest: {
      readonly checkedOn: string
      readonly createdAt: string
      readonly payload: unknown
    } | null
  }[]
}

/**
 * 예약 확인 결과의 조회다(I7, 2D 7-4). 공개 가격 관리 권한(catalog.edit)이 있어야 하며, 확인 종류마다 가장 최근
 * 날짜의 결과를 반환한다. 저장소가 없는 배포(DB 미설정)는 PLATFORM_NOT_CONFIGURED다.
 */
export class ScheduledCheckQueries {
  constructor(private readonly checks: ScheduledCheckStore | undefined) {}

  async latest(context: RequestContext): Promise<ScheduledCheckListDto> {
    requireCatalogManager(context, { kind: 'public' })
    const checks = this.checks
    if (checks === undefined) throw new PlatformError('PLATFORM_NOT_CONFIGURED')
    return {
      items: await Promise.all(
        CHECK_TYPES.map(async (checkType) => {
          const record = await checks.latest(checkType)
          return {
            checkType,
            latest:
              record === null
                ? null
                : {
                    checkedOn: record.checkedOn,
                    createdAt: record.createdAt,
                    payload: record.payload,
                  },
          }
        }),
      ),
    }
  }
}
