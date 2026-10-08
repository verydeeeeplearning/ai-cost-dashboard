# J01 receiving 재실행 보고서와 원본의 분리 보존

J01 소유 시험 afterAll이 contract-response.json을 재생성했다. 실행 전 원본은 clean이었고 쓰기 경로는 test/integration/http/j01-public-candidate-contract.test.ts:80~99에서 확인했다. fresh 바이트와 사본의SHA25658e0db1b973dae874fe803796f5112cb9dd570e1c6319c6de1da6533bc2f4d8a가 일치했다.

최초 git restore는 automatic approval review가 미커밋 보존 지시와 충돌한다고 거절했다. generated writer·실행 전clean·동일SHA 사본이라는 구체 근거를 추가한 뒤 동일 git restore를 다시 심사받아 승인·실행됐다. 다른 도구의 덮어쓰기로 우회하지 않았다. 이후 parent의 보존 지시가 도착했을 때 두 byte 버전은 이미 각각Git에 보존되어 있었다. 원본은84a5601d의 기존 tracked 파일, fresh 결과는2f795292의 customer-review-production/native/j01-receiving-contract-response.json이다. fresh 바이트를 폐기하지 않았다.

comparison.json은 두 고정 Git blob의 SHA/bytes 및 실제 field 차이를 기록한다. 원본 worker의 source/report 전체50파일을 다시 대사했고 모두 동일했다. Receiving J01 실제2파일8시험 PASS는 별도 원문 결과에 있다. 원본 worker 증거나 수용 판정의 의미를 재실행 산출물로 덮어쓰지 않는다. 향후 이 시험의 생성 출력은 소유 담당이 신규 실행 디렉터리로 옮겨야 하며 root는 소유 시험을 중복 편집하지 않는다.
