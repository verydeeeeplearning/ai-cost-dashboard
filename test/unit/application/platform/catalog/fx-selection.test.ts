import { describe, expect, it, vi } from 'vitest'
import type {
  FxSelectionInput,
  ReferenceSelectionInput,
  ScenarioInput,
} from '@/application/dtos/scenario-input'
import { CalculateRevision } from '@/application/platform/calculation/calculate-revision'
import { resolveCalculationReferences } from '@/application/platform/calculation/resolve-calculation-references'
import type { ResultSummary } from '@/application/platform/calculation/result-summary'
import type {
  FxRevisionReference,
  ReleaseReferenceSources,
} from '@/application/platform/ports/release-references'
import { normalizeScenarioBase } from '@/application/scenario/normalize-scenario-input'
import { snapshotOfRun } from '@/application/platform/use-cases/budgets/budget-mappers'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { referenceSelectionIssues } from '@/application/scenario/reference-selection-issues'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../../support/application'

const FX_ID = '00000000-0000-4000-8000-00000000f001'
const NEWER_FX_ID = '00000000-0000-4000-8000-00000000f002'
const ORG_ID = '00000000-0000-4000-8000-000000000201'
const OTHER_ORG_ID = '00000000-0000-4000-8000-000000000202'
const USER_ID = '00000000-0000-4000-8000-000000000101'
const ECB: FxSelectionInput = { rate: '1355.4', asOf: '2026-09-30', provider: 'ECB' }

/** 형식 5 시나리오다. 표시 통화는 KRW이고, 선택한 환율 개정과 값을 참조 선택에 고정한다. */
function format5(
  selection: Partial<ReferenceSelectionInput> = {},
  overrides: Partial<ScenarioInput> = {},
): ScenarioInput {
  const references: ReferenceSelectionInput = {
    publicReleaseId: 'synthetic-release',
    contractReleaseId: null,
    contractPolicy: 'public_only',
    valuationDate: '2026-09-30',
    exchangeRateRevisionId: FX_ID,
    exchangeRate: ECB,
    throughputSelections: [],
    ...selection,
  }
  return syntheticScenario({
    schemaVersion: 5,
    displayCurrency: 'KRW',
    references,
    ...overrides,
  })
}

const codes = (input: ScenarioInput) =>
  referenceSelectionIssues(input).map(({ path, code }) => `${path}:${code}`)

function revision(overrides: Partial<FxRevisionReference> = {}): FxRevisionReference {
  return {
    revisionId: FX_ID,
    scope: 'public',
    organizationId: null,
    from: 'USD',
    to: 'KRW',
    rate: '1355.40',
    asOf: '2026-09-30',
    provider: 'ECB',
    ...overrides,
  }
}

function sources(fx: readonly FxRevisionReference[]) {
  const fxRevision = vi.fn(
    async (id: string) => fx.find(({ revisionId }) => revisionId === id) ?? null,
  )
  const value: ReleaseReferenceSources = {
    describe: async (releaseId) => ({
      releaseId,
      scope: 'public',
      organizationId: null,
      basePublicReleaseId: null,
      contractPolicy: null,
      withdrawn: false,
    }),
    fxRevision,
    referenceData: () => {
      throw new Error('사용하지 않는다')
    },
    catalogMetadata: () => {
      throw new Error('사용하지 않는다')
    },
  }
  return { value, fxRevision }
}

const resolve = (input: ScenarioInput, fx: readonly FxRevisionReference[] = [revision()]) =>
  resolveCalculationReferences(
    { input, organizationId: ORG_ID, actorUserId: USER_ID, keptReleaseId: null },
    sources(fx).value,
  )

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (cause) {
    const error = cause as { code: string; fieldErrors?: readonly { path: string; code: string }[] }
    const field = error.fieldErrors?.[0]
    return field === undefined ? error.code : `${error.code}:${field.path}:${field.code}`
  }
  throw new Error('요청이 거부되지 않았다.')
}

function calculationDependencies() {
  let tick = 0
  return {
    referenceData: new FakeReferenceDataRepository(),
    hasher: new Sha256Hasher(),
    catalogMetadata: {
      get: async (releaseId: string) => ({
        releaseId,
        scope: 'public' as const,
        status: 'published' as const,
        contentHash: 'a'.repeat(64),
        loadedAt: '2026-09-01T00:00:00.000Z',
      }),
    },
    timer: { nowMs: () => (tick += 5) },
    commitSha: 'abcdef123456',
  }
}

const calculate = (input: ScenarioInput) =>
  new CalculateRevision(calculationDependencies()).execute({
    id: '00000000-0000-4000-8000-000000000701',
    organizationId: ORG_ID,
    revisionId: '00000000-0000-4000-8000-000000000601',
    input,
    requestedBy: USER_ID,
    requestId: 'request-fx',
    createdAt: new Date('2026-10-01T00:00:00.000Z'),
  })

