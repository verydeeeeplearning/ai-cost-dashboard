# 고정 TC 원장의 identity·상세 읽기

임의 과거 TC는 고정 원장 revision/hash만 알고 identity를 모르므로 상세를 열 수 없었다. 서버가 strict fixed revision으로 identity를 찾아주는 [읽기 계약](api-contract.md)과 thin Next wrapper를 추가했다. 기존 identity 기반 조회도 같은 guard를 소비한다. 원천 plan·지원료의 현재 read 권한을 재검사하며 과거 문서에 process 권한을 소급 요구하지 않는다.

현재 handler 부재를 실제 HTTP+disk PGlite에서3FAIL RED로 재현했다. 최종 owning4PASS는 최신 head 변경 뒤 과거 상세/owner/assumption/hash 보존, GET 무쓰기, wrong hash·query·조직·mode, process 회수 후 과거 read 허용, read 회수·snapshot 사이 회수 차단을 검증했다. 추가 반례는 원장에 직접 근거가 없는 지원료 행만 남겨도 간접 원천의 read 회수 뒤 새 fixed lookup과 기존 identity lookup 모두403인 실제 저장·조회다. support proof는 정식0041 table에 저장되며 불변 원장은 DB에 그대로 남는다.

관련 기존 `enterprise-tca-ledgers.test.ts`12PASS는 native green.json의 해당 suite로 확인한다. 같은 첫 GREEN에서 신규 fixture의 rightsGeneration 기대 오류2FAIL이 있었으므로 그 전체15시험을 PASS라고 표시하지 않는다. 교정 후 final-green.json은 owning4PASS다. typecheck, owning lint warning0, Prettier, architecture PASS. 원본RED/중간/최종은 [SHA manifest](artifact-manifest.json)로 원래 bytes를 보존했다.

UI 후속7419e477→1f907a5c→c7761a26는 통합d67e1fb0→17b1311a→e6449469다. Windows 긴 경로 제한은 일회성 Git core.longpaths로 지정 evidence 폴더만 복원하여 해결했다. source575 native/15소유파일/이전911보고의 committed Git bytes SHA 검증PASS이며 전역 설정 변경없음. 실제 owning browser24PASS2FAIL은 worker 결과이고 root에서 재실행한 결과로 표시하지 않는다. Next TCP/composition·UI lookup 채택·livePG·고객 및 전체180은 별도 미실행이다.
