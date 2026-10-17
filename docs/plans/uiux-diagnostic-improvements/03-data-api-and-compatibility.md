# 조회·API·호환·권한 상세 계약

## 1. 기존 계약과 부족한 연결

| 현재 위치 | 실제로 제공하는 기능 | 이번 용도와 제한 |
| --- | --- | --- |
| `enterprise-decision-api-client.ts:94` list/read | 안건 목록, 지정 개정의 안건·대안입니다. | 이름·기간·대안 개정을 읽습니다. 목록 limit 기본20/최대99와 scope cursor를 유지합니다. |
| 같은 client의 readEvaluation | legacy 평가 단건입니다. | 모든 형식을 읽는 공통 목록으로 쓰지 않습니다. |
| `decision-workspace-api-client.ts:18`, `:76` | supply-chain/workflow view 단건입니다. | 선택 후 실제 고정 평가와 권리를 확인하는 기존 경로입니다. |
| `enterprise-evaluation-repository.ts:28` | legacy 개정별, workflow/supply-chain 안건별 목록입니다. | 기존 저장 자료는 있지만 현재 port에는 안정적인 cursor가 없습니다. |
| `read-decision-analysis-status.ts:54` | 이미 알고 있는 평가를 기준으로 이전 최대20개 workflow 평가입니다. | 일반 목록·전체 평가 탐색에 사용하지 않습니다. |
| `decision-portfolio-api-client.ts:12` | X01 조합 평가 조회·명시 선택·비교·다음 목록입니다. | 기존 endpoint를 확장합니다. 새 조합 계산 API를 만들지 않습니다. |
| `investments.ts:450` loadPortfolioInputs | legacy/workflow/supply-chain 참조를 검사합니다. | 기존 4개 참조·모든 의존 자료·TCA 접근 검사를 보존합니다. |

표의 경로는 client=`src/infrastructure/api-client`, repository port=`src/application/enterprise/ports`, use-case=`src/application/enterprise/use-cases` 아래입니다. 실제 HTTP factory는 `src/infrastructure/http/routes/enterprise-decisions-api.ts:180`과 `enterprise-decision-portfolio-api.ts:10`입니다.

## 2. 제안하는 고정 평가 선택 목록 API

다음은 **신규 제안이며 기존 endpoint가 아닙니다.** UXP-03에서 계약과 이름을 고정한 뒤 UXP-05에서 연결합니다.

```text
GET /api/organizations/{organizationId}/enterprise/decision-cases/{caseId}/evaluation-options
    ?dataMode=demo|customer
    &caseRevisionId=<선택적 고정 개정>
    &limit=<1..50, 기본20 제안>
    &cursor=<opaque, 최대2048 제안>
```

세 format의 평가를 하나의 생성 시각 내림차순·ID 내림차순 목록으로 읽습니다. 안건 개정 필터가 없으면 권한 있는 해당 안건의 고정 평가를 탐색합니다. 필터가 있으면 해당 개정만 반환합니다. cursor는 version·organizationId·dataMode·caseId·caseRevisionId·정렬·마지막 createdAt/id를 묶고, 다른 문맥·중복 query·유효하지 않은 값을 거부합니다. 이름 검색·외부 고객 연결은 추가하지 않습니다.

표시 DTO 제안은 다음과 같습니다. exact 타입명·파일명은 신규 제안입니다.

```text
DecisionEvaluationOptionsDto
  scope: organizationId, dataMode
  caseId
  items[]
    evaluationRunId, evaluationFingerprint
    format, version, engineVersion, createdAt
    caseRevisionId, caseName, period, currency
    alternatives[]
      alternativeRevisionId, alternativeName, period
    sourceState: readable
  nextCursor: string | null
```

`readable`은 그 시점에 참조를 읽을 수 있다는 뜻입니다. 적격·추천·투자 승인 여부를 뜻하지 않습니다. 기간·통화가 조합과 다를 때 이름만으로 숨기거나 승인하지 않고 기존 preview/저장 검증의 이유를 유지합니다.

