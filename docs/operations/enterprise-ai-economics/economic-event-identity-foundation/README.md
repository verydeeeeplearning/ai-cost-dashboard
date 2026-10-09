# 동일 사건 식별 계약의 선행 구현

기존 원문 T10/EE-CALC-02를 보존합니다. [acceptance-task-map](../../../plans/enterprise-ai-economics/acceptance-task-map.csv)와 [원장 설계 §8](../../../design/tca-clustermax/02-tca-ledger.md)은 유사 금액의 자동 삭제를 금지하고 경제 사건·기간·계약의 대응 근거를 요구합니다.

새 도메인 source-event-identity.ts와 애플리케이션 fixed-economic-events.ts는 mapped-economic-event/1 계약을 구현했습니다. 기존 mapping의 명시 사건 값이 UUID이면 현재 선택한 고정 계획 행의 UUID·hash를 대사합니다. 포함 GPU와 부모가 같은 사건이면 UUID를 복제하지 않습니다. 과금 기간/성분이 다른 고정 참조를 거부합니다.

text alias이면 org/mode/service/provider/account/정확 기간/charge·tax·credit·refund를 포함한 서버 hash로 안정 UUID를 만듭니다. 금액·원문 hash·batch·mapping ID는 사건 identity로 쓰지 않으므로 합성 청구 정정이나 같은 alias의 다른 매핑에서 사건이 변하지 않습니다. text alias는 명시 가정이며 자료의 실측/실청구로 승격하지 않습니다. 공개 자료와 실제 고객은 이 시험에 없습니다.

## 현재 증거

node 단위7개 PASS, 추가 source/test scoped ESLint0warning 및 format 검사와 typecheck 결과를 proof-manifest에 연결합니다. 최초 신규 module 부재 RED와 잘못된 시험 import 경로의 중간 실패도 원자료에 남았습니다. 중간 파일 green.log라는 이름은 명령 의도 이름이며 실제로 exit1입니다. GREEN은 green-final.log만 사용합니다. DB 생성·새 build·전체 suite를 실행하지 않았습니다.

## 다음 공통 조립

현재 source는 저장 use-case에 연결하지 않은 계약 선행입니다. 임의로 기존 v1 billing binding을 재해석하면 과거 event UUID와 문서가 변하므로 금지합니다. 새 materialization 버전/정책을 구분해 identity proof를 저장하고 strict reader+append migration에서 실제 fixed mapping/plan refs와 서버 UUID를 대사해야 합니다. schema index/journal/backup/composition은 통합 owner가 소유합니다. 기존 v1 archive는 그대로 복원합니다.

그 뒤 실제 MaterializeBillingLedger와 generic TC write/read에서 projection·청구·포함 GPU가 같은 사건임을 연결하고, 하나만 채택한 합계 및 추정+실적/부모+자식 중복 거부, 정정 후 과거 TC 불변, 동일 원문 재전송, scope/rights/rollback/restore를 검증합니다. 현재 helper는 권한·원천 reader를 대신하지 않습니다. 현재 두 브라우저 여정의 frozen4702 runtime은 이 선행 구현으로 바꾸지 않습니다.

T10·EE-CALC-02 전체 상태는 PARTIAL/pending을 유지합니다. 다른 6개 구현 공백 및180/55 전체 완료를 주장하지 않습니다.
