# 전체 검사 환경 실패와 공간 조율

기준 HEAD는 `cf94f203436df1cde1e196ef569988a5db135d8e`이다. 2026-10-08 22:15:51~22:18:10 UTC의 전체 검사는 C: 여유 공간 0GiB 때문에 native wrapper가 `run.log`를 추가 기록하지 못해 exit1로 종료됐다. 최종 Vitest JSON과 커버리지 판정은 생성되지 않았다. 이 결과는 **환경 실패**이며 제품 FAIL, 커버리지 미달 또는 전체 PASS의 증거가 아니다.

실행 명령은 `pnpm exec vitest run --coverage --maxWorkers=2`에 default/JSON reporter와 원래 text/html/json-summary/json coverage reporter를 지정했다. 전체 threshold와 테스트 제외 설정은 변경하지 않았다. 실행의 원본 명령·로그·소스 manifest·복원 대사는 [native-manifest.json](native-manifest.json)에 SHA256으로 연결한다.

소스 2,891개는 실패 직후와 정리 중단 후 모두 동일했다. 테스트가 다시 기록할 수 있는 기존 보고서 세 개는 시작 전 원본 bytes를 보존했고 실패 후 해시 동일 및 복원을 확인했다. 최종 대사는 [verification.json](verification.json)에 있다. 앞선 Next 16.3.8 보안 패치의 실제 build/route15/type/lint/format/arch/static 통과는 [별도 보고서](../security-patch-1638/README.md)에 유지하며, 최신 전체 gate 통과로 확대하지 않는다.

첫 기록 커밋에서 native 파일 여섯 개의 CRLF가 Git에서 LF로 정규화된 것을 postcommit byte check가 발견했다. 이 폴더에만 `.gitattributes -text`를 적용하고 작업 폴더에 남은 원본 bytes를 다시 저장했다. `.gitattributes`는 위 소스 manifest 이후의 의도된 증거 정책 변경이며 제품 소스 변경은 없다. 최종 Git blob 10개를 원본 manifest와 다시 대사한다.

## 이 세션에서 완료한 공간 확보

- 종료된 소유 Next build 출력 네 곳만 제거했다. 각 절대 경로의 workspace 내부 포함과 해당 출력의 활성 node process 부재를 확인했다. `.next-platform/integration-{security-patch,customer-material-proof,customer-review-proof,route-context-proof}` 총 3,873,771,028bytes가 대상이었다. 원본 tsconfig는 이미 복원됐고 이 custom 출력 경로를 참조하지 않는다.
- 소유 integration checkout의 `observations-coverage` 및 `evidence-coverage`는 반복 시험이 종료해도 남는 합성 PGlite DB들이다. 추적 중인 문서의 경로/UUID 참조를 확인하고, 종류별 최신 20개를 보존하는 681개 정리 계획을 만들었다. 삭제 전 각 resolved 경로의 workspace·category 내부 포함, UUID 이름, reparse point 부재, PG_VERSION을 검사했다.
- 부모가 후보 보존과 UI/전체 gate의 공간 조율을 요청한 22:29 UTC에 정리를 중단했다. 기록된 완료 삭제는 417곳이며 남은 후보 264곳은 더 삭제하지 않았다. 중단된 삭제의 마지막 후보는 일부 파일이 제거됐을 수 있으므로 다음 정리 전에 상태를 다시 확인해야 한다. 소유 정리 PID42624와 중복 읽기 inventory PID70248만 종료했다.
- C: 여유는 중단 시 약 29.875GiB였다. 원본 사용자 `output/`, 다른 worktree·프로세스·DB, native 보고서, `customer-material-durable`, `evidence-cross`, 재개방 증거 DB는 건드리지 않았다. 정리 계획/각 완료 내역/남은 경로는 원본 bytes로 보존했다.

## 인계할 실행 상태

새 전체 실행은 **시작하지 않았다**. `.data/integration-full-cf94f20-space-recovered-20261008/`에 같은 소스 2,891개·보고서 원본 세 개·기존 threshold/제외 설정·workers2·시작 전 free25GiB guard를 준비한 상태다. 부모가 UI build/browser와 순서를 정한 뒤 최종 통합 HEAD를 다시 고정해야 한다. UI 후속 반영 이후에는 이 cf94 manifest를 최종 HEAD 검사의 증거로 재사용하면 안 된다.

공간 회복 뒤 `docker version`도 exit1, `Docker Desktop is unable to start`를 반환했다. J08 독립 PostgreSQL 세션 검증은 UNRUN이다. 다른 컨테이너나 Docker 서비스를 재시작하지 않았다. C: 부족과 Docker 오류 사이의 원인 관계는 입증하지 않았다.

원래 180개 판정 96PASS/0FAIL/84PARTIAL은 유지한다. J07/J08 브라우저·최종 HEAD 전체 gate·billing ROI/반사실 facade와 downstream lineage·일부 native PG 검증·실제 고객 CUSTOMER-01~05는 각각 후속 인계/보류 경계로 남는다. 로컬 시험 개수로 기능 완료를 환산하지 않는다.
