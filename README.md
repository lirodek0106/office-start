# 첫출근

서울·경기·인천에서 신입이 지원할 수 있는 사무직 정규직·전환형 인턴을 모으는 반응형 웹사이트입니다. 관심 공고·숨김·지원 상태는 방문자의 브라우저에만 저장합니다. 이력서나 개인정보는 수집하지 않습니다.

## 실행 구조

- 화면/조회 API: React + Vinext, Sites의 Cloudflare Worker에 배포합니다.
- 저장소: D1. `drizzle/`의 생성된 마이그레이션이 배포 시 적용됩니다.
- 수집기: Node.js 24 + TypeScript + Cheerio. GitHub Actions에서 매시간 **17분**에 실행하고 인증된 `/api/ingest`로 결과를 전송합니다. 한국시간으로도 매시간 17분입니다.
- 기본 목록: 수도권, 지정된 사무 직무, 신입·신입/경력·경력무관, 정규직·전환형 인턴. 불명확한 근무지/고용형태는 ‘조건 확인 필요’ 필터로 분리합니다.
- 기본 수집 범위: 출처별 최근 목록 최대 6페이지, 관련 상세 최대 60건/실행. 새 공고와 수정된 공고를 갱신하며 과거에 수집한 공고도 마감일까지 유지합니다. 원본 전체 공고의 완전한 복제를 보장하지 않습니다.

## 연결되는 출처

| 출처 | 방식/설정 |
|---|---|
| 인크루트 | 공개 목록 + JobPosting 상세. EUC-KR 디코딩 |
| 링커리어 | 공개 HTML에 포함된 목록/상세 데이터 + JobPosting |
| 잡알리오 | 경영·회계·사무 NCS 공개 목록 + 상세 |
| 사람인 | 공개 검색 결과의 공고 요약 수집. API 키 없이 실행, `SARAMIN_ACCESS_KEY`가 있으면 공식 API 우선 |
| 고용24 | 공식 API, `WORK24_AUTH_KEY` 필요 |
| 잡코리아 | 공개 일반 공고 목록의 HTML 수집. 페이지별 조회 지원, API 키 없이 실행 |
| 원티드 | 승인된 공식 파트너 API URL/인증정보와 응답 필드 매핑 필요 |
| 리멤버·잡플래닛·로켓펀치·자소설닷컴 | 현재 공개 수집 경로 접근 제한으로 보류. 차단 우회 안 함 |

사람인·잡코리아는 인증정보 없이 공개 목록을 수집합니다. 회사명·공고명·지역·경력·고용형태·마감일 등 목록의 요약과 원문 링크만 저장하고, 채용공고 본문 전체나 연락처는 복제하지 않습니다. 사람인은 여섯 직무 검색어별 최근 한 페이지씩, 잡코리아는 일반 공고 목록 최대 여섯 페이지를 확인합니다. 동일 공고 ID는 갱신하고, ‘정규직 외’처럼 고용형태가 혼합된 공고는 기본 목록에서 숨깁니다. 원티드·고용24는 인증정보가 없으면 ‘연결 준비’로 표시합니다. 제공기관 승인과 실제 응답을 받기 전에는 API 연동 완료로 간주하지 않습니다. 원티드·잡코리아의 선택적 파트너 API 응답 차이는 `*_FIELD_MAP`으로 명시적으로 설정합니다.

## 로컬 개발

Node.js >=22.13.0 (권장 24), Git이 필요합니다.

```sh
npm ci
npm run typecheck
npm test
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_modern_venus.sql
npm run dev -- --port 5173
```

`http://127.0.0.1:5173`에서 확인합니다. 로컬 데이터베이스와 운영 데이터베이스는 별개입니다. 적용한 마이그레이션을 다시 실행하지 마세요. 스키마 변경 시 `npm run db:generate`로 새 마이그레이션을 만듭니다.

공개 공고 수집을 실제로 점검하되 서버에 쓰지 않으려면:

