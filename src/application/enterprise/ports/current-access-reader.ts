import type { EnterpriseDataReference } from '@/application/enterprise/access'
import type { Actor } from '@/domain/platform/access/authorize'
import type { PlatformAction } from '@/domain/platform/access/required-permission'

export interface EnterpriseCurrentAccessRequest {
  readonly actor: Actor
  readonly organizationId: string
  readonly action: PlatformAction
  readonly references?: readonly EnterpriseDataReference[]
}

export type EnterpriseCurrentActor = Extract<Actor, { kind: 'user' }>

/**
 * 현재 DB의 사용자·활성 자격을 확인하며 전달받은 actor의 roles는 사용하지 않습니다.
 * 오래된 read snapshot에서 조회한 자격은 응답 직전의 현재 권한을 보장하지 않습니다.
 * 민감 응답·다운로드·성공 재전송 전에 새 읽기 범위에서 다시 확인해야 합니다.
 */
export interface EnterpriseCurrentReadAccessReader {
  requireReadAccess(request: EnterpriseCurrentAccessRequest): Promise<EnterpriseCurrentActor>
}

/** read/write transaction에서 사용자 → 조직 → 자격을 잠그고 자료 권한 교집합을 확인합니다. */
export interface EnterpriseCurrentWriteAccessReader extends EnterpriseCurrentReadAccessReader {
  requireWriteAccess(request: EnterpriseCurrentAccessRequest): Promise<EnterpriseCurrentActor>
}
