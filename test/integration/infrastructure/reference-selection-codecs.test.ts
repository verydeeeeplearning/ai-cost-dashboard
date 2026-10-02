import { describe, expect, it } from 'vitest'
import type { ReferenceSelectionInput, ScenarioInput } from '@/application/dtos/scenario-input'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  normalizeRevisionInput,
  normalizeScenarioBase,
} from '@/application/scenario/normalize-scenario-input'
import { referenceSelectionIssues } from '@/application/scenario/reference-selection-issues'
import {
  scenarioInputSchema,
  SUPPORTED_SCENARIO_VERSIONS,
} from '@/infrastructure/persistence/scenario-schema'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { syntheticScenario } from '../../support/application'
import { captureError } from '../../support/capture-error'
import { hardwareOptionInput, hardwareScenario } from '../../support/hardware-options'

const P1 = 'pub-20260930-p1'
const C1 = 'pub-20260930-c1'

const references = (overrides: Partial<ReferenceSelectionInput> = {}): ReferenceSelectionInput => ({
  publicReleaseId: P1,
  contractReleaseId: null,
  contractPolicy: 'public_only',
  valuationDate: '2026-09-30',
  exchangeRateRevisionId: null,
  throughputSelections: [],
  ...overrides,
})
/** 형식 5 시나리오다. 참조 선택의 실제 계산 스냅숏 ID(releaseId)는 공개 전용이면 공개 버전이다. */
const format5 = (
  selection: Partial<ReferenceSelectionInput> = {},
  overrides: Partial<ScenarioInput> = {},
): ScenarioInput => {
  const chosen = references(selection)
  return syntheticScenario({
    schemaVersion: 5,
    releaseId: chosen.contractReleaseId ?? chosen.publicReleaseId,
    references: chosen,
    ...overrides,
  })
}
const parse = (value: unknown) => scenarioInputSchema.parse(value)
const codes = (input: ScenarioInput) =>
  referenceSelectionIssues(input).map((issue) => `${issue.path}:${issue.code}`)
const codec = new UrlShareStateCodec()

