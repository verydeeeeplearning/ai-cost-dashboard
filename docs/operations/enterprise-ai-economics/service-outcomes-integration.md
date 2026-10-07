# 서비스 결과 정의·요구 조건·활성화 서버 연결

`ServiceOutcomes`와 strict HTTP factory로 결과 정의 및 품질 요구 조건의 불변 개정을 저장·조회합니다. 서버가 ID/clock/actor/revisionNo/hash를 부여하며 parentRevisionId만 기대 참조로 받습니다. 같은 org/mode/service의 최신 부모 개정만 저장할 수 있습니다. repository는 service identity에 의미값을 유지하는 row-version guard를 적용하고 부모와 revisionNo를 대사합니다. 별도 head나 이력 덮어쓰기를 만들지 않습니다.

POST `/api/organizations/{organizationId}/enterprise/services/{serviceId}/outcomes` body는 `{dataMode,kind:'outcome_definition'|'requirement',fields,parentRevisionId:null|UUID}`입니다. GET `.../outcomes/{revisionId}?dataMode=demo&kind=...`는 고정 개정을 읽으며 현재 measurement 접근을 다시 확인합니다. 생성·replay 모두 현재 measurement.manage 역할과 조직·자료 접근을 확인합니다. 신규 audit 두 action은 serviceId/revisionId/generation/dataMode만 같은 transaction에 기록하며 본문을 저장하지 않습니다. 감사 실패는 INTEGRITY_VIOLATION으로 전체 rollback합니다.

기존 service revise는 optional lifecycleState/outcomeDefinitionRevisionIds/requirementRevisionId를 받아 명시적으로 고정 정의·요구 조건을 채택합니다. 생략한 필드는 기존 개정을 유지합니다. active에는 complete 정의와 요구 조건이 필요하며 현재 head/CAS를 확인합니다. 정의 정정이 과거 service head·계산·측정에 소급되지 않습니다. create의 기본 proposed 흐름과 기존 JSON에는 빈 새 필드를 주입하지 않습니다.

처음 실제 HTTP RED는 정의·요구 저장 후 active 개정의 감사 whitelist가 새필드3개를 거부하여422였습니다(3파일14시험 중1fail/13pass). whitelist를 정확한필드명으로 확장하고 action표시를 추가한 후 동일시험14개PASS(14.89초), 이후typecheck와TCartifactcheckPASS입니다. 새4시험은 활성화·정정·이전고정조회/오래된부모·미완성활성화·metadata위조/역할회수replay·조직격리/등록감사SQL실패롤백을 actual migratedPGlite/제품UoW에서 실행합니다. source·actor·업무는 합성 demo fixture입니다.

E03-1 전체 완료 주장은 아닙니다. 프로젝트업무UUID/분할·미배분 명령, 운영모델 채택, 조직 단위 mock/참조, 실제 S03저장재방문/API 여정, PG두session동시성은 후속입니다. 실제 고객·신규인증은 승인범위 밖입니다.


후속 기존Result1/2 schema·decisionscenario계약과 실제E02/관측교차 회귀는3파일44시험PASS, exit0,129.94초입니다(2026-10-07 22:49:34 KST=13:49:34UTC). 변경ESLint warning0 및arch1427modules7095deps도통과했습니다. TCsourceartifact49파일해시는변경되지않았습니다.
