# EE-UX-08 계약 전환 타임라인 leaf

기준44364cbb에서 같은 fixed 계약 refs의 전환 시각을 cash comparison에 적용하지 않고 periodCost를 항상 unknown으로 반환하던 공백을 교정했다. 비교 구간 max(period.start,asOf)~period.end에서 현금·인식 기간 원가·잔여 의무·서비스 기간 중복을 같은 서버 packet과 fingerprint로 반환한다. 기존 지급일·금액·paymentStatus를 바꾸지 않는다. 최초 paid와 모든 due를 보존하고, 지급일이 지난 미지급의 cash timing은 unknown이다.

합성 고정 policy fixture의 즉시 비교는 유지3,000,000원/전환6,100,000원/증분3,100,000원이다. 같은 고정 입력에서 2월1일로 바꾸면 미래 전환 cash2,100,000원, equal_months 기간 원가3,050,000원, 미래 의무2,100,000원, 서비스 기간 중복672시간이다. 전체 미지급 의무는 시점만 바꿨다고 없어지지 않는다. 중복은 fixed 계약 서비스 기간의 가정이며 실제 동시 실행을 입증하지 않는다.

독립 ServerContractTransitionPanel은 기존 client를 재사용한다. 시점 변경 후 250ms에 새 preview를 요청하고 이전 네 지표를 함께 지운다. 고정 refs 변경·권한 오류·취소·조직/모드 개정 변경 및 늦은 응답이 이전 금액을 되살리지 않는다. 반복 클릭은 한 요청이다. 저장·승인·체결·지급 의미를 추가하지 않았다. 공통 panel은 직접 편집하지 않았다.

## 실제 검증

[validation.json](validation.json)에 실행 명령·범위·결과를 기록했다. 실제 server usecase를 기준 원문으로 잠시 복원한 RED는3실패/1통과이며 현재 원문을 finally로 바이트 복원했다([RED](unit-red-baseline.txt), [복원](red-baseline-command.json)). 최종 [GREEN](unit-green.txt)은4파일29시험(domain15/application4/strict memory HTTP6/jsdom4) 통과다. 전체 TypeScript, scoped ESLint0warning, lint:arch1759모듈/9320의존, Graft map 통과. 실제 브라우저와 DB를 사용한 증거로 확대하지 않는다.

[protected-regions.json](protected-regions.json)은 기존 resourceChange/source/cashFlow/document와 다른 두 HTTP handler 본문이 기준 SHA와 동일함을 보여 준다. 다른 UI 소유 파일, 공통 UoW/SQL/schema/index/journal/backup/composition/공식 진행 기록을 수정하지 않았다. test용 disk DB 추가0B이며 새 설치·프로세스 시작·보안/전역 설정·외부 호출이 없다.

## 남은 통합 선행

현재 commercial contract 저장소는 nonnull recognitionPolicyRevisionId를 거부하며 typed 인식 정책 저장소가 없다. 신규 readFixed port의 strict payload/hash·고정 refs·현재 E02 권리 adapter가 연결되기 전 실제 저장 경로의 기간 원가는 unknown을 유지한다. caller가 정책 또는 금액을 주입해 이 경계를 우회할 수 없다. 고정 equal_months의 월 중간 시점, as_reported의 부분 서비스 구간은 정책으로 확정할 수 없어 unknown이다. calendar_days의 일수 기준과 누적 반올림 차이는 명시 정책으로만 계산한다.

[connection-contract.md](connection-contract.md)에 정확한 reader/DTO와 공통 UI 조립 위치를 적었다. UI 담당의 조립·실제 브라우저 변경/재방문/취소/뒤로가기/모바일 여정, 운영 UoW/strict reader 양성 검증, build/DB/전체 gate는 UNRUN이다. EE-UX-08 전체 수용과 고객 인수는 아직 PASS가 아니다. 상세 기준은 [acceptance.csv](acceptance.csv)에 있다.
