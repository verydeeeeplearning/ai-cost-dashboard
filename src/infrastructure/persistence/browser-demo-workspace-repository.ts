import type { Hasher } from '@/application/ports/hasher'
import type {
  DemoWorkspaceCommand,
  DemoWorkspaceScope,
  DemoWorkspaceState,
} from '@/application/enterprise/dtos/demo-workspace'
import {
  DemoWorkspaceError,
  type DemoWorkspaceRepository,
} from '@/application/enterprise/ports/demo-workspace-repository'
import {
  validateDemoWorkspaceCommand,
  validateDemoWorkspaceHistory,
} from '@/application/enterprise/demo-observations'
import {
  BrowserDemoHasher,
  type DemoBrowserLock,
  type DemoBrowserStorage,
} from './browser-demo-review-repository'
const keyOf = (scope: DemoWorkspaceScope) => `ai-cost-dashboard:browser-demo-workspace:v1:${scope}`
export class BrowserDemoWorkspaceRepository implements DemoWorkspaceRepository {
  private readonly storage: () => DemoBrowserStorage
  private readonly hasher: Hasher
  private readonly lock: DemoBrowserLock
  constructor(
    options: { storage?: () => DemoBrowserStorage; hasher?: Hasher; lock?: DemoBrowserLock } = {},
  ) {
    this.storage = options.storage ?? (() => window.localStorage)
    this.hasher = options.hasher ?? new BrowserDemoHasher()
    this.lock = options.lock ?? {
      run: async (name, work) => {
        if (!navigator.locks)
          throw new DemoWorkspaceError(
            'STORAGE_UNAVAILABLE',
            '브라우저 동시 저장 잠금을 사용할 수 없습니다. 입력은 유지됩니다.',
          )
        return navigator.locks.request(name, work)
      },
    }
  }
  async read(scope: DemoWorkspaceScope): Promise<DemoWorkspaceState> {
    if (!['B-CASH', 'P-PRODUCT', 'OPS-MONTH', 'CONTRACT-TRANSITION', 'TC-DETAIL'].includes(scope))
      throw new DemoWorkspaceError('UNSUPPORTED_SCOPE', '합성 범위만 읽을 수 있습니다.')
    let raw: string | null
    try {
      raw = this.storage().getItem(keyOf(scope))
    } catch {
      throw new DemoWorkspaceError(
        'STORAGE_UNAVAILABLE',
        '브라우저 기록을 읽지 못했습니다. 입력은 유지됩니다.',
      )
    }
    if (raw === null)
      return {
        format: 'ai-cost-dashboard/browser-demo-workspace',
        version: 1,
        scope,
        generation: 0,
        documents: [],
      }
    try {
      if (raw.length > 1000000) throw new Error('limit')
      const state: DemoWorkspaceState = JSON.parse(raw)
      if (
        state.format !== 'ai-cost-dashboard/browser-demo-workspace' ||
        state.version !== 1 ||
        state.scope !== scope ||
        !Number.isSafeInteger(state.generation) ||
        state.generation !== state.documents.length ||
        state.documents.length > 100
      )
        throw new Error('format')
      const heads = new Map<string, string>(),
        confirmed = new Set<string>()
      const ids = new Set<string>(),
        operations = new Set<string>()
      for (const document of state.documents) {
        validateDemoWorkspaceCommand(scope, document.command)
        if (
          typeof document.id !== 'string' ||
          typeof document.operationId !== 'string' ||
          !Number.isFinite(Date.parse(document.savedAt)) ||
          ids.has(document.id) ||
          operations.has(document.operationId) ||
          (await this.hasher.sha256Hex(JSON.stringify(document.command))) !== document.fingerprint
        )
          throw new Error('document')
        const { documentHash, ...body } = document
        if ((await this.hasher.sha256Hex(JSON.stringify(body))) !== documentHash)
          throw new Error('documentHash')
        if (document.command.kind === 'actuals') {
          if (
            document.command.supersedesId !==
            (heads.get(document.command.data.measurementKind) ?? null)
          )
            throw new Error('lineage')
          heads.set(document.command.data.measurementKind, document.id)
          confirmed.add(document.id)
        }
        if (
          document.command.kind === 'follow-up' &&
          !confirmed.has(document.command.data.sourceDocumentId)
        )
          throw new Error('source')
        ids.add(document.id)
        operations.add(document.operationId)
      }
      validateDemoWorkspaceHistory(state.documents.map((d) => d.command))
      return structuredClone(state)
    } catch {
      throw new DemoWorkspaceError(
        'CORRUPT_FORMAT',
        '브라우저 기록의 형식·합성 범위·고정 결과를 확인할 수 없습니다. 자동 초기화하지 않습니다.',
      )
    }
  }
  async append(
    scope: DemoWorkspaceScope,
    command: DemoWorkspaceCommand,
    operationId: string,
    expectedGeneration: number,
  ): Promise<DemoWorkspaceState> {
    validateDemoWorkspaceCommand(scope, command)
    return this.lock.run(keyOf(scope), async () => {
      const current = await this.read(scope),
        fingerprint = await this.hasher.sha256Hex(JSON.stringify(command)),
        existing = current.documents.find((item) => item.operationId === operationId)
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw new DemoWorkspaceError(
            'IDEMPOTENCY_MISMATCH',
            '같은 요청의 입력이 바뀌었습니다. 새 동작으로 저장해 주세요.',
          )
        return current
      }
      if (current.generation !== expectedGeneration)
        throw new DemoWorkspaceError(
          'STALE_GENERATION',
          '다른 탭의 기록이 먼저 저장됐습니다. 현재 초안을 유지하고 최신 기록을 다시 조회해 주세요.',
        )
      if (current.documents.length >= 100)
        throw new DemoWorkspaceError('INVALID_INPUT', '시연 기록은 범위별 100개까지 저장합니다.')
      if (command.kind === 'actuals') {
        const revisions = current.documents.filter(
            (item) =>
              item.command.kind === 'actuals' &&
              item.command.data.measurementKind === command.data.measurementKind,
          ),
          head = revisions.at(-1)
        if ((head?.id ?? null) !== command.supersedesId)
          throw new DemoWorkspaceError(
            head ? 'DUPLICATE_SOURCE' : 'INVALID_INPUT',
            '이미 확정된 자료가 있습니다. 현재 개정을 대상으로 정정해 주세요.',
          )
      }
      if (
        command.kind === 'follow-up' &&
        !current.documents.some(
          (item) => item.id === command.data.sourceDocumentId && item.command.kind === 'actuals',
        )
      )
        throw new DemoWorkspaceError('INVALID_INPUT', '확정된 합성 자료를 먼저 선택해 주세요.')
      validateDemoWorkspaceHistory([...current.documents.map((d) => d.command), command])
      const body = {
        id: crypto.randomUUID(),
        operationId,
        savedAt: new Date().toISOString(),
        command: structuredClone(command),
        fingerprint,
      }
      const documentHash = await this.hasher.sha256Hex(JSON.stringify(body))
      const state: DemoWorkspaceState = {
        ...current,
        generation: current.generation + 1,
        documents: [...current.documents, { ...body, documentHash }],
      }
      const raw = JSON.stringify(state)
      if (raw.length > 1000000)
        throw new DemoWorkspaceError('INVALID_INPUT', '시연 기록의 1,000,000자 제한을 넘었습니다.')
      try {
        this.storage().setItem(keyOf(scope), raw)
      } catch {
        throw new DemoWorkspaceError(
          'STORAGE_UNAVAILABLE',
          '브라우저 저장에 실패했습니다. 입력과 미리보기는 유지됩니다.',
        )
      }
      return structuredClone(state)
    })
  }
}
