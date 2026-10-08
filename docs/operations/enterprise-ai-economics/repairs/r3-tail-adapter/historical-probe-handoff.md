# 과거 G04 probe 기대 갱신 제안

현재 기준선의 test/unit/domain/enterprise/acceptance-tail-unit-contracts.test.ts:41은 keptTail={ttft:false,itl:false}를 기대한다. 이는 p99 유실이라는 당시 계약 공백을 기록한 합성 probe다.

이 패치의 실제 결과는 keptTail={ttft:true,itl:true}다. filtered G04 실행은 FAIL 1이며 T08은 SKIP 1이다. 정확한 실제 failure와 요청 fixture는 evidence/historical-probe.json에 있다. 실패는 recordFollowup 호출 전에 발생했으며 과거 runtime 증거를 쓰지 않았다.

이 시험과 과거 V3/V4 보고는 이번 소유 범위 밖이라 수정하지 않았다. 통합 담당이 현행 기대를 갱신할 때 다음을 반영한다.

- keptTail 두 항목을 true로 확인하고, 새 typed tail의 측정값은 900ms·80ms로 확인한다.
- 800ms·70ms 한도에서 두 항목 모두 violated를 확인한다.
- 평균 전용 행은 다른 hash의 null p99이며 undetermined다. 서로 다른 원시 행의 normalized 객체 전체가 같다고 기대하지 않는다.
- legacy 평균·처리량·곡선 값은 별도 비교로 그대로 확인한다.
- 합성 fixture를 공개 p99 측정 검증으로 표시하지 않는다. full G04는 공개 양성·공통 연결 전까지 PARTIAL이다.
- 기존 고정 원시 결과를 다시 쓰지 않고 새 repair 이름의 runtime 보고를 남긴다.

이 변경은 통합 담당이 진행한다. 신규 소유 시험은 이미 위 보존·판정·결측·혼합 거부를 실제 parser/normalizer/connector 경로로 확인한다.
