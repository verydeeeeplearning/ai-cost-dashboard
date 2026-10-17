# 커버리지 실패의 읽기 전용 원인 조사

실행 `2f496a43-4dfc-4871-99e1-16eb758fcf60`의 coverage.log에서 공급망 고정 proof 시험2개와 검토 현금 투영 시험4개의 실패를 확인했습니다. **현재 후보는 시험 대역과 공개 호출 계약의 불일치입니다. 최종 stack/assertion은 아직 없어 원인을 확정하지 않습니다.** 전체 실행은 조사 시점에 진행 중입니다.

시험·서버·build를 새로 실행하거나 제품·시험·fixture를 수정하지 않았습니다. 성능 최적화·엔진 pin 갱신은 하지 않았습니다. 이 보고서만 작성합니다.

## 1. 검토 현금 투영4개

로그675행은 `test/unit/application/enterprise/decision-review-view.test.ts`의4개 실패를 기록합니다. 공통 진입 경로에서 다음 계약 불일치가 있습니다.

- 시험13~17행은 manage-decision-review 모듈 전체를 mock하며 `ManageDecisionReview` 클래스만 반환합니다.
- 현재 `read-decision-review.ts:20`은 같은 모듈의 `readDecisionReviewEvaluation` 함수도 import합니다. `project:125`와 `action:101`이 이를 호출합니다.
- 실제 함수는 `manage-decision-review.ts:43`에 있습니다. 이 legacy fixture에서는 `EnterpriseDecisions.readDecisionEvaluationInSnapshot`으로 위임하고 read/process 목적과 요청 문맥을 전달합니다.
- 시험에는 해당 EnterpriseDecisions 메서드의 대역이 이미 있습니다. 전체 모듈 mock이 실제 위임 함수까지 제거하므로 네 시험이 각자의 금액·권리 assertion에 도달하기 전에 공통 실패할 수 있습니다.

이 후보는 소스에서 직접 확인한 mock/export 불일치입니다. 최종 오류가 missing export인지 다른 초기화 오류인지 확인한 뒤 판단해야 합니다.

### 최소 시험 fixture 수정안

임의 helper를 새 mock 함수로 추가하지 않고 부분 mock으로 실제 export를 보존합니다.

```ts
vi.mock('@/application/enterprise/use-cases/manage-decision-review', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/application/enterprise/use-cases/manage-decision-review')>()
  return {
    ...actual,
    ManageDecisionReview: class {
      list = mocks.reviews
    },
  }
})
```

같은 의미의 importActual 방식도 가능합니다. ManageDecisionReview.list만 격리하고 실제 readDecisionReviewEvaluation이 기존 EnterpriseDecisions 대역으로 위임하게 합니다. helper의 권리·namespace 분기를 임의 구현하거나 삭제하지 않습니다.

원래 금액6100000·잔여의무2100000·승인FORBIDDEN, 다른 fingerprint 거절, 마지막 snapshot 시각의 만료 권리 차단, 기본 clock 재검사 assertion을 유지해야 합니다. 네 시험의 결과를 바꾸어 통과시키거나 실제 helper 자체를 무조건 성공으로 mock하면 원래 의미가 줄어듭니다.

## 2. 같은 RO의 공급망 고정 proof2개

로그632행은 `test/unit/infrastructure/db/supply-chain-fixed-proof-snapshot.test.ts`의2개 실패를 기록합니다.

- 시험34행의 database.execute는 모든 SQL에 평가 row 하나를 반환합니다.
- 시험40~42행은 `getAlternativeRevision`을 mock합니다.
- 실제 `enterprise-evaluation-repository.ts:176`의 validateSupplyChain은 `listAlternativeRevisions(record, caseRevisionId)`를 호출합니다. 이 메서드는 getAlternativeRevision으로 위임하지 않습니다.
- `decision-case-repository.ts:542`의 목록은 실제 alternative row와 component/classification/cost 자식 row를 읽어 검증합니다. 평가 row를 반환하는 범용 대역으로 이 목록을 해석하는 것은 계약에 맞지 않습니다. 예를 들어 alternative id 대신 평가 id가 들어오고 자식 관계 열도 없습니다.
- fixture의 canonical case는 uid(6)/uid(8)의 두 대안을 요구합니다. 목록 대역이 없으면 proof의 무결성 검사와 재현 횟수 assertion 전에 실패할 수 있습니다.

receipt/hash를 만드는 supply-chain-review와 공급망 입력 fixture, strict parser, registry도 읽었습니다. fixture의 engineArtifactHash는 대역용 값이며 재현 함수가 이미 spy 대상입니다. 현재 후보를 고치기 위해 엔진 pin이나 parser 무결성 조건을 바꿀 근거는 없습니다. 실제 stack이 parser 이전 실패를 보이면 그 원인을 먼저 대사해야 합니다.

### 최소 시험 fixture 수정안

실제로 호출하는 listAlternativeRevisions를 mock하고 정확한 scope·안건 개정에만 canonical 대안 둘을 반환합니다. 반환값은 `makeAlternative(6)`과 `makeAlternative(8)` 같은 도메인 대안 원문이며 DTO 변환과 canonical 비교는 실제 제품 경로에 맡깁니다.

