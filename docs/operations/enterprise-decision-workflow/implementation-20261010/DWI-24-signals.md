# DWI-24 변화 신호 묶음과 재발 정책 leaf

현재 상태는 `in_progress`입니다. 고정 원천의 묶음과 발생 회차를 결정하는 domain helper를 구현했습니다. 실제 명령·저장·조회·화면 연결은 완료하지 않았습니다.

기존 ReviewSignalRevision과 청구 정정 기록은 원천 신호로 보존합니다. observation_entities의 conditionRevisionId·targetRevisionId·causeKey 자연키와 work_item의 naturalKey·signalKeys·deferUntil 저장 구조를 재사용 대상으로 확인했습니다. 별도 alert 표나 원천 복제는 만들지 않았습니다. 기존 resolved ReviewSignal을 open으로 되돌리는 전이도 추가하지 않았습니다.

bundleDecisionWorkSignals는 현재 접근이 확인된 source ref만 받습니다. 조직·mode·업무·대상 개정·원인 유형·원인 개정·고정 정책 pin을 자연키로 묶고 동일 원천 재전송을 제거합니다. 서로 다른 실제 원천 ref는 감사 추적을 위해 보존합니다. 다른 조직/mode나 같은 source ID의 다른 hash는 거부합니다. 읽을 수 없는 원천의 ID·원인·개수는 출력하지 않습니다. 고객 모드의 합성 의존도 보존합니다.

조건 판단은 기존 evaluateReviewCondition을 사용합니다. 비용·품질 변화는 실제 metric 조건, 정정은 corrected evidence event, 기한·갱신은 deadline 조건이 필요합니다. 원인 개정이나 실제 계약 갱신일이 없으면 안건 묶음을 생성하지 않고 접근 가능한 미확인 ref만 반환합니다. 수동 요청을 확정 비용 변화로 승격하지 않습니다. 최신 관측이 이전 관측을 대체하며 같은 시각에 상충한 판단은 undetermined입니다.

reduceDecisionWorkSignalOccurrence는 source 변경 명령에서 사용할 결정만 반환합니다. 처음 조건이 맞으면 회차 1을 만들고, 열린 동안 반복 관측은 같은 회차에 합칩니다. 정상 관측이 clearAfterMs 동안 유지되어야 해제합니다. 관측 간격이 maxNormalGapMs를 넘거나 자료가 미확인이면 정상 유지 시간을 다시 시작합니다. 해제 뒤에는 reopenAfterMs를 지난 실제 matched 관측에서 다음 회차를 만듭니다. 보류 중 경미 변화는 알리지 않으며 새 중대 변화나 명시한 보류 기한의 matched 관측만 보류를 해제합니다. 재전송·오래된 관측은 새 알림을 만들지 않습니다. policy의 시간 값에는 임의 기본값이 없습니다.

실제 연결 계약은 policy의 revisionId/hash/version과 clearAfterMs/reopenAfterMs/maxNormalGapMs, prior의 bundleKey/회차/active·deferred·cleared 상태/시각/lastSample입니다. 기존 work_item v1에는 정상 유지 시각·회차·정책 pin 필드가 없습니다. root가 v2 요약을 같은 저장 책임에 추가하거나 기존 원천·작업 이력에서 정확히 재현해야 합니다. helper는 현재 접근을 승인하지 않습니다. 호출자가 실제 source·condition·policy pin과 현재 read/process 권리를 확인하고, 상태·감사·멱등/CAS를 같은 transaction에서 저장해야 합니다. GET에는 신호 생성이나 상태 저장을 연결하지 않습니다.

RED는 dwi24-signals-red에서 모듈 부재를 확인했습니다. 신규 unit 시험은 열 신호 한 묶음, 재전송·scope·hash 위조, 계약 날짜 부재, 짧은 정상과 재발 대기, 보류 중 경미/중대 변화, 최신·동시 상충, 관측 gap·미확인·오래된 관측, 수동/누락 metric을 검증합니다. 기존 observation-economics 회귀를 함께 실행했으며 실제 결과와 SHA256은 [result.json](DWI-24-signals/result.json)에 기록합니다.

DBE-26의 실제 SQL/HTTP·GET 새로고침 불변성·현재 권한 철회·명령 hook·D01/D04 목록 연결은 남아 있습니다. 단위 시험 통과를 제품 전체 완료로 표시하지 않습니다. 고객 연결·운영 DB·push·사용자 서버를 변경하지 않았습니다.
