import type {
  DemoWorkspaceCommand,
  DemoWorkspaceScope,
  DemoWorkspaceState,
} from '../dtos/demo-workspace'
export interface DemoWorkspaceRepository {
  read(scope: DemoWorkspaceScope): Promise<DemoWorkspaceState>
  append(
    scope: DemoWorkspaceScope,
    command: DemoWorkspaceCommand,
    operationId: string,
    expectedGeneration: number,
  ): Promise<DemoWorkspaceState>
}
export class DemoWorkspaceError extends Error {
  constructor(
    readonly code:
      | 'CORRUPT_FORMAT'
      | 'STORAGE_UNAVAILABLE'
      | 'STALE_GENERATION'
      | 'IDEMPOTENCY_MISMATCH'
      | 'UNSUPPORTED_SCOPE'
      | 'DUPLICATE_SOURCE'
      | 'INVALID_INPUT',
    message: string,
  ) {
    super(message)
    this.name = 'DemoWorkspaceError'
  }
}
