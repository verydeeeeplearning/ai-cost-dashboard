import { CreateDefaultScenario } from '@/application/use-cases/create-default-scenario'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type { PublishedDataManifest } from '@/domain/reference-data/published-data-manifest'
import { REFERENCE_SCENARIO_SCHEMA_VERSION } from '@/application/dtos/scenario-input'
import { runUseCase } from '@/application/scenario/prepare-scenario'
import { ApplicationError, valueOrThrow } from '@/application/errors'
import { Decimal } from '@/domain/value-objects/decimal'
import type { Result } from '@/application/errors'
import type { ScenarioInput } from '@/application/dtos/scenario-input'

export class CreateManifestScenario extends CreateDefaultScenario {
  constructor(
    referenceData: ReferenceDataRepository,
    private readonly manifest: () => Promise<PublishedDataManifest | null>,
  ) {
    super({ referenceData })
  }
  override execute(releaseId?: string, workloadSetId?: string): Promise<Result<ScenarioInput>> {
    return runUseCase<ScenarioInput>(async () => {
      if (releaseId !== undefined)
        return valueOrThrow(await super.execute(releaseId, workloadSetId))
      const manifest = await this.manifest()
      const catalog = manifest?.assets.find((asset) => asset.key === 'catalog')
      if (manifest && !catalog)
        throw new ApplicationError(
          'REFERENCE_DATA_UNAVAILABLE',
          '현재 묶음에 사용할 수 있는 가격 자료가 없습니다.',
        )
      const input = valueOrThrow(await super.execute(catalog?.revisionId, workloadSetId))
      const fx = manifest?.assets.find((asset) => asset.key === 'fx:USD:KRW')
      if (!catalog || !fx) return input
      const rate = fx.content as Record<string, unknown>
      if (
        rate === null ||
        typeof rate !== 'object' ||
        rate.from !== 'USD' ||
        rate.to !== 'KRW' ||
        rate.provider !== 'ECB' ||
        typeof rate.rate !== 'string' ||
        typeof rate.asOf !== 'string' ||
        !Decimal.parse(rate.rate).isPositive()
      )
        throw new ApplicationError(
          'REFERENCE_DATA_INVALID',
          '고정 환율의 통화·제공자·값을 확인해야 합니다.',
        )
      const useFx = input.displayCurrency === 'KRW'
      return {
        ...input,
        schemaVersion: REFERENCE_SCENARIO_SCHEMA_VERSION,
        references: {
          publicReleaseId: catalog.revisionId,
          contractReleaseId: null,
          contractPolicy: 'public_only' as const,
          valuationDate: new Date().toISOString().slice(0, 10),
          exchangeRateRevisionId: useFx ? fx.revisionId : null,
          ...(useFx
            ? { exchangeRate: { rate: rate.rate, asOf: rate.asOf, provider: 'ECB' as const } }
            : {}),
          throughputSelections: [],
        },
      }
    })
  }
}
