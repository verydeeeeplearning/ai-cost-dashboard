import { z } from 'zod'
import { MAX_SCENARIO_NAME_LENGTH } from '@/application/dtos/scenario-library'
import { ApplicationError, failure, success, type Result } from '@/application/errors'
import type {
  SavedScenario,
  SavedScenarioList,
  SavedScenarioSummary,
  ScenarioRepository,
} from '@/application/ports/scenario-repository'
import { issuesOf, parseJsonStrict, scenarioInputSchema } from './scenario-schema'

/** 브라우저 저장소(localStorage)에서 사용하는 기능이다. */
export type ScenarioStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const KEY_PREFIX = 'ai-cost-dashboard:scenario:'

// 이름은 저장 유스케이스와 같은 규칙(공백을 지운 뒤 1~100자)으로 검사한다. 앱 밖에서 만든 항목도 목록에 표시한 뒤
// 저장할 때 거부되는 일이 없게 한다.
const savedScenarioSchema = z.strictObject({
  id: z.string().min(1).max(100),
  name: z
    .string()
    .min(1)
    .max(MAX_SCENARIO_NAME_LENGTH)
    .refine((name) => name.trim() === name),
  savedAt: z.string().max(40),
  scenario: scenarioInputSchema,
})

/**
 * 시나리오를 브라우저 저장소에 저장한다. 저장소를 사용할 수 없으면(개인 정보 보호 모드, 용량 초과,
 * 접근 차단) 예외를 던지지 않고 STORAGE_UNAVAILABLE 결과를 반환한다. 저장소는 호출할 때마다 가져온다.
 * 브라우저에 따라 저장소에 접근하는 순간 예외가 발생하기 때문이다.
 */
export class LocalStorageScenarioRepository implements ScenarioRepository {
  constructor(private readonly storage: () => ScenarioStorage) {}

  /** 다시 읽을 수 없는 시나리오는 저장하지 않고 INVALID_SCENARIO 결과를 반환한다. */
  async save(entry: SavedScenario): Promise<Result<SavedScenarioSummary>> {
    const parsed = savedScenarioSchema.safeParse(entry)
    if (!parsed.success) {
      return failure(
        new ApplicationError(
          'INVALID_SCENARIO',
          '저장할 수 없는 시나리오다.',
          issuesOf(parsed.error),
        ),
      )
    }
    return this.withStorage((storage) => {
      storage.setItem(KEY_PREFIX + entry.id, JSON.stringify(entry))
      return summaryOf(entry)
    })
  }

  async get(id: string): Promise<Result<SavedScenario>> {
    return this.withStorage((storage) => {
      const text = storage.getItem(KEY_PREFIX + id)
      if (text === null) {
        throw new ApplicationError('SCENARIO_NOT_FOUND', `저장한 시나리오가 없다: ${id}`)
      }
      const saved = parseEntry(text)
      if (saved?.id !== id) {
        throw new ApplicationError('STORED_SCENARIO_INVALID', `저장한 시나리오가 손상되었다: ${id}`)
      }
      return saved
    })
  }

  /**
   * 이 앱의 저장 항목만 읽는다. 읽을 수 없는 항목은 목록에서 빼고 개수만 알린다. 저장소 키의 ID와 항목의 ID가 다른
   * 항목도 불러오거나 삭제할 수 없으므로 읽을 수 없는 항목으로 센다.
   */
  async list(): Promise<Result<SavedScenarioList>> {
    return this.withStorage((storage) => {
      const summaries: SavedScenarioSummary[] = []
      let corruptCount = 0
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index)
        if (!key?.startsWith(KEY_PREFIX)) {
          continue
        }
        const saved = parseEntry(storage.getItem(key) ?? '')
        if (saved === undefined || key !== KEY_PREFIX + saved.id) {
          corruptCount += 1
        } else {
          summaries.push(summaryOf(saved))
        }
      }
      return {
        entries: summaries.toSorted((left, right) => (left.savedAt < right.savedAt ? 1 : -1)),
        corruptCount,
      }
    })
  }

  async delete(id: string): Promise<Result<{ readonly id: string }>> {
    return this.withStorage((storage) => {
      if (storage.getItem(KEY_PREFIX + id) === null) {
        throw new ApplicationError('SCENARIO_NOT_FOUND', `저장한 시나리오가 없다: ${id}`)
      }
      storage.removeItem(KEY_PREFIX + id)
      return { id }
    })
  }

  private withStorage<T>(action: (storage: ScenarioStorage) => T): Result<T> {
    try {
      return success(action(this.storage()))
    } catch (error) {
      return failure(
        error instanceof ApplicationError
          ? error
          : new ApplicationError('STORAGE_UNAVAILABLE', '브라우저 저장소를 사용할 수 없다.'),
      )
    }
  }
}

function parseEntry(text: string): SavedScenario | undefined {
  try {
    const parsed = savedScenarioSchema.safeParse(parseJsonStrict(text))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function summaryOf({ id, name, savedAt }: SavedScenario): SavedScenarioSummary {
  return Object.freeze({ id, name, savedAt })
}
