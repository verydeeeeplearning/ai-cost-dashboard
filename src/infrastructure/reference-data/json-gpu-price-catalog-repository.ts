import { ApplicationError } from '@/application/errors'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { GpuPriceCatalogRepository } from '@/application/ports/gpu-price-catalog-repository'
import type { GpuPriceCatalog } from '@/application/reference-data/gpu-price-catalog'
import { Decimal } from '@/domain/value-objects/decimal'
import { gpuPriceCatalogSchema } from './gpu-price-catalog-schema'

/**
 * 저장소에 포함한 GPU 가격 목록 JSON을 제공한다. 처음 읽을 때 구조와 항목 ID 중복을 검사하고, 위반하면,
 * REFERENCE_DATA_INVALID 오류로 거부한다. 파일을 불러오지 못한 요청은 결과를 보관하지 않는다.
 */
export class JsonGpuPriceCatalogRepository implements GpuPriceCatalogRepository {
  private reading: Promise<GpuPriceCatalog> | undefined

  constructor(private readonly load: () => Promise<unknown>) {}

  getCatalog(): Promise<GpuPriceCatalog> {
    if (this.reading === undefined) {
      const reading = readCatalog(this.load)
      this.reading = reading
      reading.catch((error: unknown) => {
        if (error instanceof ApplicationError && error.code === 'REFERENCE_DATA_UNAVAILABLE') {
          this.reading = undefined
        }
      })
    }
    return this.reading
  }
}

async function readCatalog(load: () => Promise<unknown>): Promise<GpuPriceCatalog> {
  let content: unknown
  try {
    content = await load()
  } catch {
    throw new ApplicationError(
      'REFERENCE_DATA_UNAVAILABLE',
      'GPU 가격 목록 파일을 불러오지 못했다.',
    )
  }
  const parsed = gpuPriceCatalogSchema.safeParse(content)
  if (!parsed.success) {
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      'GPU 가격 목록 형식이 잘못되었다.',
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        code: issue.code,
        message: issue.message,
      })),
    )
  }
  const ids = new Set<string>()
  for (const { id } of parsed.data.entries) {
    if (ids.has(id)) {
      throw new ApplicationError('REFERENCE_DATA_INVALID', `같은 가격 항목 ID가 두 번 있다: ${id}`)
    }
    ids.add(id)
  }
  return deepFreeze({
    catalogId: parsed.data.catalogId,
    sourceNote: parsed.data.sourceNote,
    entries: parsed.data.entries.map(({ hourlyPerGpu, gpusPerUnit, ...entry }) => ({
      ...entry,
      hourlyPerGpu: Decimal.parse(hourlyPerGpu),
      gpusPerUnit: Decimal.parse(gpusPerUnit),
    })),
  })
}
