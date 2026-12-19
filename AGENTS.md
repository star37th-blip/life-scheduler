# 폰앱 작업 상태

- 2026-12-14 새 근무일 시작·통계 화면에서 확정 수락률 입력 및 오프라인 전송 지원. 12/14 배포: 웹앱 새 버전(Navyell이 붙여넣기·배포, 되돌리기 = 버전 91) + 폰앱 push (6546616).
- 2026-12-14 수락률은 근무일이 바뀔 때만 근무일 선택 → 확정 수락률 입력(하루 한 번, 건너뛰면 그날 끝) (0bca517, e902a28).
- 2026-12-14 프로모션 제외 금액·시급, 결과 창 건당·시간당 포함/제외 (8627649). 마감 뒤에도 위쪽 요약에 마감일 합계 유지 (a4ca1f7).
- 2026-12-14 Claude 스타일 디자인: 크림·테라코타, 아이폰 밝게/어둡게 자동, 한글은 고딕·큰 숫자만 세리프, 화면 날짜는 'MM/DD', 토큰 입력은 prompt 대신 dialog (28abc19, 7405698). 코드는 Codex gpt-6.3-astra(medium), 검토·push는 Claude. 실제 아이폰 확인 전.
- 2026-12-20 새로고침 때 최근 31일은 시트가 기준: 시트에서 지운 줄은 폰 저장본(localStorage `work_recs`)에서도 지움. 전송 대기(`pending`) 기록과 31일 밖 기록은 남김. 날짜만 있고 시각·실적이 빈 줄은 목록·세션 수·미입력 계산에서 제외(`isBlankWorkRecord`).
  - 시험: `node --test tests/acceptance.cjs` (맥 PATH에 node 없음 → `~/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node`)

## AI 역할 (Claude·Codex 공통, 12/14 Navyell 확인)
- 코드 수정은 주로 Codex(gpt-6.3-astra, medium). 설계·검토·push·배포는 Claude
- **Codex는 `git push`와 배포(Apps Script 새 버전, Netlify)를 하지 않는다.** 커밋까지만 하고 끝낸다. Navyell이 직접 시키면 예외
- 커밋 메시지 끝에 작성자 `(작성: Claude)` / `(작성: Codex)`
- 토큰·비밀은 코드와 git에 넣지 않는다(스크립트 속성, `.secrets/`·`.webapp/`는 git 제외). 폰앱 저장소는 공개라 특히 주의
- Apps Script 반영은 **배포 관리 → 수정 → 새 버전**만. '새 배포'는 URL이 바뀌어 폰앱이 끊김
- 시트 열 이름 변경·삭제·순서 변경 금지(추가는 끝에). '배민 확정 수락률' 탭 F:G 요약 표는 건드리지 않는다
- 윈도우 파일은 Navyell 확인 없이 고치지 않는다
