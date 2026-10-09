# 누적 시험 저장 용량 검사

부모의 직접 구현 재개 지시에 따라 기존 실행별 제한에 누적 4GiB logical-size 검사를 추가했다. Vitest coordinator가 시험 수집 전에 전체 .data/enterprise-test-runs를 읽고 상한 초과 시 중단한다. fixture 생성과 새 disk 예약 전에도 같은 검사를 수행하며 disk 예약은 512MiB 여유를 요구한다. close 뒤 누적량도 다시 검사한다. 기존 16GiB 여유·실행별8개·종료시512MiB 제한은 유지한다.

검사는 링크를 따라가지 않는다. 상한 초과에서는 새 run 폴더·DB·manifest를 생성하지 않으며 이전 파일을 삭제하거나 덮어쓰지 않는다. 최초 실측은 206,436,851bytes/5,982files였다. 작은 Temp fixture에서 이전 실행 누적 초과, 최대 fixture 여유 부족, 기존 bytes 보존, 기존 wx 경쟁 예약을 검증했다. storage5시험 PASS이며 원문 native receipt의 billing8은 별도 연결 증거다.

이는 생성 전/종료 후 검사다. live OS quota나 독립 프로세스 사이 전역 reservation lock은 아니다. 별도 worker들이 검사를 통과한 뒤 동시에 증가하면 다음 preflight/close에서 초과를 검출해 자료를 보존한 채 중단한다. 물리 DB·Next·coverage를 다시 실행했다는 증거가 아니다. 삭제, Docker 정리, 운영 DB, main 작업은 수행하지 않았다.
