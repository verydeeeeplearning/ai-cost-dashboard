import { describe, expect, it } from 'vitest'
import type { SavedScenario } from '@/application/ports/scenario-repository'
import {
  LocalStorageScenarioRepository,
  type ScenarioStorage,
} from '@/infrastructure/persistence/local-storage-scenario-repository'
import { syntheticScenario, withoutWorkloadSet } from '../../support/application'
import { hardwareScenario } from '../../support/hardware-options'

/** 브라우저 저장소를 흉내 내는 메모리 저장소다. */
class MemoryStorage implements ScenarioStorage {
  readonly items = new Map<string, string>()

  get length(): number {
    return this.items.size
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value)
  }

  removeItem(key: string): void {
    this.items.delete(key)
  }
}

const entry = (id: string, savedAt: string, name = `시나리오 ${id}`): SavedScenario => ({
  id,
  name,
  savedAt,
  scenario: syntheticScenario(),
})

function repositoryWith(storage: ScenarioStorage = new MemoryStorage()) {
  return { storage, repository: new LocalStorageScenarioRepository(() => storage) }
}

describe('LocalStorageScenarioRepository', () => {
  it('저장한 시나리오를 ID로 조회한다', async () => {
    // Arrange
    const { repository } = repositoryWith()
    const saved = entry('plan-a', '2026-09-25T10:00:00.000Z')

    // Act
    const summary = await repository.save(saved)
    const loaded = await repository.get('plan-a')

    // Assert
    expect(summary).toEqual({
      ok: true,
      value: { id: 'plan-a', name: '시나리오 plan-a', savedAt: '2026-09-25T10:00:00.000Z' },
    })
    expect(loaded).toEqual({ ok: true, value: saved })
  })

  it('같은 ID로 저장하면 이전 시나리오를 바꾼다', async () => {
    // Arrange
    const { repository } = repositoryWith()
    await repository.save(entry('plan-a', '2026-09-25T10:00:00.000Z', '처음'))

    // Act
    await repository.save(entry('plan-a', '2026-09-25T11:00:00.000Z', '수정'))

    // Assert
    expect(await repository.list()).toMatchObject({
      ok: true,
      value: { entries: [{ name: '수정' }], corruptCount: 0 },
    })
  })

  it('목록은 최근에 저장한 순서이고, 다른 앱의 항목은 제외하며, 손상된 항목은 제외하고 개수만 알린다', async () => {
    // Arrange
    const { storage, repository } = repositoryWith()
    await repository.save(entry('old', '2026-09-24T10:00:00.000Z'))
    await repository.save(entry('new', '2026-09-25T10:00:00.000Z'))
    storage.setItem('other-app:key', '{}')
    storage.setItem('ai-cost-dashboard:scenario:broken', 'not json')

    // Act
    const result = await repository.list()

    // Assert
    expect(result.ok && result.value.entries.map(({ id }) => id)).toEqual(['new', 'old'])
    expect(result.ok && result.value.corruptCount).toBe(1)
  })

  it('삭제한 시나리오는 목록과 조회에서 사라지고, 없는 시나리오를 삭제하면 SCENARIO_NOT_FOUND 결과를 반환한다', async () => {
    // Arrange
    const storage = new MemoryStorage()
    const { repository } = repositoryWith(storage)
    await repository.save(entry('plan-a', '2026-09-25T10:00:00.000Z'))
    await repository.save(entry('plan-b', '2026-09-25T11:00:00.000Z'))

    // Act
    const deleted = await repository.delete('plan-a')
    const missing = await repository.delete('plan-a')

    // Assert
    expect(deleted).toEqual({ ok: true, value: { id: 'plan-a' } })
    expect(missing).toMatchObject({ ok: false, error: { code: 'SCENARIO_NOT_FOUND' } })
    expect(await repository.get('plan-a')).toMatchObject({
      ok: false,
      error: { code: 'SCENARIO_NOT_FOUND' },
    })
    expect([...storage.items.keys()]).toEqual(['ai-cost-dashboard:scenario:plan-b'])
  })

  it('시나리오 버전 1로 저장한 항목은 전사 도입 계획 업무 묶음의 버전 3으로 변환해 읽는다', async () => {
    // Arrange: 버전 1에는 업무 묶음이 없다.
    const { storage, repository } = repositoryWith()
    const legacy = { ...entry('old', '2026-09-01T00:00:00.000Z') }
    storage.setItem(
      'ai-cost-dashboard:scenario:old',
      JSON.stringify({
        ...legacy,
        scenario: { ...withoutWorkloadSet(legacy.scenario), schemaVersion: 1 },
      }),
    )

    // Act
    const result = await repository.get('old')

    // Assert
    expect(result).toEqual({
      ok: true,
      value: { ...legacy, scenario: { ...legacy.scenario, workloadSetId: 'enterprise' } },
    })
  })

  it('하드웨어 대안을 추가한 형식 4 시나리오를 저장하고, 같은 입력으로 읽는다', async () => {
    // Arrange
    const { repository } = repositoryWith()
    const saved = { ...entry('plan-hw', '2026-09-29T10:00:00.000Z'), scenario: hardwareScenario() }

    // Act
    await repository.save(saved)
    const loaded = await repository.get('plan-hw')

    // Assert
    expect(loaded).toEqual({ ok: true, value: saved })
  })

  it('저장소 키의 ID와 항목의 ID가 다르면 손상 항목으로 세어 목록에서 빼고, 조회하면 STORED_SCENARIO_INVALID 결과를 반환한다', async () => {
    // Arrange: 앱 밖에서 저장소를 바꾸면 키와 항목의 ID가 달라질 수 있다. 목록에 두면 불러오기와 삭제를 할 수 없다.
    const { storage, repository } = repositoryWith()
    await repository.save(entry('kept', '2026-09-24T10:00:00.000Z'))
    storage.setItem(
      'ai-cost-dashboard:scenario:key-x',
      JSON.stringify(entry('id-y', '2026-09-25T10:00:00.000Z')),
    )

    // Act
    const listed = await repository.list()
    const fetched = await repository.get('key-x')

    // Assert
    expect(listed.ok && listed.value.entries.map(({ id }) => id)).toEqual(['kept'])
    expect(listed.ok && listed.value.corruptCount).toBe(1)
    expect(fetched).toMatchObject({ ok: false, error: { code: 'STORED_SCENARIO_INVALID' } })
  })

  it.each<[string, string]>([
    ['빈 이름', ''],
    ['101자 이름', '가'.repeat(101)],
    ['공백만 있는 이름', '   '],
    ['앞뒤에 공백이 있는 이름', ' A안 '],
  ])(
    '저장 유스케이스의 이름 규칙(앞뒤 공백을 지운 1~100자)을 벗어난 항목은 손상 항목으로 센다: %s',
    async (_label, name) => {
      // Arrange
      const { storage, repository } = repositoryWith()
      storage.setItem(
        'ai-cost-dashboard:scenario:named',
        JSON.stringify(entry('named', '2026-09-25T10:00:00.000Z', name)),
      )

      // Act
      const listed = await repository.list()

      // Assert
      expect(listed).toMatchObject({ ok: true, value: { entries: [], corruptCount: 1 } })
    },
  )

  it('없는 시나리오는 SCENARIO_NOT_FOUND 결과를 반환한다', async () => {
    expect(await repositoryWith().repository.get('ghost')).toMatchObject({
      ok: false,
      error: { code: 'SCENARIO_NOT_FOUND' },
    })
  })

  it.each<[string, string]>([
    ['JSON이 아닌 내용', 'not json'],
    ['형식이 다른 내용', JSON.stringify({ id: 'broken' })],
  ])('손상된 시나리오는 STORED_SCENARIO_INVALID 결과를 반환한다: %s', async (_label, text) => {
    // Arrange
    const { storage, repository } = repositoryWith()
    storage.setItem('ai-cost-dashboard:scenario:broken', text)

    // Act & Assert
    expect(await repository.get('broken')).toMatchObject({
      ok: false,
      error: { code: 'STORED_SCENARIO_INVALID' },
    })
  })

  it('저장소에 접근할 수 없으면 예외 대신 STORAGE_UNAVAILABLE 결과를 반환한다', async () => {
    // Arrange
    const repository = new LocalStorageScenarioRepository(() => {
      throw new DOMException('저장소 접근이 차단되었다.', 'SecurityError')
    })

    // Act
    const results = await Promise.all([
      repository.save(entry('plan-a', '2026-09-25T10:00:00.000Z')),
      repository.get('plan-a'),
      repository.list(),
      repository.delete('plan-a'),
    ])

    // Assert
    for (const result of results) {
      expect(result).toMatchObject({ ok: false, error: { code: 'STORAGE_UNAVAILABLE' } })
    }
  })

  it('저장 공간이 부족하면 STORAGE_UNAVAILABLE 결과를 반환한다', async () => {
    // Arrange
    const storage = new MemoryStorage()
    storage.setItem = () => {
      throw new DOMException('저장 공간이 부족하다.', 'QuotaExceededError')
    }

    // Act & Assert
    expect(
      await repositoryWith(storage).repository.save(entry('plan-a', '2026-09-25T10:00:00.000Z')),
    ).toMatchObject({ ok: false, error: { code: 'STORAGE_UNAVAILABLE' } })
  })

  it('다시 읽을 수 없는 시나리오는 저장하지 않고 INVALID_SCENARIO 결과를 반환한다', async () => {
    // Arrange
    const { storage, repository } = repositoryWith()

    // Act
    const result = await repository.save(
      entry('plan-a', '2026-09-25T10:00:00.000Z', '이름'.repeat(101)),
    )

    // Assert
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'INVALID_SCENARIO', issues: [{ path: 'name' }] },
    })
    expect(storage.length).toBe(0)
  })
})