목록 mock에서는 조직·dataMode와 caseRevisionId가 fixture의 값인지 확인합니다. 다른 scope/개정을 무조건 같은 목록으로 성공시키지 않습니다. 기존 getAlternativeRevision 대역이 더 이상 호출되지 않는다면 목록 대역으로 바꾸는 것만 필요합니다. schema/parser·validateSupplyChain·memoReadonlyFixedProof를 성공 대역으로 바꾸지 않습니다.

다음 원 assertion은 유지해야 합니다.

- 같은 RO의 동시·반복 읽기에서 reproduce/resultRead 각1회
- 첫 반환을 바꿔도 두 번째 반환과 다음 읽기의 원행 유지
- 새 snapshot에서 다시 proof, 명시 RO 밖의 쓰기 저장소에서 매번 proof
- 첫 caseRead 실패 후 실패 proof를 캐시하지 않고 재시도
- 같은 ID·주장 hash라도 변조한 원문은 새 snapshot에서 INTEGRITY_VIOLATION으로 거절

정확한 목록 spy의 호출 인자와 두 canonical 대안의 비교도 확인하면 fixture 수리가 원래 검증 의미를 보존했는지 판단할 수 있습니다.

## 3. 이번 UI 변경과의 관련성

현재 evaluation repository SHA-256은 `27a7d7ccbfaf2e8328ddb64c7d20366da2c7137be486fb6e294ff646f85613ed`입니다. UI baseline의 `cb1fa7527f6e5fac2a21578e98efde602f6b3cdd59176a69dd00db89ae8df8bb.bin`과 직접 비교했습니다.

**차이는 DTO의 type-only import와 새 listDecisionEvaluationOptions 메서드뿐입니다.** 기존 validateSupplyChain, getSupplyChainById, memoReadonlyFixedProof 연결은 기준선과 같습니다. 실패 시험은 새 목록 메서드를 호출하지 않습니다. 따라서 이 두 proof 실패를 새 UI 목록 구현의 회귀로 연결하는 직접 증거는 발견하지 못했습니다.

두 시험·review use-case/helper·RO 구현·strict schema·연결 fixture는 현재 UIX owned 목록에 없습니다. review use-case/helper와 두 시험·fixture의 정확한 UI 시작 전 copy는 baseline.json의 보존 목록에서 찾지 못했습니다. owned 목록 밖이라는 사실만으로 모든 파일이 그때와 동일하다고 보증하지 않습니다.

이전 full coverage19eb는 끝까지 통과한 실행이 아니고 두 시험 이름도 해당 로그에서 발견되지 않았습니다. 따라서 **“기존부터 실패하던 시험”으로 분류하거나 품질 실패에서 면제할 수 없습니다.** 현재 표현은 “이번 UI 변경과의 직접 관련성은 확인되지 않았고, 시험 대역의 계약 불일치가 유력한 후보”입니다.

## 4. 종료 뒤 확인할 최소 경계

현재 제품·시험 source 동결을 유지합니다. 전체 품질이 끝나면 부모가 실제 오류·stack·시험 이름을 위 두 후보와 비교하고 수리 범위를 결정해야 합니다.

실제 원인이 후보와 같으면 두 시험의 대역만 공개 호출 계약에 맞추는 수리가 우선입니다. 의미 있는 확인은 위2개+4개 원시험과 직접 관련된 실제 repository/view 회귀입니다. 이번 리뷰는 이 재실행을 수행·승인하지 않았습니다. 제품의 권리·hash·캐시·clock 계약을 약화하거나 성능/엔진 영역으로 확장할 이유는 없습니다.

최종 원인이 UI의 새 호출이나 공유 상태 변경으로 확인되면 해당 최소 생산 경계를 별도로 기록하고 실제 실패를 재현한 뒤 판단해야 합니다. 현재까지는 그런 생산 코드 수리 위치를 확정할 증거가 없습니다.

## 읽은 시점의 핵심 해시

- proof 시험: `b96923edf5a480fdc205ee2688ee48580fb1ab460412b57682ae21461f1efeef`
- review 시험: `ca361929c6eee3deda74be915ee83b7c3873f9e5b8d05b021d2415fb2c61c90c`
- read-decision-review: `f5d2625da99b4d5f1bd9eb747cf3adbe112089c437993216b85f168fb421ae16`
- manage-decision-review: `36586edb13722f237f7dd8fe60b7a016c4128131f549481cbbdc063795f23e65`
- readonly-query-snapshot: `6b81ed8bba62d759f072d17960954d4a0f593df91e7f7f550d1a424ed1caf43c`
- supply-chain-evaluation-schema: `caaef71e882a9419f8115ea1a34c55ceacf2a1568de3662632ccf7aab6fd0f75`

로그 경로는 `output/token-supply-chain-final-quality-20261013/native/2f496a43-4dfc-4871-99e1-16eb758fcf60/coverage.log`입니다. 진행 중 로그를 최종 exit·전체 통과 수·확정 stack의 근거로 사용하지 않습니다.

