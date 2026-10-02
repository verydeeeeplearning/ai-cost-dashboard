import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { ModelCatalogRepository } from '@/application/ports/model-catalog-repository'
import type { ModelCatalog } from '@/application/reference-data/model-catalog'
import { DomainError } from '@/domain/errors/domain-error'
import { ModelNameIndex } from '@/domain/services/model-catalog'
import { Decimal } from '@/domain/value-objects/decimal'
import { catalogDocumentSchema, type CatalogDocument } from './catalog-schema'
import { z } from 'zod'

/** 발행 manifest에 고정한 대응의 표시 자료다. 모델 이름 연결이나 계산 가격에는 사용하지 않는다. */
export function withFrozenModelAliases(catalog: ModelCatalog, raw: unknown): ModelCatalog {
  if (raw === undefined) return catalog
  const parsed = z
    .array(
      z.strictObject({
        modelId: z.string().min(1).max(64),
        providerModelId: z.string().min(1).max(200),
      }),
    )
    .safeParse(raw)
  const modelIds = new Set(catalog.models.map((model) => model.id))
  if (!parsed.success || parsed.data.some((alias) => !modelIds.has(alias.modelId)))
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '고정 대응의 모델 ID나 외부 ID가 잘못되었다.',
    )
  return deepFreeze({ ...catalog, modelAliases: parsed.data })
}

/** 릴리스 ID별 모델 목록 JSON을 읽는 함수다. 화면이 목록을 열 때만 JSON을 불러오도록 함수로 받는다. */
export type CatalogLoaders = Readonly<Record<string, () => Promise<unknown>>>

/**
 * 저장소에 포함한 모델 목록 JSON을 제공한다. 처음 읽을 때 구조와 이름 연결 규칙을 검사하고, 위반하면
 * REFERENCE_DATA_INVALID 오류로 거부한다. 검사한 결과는 릴리스별로 한 번만 만든다. 반면 파일을 불러오지 못한
 * 요청(REFERENCE_DATA_UNAVAILABLE)은 네트워크 오류일 수 있으므로 결과를 보관하지 않고, 다음 요청에서 다시 불러온다.
 */
export class JsonModelCatalogRepository implements ModelCatalogRepository {
  private readonly catalogs = new Map<string, Promise<ModelCatalog>>()

  constructor(private readonly loaders: CatalogLoaders) {}

  getCatalog(releaseId: string): Promise<ModelCatalog> {
    const cached = this.catalogs.get(releaseId)
    if (cached !== undefined) {
      return cached
    }
    const load = Object.hasOwn(this.loaders, releaseId) ? this.loaders[releaseId] : undefined
    if (load === undefined) {
      return Promise.reject(
        new ApplicationError('RELEASE_NOT_FOUND', `모델 목록이 없는 릴리스다: ${releaseId}`),
      )
    }
    const reading = readCatalog(releaseId, load)
    this.catalogs.set(releaseId, reading)
    reading.catch((error: unknown) => {
      if (error instanceof ApplicationError && error.code === 'REFERENCE_DATA_UNAVAILABLE') {
        this.catalogs.delete(releaseId)
      }
    })
    return reading
  }
}

async function readCatalog(releaseId: string, load: () => Promise<unknown>): Promise<ModelCatalog> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      `모델 목록 파일을 불러오지 못했다: ${releaseId}`,
    )
  }
  const parsed = catalogDocumentSchema.safeParse(content)
  if (!parsed.success) {
    throw invalidCatalog(
      '모델 목록 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const document = parsed.data
  if (document.releaseId !== releaseId) {
    throw invalidCatalog(`모델 목록의 릴리스 ID가 다르다: ${document.releaseId}`)
  }
  try {
    const index = ModelNameIndex.of(document.models, document.aliases)
    if (document.schemaVersion !== 1) {
      for (const record of document.priceRecords) {
        if (
          record.recordPurpose === 'calculation' &&
          index.resolve(record.modelName) !== record.modelId
        )
          throw invalidCatalog('계산 가격의 모델 ID와 원문 모델 이름이 다르다.')
      }
    }
  } catch (error) {
    if (error instanceof DomainError) {
      throw invalidCatalog(error.message)
    }
    throw error
  }
  return deepFreeze(toModelCatalog(document))
}

function invalidCatalog(
  message: string,
  issues: ConstructorParameters<typeof ApplicationError>[2] = [],
): ApplicationError {
  return new ApplicationError('REFERENCE_DATA_INVALID', message, issues)
}

function toModelCatalog(document: CatalogDocument): ModelCatalog {
  return {
    ...(document.schemaVersion === 1 ? {} : { schemaVersion: document.schemaVersion }),
    releaseId: document.releaseId,
    sourceNote: document.sourceNote,
    models: document.models,
    aliases: document.aliases,
    priceRecords: document.priceRecords.map((record) => ({
      ...record,
      inputPerMillion: Decimal.parse(record.inputPerMillion),
      outputPerMillion: Decimal.parse(record.outputPerMillion),
    })),
    profiles: document.profiles,
    metrics: document.metrics,
    nameNotes: document.nameNotes,
  }
}
