import { InvalidArgumentError } from '@/domain/errors/domain-error'

export const COST_COMPONENTS = Object.freeze([
  'compute',
  'personnel',
  'software',
  'facility',
  'maintenance',
] as const)

export type CostComponent = (typeof COST_COMPONENTS)[number]

/**
 * calculated는 비용을 산정한 요소다. bundled는 다른 단가에 이미 포함된 요소다.
 * excluded는 비용 포함 범위 밖의 요소이며, 비교할 때 누락 요소로 표시한다.
 */
export type BoundaryStatus = 'calculated' | 'bundled' | 'excluded'

export type CostBoundary = Readonly<Record<CostComponent, BoundaryStatus>>

export function isCostComponent(value: string): value is CostComponent {
  return (COST_COMPONENTS as readonly string[]).includes(value)
}

export function buildCostBoundary(
  calculated: readonly CostComponent[],
  bundled: readonly CostComponent[],
): CostBoundary {
  const overlapping = calculated.filter((component) => bundled.includes(component))
  if (overlapping.length > 0) {
    throw new InvalidArgumentError(
      `같은 비용 요소를 산정 요소와 가격 포함 요소로 동시에 지정할 수 없다: ${overlapping.join(', ')}`,
    )
  }
  const statusOf = (component: CostComponent): BoundaryStatus => {
    if (calculated.includes(component)) {
      return 'calculated'
    }
    return bundled.includes(component) ? 'bundled' : 'excluded'
  }
  return Object.freeze({
    compute: statusOf('compute'),
    personnel: statusOf('personnel'),
    software: statusOf('software'),
    facility: statusOf('facility'),
    maintenance: statusOf('maintenance'),
  })
}
