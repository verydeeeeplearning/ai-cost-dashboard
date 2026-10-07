import { previewDemoTcCost } from './demo-tc-detail'
import { previewDemoTransition, previewDemoDemand, previewDemoRedeployment } from './demo-planning'
import { Decimal } from '@/domain/value-objects/decimal'
import type {
  DemoActualsKind,
  DemoActualsPreview,
  DemoWorkspaceCommand,
  DemoWorkspaceScope,
} from './dtos/demo-workspace'
import { DemoWorkspaceError } from './ports/demo-workspace-repository'
import { createDemoProduct } from './demo-economics'
export const DEMO_ACTUALS_FIXTURE = {
  billing: 'sourceRecordKey,value\ndemo-api-oct,2000000',
  labor: 'sourceRecordKey,value\ndemo-engineer-oct,72',
  quality: 'sourceRecordKey,value\ndemo-quality-assumed,90',
  revenue: 'sourceRecordKey,value\ndemo-product-revenue-assumed,18000000',
} as const
export function previewDemoActuals(kind: DemoActualsKind, sourceText: string): DemoActualsPreview {
  const rows: { sourceRecordKey: string; value: string }[] = [],
    errors: { row: number; message: string }[] = []
  let total = Decimal.ZERO
  const units = { billing: '원', labor: '시간', quality: '%', revenue: '원' }
  if (!(kind in units) || sourceText.length > 100000)
    throw new DemoWorkspaceError(
      'INVALID_INPUT',
      '자료 종류와 100,000자 이하의 합성 입력을 확인해 주세요.',
    )
  const lines = sourceText.trim().split(/\r?\n/)
  if (lines[0] !== 'sourceRecordKey,value')
    errors.push({ row: 1, message: '머리글은 sourceRecordKey,value여야 합니다.' })
  const keys = new Set<string>()
  for (const [index, line] of lines.slice(1).entries()) {
    const cells = line.split(','),
      key = cells[0]?.trim() ?? '',
      value = cells[1]?.trim() ?? ''
    try {
      if (
        cells.length !== 2 ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(key) ||
        keys.has(key) ||
        !/^\d{1,18}(\.\d{1,6})?$/.test(value)
      )
        throw new Error('row')
      const number = Decimal.parse(value)
      if (kind === 'quality' && number.compare(Decimal.fromInteger(100)) > 0)
        throw new Error('ratio')
      keys.add(key)
      rows.push({ sourceRecordKey: key, value: number.toString() })
      total = total.plus(number)
    } catch {
      errors.push({
        row: index + 2,
        message: '원천 키 중복·열 개수·0 이상의 숫자·품질 0~100%를 확인해 주세요.',
      })
    }
  }
  if (rows.length === 0 || rows.length > 1000 || (kind === 'quality' && rows.length !== 1))
    errors.push({
      row: 1,
      message: '1~1,000개의 유효 행이 필요합니다. 품질 합성 예시는 한 행만 사용합니다.',
    })
  return {
    measurementKind: kind,
    fixtureId: `DEMO-${kind}-2026-10-r1`,
    period: '2026-10',
    dataMode: 'demo',
    sourceText,
    rows,
    errors,
    total: total.toString(),
    unit: units[kind],
    claim: kind === 'billing' || kind === 'labor' ? 'partial' : 'assumed',
  }
}
export function validateDemoWorkspaceCommand(
  scope: DemoWorkspaceScope,
  command: DemoWorkspaceCommand,
): void {
  const fail = (text: string): never => {
    throw new DemoWorkspaceError('INVALID_INPUT', text)
  }
  if (!['B-CASH', 'P-PRODUCT', 'OPS-MONTH', 'CONTRACT-TRANSITION', 'TC-DETAIL'].includes(scope))
    throw new DemoWorkspaceError('UNSUPPORTED_SCOPE', '합성 시연 범위만 저장할 수 있습니다.')
  const exactKeys = (value: object, keys: readonly string[]) => {
    if (
      Object.keys(value).length !== keys.length ||
      Object.keys(value).some((key) => !keys.includes(key))
    )
      fail('허용되지 않은 시연 입력 필드가 있습니다.')
  }
  const allowed = {
    'B-CASH': ['actuals', 'measurement-plan', 'follow-up'],
    'P-PRODUCT': ['actuals', 'product', 'follow-up'],
    'OPS-MONTH': ['demand-policy', 'redeployment-event'],
    'CONTRACT-TRANSITION': ['contract-transition'],
    'TC-DETAIL': ['tc-review'],
  }
  if (!allowed[scope].includes(command.kind))
    throw new DemoWorkspaceError('UNSUPPORTED_SCOPE', '명령과 별도 합성 저장 범위가 다릅니다.')
  if (command.kind === 'tc-review') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data, ['preview', 'providerId', 'snapshotId'])
    exactKeys(command.data.preview.fields, [
      'basis',
      'labor',
      'training',
      'requests',
      'jointPercent',
      'retryPercent',
    ])
    if (
      !['DEMO-A', 'DEMO-B'].includes(command.data.providerId) ||
      command.data.snapshotId !== 'inferencex-2026-09-29' ||
      JSON.stringify(command.data.preview) !==
        JSON.stringify(previewDemoTcCost(command.data.preview.fields))
    )
      fail('동일한 합성 TC 미리보기·후보·공개 고정 참조가 필요합니다.')
  } else if (command.kind === 'contract-transition') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data.fields, [
      'transitionMonth',
      'termination',
      'renewal',
      'cancellationFee',
      'overlap',
    ])
    const preview = previewDemoTransition(command.data.fields)
    if (preview.status !== 'ready' || JSON.stringify(command.data) !== JSON.stringify(preview))
      fail('조건을 확인한 합성 전환 미리보기를 먼저 생성해 주세요.')
  } else if (command.kind === 'demand-policy') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data.fields, ['requested', 'limit', 'disposition', 'alternativeQuality'])
    if (JSON.stringify(command.data) !== JSON.stringify(previewDemoDemand(command.data.fields)))
      fail('수요 보존식을 검증한 미리보기가 필요합니다.')
  } else if (command.kind === 'redeployment-event') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data, [
      'id',
      'sourceService',
      'targetService',
      'roleId',
      'ownerRole',
      'completionRule',
      'minutes',
      'stage',
      'previousEventId',
      'evidenceRevisionId',
      'syntheticObservation',
    ])
    if (command.data.stage === 'planned') previewDemoRedeployment([command.data])
  } else if (command.kind === 'actuals') {
    exactKeys(command, ['kind', 'data', 'supersedesId', 'reason'])
    if ((command.data.measurementKind === 'revenue') !== (scope === 'P-PRODUCT'))
      throw new DemoWorkspaceError(
        'UNSUPPORTED_SCOPE',
        '청구·공수·품질과 상품 매출은 서로 다른 범위에 저장합니다.',
      )
    const recomputed = previewDemoActuals(command.data.measurementKind, command.data.sourceText)
    if (
      JSON.stringify(recomputed) !== JSON.stringify(command.data) ||
      recomputed.errors.length ||
      !command.reason.trim() ||
      command.reason.length > 1000
    )
      fail('검증된 합성 미리보기와 확정·정정 이유가 필요합니다.')
  } else if (command.kind === 'product') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data, [
      'price',
      'quantity',
      'totalCost',
      'included',
      'limit',
      'support',
      'refund',
      'quality',
    ])
    if (scope !== 'P-PRODUCT')
      throw new DemoWorkspaceError('UNSUPPORTED_SCOPE', '상품 조건은 별도 상품 범위에 저장합니다.')
    createDemoProduct(command.data)
    for (const [key, value] of Object.entries(command.data))
      if (typeof value !== 'string' || value.length > 1000) fail(`${key} 입력을 확인해 주세요.`)
    for (const field of ['included', 'limit'] as const)
      if (!/^\d{1,18}$/.test(command.data[field]))
        fail('포함량과 사용 한도는 0 이상의 정수로 입력해 주세요.')
    if (Decimal.parse(command.data.included).compare(Decimal.parse(command.data.limit)) > 0)
      fail('포함량은 사용 한도를 넘을 수 없습니다.')
  } else if (command.kind === 'measurement-plan') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data, ['firstCheck', 'ownerRole'])
    if (
      scope !== 'B-CASH' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(command.data.firstCheck) ||
      !Number.isFinite(Date.parse(command.data.firstCheck)) ||
      !command.data.ownerRole.trim() ||
      command.data.ownerRole.length > 200
    )
      fail('첫 확인일과 자료 담당 역할을 입력해 주세요.')
  } else if (command.kind === 'follow-up') {
    exactKeys(command, ['kind', 'data'])
    exactKeys(command.data, ['sourceDocumentId', 'reason'])
    if (!command.data.reason.trim() || command.data.reason.length > 1000)
      fail('후속 검토 이유를 입력해 주세요.')
  } else fail('지원하지 않는 합성 명령입니다.')
}

export function validateDemoWorkspaceHistory(commands: readonly DemoWorkspaceCommand[]): void {
  const events = commands.flatMap((c) => (c.kind === 'redeployment-event' ? [c.data] : []))
  previewDemoRedeployment(events)
}