지원 형식·버전은 기존 legacy/workflow/supply-chain reader가 안전하게 해석할 수 있는 명시적 allowlist를 사용합니다. 현재 페이지 후보에서 미지원 format/version을 발견하고 의존 권리를 안전하게 검사할 수 없으면 목록 전체를 실패시킵니다. 새 API의 응답 제안은 기존 오류 envelope의 `422 VALIDATION_FAILED`이며 ‘자료 형식을 확인할 수 없어 목록을 제공하지 못했습니다.’라는 일반 문구만 반환합니다. 미지원 항목의 이름·ID·순번·개수·raw format은 반환하지 않습니다. 안건 자체의 현재 권리는 이 처리 전에 검사합니다. 미지원 항목을 조용히 누락해 전체 목록인 것처럼 표시하거나 제한 항목으로 존재를 노출하지 않습니다.

### 2.1 목록을 만드는 계층

- **Application:** `decision-evaluation-options` DTO와 `read-decision-evaluation-options` use-case를 제안합니다. 기존 port로 고정 개정·평가·권리를 읽고 허용된 표시값만 반환합니다. DB 패키지를 가져오지 않습니다.
- **Port와 DB adapter:** 기존 evaluation repository에 안건·선택 개정·세 format을 안정적으로 페이지 처리하는 읽기 메서드를 추가하는 안입니다. `src/application/enterprise/ports/enterprise-unit-of-work.ts`의 `EnterpriseReadPorts.evaluations` Pick에도 필요한 읽기 메서드만 추가합니다. 기존 세 메서드의 상한 결과를 브라우저에서 합쳐 가짜 cursor를 만들지 않습니다. 동률 createdAt에도 ID로 순서를 결정합니다.
- **HTTP와 client:** 전용 query schema·factory와 얇은 Next GET wrapper, EnterpriseDecisionApiClient의 새 읽기 메서드를 제안합니다. `src/infrastructure/http/routes/enterprise-composition.ts`의 factory 연결도 통합합니다. 실제 route 구조·설치된 Next 가이드를 읽고 파일 경로를 확정합니다. private/no-store와 cancellation을 유지하며 factory 단독 시험과 실제 Next GET 도달을 둘 다 확인합니다.
- **UI:** app 계층이 client 호출·scope·취소·정합을 소유합니다. presentation은 options·status·onChange를 받아 선택 화면만 렌더링합니다. 도메인은 변경하지 않습니다.

새 컬럼·테이블을 기본 요구로 두지 않습니다. existing DB adapter의 query 확장으로 안정적인 페이지 처리가 가능함을 먼저 확인합니다. 자료가 없다는 이유로 평가 document·engineVersion·fingerprint를 재작성하지 않습니다.

### 2.2 권한·읽기 일관성

조회 시작, 각 고정 평가의 참조, 반환 전 snapshot에서 현재 권리를 검사합니다. 평가가 참조한 안건의 모든 대안 근거와 목표에 대한 기존 검사를 약화하지 않습니다. 사용자에게 보일 이름도 파생 자료이며 권한 대상입니다. 선택한 대안만 확인하고 다른 의존 자료의 회수를 무시하지 않습니다.

권리 검사 실패는 기존 GET 의미에 맞춰 전체 요청을 실패시키는 방식을 우선합니다. 기존 계약에 없는 조용한 부분 필터를 새로 도입하지 않습니다. 거부와 빈 목록을 구분하되 허용되지 않은 항목의 존재·개수를 노출하지 않습니다. GET은 preview·고정·선택·감사 사건을 새로 만들지 않는 읽기입니다. 실제 SQL/HTTP 시험에서 관련 테이블 전후와 호출 결과를 확인합니다.

## 3. 세 평가 형식의 호환

| 형식 | 재사용할 사실 | 반드시 검사할 것 |
| --- | --- | --- |
| legacy | 고정 caseRevision, result와 document fingerprint입니다. | 대안이 해당 고정 평가·개정에 포함되는지와 현재 접근입니다. |
| workflow | 고정 manifest와 workspace view입니다. | 기존 TCA 원천·대안 근거·현재 권리와 형식 버전입니다. |
| supply-chain | 전용 stored evaluation·comparison projection입니다. | 전용 읽기 검사, source manifest·projection·fingerprint·현재 권리입니다. |

