import { describe, expect, it } from 'vitest'
import {
  sharedLedgerMatchesSelection,
  sharedLedgerScenario,
  sharedLedgerResultMatches,
} from '@/app/enterprise/server/shared-resource-native-selection'
import {
  sharedNative,
  nativeScenario,
  nativeDocument,
  nativeId,
} from '../../../support/enterprise-ui-native-selections'
describe('공유 원장 선택과 새 TC 고정 pin', () => {
  it('현재 선택의 배부·원천·경계와 다른 과거 원장을 새 TC 입력으로 선택하지 않는다', () => {
    const input = {
      allocationRevisionId: sharedNative.allocation.allocationRevisionId,
      boundaryRevisionId: sharedNative.boundary.id,
    }
    expect(
      sharedLedgerMatchesSelection(sharedNative, input, sharedNative.allocation.poolRevisionId),
    ).toBe(true)
    expect(
      sharedLedgerMatchesSelection(
        sharedNative,
        { ...input, allocationRevisionId: nativeId(899) },
        sharedNative.allocation.poolRevisionId,
      ),
    ).toBe(false)
    expect(sharedLedgerMatchesSelection(sharedNative, input, nativeId(898))).toBe(false)
    expect(
      sharedLedgerMatchesSelection(
        {
          ...sharedNative,
          revision: { ...sharedNative.revision, boundaryRevisionId: nativeId(897) },
        },
        input,
        sharedNative.allocation.poolRevisionId,
      ),
    ).toBe(false)
  })
  it('새 TC는 서버의 경계/원장 ID와 hash만 사용하고 실적·SLO를 자동 생성하지 않는다', () => {
    const scenario = sharedLedgerScenario(nativeScenario, sharedNative)
    expect(scenario.workloadSetId).toBe(nativeScenario.workloadSetId)
    expect(scenario.tca).toMatchObject({
      ledgerRevisionId: sharedNative.revision.id,
      ledgerHash: sharedNative.revision.payloadHash,
      boundaryRevisionId: sharedNative.boundary.id,
      boundaryHash: sharedNative.boundary.payloadHash,
      outcomeDefinitionRevisionId: null,
      outcome: { status: 'unknown', reasonCode: 'OUTCOME_NOT_MEASURED' },
    })
    expect(nativeScenario.tca.ledgerRevisionId).toBe(sharedNative.revision.id)
  })
  it('TC 응답의 scope·boundary·ledger와 manifest pin을 모두 대조한다', () => {
    expect(sharedLedgerResultMatches(nativeDocument, sharedNative)).toBe(true)
    expect(
      sharedLedgerResultMatches(
        {
          ...nativeDocument,
          scenario: {
            ...nativeScenario,
            tca: { ...nativeScenario.tca, boundaryHash: 'b'.repeat(64) },
          },
        },
        sharedNative,
      ),
    ).toBe(false)
    expect(
      sharedLedgerResultMatches(
        {
          ...nativeDocument,
          scenario: {
            ...nativeScenario,
            tca: { ...nativeScenario.tca, organizationId: nativeId(899) },
          },
        },
        sharedNative,
      ),
    ).toBe(false)
    expect(
      sharedLedgerResultMatches(
        {
          ...nativeDocument,
          inputManifest: { ...nativeDocument.inputManifest, ledgerRevisionId: nativeId(898) },
        },
        sharedNative,
      ),
    ).toBe(false)
  })
})