describe('환율 선택의 입력 검사(2C 6-2)', () => {
  it('개정 ID와 값은 함께 입력하고, 사용자 입력 환율과 동시에 지정할 수 없다', () => {
    // Act and Assert
    expect(codes(format5())).toEqual([])
    expect(codes(format5({ exchangeRate: undefined }))).toEqual([
      'references.exchangeRate:FX_SELECTION_INCOMPLETE',
    ])
    expect(codes(format5({ exchangeRateRevisionId: null }))).toEqual([
      'references.exchangeRateRevisionId:FX_SELECTION_INCOMPLETE',
    ])
    expect(codes(format5({}, { exchangeRate: '1500' }))).toEqual([
      'exchangeRate:FX_SELECTION_CONFLICT',
    ])
  })

  it('환산하지 않는 시나리오에는 환율을 선택하지 않고, 값은 양수이며 기준일과 제공자가 있어야 한다', () => {
    // Act and Assert
    expect(codes(format5({}, { displayCurrency: undefined }))).toEqual([
      'references.exchangeRate:NOT_APPLICABLE',
    ])
    expect(codes(format5({ exchangeRate: { ...ECB, rate: '0' } }))).toContain(
      'references.exchangeRate.rate:OUT_OF_RANGE',
    )
    expect(codes(format5({ exchangeRate: { ...ECB, asOf: '2026-02-30' } }))).toEqual([
      'references.exchangeRate.asOf:INVALID_DATE',
    ])
    expect(
      codes(format5({ exchangeRate: { ...ECB, provider: 'BOK' as FxSelectionInput['provider'] } })),
    ).toEqual(['references.exchangeRate.provider:INVALID_VALUE'])
  })

  it('환율 값은 정규 10진 표기로 저장하므로, 같은 값은 같은 계산 키가 되고 다른 값은 다른 키가 된다', () => {
    // Act
    const trailing = normalizeScenarioBase(format5({ exchangeRate: { ...ECB, rate: '1355.40' } }))
    const same = normalizeScenarioBase(format5())
    const other = normalizeScenarioBase(format5({ exchangeRate: { ...ECB, rate: '1356' } }))

    // Assert
    expect(trailing.references?.exchangeRate?.rate).toBe('1355.4')
    expect(JSON.stringify(trailing)).toBe(JSON.stringify(same))
    expect(JSON.stringify(other)).not.toBe(JSON.stringify(same))
  })
})

describe('선택한 환율의 계산 적용과 manifest 고정(2C 6-2)', () => {
  it('표시 통화 환산은 선택한 개정의 값·기준일·근거를 사용하고, 기준정보 환율로 바꾸지 않는다', async () => {
    // Act
    const prepared = await prepareScenario(format5(), calculationDependencies())

    // Assert
    expect(prepared.conversion?.rate.value.toString()).toBe('1355.4')
    expect(prepared.conversion?.evidence.inputs).toEqual([
      expect.objectContaining({ name: 'exchangeRate', sourceRef: `fx-revision:${FX_ID}` }),
    ])
    expect(prepared.conversion?.evidence.assumptions).toContainEqual({
      code: 'EXCHANGE_RATE_AS_OF',
      value: '2026-09-30',
    })
  })

  it('manifest에 선택한 개정 ID를 기록하고, 계산 통화(USD)의 금액은 환율 선택과 관계없이 같다', async () => {
    // Act
    const selected = await calculate(format5())
    const releaseRate = await calculate(
      format5({ exchangeRateRevisionId: null, exchangeRate: undefined }),
    )

    // Assert
    expect(selected.status).toBe('completed')
    expect(selected.manifest.exchangeRateRevisionId).toBe(FX_ID)
    expect(releaseRate.manifest.exchangeRateRevisionId).toBe('release:synthetic-release#KRW')
    const selectedTotal = (selected.resultSummary as ResultSummary).cumulative
    const releaseTotal = (releaseRate.resultSummary as ResultSummary).cumulative
    expect(selected.resultSummary).toMatchObject({ calculationCurrency: 'USD' })
    expect(selectedTotal.original).toEqual(releaseTotal.original)
    expect(selectedTotal.original?.currency).toBe('USD')
    expect(selectedTotal.amount).not.toBe(releaseTotal.amount)
    expect(selected.calculationKey).not.toBe(releaseRate.calculationKey)
  })
})

