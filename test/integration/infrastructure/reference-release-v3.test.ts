import { describe, expect, it } from 'vitest'
import { parseReferenceRelease } from '@/infrastructure/reference-data/json-reference-data-repository'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { priceRevisionInput } from '../../support/price-revision'

const input = '00000000-0000-4000-8000-000000000901'
const output = '00000000-0000-4000-8000-000000000902'
const legacy = '00000000-0000-4000-8000-000000000903'
const id = release.deploymentOptions.find((option) => option.kind === 'api')!.id
function modern() {
  return {
    ...release,
    schemaVersion: 3,
    publication: {
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      referenceRevisionIds: [legacy, input, output],
    },
    deploymentOptions: release.deploymentOptions.map((option) =>
      option.id !== id
        ? option
        : {
            ...option,
            priceSelection: {
              query: {
                scope: { kind: 'public' },
                modelId: 'model-test',
                optionId: id,
                provider: 'provider-test',
                channel: 'native_api',
                region: null,
                valuationDate: '2026-09-28',
              },
              revisions: [
                priceRevisionInput({
                  id: input,
                  optionId: id,
                  modelId: 'model-test',
                  provider: 'provider-test',
                  unitQuantity: '1000000',
                  rate: '2',
                }),
                priceRevisionInput({
                  id: output,
                  optionId: id,
                  modelId: 'model-test',
                  provider: 'provider-test',
                  dimension: 'output_token',
                  unitQuantity: '1000000',
                  rate: '8',
                }),
              ],
            },
          },
    ),
  }
}
function organizationDocument(policy: 'contract_required' | 'contract_then_public') {
  const document = modern()
  const organizationId = '00000000-0000-4000-8000-000000000201'
  return {
    ...document,
    publication: {
      ...document.publication,
      scope: { kind: 'organization', organizationId },
      basePublicReleaseId: release.releaseId,
      contractPolicy: policy,
    },
    deploymentOptions: document.deploymentOptions.map((option) => ({
      ...option,
      priceSelection: {
        query: {
          scope: { kind: 'organization', organizationId },
          contractPolicy: policy,
          modelId: 'model-test',
          optionId: option.id,
          provider: 'provider-test',
          channel: 'native_api',
          region: null,
          valuationDate: '2026-09-28',
        },
        revisions: 'priceSelection' in option ? option.priceSelection.revisions : [],
      },
    })),
  }
}
describe('형식 3 발행 릴리스의 참조와 범위', () => {
  it.each(['contract_required', 'contract_then_public'] as const)(
    '조직의 명시적인 %s 정책을 모든 배포 방식에 고정한다',
    (policy) => {
      const parsed = parseReferenceRelease(organizationDocument(policy))
      expect(parsed.publication?.contractPolicy).toBe(policy)
      expect(
        parsed.options.every((option) => option.priceSelection?.query.contractPolicy === policy),
      ).toBe(true)
    },
  )
  it('조직 발행의 좌석 대안도 정책을 검사하며 구형 정적 단가로 대체하지 않는다', () => {
    const document = organizationDocument('contract_required')
    const seat = document.deploymentOptions.find((option) => option.kind === 'seat')!
    const legacySeat = { ...seat, priceSelection: undefined }
    expect(() =>
      parseReferenceRelease({
        ...document,
        deploymentOptions: document.deploymentOptions.map((option) =>
          option.id === seat.id ? legacySeat : option,
        ),
      }),
    ).toThrowError(expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }))
  })
  it('조회에 고정한 환율도 발행 항목에 있어야 한다', () => {
    const document = modern()
    const first = document.deploymentOptions.find((option) => 'priceSelection' in option)!
    if (!('priceSelection' in first)) throw new Error('가격 선택이 필요하다.')
    expect(() =>
      parseReferenceRelease({
        ...document,
        deploymentOptions: document.deploymentOptions.map((option) =>
          option.id === first.id
            ? {
                ...option,
                priceSelection: {
                  ...first.priceSelection,
                  query: {
                    ...first.priceSelection.query,
                    conversionRates: [
                      {
                        revisionId: '00000000-0000-4000-8000-000000000904',
                        currency: 'KRW',
                        perUsd: '1500',
                      },
                    ],
                  },
                },
              }
            : option,
        ),
      }),
    ).toThrowError(expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }))
  })
  it('구형 형식 2의 읽기 결과를 유지하고 신규 범위·항목 참조를 불변 복사한다', () => {
    expect(parseReferenceRelease(release)).not.toHaveProperty('publication')
    const parsed = parseReferenceRelease(modern())
    expect(parsed.publication).toEqual({
      scope: { kind: 'public' },
      basePublicReleaseId: null,
      contractPolicy: null,
      referenceRevisionIds: [legacy, input, output],
    })
    expect(Object.isFrozen(parsed.publication?.scope)).toBe(true)
    expect(Object.isFrozen(parsed.publication?.referenceRevisionIds)).toBe(true)
  })
  it('계산의 가격 개정이 발행 항목 목록에 없으면 읽기를 거부한다', () => {
    const value = modern()
    value.publication.referenceRevisionIds = [legacy, input]
    expect(() => parseReferenceRelease(value)).toThrowError(
      expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }),
    )
  })
  it('공개 발행에 조직 조회나 조직 가격 후보가 포함되면 읽기를 거부한다', () => {
    const value = modern()
    const option = value.deploymentOptions.find((item) => item.id === id)!
    if (!('priceSelection' in option)) throw new Error('가격 선택이 필요하다.')
    const selection = option.priceSelection
    selection.revisions[0] = {
      ...selection.revisions[0]!,
      scope: { kind: 'organization', organizationId: '00000000-0000-4000-8000-000000000201' },
    }
    expect(() => parseReferenceRelease(value)).toThrowError(
      expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }),
    )
  })
  it.each([
    { referenceRevisionIds: [legacy, legacy] },
    { contractPolicy: 'contract_required' },
    { guessedDefault: true },
    { scope: { kind: 'organization', organizationId: 'org-a' }, basePublicReleaseId: null },
  ])('검증하지 못한 발행 메타데이터 %j를 거부한다', (override) => {
    const value = modern()
    expect(() =>
      parseReferenceRelease({ ...value, publication: { ...value.publication, ...override } }),
    ).toThrowError(expect.objectContaining({ code: 'REFERENCE_DATA_INVALID' }))
  })
})