하나의 legacy 단건 endpoint를 세 형식에 공통으로 호출하지 않습니다. 선택 목록과 저장 소비자의 형식 해석이 같아야 합니다. 서명·지문은 서버 저장 원문을 읽으며 브라우저에서 이름으로 다시 계산하지 않습니다. 현재/과거 계산 archive는 변경하지 않습니다. 새 읽기 표시 코드가 계산 source manifest에 포함되는지 확인하고 포함되면 engine 코드를 고치기보다 표시 전용 경계로 분리합니다.

## 4. S 후보 저장 payload와 상태

기존 `PortfolioChoice`의 핵심 참조는 `caseRevisionId`, `alternativeRevisionId`, `evaluationRunId`, `evaluationFingerprint`입니다. selector는 같은 네 값을 하나의 검증된 선택으로 채웁니다. `id`, startsAt/readyAt, scale, laborRoleId, required, dependsOnChoiceIds, exclusiveGroupId, resourceUsageRevisionIds는 기존 계약을 유지합니다.

새 임시 행은 UI 편집 모델로 표현하고 완성 전에는 도메인 payload로 전송하지 않습니다. 다른 후보의 ID·지문·의존을 무조건 복제하지 않습니다. candidate를 바꾸면 참조 네 개를 원자적으로 교체하고 이전 preview와 관련 확인 상태를 무효화합니다. 대안 교체 후 `resourceUsageRevisionIds`의 소속·유효성을 확인할 수 없거나 맞지 않으면 해당 후보의 저장을 차단하고 수정 사유를 표시합니다. 이미 고정된 평가 document는 유지합니다. `src/domain/enterprise/portfolio.ts`는 읽기·계약 확인 대상이며 수정 대상이 아닙니다. 불완전 후보 모델과 `PortfolioChoice` 변환은 UI/application 경계에서 처리합니다.

고정 저장 `{revisionId, expectedGeneration, previewFingerprint}`와 선택 기록 `{evaluationRunId, fingerprint, reason, expectedCurrentDecisionId, disposition, followUpConditions}`는 바꾸지 않습니다. 기존 멱등 키와 결과 미확정 재전송 정책을 유지합니다. 선택 목록의 GET 성공은 이후 저장 권한 보증이 아니므로 저장 직전 서버의 기존 재검사를 계속 수행합니다.

## 5. X01 이름 표시의 최소 투영 확장

기존 `DecisionPortfolioView` 목록 항목에 UI 표시용 `label` 또는 구조화된 `display`를 추가하는 안을 제안합니다. 필드는 고정 조합 이름, 평가 기간·통화, 고정 개정의 구분, 저장 시각과 확인 가능한 후보 수 정도로 제한합니다. 이름의 원본은 선택 evaluation의 portfolioRevision입니다. 선택 상세의 안건·대안 이름도 choice가 참조한 caseRevision/alternativeRevision에서 읽습니다.

불변 document 안에 UI 이름을 삽입하지 않습니다. 기존 document fingerprint가 바뀌면 실패입니다. 현재 목록이 수행하는 모든 평가의 `readEvaluationInSnapshot` 권리 검사를 생략하지 않습니다. 목록 밖 선택·비교, 같은 ID의 다른 지문 거부, scope/session remount, 늦은 응답 무시를 그대로 둡니다.

표시 정보가 legacy 자료에 없으면 ‘고정 평가 · 확인 가능한 기간/저장 시각’처럼 실제 값만 보이고 원인 없는 이름을 생성하지 않습니다. 현재 조합의 다른 개정 이름을 과거 이름처럼 대체하지 않습니다.

## 6. 계약 검증 목록

정상 세 형식, 정상 demo와 합성 customer 모드, 빈 목록, 21개 이상 목록, 같은 createdAt의 다른 ID, 잘못된 cursor·조직·안건·개정과 요청 mode/참조 mode 불일치, 삭제/누락 참조, 미지원 format/version의 전체 요청 실패, 목록 처리 중 권리 회수, 선택 후 제출 전 회수, 같은 ID/다른 지문, 과거 이름 변경, 비선택 대안의 근거 회수, GET 무쓰기, 반복 GET의 같은 고정값을 확인합니다. 합성 customer fixture의 정상 결과를 실제 고객 연결 완료라고 기록하지 않습니다. 이름만 길거나 중복되어도 실제 참조가 바뀌면 안 됩니다. 구체적 기준과 시험 연결은 작업 카드 UXP-03~08과 acceptance.json을 따릅니다.
