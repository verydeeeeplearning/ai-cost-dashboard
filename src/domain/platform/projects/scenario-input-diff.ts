export interface ScenarioInputChange {
  readonly path: string
  readonly before: unknown
  readonly after: unknown
}

/** 정규화한 두 입력의 모든 잎 값을 비교한다. 배열의 위치는 경로와 의미에 포함한다. */
export function diffScenarioInputs(
  before: unknown,
  after: unknown,
): readonly ScenarioInputChange[] {
  const changes: ScenarioInputChange[] = []
  visit(before, after, '', changes)
  return changes
}

function visit(
  before: unknown,
  after: unknown,
  path: string,
  changes: ScenarioInputChange[],
): void {
  if (Object.is(before, after)) return
  if (Array.isArray(before) && Array.isArray(after)) {
    for (let index = 0; index < Math.max(before.length, after.length); index += 1) {
      visit(before[index], after[index], append(path, String(index)), changes)
    }
    return
  }
  if (isObject(before) && isObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)])
    for (const key of [...keys].sort()) {
      visit(before[key], after[key], append(path, key), changes)
    }
    return
  }
  changes.push({ path, before: before ?? null, after: after ?? null })
}

function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function append(path: string, key: string): string {
  return path === '' ? key : `${path}.${key}`
}
