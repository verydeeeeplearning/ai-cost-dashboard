# UXP-03~05 조회 계약과 구현·검증 상태

2026-10-13 작성했습니다. 최초 RED 작성 뒤 사용자가 저장 상한 48GiB와 전체 구현을 승인했습니다. 부모 담당자가 guard 안에서 실제 RED를 확인했고, 아래 계약의 제품 구현을 작성했습니다. 부모 담당자의 첫 GREEN은 [실행 로그](run-9f2dd06f-846c-47d0-8665-e6356c936655/green-api-01.log)에서 **44개 중 42개 통과·2개 실패**입니다. 이 작업자는 시험·DB·빌드·서버를 직접 실행하지 않았습니다. guard와 불변 문서 보호를 유지했습니다.

DTO는 `DecisionEvaluationOptionsDto`이며 `organizationId`, `dataMode`, `caseId`, `items`, `nextCursor`를 제공합니다. 항목은 계획 03의 필드를 그대로 따릅니다. `format`은 현재 세 문서 형식의 문자열 literal, `version`은 현재 지원 버전 1입니다. `sourceState: readable`은 접근 확인이며 추천·적격·승인이 아닙니다. 이름은 평가가 참조한 고정 개정에서 읽고 지문은 원래 저장 문서에서 읽습니다.

신규 저장소 port는 `listDecisionEvaluationOptions(scope, caseId, { caseRevisionId?, limit?, cursor? })`를 제안합니다. 반환값은 `{ items, nextCursor }`입니다. 내부 후보는 scope·id·caseRevisionId·createdAt·format·version만 제공합니다. raw 이름과 document를 HTTP에 보내지 않습니다. 미지원 후보도 먼저 읽어야 전체 실패 정책을 적용할 수 있으므로 SQL에서 세 형식만 골라 조용히 누락하지 않습니다.

cursor는 version 1·organizationId·dataMode·caseId·선택 caseRevisionId 또는 null·정렬 `createdAt_desc_id_desc`·마지막 createdAt/id를 묶습니다. DB 시각의 마이크로초를 잃지 않도록 내부 `createdAtKey`도 보존합니다. opaque base64url 직렬화와 엄격한 파싱을 사용하며 조직/모드/안건/개정/정렬 불일치는 `VALIDATION_FAILED`로 거절합니다. 기본 limit은 20, 최소 1, 최대 50이며 정수만 허용합니다. limit+1개를 읽고 `(created_at,id)`의 strict less-than 조건으로 다음 페이지를 읽습니다. createdAt 동률도 ID 내림차순으로 안정적으로 결정합니다. cursor 최대 길이는 2048입니다.

use-case는 `ReadDecisionEvaluationOptions.read(context, { scope, caseId, caseRevisionId?, limit?, cursor? })`를 제안합니다. 첫 snapshot에서 안건 현재 권리를 확인하고 후보를 읽습니다. 기존 `EnterpriseDecisions`의 legacy/workflow/supply-chain 전용 InSnapshot reader로 모든 대안과 원천의 권리를 확인합니다. 고정 개정의 이름·기간·통화를 투영하고 반환 직전 새 snapshot에서 동일한 참조를 다시 검사합니다. 누락/불일치 참조와 권리 회수는 전체 실패이며 허용된 다른 항목도 반환하지 않습니다.

HTTP factory는 `createDecisionEvaluationOptionsRoute(deps)` 단일 GET handler입니다. client는 기존 `EnterpriseDecisionApiClient.listEvaluationOptions(scope, caseId, options)`에 연결했습니다. Next GET wrapper와 composition의 `enterpriseDecisionEvaluationOptionsRoute`도 연결했습니다. 중복/알 수 없는 query는 400, 미지원 format/version은 기존 envelope의 422 `VALIDATION_FAILED`이며 일반 문구만 반환합니다. 내부 형식·이름·ID·순번·개수를 오류에 넣지 않습니다. 성공은 `private, no-store`이며 mutation·감사·멱등 기록을 만들지 않습니다.

시험 파일 네 개에 정상 demo/합성 customer, client 취소·한도, 고정 이름/지문, 세 형식의 전용 reader 호출, 반환 전 권리 회수, 미지원 형식/버전, scope/개정 불일치, 실제 DB read-only 경계, HTTP query 거절과 GET 무쓰기를 작성했습니다. 실제 SQL 25개 동률 자료의 20/5 페이지·전체 ID 대사·반복 결과·다른 문맥 cursor, 같은 안건의 실제 세 형식 저장/조회, 실제 비선택 대안 근거 회수와 평가·선택 테이블 불변도 첫 GREEN에서 통과했습니다. 정상 customer는 합성 시험이며 실제 고객 연결 검증이 아닙니다.

첫 GREEN의 두 실패는 미지원 레코드를 만들기 위한 시험 UPDATE가 `protect_enterprise_revision`에 막힌 것입니다. 제품 HTTP의 실패가 아니며 해당 보호를 약화하지 않았습니다. 시험 전용 DB의 형식 제약만 해제하고 새 unsupported 레코드를 INSERT하도록 바꿨습니다. 기존 저장 원문은 수정하지 않습니다. 이 두 수정과 새 마이크로초 cursor 시험은 재검증 전입니다. 실제 Next GET 도달·전체 품질·전체 78개 수용은 부모 통합 검증 범위이며 아직 완료로 기록하지 않습니다.