describe('선택한 환율의 보고서·승인 기록(2C 6-2, Task 6.6)', () => {
  it('보고서의 적용 환율은 선택한 개정 ID·기준일·제공자·근거를 기록하고, 기준정보 환율도 함께 기록한다', async () => {
    // Arrange
    const prepared = await prepareScenario(format5(), calculationDependencies())

    // Act
    const exchangeRate = reportOf(prepared).currency.exchangeRate

    // Assert
    expect(exchangeRate).toEqual({
      value: '1355.4',
      unit: 'KRW/USD',
      userInput: false,
      reference: { value: '1300', asOf: '2026-09-25', sourceRef: 'Rates!KRW' },
      selected: {
        revisionId: FX_ID,
        asOf: '2026-09-30',
        provider: 'ECB',
        sourceRef: `fx-revision:${FX_ID}`,
      },
    })
  })

  it('예산 승인 스냅숏은 선택한 환율의 기준일을 기록하고, 선택이 없으면 기준정보 환율의 기준일을 기록한다', async () => {
    // Arrange
    const selected = await calculate(format5())
    const releaseRate = await calculate(
      format5({ exchangeRateRevisionId: null, exchangeRate: undefined }),
    )
    type StoredRun = Parameters<typeof snapshotOfRun>[0]

    // Act
    const selectedSnapshot = snapshotOfRun(selected as unknown as StoredRun)
    const releaseSnapshot = snapshotOfRun(releaseRate as unknown as StoredRun)

    // Assert
    expect(selectedSnapshot.display).toMatchObject({
      exchangeRate: '1355.4',
      exchangeRateAsOf: '2026-09-30',
      userInput: false,
    })
    expect(releaseSnapshot.display).toMatchObject({
      exchangeRate: '1300',
      exchangeRateAsOf: '2026-09-25',
    })
  })
})

describe('환율 선택의 서버 확인(2C 6-2, UC04)', () => {
  it('공개 ECB 개정과 같은 조직의 수동 기준은 값·기준일·제공자·방향이 선택과 같으면 사용할 수 있다', async () => {
    // Arrange
    const manual = revision({
      revisionId: NEWER_FX_ID,
      scope: 'organization',
      organizationId: ORG_ID,
      rate: '1400',
      asOf: '2026-09-01',
      provider: 'organization',
    })

    // Act
    const publicEcb = await resolve(format5())
    const organization = await resolve(
      format5({
        exchangeRateRevisionId: NEWER_FX_ID,
        exchangeRate: { rate: '1400', asOf: '2026-09-01', provider: 'organization' },
      }),
      [manual],
    )

    // Assert
    expect(publicEcb.exchangeRateRevisionId).toBe(FX_ID)
    expect(organization.exchangeRateRevisionId).toBe(NEWER_FX_ID)
  })

  it('없는 개정과 다른 조직의 수동 기준은 존재를 알리지 않고 같은 오류로 거부한다', async () => {
    // Act
    const missing = await codeOf(resolve(format5(), []))
    const otherOrganization = await codeOf(
      resolve(format5(), [
        revision({ scope: 'organization', organizationId: OTHER_ORG_ID, provider: 'organization' }),
      ]),
    )

    // Assert
    expect(missing).toBe(
      'VALIDATION_FAILED:references.exchangeRateRevisionId:FX_REVISION_NOT_FOUND',
    )
    expect(otherOrganization).toBe(missing)
  })

  it('값, 기준일, 제공자, 표시 통화 방향 중 하나라도 개정과 다르면 거부한다', async () => {
    // Act
    const results = await Promise.all([
      codeOf(resolve(format5({ exchangeRate: { ...ECB, rate: '1355.41' } }))),
      codeOf(resolve(format5({ exchangeRate: { ...ECB, asOf: '2026-09-29' } }))),
      codeOf(resolve(format5({ exchangeRate: { ...ECB, provider: 'organization' } }))),
      codeOf(resolve(format5(), [revision({ to: 'JPY' })])),
      codeOf(resolve(format5(), [revision({ from: 'EUR' })])),
    ])

    // Assert
    expect(new Set(results)).toEqual(
      new Set(['VALIDATION_FAILED:references.exchangeRate:FX_SELECTION_MISMATCH']),
    )
  })

  it('오래된 기준일도 선택한 개정 그대로 고정하고, 더 새로운 개정이 있어도 선택을 바꾸지 않는다', async () => {
    // Arrange
    const old = revision({ rate: '1300', asOf: '2026-06-30' })
    const newer = revision({ revisionId: NEWER_FX_ID, rate: '1355.4', asOf: '2026-09-30' })
    const { value, fxRevision } = sources([old, newer])

    // Act
    const resolved = await resolveCalculationReferences(
      {
        input: format5({ exchangeRate: { rate: '1300', asOf: '2026-06-30', provider: 'ECB' } }),
        organizationId: ORG_ID,
        actorUserId: USER_ID,
        keptReleaseId: 'synthetic-release',
      },
      value,
    )

    // Assert
    expect(resolved.exchangeRateRevisionId).toBe(FX_ID)
    expect(fxRevision.mock.calls.map(([id]) => id)).toEqual([FX_ID])
  })

  it('환율을 선택하지 않은 입력은 개정을 조회하지 않는다', async () => {
    // Arrange
    const { value, fxRevision } = sources([revision()])

    // Act
    const resolved = await resolveCalculationReferences(
      {
        input: format5({ exchangeRateRevisionId: null, exchangeRate: undefined }),
        organizationId: ORG_ID,
        actorUserId: USER_ID,
        keptReleaseId: null,
      },
      value,
    )

    // Assert
    expect(resolved.exchangeRateRevisionId).toBeNull()
    expect(fxRevision).not.toHaveBeenCalled()
  })
})
