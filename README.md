# muse-workflows

Muse 개인 에이전트 환경에서 쓰는 검증형 워크플로와 그 절차 기준 스킬 모음이다.

스킬은 에이전트가 읽고 따르는 절차 문서이고, 워크플로는 단계 순서·결과 형식·독립 검증 루프를 코드로 강제하는 실행 스크립트다. 판단 기준은 스킬에, 실행 구조는 워크플로에 둔다.

## 구성

| 워크플로 | 스킬 | 하는 일 |
|---|---|---|
| `workflows/markdown-audit.js` | `skills/markdown_audit/` | 관리 중인 마크다운 전체에서 낡은 내용·중복·부산물을 전수조사해 단일 원본으로 정리한다 |
| `workflows/memory-cleanup.js` | `skills/memory_cleanup/` | 일별 기록에 쌓인 운영 로그와 중요도 낮은 항목을 분류해 정리하고, 선호·경계·정정 기록은 근거로 남긴다 |

각 스킬 폴더에는 절차 문서 `SKILL.md`와 등록 메타데이터 `skill.yaml`이 들어 있다.

## 실행 방식

두 워크플로 모두 기본은 읽기 전용이다. 수정·삭제까지 하려면 `apply: true` 인자를 명시한다. 독립 검증자가 결과를 원본과 대조하고, 걸리면 최대 2회까지 고쳐서 재제출한 뒤 그래도 안 되면 막힘으로 보고한다.

워크플로 자체에는 자동 트리거가 없다. 사용자가 요청하거나, 운영 규약의 포인터를 보고 에이전트가 이름으로 실행한다. 정기 실행은 별도 스케줄을 걸어야 한다.

## 전제하는 배치

스크립트와 스킬은 다음 배치를 전제한다. 다른 환경에서는 경로를 맞게 고쳐 쓴다.

- 워크플로: `~/workspace/.jarvis/workflows/`
- 스킬: `~/workspace/custom-skills/<skill_name>/`
- 일별 기록: `~/memory/*.md`
- 운영 규약: `~/AGENTS.md` (있으면 함께 따른다)

## GitHub Actions 재사용 워크플로

위 Muse 워크플로와 별개로, GitHub Actions에서 재사용하는 워크플로를 `.github/workflows/`에 둔다.

| 워크플로 | 하는 일 |
|---|---|
| `.github/workflows/notify-muse.yml` | 호출한 워크플로의 실행 결과(성공·실패 등)를 Muse Mail 주소로 메일 발송해, Muse가 결과를 받아 보고할 수 있게 한다 |

호출하는 쪽에서는 결과를 알릴 잡 뒤에 `needs`와 `if: always()`를 붙인 잡을 추가하고, `status`와 `to`(Muse Mail 주소) 입력, `MAIL_USERNAME`·`MAIL_PASSWORD` 시크릿을 넘긴다. 사용 예시는 워크플로 파일 상단 주석에 있다. SMTP 서버는 기본값이 네이버(`smtp.naver.com:587`, STARTTLS)이며 입력으로 바꿀 수 있다.
