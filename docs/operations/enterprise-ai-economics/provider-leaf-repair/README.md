# 공급자 P04/P05 최소 수리

기준선은 `f46b7eba7337c0dfe0aa45f7e7f40159a3577152`입니다. 예약된 제품 파일2개만 수정했습니다. 이전42개 검증파일과 과거RED 보고·로그는 그대로이며 [원래 provider 보고](../evidence-acceptance-v1-v2-followup/provider-findings.md)는 당시 기준선의 기록입니다.

## 변경 행동

- `src/domain/enterprise/decision-evaluation.ts comparison()`: provider 안건에서 기존 supportPlan/includedServiceIds 가정 문장이 다르면 different, 누락·중복·명시적 미확인이면 unknown입니다. 기존 gate가 fullTca/directCostComparison을 차단합니다. 같은 명시 범위는 assumed 양성 비교를 유지하고 금액·근거를 지우지 않습니다. 비provider 안건에는 새필드를 요구하지 않습니다.
- `src/infrastructure/db/repositories/enterprise-commercial-contract-repository.ts evidence(value,writing)`: quote 쓰기·새채택은 같은org/mode commercial_contract 근거를 요구하며 기존 canonical source/capture/rights/evidence/applicability/target 검증을 통과해야 합니다. public calculator만 있으면 VALIDATION_FAILED이고 업무·감사행이 늘지 않습니다. hypothesis는 허용하고 executed의 기존 엄격한 조건은 유지합니다. writing=false의 과거reader는 변경하지 않았습니다.

P05 시험은 이번 지시의 명시적 거절 정책에 맞춰 silent hypothesis 저장 대신 VALIDATION_FAILED와 identity/revision/ref/cash/audit 무증가를 검사합니다. quote 허용이라는 기존 반례를 완화한 것이 아닙니다. P04 RED assertion은 그대로입니다.

## 검증

**owning6파일36시험 + 관련6파일17시험 =53 PASS/0FAIL**입니다. 원래 provider8개 전체는8PASS입니다. 같은지원 범위, 단일지원/포함서비스 차이, 누락/중복/미확인, 정상org quote, current process권리회수, source철회, missingfixedbinding, legacypublic-only quote의 고정값·hash 불변 읽기를 확인했습니다.

마지막에는 실제application 조회를 강화해 같은3개시험도 재검증PASS했습니다(owning36개 중3개이며 중복합산하지 않습니다).

과거public-only quote fixture는 격리 실제PGlite의 불변row로 구성하고 제약을 끄지 않았습니다. 고정조회는 같은payload/hash를 반환하고 새채택은 거절합니다. 기존 정상org quote는 실제E02 사슬로 저장됩니다. 공백문장은 기존 엄격입력검증에서 먼저 거절되므로 추가시험의 최초 기대를 InvalidInputError로 정정했습니다. 최초35PASS/fixture1FAIL도 보존했습니다.

전체typecheck, 변경5TS ESLint warning/error0, format, architecture1544modules7778deps, db:check141tables/no-drift 모두PASS입니다. [verification-results.json](verification-results.json)에 exact 명령·case·응답·행수가 있고 [artifact-manifest.json](artifact-manifest.json)은 모든 변경파일과raw증거 SHA/Gitblob을 고정합니다.

실제 제품domain/application/UoW/repository/migration과 격리PGlite를 실행했습니다. 고정GPU price 공개번들은 수정하지 않았고 조직/actor/고객형입력/원문/quote/권리는 합성입니다. 실제customer API/운영DB/외부발송/모델호출은 없습니다.

## 통합 경계

27개worktree의 시작·종료확인에서 예약2파일의 다른담당 미커밋 변경은 없었습니다. commonUoW/auth/권리6경로/DTO/schema/SQL/bridge/billing소비/presentation/공식원장은 수정하지 않았습니다. 통합본의 최신공통수리 적용 후 별도재검증은 부모 소유입니다.

P01/P02/P03/P06의 공급상품·독립가격·평가적용·manifest 모델 공백은 남습니다. 실제ranking UI를 구현하거나검증했다고 주장하지 않습니다. 이번결과는 P04/P05의 확인한반례와명시한gate/쓰기경계 수리입니다.

raw byte를 전역formatter가 바꾸지 않도록 공통owner에게 다음 .prettierignore 한 줄을 제안합니다:

```gitignore
docs/operations/enterprise-ai-economics/provider-leaf-repair/evidence/
```
