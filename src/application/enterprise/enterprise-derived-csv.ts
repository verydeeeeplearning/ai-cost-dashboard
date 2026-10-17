import type { EnterpriseScope } from '@/domain/enterprise/context'
import { reviewCsvCell } from './use-cases/export-portfolio-review'
export interface EnterpriseDerivedCsvPin {
  readonly kind: string
  readonly id: string
  readonly payloadHash: string
}
/** 현재 권리를 통과한 고정 값만 직렬화합니다. 기존 보고서의 CSV escape를 재사용합니다. */
export function enterpriseDerivedCsv(input: {
  scope: EnterpriseScope
  view: 'followup' | 'commercial'
  pins: readonly EnterpriseDerivedCsvPin[]
  syntheticDependency: boolean
  fields: readonly (readonly [string, unknown])[]
}) {
  const rows: string[][] = [
    ['field', 'value'],
    ['format', 'ai-cost-dashboard/enterprise-derived-csv'],
    ['version', '1'],
    ['view', input.view],
    ['organizationId', input.scope.organizationId],
    ['dataMode', input.scope.dataMode],
    ['syntheticDependency', String(input.syntheticDependency)],
    ['outputPolicy', 'enterprise-review-output/1-full'],
    ...input.pins.map((pin) => ['sourcePin', JSON.stringify(pin)]),
    ...input.fields.map(([name, value]) => [
      name,
      typeof value === 'string' ? value : (JSON.stringify(value) ?? 'null'),
    ]),
  ]
  return rows.map((row) => row.map(reviewCsvCell).join(',')).join('\r\n') + '\r\n'
}
