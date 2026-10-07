import { InvalidInputError } from '@/domain/errors/domain-error'
import { type CostLineRevision } from './cost-line'

/** 단가 설명과 합계를 대체하는 분해를 구분하며, 포함 관계에만 DAG 조건을 적용한다. */
export function costInclusionGraph(lines: readonly CostLineRevision[]) {
  const byId = new Map<string, CostLineRevision>()
  for (const line of lines) {
    const key = line.entityId.toLowerCase()
    if (byId.has(key))
      throw new InvalidInputError('lines', '한 평가에서 같은 비용 행의 여러 개정을 합칠 수 없다.')
    byId.set(key, line)
  }
  const decomposition = new Map<string, CostLineRevision[]>()
  const successors = new Map<string, CostLineRevision[]>()
  const ordered: CostLineRevision[] = []
  for (const line of lines) {
    if (line.includedInLineId !== null) {
      const parent = byId.get(line.includedInLineId.toLowerCase())
      if (!parent)
        throw new InvalidInputError('includedInLineId', '고정 원장에 포함 관계의 부모가 없다.')
      if (parent.economicEventId.toLowerCase() !== line.economicEventId.toLowerCase())
        throw new InvalidInputError(
          'economicEventId',
          '포함·분해는 같은 경제적 사건의 관계여야 한다.',
        )
      const following = successors.get(parent.entityId.toLowerCase()) ?? []
      following.push(line)
      successors.set(parent.entityId.toLowerCase(), following)
      if (line.inclusion === 'allocation_decomposition') {
        const children = decomposition.get(parent.entityId.toLowerCase()) ?? []
        children.push(line)
        decomposition.set(parent.entityId.toLowerCase(), children)
      }
    } else ordered.push(line)
  }
  // 각 행은 부모를 하나만 가지므로 루트에서 순서대로 방문하면 순환도 검사할 수 있다.
  for (let index = 0; index < ordered.length; index++) {
    const children = successors.get(ordered[index]!.entityId.toLowerCase())
    if (children) for (const child of children) ordered.push(child)
  }
  if (ordered.length !== lines.length)
    throw new InvalidInputError('includedInLineId', '비용 포함 관계가 순환한다.')
  return { byId, decomposition, ordered }
}
