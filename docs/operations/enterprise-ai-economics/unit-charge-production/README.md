# T08 단위 청구의 실제 저장 소비

통합 기준70a40665에서 기존 v1을 보존하고 비용행 v2를 추가했다. 명시 quantity dimension/unit, rate per dimension/unit/quantity, 목표 통화와 고정 변환 원문을 calculateChargeAmount에 전달한다. 금액·정확 유리수·12자리 half-even·사용한 고정 pin을 서버가 계산하여 원장에 저장한다. 누락·차원 불일치·분모0·미제공 변환은 원래 CHARGE_* 사유의 unknown이며 0으로 채우지 않는다. 구형 quantity/rate/FX와 v2 계산을 동시에 적용하지 않는다.

변환은 native application/json·UTF-8 capture의 canonical JSON bytes를 사용한다. charge-conversion/1 문서가 방향·단위·정수 분자/분모를 명시한다. 서버가 actual evidence/capture/hash/동일 업무 applicability exact 또는 compatible·현재 read/process/internal_report를 대사한 뒤 pin을 만든다. caller의 adopted/hash/factor 라벨은 API 입력이 아니다. 변환 원문을 보존한 결과는 capture hash로 대사하므로 과거 고정 조회에 현재 process 권리를 소급 요구하지 않는다. 새 저장·재전송은 현재 처리 권리와 원문 가용성을 다시 검사한다. 수량·단가는 시연 가정이며 observed로 승격하지 않는다.

정식0043 migration은 기존 버전 check를1/2로 넓히고 typed payload trigger에 v2 검증을 추가한다. scalar 금액·JSON·hash·계산·고정 원문 해시를 대사한다. SQL도 정확 분자/분모를 곱한 뒤 div/mod로 한 번 half-even을 적용하여 자기일치 금액 위조를 거부한다. 기존0000~0042를 수정하지 않았고 새 table은 없다. strict backup reader는 실제 cost ledger repository를 호출한다.

국소3파일83시험은 새 domain8/HTTP5와 기존 charge-units70이다. 실제 격리 disk PGlite·production UoW·HTTP factory·등록 감사·멱등·고정 GET·TC 평가·암호화 backup strict 복원을 실행했다. 직접2400KRW, 합성 GB→GiB/USD→KRW26077.032089233398KRW, process 회수 후 과거 조회·신규 쓰기/재사용 차단을 확인했다. 원래 고정 TC JSONB text는 그대로다. actor·금액·변환 문서는 합성 fixture이며 실제 고객·운영 DB 검증이 아니다. 실제 공개 자료와 고객 관측으로 바꿔 부르지 않는다.

RED는 기존 strict v1 거부, HTTP 초기 결과 객체/backup 호출 계약 오해, unknown SQL JSON 연산 괄호 누락이다. native 로그를 보존했다. 불변11a archive 회귀는 새 current artifact와 같은 identity를 기대한 시험을 과거 고정 hash/fingerprint oracle로 교정했다. archive bytes를 수정하지 않았다. 최신 국소 회귀·정적 결과와 source/native 해시는 연결된 manifest에 기록한다.

[API 계약](api-contract.md)을 UI 담당에게 제공한다. 실제 Next/TCP·Clerk·S03 편집/재방문 브라우저·native PG 경쟁·전체 수용 기준·최신 whole gate는 별도 검증 범위다. 전체180을 시험 수로 환산하지 않으며 공식96PASS/0FAIL/84PARTIAL을 유지한다. J08 실제 DB/HTTP와 billing mapping/admission·impact reader가 다음 통합 작업이다.
