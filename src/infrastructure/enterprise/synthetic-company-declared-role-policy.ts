import 'server-only'
import type { DecisionRolePhaseBinding } from '@/application/enterprise/dtos/decision-role-phase-binding'
/** 역할 ID에 대한 서버 회사 정책입니다. 단계 이름·공수·비율로 역할을 추론하지 않습니다. */
export function syntheticCompanyDeclaredRolePolicy(
  roleIds: readonly string[],
): DecisionRolePhaseBinding['phases'] | null {
  const roles = [...new Set(roleIds)].sort()
  if (roles.length === 2 && roles[0] === 'operator' && roles[1] === 'reviewer')
    return [
      { phase: 'review', roleId: 'reviewer' },
      { phase: 'accepted_adjustment', roleId: 'operator' },
      { phase: 'fallback', roleId: 'operator' },
      { phase: 'operations', roleId: 'operator' },
    ]
  if (roles.length === 1 && ['support-operator', 'operator'].includes(roles[0]!))
    return ['review', 'accepted_adjustment', 'fallback', 'operations'].map((phase) => ({
      phase: phase as DecisionRolePhaseBinding['phases'][number]['phase'],
      roleId: roles[0]!,
    }))
  return null
}
