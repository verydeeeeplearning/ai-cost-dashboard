import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { revisionInputHash } from '@/application/platform/revision-input-hash'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'
import { withHardwareOption } from '@/application/hardware/hardware-option-input'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { ScenarioInputParserAdapter } from '@/infrastructure/parsers/scenario-input-parser'
import { scenarioInputSchema } from '@/infrastructure/persistence/scenario-schema'
import { LocalStorageScenarioRepository } from '@/infrastructure/persistence/local-storage-scenario-repository'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { withVendorPriceSelections } from '@/presentation/view-models/vendor-price-selection'
import { withFxRevision } from '@/presentation/view-models/fx-selection'
import { decisionInput } from '../../support/decision-input'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticScenario,
} from '../../support/application'
import { hardwareOptionInput } from '../../support/hardware-options'

const hasher = new FakeHasher()
const parser = new ScenarioInputParserAdapter()

describe('형식 6 시나리오의 공통 저장·편집 계약', () => {
  it.each(['구체 API', '채택 규칙', '성능 근거', '모두'] as const)(
    '%s 사용 입력은 JSON·HTTP·로컬 저장에서 복원하고 주소의 공개 근거 검사를 따른다',
    async (kind) => {
      const full = decisionInput()
      const input = decisionInput({
        apiOptions: kind === '구체 API' || kind === '모두' ? full.apiOptions : undefined,
        adoptedImprovements:
          kind === '채택 규칙' || kind === '모두' ? full.adoptedImprovements : undefined,
        references: kind === '성능 근거' || kind === '모두' ? full.references : undefined,
      })
      expect(scenarioInputSchema.parse(JSON.parse(JSON.stringify(input)))).toEqual(input)
      expect(parser.parse(JSON.parse(JSON.stringify(input)))).toEqual(input)
      const codec = new UrlShareStateCodec()
      if ((input.references?.modelPerformanceSelections?.length ?? 0) > 0) {
        expect(() => codec.encode({ version: 1, scenario: input })).toThrow(
          '범위를 확인하지 않은 내부 근거는 공개 주소로 공유할 수 없다.',
        )
        await expect(codec.encodePublic({ version: 1, scenario: input })).rejects.toThrow()
      } else {
        expect(codec.decode(codec.encode({ version: 1, scenario: input })).scenario).toEqual(input)
      }
      const values = new Map<string, string>()
      const repository = new LocalStorageScenarioRepository(() => ({
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => {
          values.set(key, value)
        },
        removeItem: (key) => {
          values.delete(key)
        },
        key: (index) => [...values.keys()][index] ?? null,
        get length() {
          return values.size
        },
      }))
      const saved = {
        id: 'decision',
        name: '새 검토',
        savedAt: '2026-10-02T00:00:00Z',
        scenario: input,
      }
      expect((await repository.save(saved)).ok).toBe(true)
      expect(await repository.get(saved.id)).toEqual({ ok: true, value: saved })
    },
  )

  it.each([
    { apiOptions: [{ ...decisionInput().apiOptions![0], extra: true }] },
    { apiOptions: [decisionInput().apiOptions![0], decisionInput().apiOptions![0]] },
    { apiOptions: [{ id: '__proto__', modelId: 'alpha', sourceOptionId: 'api-balanced' }] },
    {
      apiOptions: [{ ...decisionInput().apiOptions![0], id: 'hw-b200' }],
      hardwareOptions: [hardwareOptionInput()],
    },
    {
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['outside'], reduction: '0.2' },
      },
    },
    {
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['chat', 'chat'], reduction: '0.2' },
      },
    },
    {
      references: {
        ...decisionInput().references,
        modelPerformanceSelections: [
          decisionInput().references!.modelPerformanceSelections![0],
          decisionInput().references!.modelPerformanceSelections![0],
        ],
      },
    },
    {
      references: {
        ...decisionInput().references,
        modelPerformanceSelections: [
          { ...decisionInput().references!.modelPerformanceSelections![0], snapshotHash: 'wrong' },
        ],
      },
    },
    {
      references: {
        ...decisionInput().references,
        modelPerformanceSelections: [
          {
            ...decisionInput().references!.modelPerformanceSelections![0],
            metricIds: ['eci', 'eci'],
          },
        ],
      },
    },
    {
      references: {
        ...decisionInput().references,
        modelPerformanceSelections: [
          { ...decisionInput().references!.modelPerformanceSelections![0], metricIds: ['unknown'] },
        ],
      },
    },
  ])('모르는 필드·중복 ID·잘못된 성능 참조를 거부한다: %#', (overrides) => {
    expect(scenarioInputSchema.safeParse({ ...decisionInput(), ...overrides }).success).toBe(false)
    expect(() => parser.parse({ ...decisionInput(), ...overrides })).toThrow()
  })

  it('실제 새 필드가 없는 입력은 구형 값과 해시를 그대로 유지한다', async () => {
    const base = syntheticScenario()
    const empty = { ...base, schemaVersion: 6, apiOptions: [], adoptedImprovements: {} }
    expect(scenarioInputSchema.parse(empty)).toEqual(base)
    expect(normalizeStoredScenarioInput(empty as ScenarioInput)).toEqual(
      normalizeStoredScenarioInput(base),
    )
    expect(await revisionInputHash(empty as ScenarioInput, hasher)).toBe(
      await revisionInputHash(base, hasher),
    )
    expect(scenarioInputSchema.safeParse({ ...decisionInput(), schemaVersion: 5 }).success).toBe(
      false,
    )
    const inactive = decisionInput({
      apiOptions: [],
      references: undefined,
      adoptedImprovements: {
        contextReduction: { enabled: false, workloadIds: ['chat'], reduction: '0.2' },
      },
    })
    expect(scenarioInputSchema.parse(inactive)).toEqual(base)
    expect(await revisionInputHash(inactive, hasher)).toBe(await revisionInputHash(base, hasher))
  })

  it('API ID·성능 지표·채택 수치를 정규화하고 순서만 다른 입력은 같은 개정 해시다', async () => {
    const input = decisionInput({
      apiOptions: [
        decisionInput().apiOptions![0]!,
        { id: 'api-beta', modelId: 'beta', sourceOptionId: 'api-flagship' },
      ],
    })
    const reordered = decisionInput({
      apiOptions: input.apiOptions!.toReversed(),
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['analysis', 'chat'], reduction: '0.20' },
      },
      references: {
        ...input.references!,
        modelPerformanceSelections: input.references!.modelPerformanceSelections!.map((row) => ({
          ...row,
          metricIds: row.metricIds.toReversed(),
        })),
      },
    })
    const normalized = normalizeStoredScenarioInput(reordered)
    expect(normalized.schemaVersion).toBe(6)
    expect(normalized.apiOptions).toEqual(input.apiOptions)
    expect(normalized.adoptedImprovements?.contextReduction?.reduction).toBe('0.2')
    expect(await revisionInputHash(reordered, hasher)).toBe(await revisionInputHash(input, hasher))
    for (const changed of [
      decisionInput({ apiOptions: [{ ...input.apiOptions![0]!, sourceOptionId: 'api-basic' }] }),
      decisionInput({
        adoptedImprovements: {
          contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.3' },
        },
      }),
      decisionInput({
        references: {
          ...input.references!,
          modelPerformanceSelections: [
            { ...input.references!.modelPerformanceSelections![0]!, snapshotHash: 'b'.repeat(64) },
          ],
        },
      }),
    ])
      expect(await revisionInputHash(changed, hasher)).not.toBe(
        await revisionInputHash(decisionInput(), hasher),
      )
    expect(canonicalJson(normalizeStoredScenarioInput(input))).toBe(canonicalJson(normalized))
  })

  it('공급업체 가격·환율·GPU를 편집해도 형식 6과 새 필드를 보존한다', () => {
    const input = decisionInput()
    const priced = withVendorPriceSelections(
      input,
      [{ optionId: 'api-alpha', priceRevisionId: 'price-fixed' }],
      '2026-10-02',
    )
    const fx = withFxRevision(
      input,
      {
        revisionId: 'fx-fixed',
        from: 'USD',
        to: 'KRW',
        rate: '1300',
        asOf: '2026-10-02',
        provider: 'ECB',
        scope: 'public',
        createdAt: '2026-10-02T00:00:00Z',
        stale: false,
      },
      '2026-10-02',
    )
    const { optionId: _id, workloads, ...conditions } = hardwareOptionInput()
    void _id
    const hardware = withHardwareOption(
      input,
      { conditions, workloadId: 'chat', curve: workloads.chat! },
      [],
      '0.85',
    )
    for (const edited of [priced, fx, hardware]) {
      expect(edited.schemaVersion).toBe(6)
      expect(edited.apiOptions).toEqual(input.apiOptions)
      expect(edited.adoptedImprovements).toEqual(input.adoptedImprovements)
      expect(edited.references?.modelPerformanceSelections).toEqual(
        input.references?.modelPerformanceSelections,
      )
      expect(scenarioInputSchema.parse(edited)).toEqual(edited)
    }
  })

  it('고정 성능 근거를 조회하지 못하면 신규 입력에서 근거를 지워 계산하지 않고 거부한다', async () => {
    await expect(
      prepareScenario(decisionInput({ apiOptions: [] }), {
        referenceData: new FakeReferenceDataRepository(),
        hasher,
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_SCENARIO',
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'MODEL_PERFORMANCE_REFERENCE_INVALID' }),
      ]),
    })
  })
})
