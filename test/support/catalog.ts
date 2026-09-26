import { ApplicationError } from '@/application/errors'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type {
  CatalogPriceRecord,
  ModelCatalog,
  PriceRecordSource,
} from '@/application/reference-data/model-catalog'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { releaseWithPurchaseOption, releaseWithSeatOption } from './application'
import { d } from './values'

function price(
  modelName: string,
  source: PriceRecordSource,
  input: string,
  output: string,
  sourceRef: string,
  note?: string,
): CatalogPriceRecord {
  return {
    modelName,
    source,
    inputPerMillion: d(input),
    outputPerMillion: d(output),
    sourceRef,
    ...(note === undefined ? {} : { note }),
  }
}

/**
 * 합성 모델 목록이다. 모델 4개의 기록은 다음과 같다.
 * - Alpha(공개, balanced): 모델 단가표와 비용 분석표의 단가가 같다.
 * - Beta(비공개, flagship): 모델 단가표, 비용 분석표, 모델 조사표의 단가가 서로 다르다. 모델 조사표는 별칭 'Vendor Beta'로 기록했다.
 * - Gamma(공개, basic): 모델 단가표의 단가만 있다.
 * - Delta(비공개, balanced): 단가 기록이 없다.
 * 'Omega 7B'와 'Alpha and Beta'는 모델에 연결하지 않는 이름이다.
 */
export function syntheticCatalog(overrides: Partial<ModelCatalog> = {}): ModelCatalog {
  return {
    releaseId: 'synthetic-release',
    sourceNote: '테스트용 합성 모델 목록이다.',
    models: [
      {
        id: 'alpha',
        name: 'Alpha',
        company: 'Open Lab',
        weights: 'open',
        qualityTier: 'balanced',
        useCase: 'Chat',
        capabilities: 'Fast',
        sourceRef: 'Models!B1',
      },
      {
        id: 'beta',
        name: 'Beta',
        company: 'Closed Co',
        weights: 'closed',
        qualityTier: 'flagship',
        sourceRef: 'Models!B2',
      },
      {
        id: 'gamma',
        name: 'Gamma',
        company: 'Open Lab',
        weights: 'open',
        qualityTier: 'basic',
        sourceRef: 'Models!B3',
      },
      {
        id: 'delta',
        name: 'Delta',
        company: 'Closed Co',
        weights: 'closed',
        qualityTier: 'balanced',
        sourceRef: 'Models!B4',
      },
    ],
    aliases: [
      {
        name: 'Vendor Beta',
        modelId: 'beta',
        sourceRef: 'Research!C2',
        note: '조사표는 공급사 이름을 붙였다.',
      },
    ],
    priceRecords: [
      price('Alpha', 'model_price_sheet', '0.1', '0.3', 'Models!H1:I1'),
      price('Beta', 'model_price_sheet', '5', '2.5', 'Models!H2:I2'),
      price('Gamma', 'model_price_sheet', '0.05', '0.1', 'Models!H3:I3'),
      price(
        'Alpha',
        'cost_analysis',
        '0.10',
        '0.30',
        'Cost!G1:H1',
        '업무 블록 2개에 기록되어 있다.',
      ),
      price('Beta', 'cost_analysis', '0.6', '3.6', 'Cost!G2:H2'),
      price('Omega 7B', 'cost_analysis', '0.02', '0.04', 'Cost!G3:H3'),
      price('Vendor Beta', 'research', '0.5', '2.5', 'Research!L2:M2'),
    ],
    profiles: [
      {
        modelName: 'Vendor Beta',
        sourceRef: 'Research!C2:O2',
        description: 'Beta 설명',
        strengths: '추론',
      },
      { modelName: 'Alpha and Beta', sourceRef: 'Research!C3:O3', description: '두 모델 설명' },
    ],
    metrics: [
      { modelName: 'Alpha', kind: 'context_window', value: '128K tokens', sourceRef: 'Models!K1' },
      { modelName: 'Alpha', kind: 'max_output', value: '8K tokens', sourceRef: 'Models!K1' },
      {
        modelName: 'Vendor Beta',
        kind: 'benchmark',
        label: 'SWE-Bench Verified',
        value: '80%',
        sourceRef: 'Research!P2',
        measuredAt: '2026-05-01',
      },
      { modelName: 'Beta', kind: 'speed', value: '50 tokens/s', sourceRef: 'Models!K2' },
    ],
    nameNotes: [{ name: 'Omega 7B', note: '모델 단가표에 없다.' }],
    ...overrides,
  }
}

/**
 * 합성 모델 목록의 모델을 사용하는 합성 기준정보다. 대안의 모델 표기만 바꾸며, API 대안 3개, GPU 대안 3개(임대 2개,
 * 구매 1개), 좌석형 대안 1개가 있다. 'api-balanced'와 'gpu-rental'은 연결하지 않는 이름 'Omega 7B'를 함께 표기한다.
 */
export function catalogRelease(): ScopedRelease {
  const base = releaseWithSeatOption(releaseWithPurchaseOption())
  const models: Readonly<Record<string, string>> = {
    'api-basic': 'Gamma',
    'api-balanced': 'Alpha, Omega 7B',
    'api-flagship': 'Beta',
    'gpu-rental': 'Alpha, Omega 7B',
    'gpu-instance': 'Alpha',
    'gpu-owned': 'Alpha',
    'seat-team': 'Beta',
  }
  return {
    ...base,
    options: base.options.map((option) => ({
      ...option,
      model: models[option.id] ?? option.model,
    })),
  }
}

/** 릴리스 ID별 모델 목록을 제공하는 모의 저장소다. 조회한 릴리스 ID를 기록한다. */
export class FakeModelCatalogRepository implements ModelCatalogRepository {
  readonly requestedReleaseIds: string[] = []

  constructor(private readonly catalogs: readonly ModelCatalog[] = [syntheticCatalog()]) {}

  async getCatalog(releaseId: string): Promise<ModelCatalog> {
    this.requestedReleaseIds.push(releaseId)
    const catalog = this.catalogs.find((item) => item.releaseId === releaseId)
    if (catalog === undefined) {
      throw new ApplicationError('RELEASE_NOT_FOUND', `모델 목록이 없는 릴리스: ${releaseId}`)
    }
    return catalog
  }
}
