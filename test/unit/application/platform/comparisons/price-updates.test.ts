import { describe, expect, it } from 'vitest'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { GetPriceUpdates } from '@/application/platform/use-cases/comparisons/get-price-updates'
import { Decimal } from '@/domain/value-objects/decimal'
import { syntheticRelease, syntheticScenario } from '../../../../support/application'
import { createProjectFakes } from '../../../../support/platform-project-fakes'

const base = syntheticRelease()
/** 선택 조합의 api-basic 입력 단가만 바꾼 새 공개 버전이다. */
const usedPriceChanged = syntheticRelease({
  releaseId: 'release-used-price',
  options: base.options.map((option) =>
    option.id === 'api-basic' && option.kind === 'api'
      ? { ...option, pricing: { ...option.pricing, inputPerMillion: Decimal.parse('1.5') } }
      : option,
  ),
})
/** 어느 조합에도 사용하지 않은 gpu-instance의 이름만 바꾼 새 공개 버전이다. */
const unusedChanged = syntheticRelease({
  releaseId: 'release-unused',
  options: base.options.map((option) =>
    option.id === 'gpu-instance' ? { ...option, name: '이름만 바꾼 대안' } : option,
  ),
})
/** 기준안의 api-balanced를 제공하지 않는 새 공개 버전이다. */
const discontinued = syntheticRelease({
  releaseId: 'release-discontinued',
  options: base.options.filter((option) => option.id !== 'api-balanced'),
})
/** 환율만 바꾼 새 공개 버전이다. */
const fxChanged = syntheticRelease({
  releaseId: 'release-fx',
  exchangeRates: [{ ...base.exchangeRates[0]!, rate: Decimal.parse('1500') }],
})

/** 시험 저장소는 첫 번째 릴리스를 현재 공개 버전으로 반환한다. */
async function setup(current: ScopedRelease) {
  const f = createProjectFakes(['admin'], [current, base])
  const project = f.seedProject()
  const scenario = f.seedScenario(project)
  await f.unitOfWork.run(async (tx) =>
    f.writer.write(
      f.context,
      scenario,
      await f.writer.prepare({ input: syntheticScenario() }, tx, null),
      tx,
    ),
  )
  return { ...f, project, scenario, updates: new GetPriceUpdates(f.unitOfWork) }
}

describe('가격 변경 알림(UC23, 3-5)', () => {
  it('선택 조합의 대안 가격이 바뀐 새 공개 버전은 개정본별 알림과 바뀐 대안을 반환한다', async () => {
    // Arrange
    const f = await setup(usedPriceChanged)

    // Act
    const result = await f.updates.execute(f.context, f.project.id)

    // Assert
    expect(result).toMatchObject({
      currentReleaseId: 'release-used-price',
      items: [
        {
          scenarioId: f.scenario.id,
          scenarioName: '기본 계획',
          revisionNumber: 1,
          releaseId: 'synthetic-release',
          changedOptionIds: ['api-basic'],
          discontinuedOptionIds: [],
          otherChanges: [],
          canRefresh: true,
        },
      ],
    })
  })

  it('저장한 개정본이 없는 시나리오는 알림 대상에서 제외한다', async () => {
    // Arrange
    const f = await setup(usedPriceChanged)
    f.seedScenario(f.project)

    // Act
    const result = await f.updates.execute(f.context, f.project.id)

    // Assert
    expect(result.items.map((item) => item.scenarioId)).toEqual([f.scenario.id])
  })

  it('사용하지 않은 대안만 바뀐 발행은 알리지 않는다', async () => {
    // Arrange
    const f = await setup(unusedChanged)

    // Act
    const result = await f.updates.execute(f.context, f.project.id)

    // Assert
    expect(result.items).toEqual([])
  })

  it('기준안 대안이 없어진 버전은 중단 대안을 알리고, 가격 갱신 복제를 권하지 않는다', async () => {
    // Arrange
    const f = await setup(discontinued)

    // Act
    const result = await f.updates.execute(f.context, f.project.id)

    // Assert
    expect(result.items).toMatchObject([
      { discontinuedOptionIds: ['api-balanced'], changedOptionIds: [], canRefresh: false },
    ])
  })

  it('환율 변경은 가격과 구분한 다른 변경으로 알린다', async () => {
    // Arrange
    const f = await setup(fxChanged)

    // Act
    const result = await f.updates.execute(f.context, f.project.id)

    // Assert
    expect(result.items).toMatchObject([{ changedOptionIds: [], otherChanges: ['exchange_rate'] }])
  })

  it('알림 조회는 개정본·입력을 바꾸지 않고, 조회 권한만 요구한다', async () => {
    // Arrange
    const f = await setup(usedPriceChanged)
    const before = structuredClone(f.state.revisions)
    f.identity.memberships[0] = { ...f.identity.memberships[0]!, roles: ['viewer'] }
    const viewer = {
      ...f.context,
      actor: {
        ...(f.context.actor as Extract<typeof f.context.actor, { kind: 'user' }>),
        memberships: [{ organizationId: f.project.organizationId, roles: ['viewer' as const] }],
      },
    }

    // Act
    const result = await f.updates.execute(viewer, f.project.id)

    // Assert
    expect(result.items).toHaveLength(1)
    expect(f.state.revisions).toEqual(before)
  })
})
