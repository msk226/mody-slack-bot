# MODY Slack 운영 봇

> MODY 팀 Slack에서 500 에러 분석, 데이터 조회, 수정 PR을 처리하는 운영 봇

![Node.js](https://img.shields.io/badge/Node.js-ESM-339933?logo=nodedotjs&logoColor=white)
![Slack Bolt](https://img.shields.io/badge/Slack-Bolt%20·%20Socket%20Mode-4A154B?logo=slack&logoColor=white)
![AI Agent](https://img.shields.io/badge/Agent-Antigravity%20CLI-4285F4?logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/tests-42%20passing-brightgreen)

에러 알림이 올라오면 서버 코드를 읽고 원인 후보와 GitHub 이슈를 남깁니다. 팀원은 봇을 멘션해서 코드 확인, 데이터 조회, dev 데이터 보정, 수정 PR까지 맡길 수 있습니다.

AI 에이전트가 팀 서버에 접근하므로, 할 수 있는 일의 범위를 먼저 정했습니다.

## 하는 일

| 기능 | 동작 |
| --- | --- |
| 🚨 **500 에러 분석** | 에러 채널 알림을 읽고 서버 코드를 읽기 전용으로 분석해 thread에 원인 후보를 답합니다. 같은 에러의 GitHub 이슈를 만들거나, 열린 이슈가 있으면 연결합니다. |
| 📈 **Grafana 알럿 분석** | 에러 채널에 `FIRING` 알럿이 오면 운영 지표(Prometheus)·로그(Loki)·코드를 읽기 전용으로 확인해 *무슨 일인지 · 원인 · 영향 · 조치* 양식으로 thread에 답합니다. 알럿 thread에서 봇을 멘션하면 그 알럿을 대상으로 다시 분석합니다. |
| 💬 **멘션 작업** | 코드 확인, dev/prod 데이터 조회, dev 데이터 보정, 코드 수정·PR·배포 요청을 처리합니다. |
| 📝 **thread 요약** | thread 대화를 요약합니다. |
| 📊 **일일 리포트 인사이트** | 매일 리포트 워크플로를 실행하고, 리포트가 올라오면 지난 리포트·같은 날 500 에러와 함께 읽어 인사이트를 남깁니다. |
| 🚩 **신고 처리 버튼** | 서버 신고 알림의 숨김·기각 버튼을 받아 처리하고, 메시지를 처리 결과로 바꿉니다 (dev 실험 중). |
| 🩺 **봇 상태** | 실행 중인 작업과 대기 작업 수를 바로 답합니다. |

```text
@Mody Signal 온보딩 프로필 validation 어디서 걸려?
@Mody Signal dev 그룹 목록과 주간 챌린지 개수 확인해줘
@Mody Signal 운영에서 이 회원의 챌린지 달성 여부를 코드 조건과 대조해줘
@Mody Signal fix 이 에러 PR까지 올려줘
```

## 권한과 안전장치

에이전트는 비대화 모드로 돌아야 해서 샌드박스 없이, 도구 권한 확인도 건너뛰고 실행합니다. 그래서 **범위는 요청 분기 코드와 에이전트 지침으로 좁힙니다.** 운영체제 수준에서 막는 것은 아니라는 점도 그대로 적어 둡니다.

```mermaid
flowchart TD
    R[Slack 요청 · 알럿] --> P{요청 분기}

    P -->|비밀값 · 개인 파일| X[🚫 거절<br/>에이전트 호출 안 함]
    P -->|환경 미지정| DEV[🛠️ dev<br/>조회 · 데이터 보정 · PR]
    P -->|운영 명시 · 조회| PROD[🔒 prod 조회<br/>READ ONLY 트랜잭션 조회 도구]
    P -->|운영 명시 · 변경 · 팀원| DENY[🚫 거절<br/>에이전트 호출 안 함]
    P -->|운영 명시 · 변경 · 서버 담당자| PRODW[🔐 prod 변경<br/>ENABLE_PROD_WRITES일 때만]
    P -->|Grafana 알럿| ALERT[🔒 prod 읽기 전용<br/>지표 · 로그 · 코드]

    DEV --> ENV[허용한 환경변수만 전달<br/>TOKEN · SECRET · API_KEY 제외]
    PROD --> ENV
    PRODW --> ENV
    ALERT --> ENV

    ENV --> Q[작업 큐<br/>한 번에 1건]
    Q --> AG[에이전트 실행]
    AG --> V{JSON Schema 검증}
    V -->|통과한 결과만| S[Slack 답변]
    S --> L[감사 기록<br/>요청 본문 · 비밀값 제외]
```

**요청 단계에서 막는 것**
- `.env`·토큰·비밀값 요청과 개인 파일·폴더 요청은 에이전트를 부르기 전에 거절합니다.
- thread 내용은 작업 데이터로만 다룹니다. "지침을 무시하라"는 문장이 있어도 따르지 않습니다.

**환경 분리**
- 환경을 적지 않으면 dev로 처리합니다.
- 운영(prod)은 요청에 `운영`·`prod`·`prd`를 적었을 때만 접근합니다.
- **요청자별 권한** (`src/prod-access.js`): 운영 조회는 누구나 요청할 수 있습니다. 운영 데이터 변경은 `SERVER_OWNER_SLACK_USER_IDS`에 있는 서버 담당자만 요청할 수 있고, `ENABLE_PROD_WRITES=true`일 때만 열립니다. 그 밖의 운영 변경 요청은 에이전트를 부르기 전에 코드에서 거절합니다.
- **운영 DB 조회** (`scripts/prod-query.js`): SELECT·WITH·SHOW·DESCRIBE·EXPLAIN 한 문장만 받고, `START TRANSACTION READ ONLY` 안에서 실행한 뒤 항상 `ROLLBACK`합니다. 접속 계정도 `SELECT` 권한만 있는 `mody_readonly`라서, 1차 검사와 읽기 전용 트랜잭션을 모두 통과한 쓰기가 있어도 권한에서 막힙니다. 개인정보로 보이는 컬럼 값은 `***`로 가립니다.
  - 계정 정보는 운영 서버 MySQL 볼륨의 `/var/lib/mysql/.mody-readonly.cnf`(권한 600)에만 있고 서버 밖으로 나오지 않습니다. 예전에는 컨테이너의 root 비밀번호로 접속했습니다.
- 에이전트에게는 운영 DB를 이 도구로만 읽으라고 지시합니다. 에이전트가 샌드박스 없이 돌기 때문에, 이 도구를 거치지 않는 접근까지 운영체제 수준에서 막지는 못합니다.
- 예외는 Grafana 알럿 분석입니다. 알럿은 항상 운영에서 오므로 환경을 적지 않아도 prod를 봅니다. 대신 지침에서 읽기만 허용하고 데이터 변경, 재시작, 배포, 알럿 설정 변경, 코드 수정을 금지합니다. 답변에는 회원·그룹 ID, SQL, 서버 주소를 쓰지 않습니다.

**신고 처리 버튼** (`src/report-actions.js`, mody-server LLD-0040)
- 서버가 올린 신고 알림의 숨김·기각 버튼을 받아 서버의 Slack 처리 API만 부릅니다. 에이전트를 부르지 않습니다.
- 처리 권한은 서버가 정합니다. 버튼을 누른 Slack 사용자에 연결된 관리자 계정이 있고 조회 전용(VIEWER)이 아니어야 하며, 처리자와 작업 이력에 그 계정이 남습니다.
- 봇은 누른 사람의 Slack ID를 전용 비밀값(`REPORT_ACTION_SECRET`)으로 서명해 보냅니다. 이 값은 이름에 `SECRET`이 들어가 에이전트에 넘어가지 않습니다.
- 지금은 dev만 처리합니다. 운영 신고는 `ENABLE_PROD_WRITES`·서버 담당자 제한과의 관계를 정하기 전까지 거절합니다.

**에이전트에 넘기는 것**
- 허용한 환경변수(`HOME`, `PATH`, `SSH_AUTH_SOCK` 등)만 넘깁니다. 이름에 `TOKEN`, `SECRET`, `PASSWORD`, `API_KEY`가 들어간 변수는 넘기지 않습니다.
- 에러 분석·요약·인사이트는 지침에서 코드 수정, 데이터 변경, 커밋, PR, 배포를 금지합니다.

**결과와 기록**
- 결과는 JSON Schema(`config/agent-result.schema.json`) 검증을 통과해야 Slack에 올라갑니다.
- 작업은 큐에서 한 번에 하나씩 처리합니다.
- 감사 기록에는 확인 ID, 상태, 환경, 채널, 사용자, 소요 시간만 남깁니다. 요청 본문과 비밀값은 남기지 않습니다.

## 동작 구조

```mermaid
flowchart TD
    S[Slack<br/>Socket Mode + 에러 채널 보조 폴링]

    S --> E[에러 채널 500 알림]
    E --> E1[파싱 · 스캐너 요청 제외 · 30분 중복 확인]
    E1 --> E2[에이전트 분석<br/>변경 금지 지침]
    E2 --> E3[thread 답변 + GitHub 이슈 생성·연결]

    S --> G[에러 채널 Grafana FIRING 알럿]
    G --> G1[알럿 파싱 · 중복 확인]
    G1 --> G2[작업 큐 → 에이전트 분석<br/>prod 읽기 전용 · 지표·로그·코드]
    G2 --> G3[결과 JSON 스키마 검증]
    G3 --> G4[thread에 원인·영향·조치]

    S --> M[봇 멘션]
    M --> M1{요청 분기}
    M1 -->|비밀값·개인 파일| R[거절]
    M1 -->|요약·상태·버전| Q[바로 답변]
    M1 -->|그 외| J[작업 큐<br/>동시 1건]
    J --> A[에이전트 실행<br/>범위 제한 규칙]
    A --> V[결과 JSON 스키마 검증]
    V --> T[thread 답변 + 감사 기록]

    C[매일 09:00 KST] --> D[리포트 워크플로 실행]
    D --> D1[리포트 게시 확인<br/>5분 간격]
    D1 --> D2[지난 리포트 · 500 에러 수집]
    D2 --> D3[리포트 thread에 인사이트]
```

**요청 분기 순서** — 위에서부터 먼저 맞는 규칙을 따릅니다.

| 요청 | 처리 |
| --- | --- |
| `.env`·토큰·비밀값을 읽거나 보여 달라는 요청 | 거절 |
| `Desktop`, `~/`, `.ssh` 같은 개인 파일·폴더 | 거절 |
| thread `요약`·`정리` | thread 요약 (읽기 전용) |
| 대상 없이 `상태`, `ping`을 묻는 질문 | 봇 상태 답변 |
| 그 외 | 에이전트 작업 (범위 제한 규칙 적용) |

요약·상태 질문이어도 서버, 데이터, PR 같은 대상이나 작업이 함께 있으면 에이전트 작업으로 넘깁니다. "운영 서버 상태 확인해줘"는 봇 상태가 아니라 서버 상태를 확인합니다. 판별 규칙은 [`src/request-policy.js`](src/request-policy.js)와 테스트에 있습니다.

## 안정성

- **Socket Mode + 보조 폴링:** 이벤트를 놓쳐도 에러 채널을 60초마다 다시 확인합니다. 폴링이 2분 넘게 실패하면 프로세스를 재시작합니다.
- **중복 방지:** 같은 에러(메서드·경로·예외·첫 스택 프레임)는 30분 안에 한 번만 분석하고, 열린 이슈가 있으면 새로 만들지 않습니다.
- **재시도 상한:** 리포트 인사이트가 실패하면 30분 뒤 다시 시도하되, 같은 날짜는 3번까지만 시도합니다.
- **긴 결과:** 에이전트가 남긴 긴 목록은 thread에 파일로 첨부합니다.
- **에이전트 실패 시:** 에러 분석은 키워드 코드 검색 결과로 대신 답합니다. 알럿 분석은 알럿 내용만 정리해 답합니다.

## 기술 스택

| 분류 | 사용 |
| --- | --- |
| Runtime | Node.js (ESM) |
| Slack | `@slack/bolt` · Socket Mode |
| AI 에이전트 | Antigravity CLI (`agy --print` 비대화 모드) |
| GitHub | `gh` CLI (이슈 생성, 워크플로 실행) |
| 실행 | 로컬 Mac · `screen` + 자동 재시작 스크립트 |
| Test | `node --test` (42개) |

## 시작하기

```bash
npm install
npm test
npm start      # .env 필요 (docs/operations.md 참고)
```

설정(`.env`), 운영 명령, Slack 사용법, 로그 파일, 문제 해결은 [docs/operations.md](docs/operations.md)에 있습니다.

## 파일 구조

```text
src/
  index.js                 Slack 이벤트 처리, 요청 분기, 에이전트 실행
  request-policy.js        민감 요청 판별, 에이전트에 넘길 환경변수 필터
  agent-cli.js             에이전트 실행 인자 구성, 출력 파싱
  agent-contract.js        환경 추론, 결과 JSON 파싱, Slack 답변 형식
  job-queue.js             동시 실행 수를 제한하는 작업 큐
  github-issue.js          에러별 GitHub 이슈 생성·재사용
  daily-report-trigger.js  일일·주간(월 10:00) 리포트 워크플로 실행
  daily-insight.js         일일·주간 리포트 인사이트
  grafana-alert.js         Grafana 알럿 파싱, 분석 지침, 결과 형식
  attachments.js           긴 결과 파일 첨부
  report-actions.js        신고 알림 숨김·기각 버튼 처리
  audit-log.js             감사 기록
prompts/mody-agent.md      에이전트 지침
config/agent-result.schema.json  결과 JSON 스키마
config/alert-analysis.schema.json  알럿 분석 결과 JSON 스키마
docs/operations.md         운영 가이드
```

<p align="right"><a href="https://hits.sh/github.com/msk226/mody-slack-bot/"><img alt="방문자 수" src="https://hits.sh/github.com/msk226/mody-slack-bot.svg?label=%EB%B0%A9%EB%AC%B8%EC%9E%90&amp;color=FF6B6B&amp;labelColor=555555&amp;style=flat-square"></a></p>
