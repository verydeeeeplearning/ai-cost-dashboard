# 현재 인증으로 보호한 로컬 출력 참조

통합 공통 포트 `enterprise-review-share.ts`를 사용한다. 새 token·접근 grant·외부 발송은 없다. share는 기존 조직의 불변 exportId를 참조하며 조회/다운로드는 export의 현재 actor·조직·원천 권리 검사를 다시 통과해야 한다. URL을 알았다는 사실은 권한을 부여하지 않는다.

별도 immutable creation과 created/revoked 사건을 저장한다. 조직·mode·export scope FK, 최초 사건 완전성, 작성자만 취소, 중복 logical command·취소 재전송의 단일 사건을 대사한다. GET은 사건을 만들지 않으며 취소된 링크에서 파일을 내려주지 않는다. 취소는 원래 receipt·파일·평가를 변경하지 않는다. 권리 회수 뒤에도 작성자는 기존 조직 자격을 확인해 참조를 취소할 수 있다.

공통 ExportUoW에 reviewShares read/write 포트를 결합한다. 기존 read-only ReviewUoW는 유지한다. command/factory/정식0038/schema/journal/backup/composition/4Next는 통합 담당이 구현했고 실제 local HTTP8·감사22·strict 암호화 restore/손상 거부를 검증했다. 정확 API와 남은 브라우저 범위는 [후속 증거](../local-review-shares/README.md)를 따른다. 이 계약만으로 공유 기능·브라우저 인수 완료를 주장하지 않는다.
