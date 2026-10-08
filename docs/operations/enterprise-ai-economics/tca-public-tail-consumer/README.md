# 공개 p99의 고정 TCA 생산 소비

통합 기준812226f1에서 입력7·결과3·manifest·typed DB 복원·production composition·실제 Next export를 연결했다. 요청은 고정 공개 revision/hash/행/조건/한도만 받으며 서버 bundled reader가 원문 행과 p99를 읽는다. 원장 금액·업무 분모·공동 통과율을 이 기술 참고로 변경하지 않는다. [API 계약](api-contract.md)을 따른다.

RED1은 기존 입력7 parser의 INVALID_SCENARIO였다. 현재 최종8파일50시험 PASS와 추가11a 직접 보관 재현1 PASS로 서로 다른 시험51개를 확인했다. 보관 후 영향2파일10시험, durable evidence 후 HTTP3시험도 PASS다. 실제 Next entry4, 신규 unit7/HTTP3, 기존 TC 평가·DB·old95fe/979/registry 회귀37을 구분한다. HTTP 초기401은 fixture Bearer 누락, 재전송 반례는 helper가 첫/두 번째 요청 params를 바꾼 오류였다. 미등록 scenario 변환 필드의422는 기존 INVALID_SCENARIO 계약이며 기대400을 교정했다. 실패 native 결과도 남긴다.

실제 고정 공개154→선택64/제외90 중 동일 행과 normalizedHash·rawRowHashVersion·정규 원시 JSON을 저장했다. 실제 p99 단위 미기록은 undetermined/measured null이고 평균·TPOT로 대체하지 않는다. jointSuccessRate=null/customerQualityConfirmed=false/publicationAllowed=false/rights=unconfirmed/rawBytesHash=null을 유지한다. 별도 합성900ms·80000us의 violated→1s·0.08s satisfied는 합성 단위 시험이며 공개/고객 실측이 아니다.

HTTP preview→freeze→same-key replay→private GET→CSV, 한도 개정의 새 input/result/fingerprint와 과거 JSONB text 불변, 자기일치 URL/hash 위조의 실제 typed 저장 거부, 암호화 backup→strict 전량 복원을 disk PGlite+합성 actor로 확인했다. durable-record.json의 dataDir은 종료한 own DB이며 운영 DB가 아니다. actual Next entry는 production 구성과 Request/Response를 직접 호출한 것으로 live compiler/TCP·Clerk 시험과 구분한다.

TCA11a의61source와 projection7bf의105source를 새 immutable bundle로 보관했다. TCA artifact11a0b9c3f12b5b933bebd5461c3963c303c916ad171d5647a34379576b40f42b/bundle88e1bd307282ab50ae5fea4d7701c8fe6c19876439e3480943d3e25b6974a74d, projection7bf63192abff77e9a6ebbe6c4c7a8c714c2c6e6e1a2ab9768dbd7f95b1279a8e/bundledfd39279180d6784b258f338b43f951086b6945718781a7fdba999b61311e3cf다. finite dispatcher만 선택하며 이전95fe/979/953 및92/aaa bundle은 그대로다. tca:artifact:check와 전체typecheck, 지정 lint warning0/format/arch1646modules8466deps PASS다. 새 SQL/table은 없다.

P01 PDF/review 및 UI/browser의 새 optional field 소비, native PG 두 연결, 실제 고객 관측, 최신 whole gate는 이 checkpoint의 UNRUN이다. 기술 참고를 저장한 사실만으로 G04 전체 또는180을 PASS로 올리지 않는다. 공식96PASS/0FAIL/84PARTIAL은 유지한다. T08 생산 단위 저장 및 billing mapping/admission은 별도 다음 우선 작업이다.
