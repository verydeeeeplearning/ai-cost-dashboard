import type { CatalogModelDto } from '@/application/dtos/model-catalog'

/** 모델 목록의 정렬 기준이다. catalog는 모델 단가표 순서다. */
export type CatalogSort = 'catalog' | 'name' | 'input_price'

export const CATALOG_SORTS: readonly CatalogSort[] = Object.freeze([
  'catalog',
  'name',
  'input_price',
])

export function matchesModel(
  model: Pick<CatalogModelDto, 'id' | 'name' | 'company' | 'aliases' | 'externalIds'>,
  search: string,
): boolean {
  const text = search.trim().toLocaleLowerCase('ko-KR')
  if (text === '') return true
  return [
    model.id,
    model.name,
    model.company,
    ...model.aliases.map(({ name }) => name),
    ...(model.externalIds ?? []),
  ].some((value) => value.toLocaleLowerCase('ko-KR').includes(text))
}

function inputPrice(model: CatalogModelDto): number {
  return model.listPrice === undefined
    ? Number.POSITIVE_INFINITY
    : Number(model.listPrice.inputPerMillion.amount)
}

/**
 * 조회 결과 중 검색어에 맞는 모델을 고르고 정렬한다. 검색은 이름, 회사, 별칭의 부분 일치이며 대소문자를 구분하지 않는다.
 * 입력 단가 정렬은 대표 단가가 없는 모델을 마지막에 두고, 같은 값은 모델 단가표 순서를 유지한다.
 */
export function visibleModels(
  models: readonly CatalogModelDto[],
  search: string,
  sort: CatalogSort,
): readonly CatalogModelDto[] {
  const found = models.filter((model) => matchesModel(model, search))
  if (sort === 'name') return [...found].sort((a, b) => a.name.localeCompare(b.name, 'ko-KR'))
  if (sort === 'input_price') return [...found].sort((a, b) => inputPrice(a) - inputPrice(b))
  return found
}