describe('형식 5의 참조 선택과 구형 입력의 호환', () => {
  it('지원 버전은 1~6이고, 알 수 없는 버전은 명시 오류다', () => {
    // Act
    const unknown = scenarioInputSchema.safeParse({ ...syntheticScenario(), schemaVersion: 7 })

    // Assert
    expect(SUPPORTED_SCENARIO_VERSIONS).toEqual([1, 2, 3, 4, 5, 6])
    expect(unknown.success).toBe(false)
  })

  it('형식 1·2는 형식 3으로, 하드웨어 대안이 없는 형식 4는 형식 3으로 읽고, 참조 선택을 추가하지 않는다', () => {
    // Arrange
    const { workloadSetId: _set, ...legacy } = syntheticScenario()
    void _set
    const v1 = {
      ...legacy,
      schemaVersion: 1,
      workloads: legacy.workloads.map((workload) => ({
        ...workload,
        participationRates: workload.participationRates ?? { Y1: '0.5' },
      })),
    }

    // Act
    const read = [parse(v1), parse({ ...syntheticScenario(), schemaVersion: 4 })]

    // Assert
    expect(read.map((input) => input.schemaVersion)).toEqual([3, 3])
    expect(read.every((input) => input.references === undefined)).toBe(true)
  })

  it('형식 5는 참조 선택과 하드웨어 대안의 스냅숏 ID·내용 해시·곡선 ID·가격 출처를 잃지 않는다', () => {
    // Arrange
    const option = hardwareOptionInput()
    const input = format5({}, { hardwareOptions: [option] })

    // Act
    const read = parse(JSON.parse(JSON.stringify(input)))

    // Assert
    expect(read.schemaVersion).toBe(5)
    expect(read.references).toEqual(references())
    expect(read.hardwareOptions?.[0]).toMatchObject({
      snapshotId: option.snapshotId,
      snapshotHash: option.snapshotHash,
      workloads: option.workloads,
      price: { source: option.price.source, entryId: option.price.entryId },
    })
  })

  it('하드웨어 대안이 없는 형식 5도 형식 5로 남고, 빈 대안 목록은 제거한다', () => {
    // Act
    const read = parse({ ...format5(), hardwareOptions: [] })

    // Assert
    expect(read.schemaVersion).toBe(5)
    expect(read).not.toHaveProperty('hardwareOptions')
  })

  it('형식 3·4의 계산 키 정규 형태는 바뀌지 않는다', () => {
    // Arrange
    const v3 = syntheticScenario()
    const v4 = hardwareScenario()

    // Act and Assert
    expect(normalizeScenarioBase(v3)).not.toHaveProperty('references')
    expect(normalizeScenarioBase(v3).schemaVersion).toBe(3)
    expect(normalizeScenarioBase(v4).schemaVersion).toBe(4)
    expect(normalizeScenarioBase(v4)).not.toHaveProperty('references')
  })

  it('성능 선택은 대안·업무 순서로 정렬하고 가동률을 정규화하므로, 순서만 다른 같은 입력은 같은 해시다', () => {
    // Arrange
    const a = { optionId: 'gpu-a', workloadId: 'chat', revisionId: 'tp-1', utilization: '0.80' }
    const b = { optionId: 'gpu-a', workloadId: 'analysis', revisionId: 'tp-2', utilization: '0.7' }

    // Act
    const first = normalizeRevisionInput(format5({ throughputSelections: [a, b] }))
    const second = normalizeRevisionInput(format5({ throughputSelections: [b, a] }))

    // Assert
    expect(canonicalJson(first)).toBe(canonicalJson(second))
    expect(first.references?.throughputSelections).toEqual([
      { ...b, utilization: '0.7' },
      { ...a, utilization: '0.8' },
    ])
  })

  it('형식 5의 환율 선택(개정 ID, 값, 기준일, 제공자)을 저장 형식으로 읽고, 정의하지 않은 속성과 제공자는 거부한다(2C 6-2)', () => {
    // Arrange
    const exchangeRate = { rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' as const }
    const selected = format5(
      { exchangeRateRevisionId: '00000000-0000-4000-8000-00000000f001', exchangeRate },
      { displayCurrency: 'KRW' },
    )

    // Act
    const parsed = parse(selected)
    const extra = scenarioInputSchema.safeParse({
      ...selected,
      references: { ...selected.references, exchangeRate: { ...exchangeRate, source: 'x' } },
    })
    const provider = scenarioInputSchema.safeParse({
      ...selected,
      references: { ...selected.references, exchangeRate: { ...exchangeRate, provider: 'BOK' } },
    })

    // Assert
    expect(parsed.references?.exchangeRate).toEqual(exchangeRate)
    expect(extra.success).toBe(false)
    expect(provider.success).toBe(false)
  })

  it('공개 버전, 계약 버전, 정책, 평가일, 환율, 성능 선택 중 하나라도 다르면 계산 키 정규 형태가 다르다', () => {
    // Arrange
    const base = canonicalJson(normalizeScenarioBase(format5()))
    const variants = [
      format5({ publicReleaseId: 'pub-20260930-p2' }),
      format5({ contractReleaseId: C1, contractPolicy: 'contract_then_public' }),
      format5({ valuationDate: '2026-10-01' }),
      format5({ exchangeRateRevisionId: 'fx-1' }),
      format5({
        throughputSelections: [
          { optionId: 'gpu-a', workloadId: 'chat', revisionId: 'tp-1', utilization: '0.8' },
        ],
      }),
    ]

    // Act
    const keys = variants.map((input) => canonicalJson(normalizeScenarioBase(input)))

    // Assert
    expect(new Set([base, ...keys]).size).toBe(variants.length + 1)
  })

  it('참조 선택의 실제 계산 스냅숏 ID, 정책과 계약의 관계, 평가일, 성능 선택을 검사한다', () => {
    // Act and Assert
    expect(codes(format5())).toEqual([])
    expect(codes(format5({ contractReleaseId: C1, contractPolicy: 'contract_required' }))).toEqual(
      [],
    )
    expect(codes(format5({}, { releaseId: 'other' }))).toEqual([
      'releaseId:REFERENCE_RELEASE_MISMATCH',
    ])
    expect(codes({ ...format5(), references: references({ contractReleaseId: C1 }) })).toEqual([
      'references.contractReleaseId:CONTRACT_NOT_ALLOWED',
    ])
    expect(
      codes({ ...format5(), references: references({ contractPolicy: 'contract_required' }) }),
    ).toEqual(['references.contractReleaseId:CONTRACT_REQUIRED'])
    expect(codes(format5({ valuationDate: '2026-02-30' }))).toEqual([
      'references.valuationDate:INVALID_DATE',
    ])
    const selection = { optionId: 'gpu-a', workloadId: 'chat', revisionId: 'tp-1' }
    expect(
      codes(
        format5({
          throughputSelections: [
            { ...selection, utilization: '0.5' },
            { ...selection, revisionId: 'tp-2', utilization: '0' },
          ],
        }),
      ),
    ).toEqual([
      // 시나리오에 하드웨어 대안 gpu-a가 없으므로, 두 선택 모두 UNKNOWN_OPTION이다(2C 5-4).
      'references.throughputSelections.gpu-a.chat:UNKNOWN_OPTION',
      'references.throughputSelections.gpu-a.chat:DUPLICATE_SELECTION',
      'references.throughputSelections.gpu-a.chat.utilization:OUT_OF_RANGE',
      'references.throughputSelections.gpu-a.chat:UNKNOWN_OPTION',
    ])
    expect(codes({ ...syntheticScenario(), references: references() })).toEqual([
      'references:UNSUPPORTED_VERSION',
    ])
    expect(codes({ ...syntheticScenario(), schemaVersion: 5 })).toEqual(['references:REQUIRED'])
  })

  it('공개 전용 형식 5는 공유 문자열로 왕복하고, 계약이 포함된 입력은 공유 문자열을 만들거나 읽지 않는다(D9)', () => {
    // Arrange
    const contract = format5({ contractReleaseId: C1, contractPolicy: 'contract_then_public' })
    const smuggled = Buffer.from(JSON.stringify({ version: 1, scenario: contract })).toString(
      'base64url',
    )

    // Act
    const publicOnly = codec.decode(codec.encode({ version: 1, scenario: format5() }))
    const encodeError = captureError(() => codec.encode({ version: 1, scenario: contract }))
    const decodeError = captureError(() => codec.decode(smuggled))

    // Assert
    expect(publicOnly.scenario.references).toEqual(references())
    expect(encodeError).toBeInstanceOf(ApplicationError)
    expect((encodeError as ApplicationError).code).toBe('SHARE_STATE_CONTRACT_BLOCKED')
    expect((decodeError as ApplicationError).code).toBe('SHARE_STATE_CONTRACT_BLOCKED')
  })
})