```sh
npm run collect -- --dry-run
npm run collect -- --dry-run --only=linkareer,alio
```

결과는 Git에서 제외된 `outputs/collection.json`에 저장됩니다. API 키는 `.env.example`에 이름만 안내합니다. 파일을 복사했다고 환경변수가 자동 로드되지는 않습니다. 실행 환경 또는 GitHub Secrets에서 설정하세요.

## 예약 실행 설정

GitHub 저장소의 기본 브랜치에 `.github/workflows/collect.yml`이 있어야 합니다.

1. Repository Variables에 `SITE_URL`을 배포 주소로 설정합니다.
2. 충분히 긴 난수 `INGEST_TOKEN`을 생성해 GitHub Repository Secret과 Sites 운영 Secret에 같은 값으로 설정합니다. 코드·로그·공개 변수에 넣지 않습니다.
3. Sites 환경변수를 변경했다면 새 버전을 배포해 적용합니다.
4. GitHub Actions의 **Hourly job collection → Run workflow**를 실행합니다. 특정 출처만 점검할 때는 `sources`에 `saramin` 또는 `saramin,jobkorea`를 입력할 수 있습니다. 예약 실행은 모든 활성 출처를 수집합니다.
5. 실행 성공 후 사이트의 수집 현황에서 최신 성공 시각과 공고 건수를 확인합니다.

수집 실패는 저장된 공고를 삭제하지 않습니다. 403·429 응답과 robots.txt 제한은 우회하지 않고 오류로 기록합니다. 오류가 있는 활성 출처는 workflow 실패로도 보고해 운영자가 확인할 수 있습니다. 예상된 네 개 보류 출처는 실행 실패 사유가 아닙니다.

무료 GitHub 예약 실행은 지연/누락될 수 있으며 공개 저장소가 60일간 활동이 없으면 자동 중지될 수 있습니다. 이 경우 Actions에서 워크플로를 다시 활성화합니다. 사이트는 마지막 성공 후 2시간이 지나면 갱신 지연을 표시합니다. 실행은 겹치지 않게 직렬화하고 15분 제한을 둡니다. 유료 실행기나 유료 서비스로 자동 전환하지 않습니다.

## API 계약

- `GET /api/jobs`: `{ jobs: Job[] }`. 동일 기업·동일 지원 URL의 공고는 출처 링크를 묶습니다. 제목이 같다는 이유로 합치지 않습니다.
- `GET /api/sources`: 출처별 연결 상태, 마지막 시도/성공, 등록 공고 수.
- `POST /api/ingest`: `Authorization: Bearer <INGEST_TOKEN>` 필수. `{ runId, chunk, final, postings, states }` 형태. 150건 이하, 1.5MB 이하를 검증하며 수집기는 100건 단위로 전송합니다. `runId:chunk` 중복 전송을 처리합니다.

내부 표준 필드와 검증은 `lib/jobs.ts`, 수집 분류는 `lib/classify.ts`에 있습니다. 원티드/잡코리아 `*_FIELD_MAP`은 다음과 같이 **승인된 응답 명세에 맞춰** 구성합니다. 이 예의 응답 경로는 설명용이며 해당 플랫폼의 실제 응답 명세를 대신하지 않습니다.

```json
{"items":"data.jobs","sourceJobId":"id","company":"company.name","title":"title","location":"location","careerText":"career","employmentText":"employment","categoryText":"category","url":"url","deadlineAt":"deadline"}
```

## 검증

`npm test`는 수도권·직무·필수 경력, 전환형/체험형 인턴, 혼합 공고, 한국시간 마감일, 중복 묶기, API 응답 오류, 입력 검증, 쓰기 인증을 검사합니다. 브라우저에서 검색, 관심 공고 저장, 지원 상태, PC/휴대폰 레이아웃을 확인합니다. 실서비스 쓰기는 실제 클라우드 수집기 실행과 결과 재조회로 별도 검증합니다.
