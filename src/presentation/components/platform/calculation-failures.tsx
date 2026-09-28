import Link from 'next/link'
import type { CalculationFailureDto } from '@/application/platform/dtos/calculations'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import { PlatformTable } from './platform-table'

/** 조직의 실패 실행과 해당 개정본을 표시한다. */
export function CalculationFailures({
  items,
}: {
  readonly items: readonly CalculationFailureDto[]
}) {
  if (items.length === 0) return <p>계산 실패 기록이 없다.</p>
  return (
    <PlatformTable label="계산 실패">
      <thead>
        <tr>
          {['프로젝트', '시나리오', '개정', '실패 코드와 설명', '시각', '동작'].map((label) => (
            <th scope="col" key={label}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.run.id}>
            <th scope="row">{item.project.name}</th>
            <td>{item.scenario.name}</td>
            <td>개정 {item.revision.number}</td>
            <td>
              {item.run.failureCode}
              <p>
                {item.run.failureCode === 'PREPARE_ERROR'
                  ? '계산 입력과 기준정보를 준비하지 못했다.'
                  : item.run.failureCode === 'CALCULATION_ERROR'
                    ? '계산 중 오류가 발생했다.'
                    : '계산을 완료하지 못했다.'}
              </p>
            </td>
            <td>{formatLocalDateTime(item.run.createdAt)}</td>
            <td>
              <Link
                href={`/projects/${item.project.id}/scenarios/${item.scenario.id}?revision=${item.revision.id}`}
              >
                시나리오 열기
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </PlatformTable>
  )
}
