import test from "node:test";
import assert from "node:assert/strict";
import { listingDeadline,parseJobkoreaList,parseSaraminList } from "../collector/boards";
import { classify,isOfficeTitleCandidate } from "../lib/classify";
import { defaultStates,postingSchema } from "../lib/jobs";

const now=Date.parse("2026-12-01T15:30:00Z"); // December 2 in Korea.
const saramin=`<div class="item_recruit"><div class="area_job"><h2 class="job_tit"><a title="총무 및 경리 신입 채용" href="/zf_user/jobs/relay/view?rec_idx=12345&amp;search_uuid=ignored">요약</a></h2><div class="job_date"><span class="date">~ 01/04(월)</span></div><div class="job_condition"><span>경기 수원시</span><span>신입·경력</span><span>초대졸↑</span><span>정규직</span><span>연봉 3,000만원</span></div><div class="job_sector"><a>총무</a><a>경리사무원</a><span class="job_day">등록일 26/12/01</span></div></div><div class="area_corp"><strong class="corp_name">예시회사</strong></div></div>`;
const row=`<tr data-gno="54321"><td class="tplCo"><a class="link">다른회사</a></td><td class="tplTit"><strong><a title="사무지원 | 인사 신입" href="/Recruit/GI_Read/54321?tracking=x">사무지원</a></strong><button data-brazeinfo="사무지원 | 인사 신입|54321|1111|2026-12-01|2027-01-15|다른회사|222"></button><button data-gainfo='{ "dimension46":"서울, 경기" }'></button><div class="etc"><span class="cell">경력무관</span><span class="cell">학력무관</span><span class="cell">부산 외</span><span class="cell">정규직</span><span class="cell"></span></div><div class="dsc">인사, 사무행정</div></td><td><span class="date">~01/15(금)</span></td></tr>`;

test("사람인 공개 검색 결과의 조건과 원문 URL을 추출한다",()=>{
  const candidate=parseSaraminList(saramin,now)[0],p=classify(candidate)!;
  assert.equal(p.company,"예시회사");assert.equal(p.location,"경기 수원시");assert.equal(p.experience,"신입·경력");assert.equal(p.employment,"정규직");
  assert.equal(p.deadlineAt,"2027-01-04T14:59:59.000Z");assert.equal(p.postedAt,"2026-11-30T15:00:00.000Z");
  assert.equal(p.url,"https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=12345");assert.equal(postingSchema.safeParse(p).success,true);
});
test("사람인의 파견직은 제외하고 정규직 외는 조건 확인으로 분리한다",()=>{
  assert.equal(classify(parseSaraminList(saramin.replace("<span>정규직</span>","<span>파견직</span>"),now)[0]),null);
  const p=classify(parseSaraminList(saramin.replace("<span>정규직</span>","<span>정규직 외</span>"),now)[0]);assert.equal(p?.uncertain,true);
});
test("잘못 붙은 사무 직무 태그가 디자이너 공고를 포함시키지 않는다",()=>{
  const candidate=parseSaraminList(saramin,now)[0];
  assert.equal(classify({...candidate,title:"인하우스 디자이너 신입 및 경력직 채용",categoryText:"영업지원, 사무직"}),null);
  assert.ok(classify({...candidate,title:"디자인팀 사무보조 신입 채용",categoryText:"사무보조"}));
  // The read path applies the same title guard to listings saved before the fix.
  assert.equal(isOfficeTitleCandidate("인하우스 디자이너 신입 및 경력직 채용"),false);
  assert.equal(isOfficeTitleCandidate("디자인팀 사무보조 신입 채용"),true);
});
test("잡코리아는 하위 요소의 정확한 날짜와 전체 지역을 읽는다",()=>{
  const html=`<div id="product"><table>${row.replaceAll("54321","99999")}</table></div><div id="dev-gi-list"><table>${row}</table></div>`;
  const candidates=parseJobkoreaList(html,now);assert.equal(candidates.length,1);const p=classify(candidates[0])!;
  assert.equal(p.sourceJobId,"54321");assert.equal(p.location,"서울, 경기");assert.equal(p.region,"서울");
  assert.equal(p.postedAt,"2026-11-30T15:00:00.000Z");assert.equal(p.deadlineAt,"2027-01-15T14:59:59.000Z");
  assert.equal(p.url,"https://www.jobkorea.co.kr/Recruit/GI_Read/54321");assert.equal(postingSchema.safeParse(p).success,true);
});
test("잡코리아 페이지 이동에서 반환한 공개 HTML 조각을 읽는다",()=>{
  assert.equal(parseJobkoreaList(`<div class="tplJobListWrap"><table>${row}</table></div>`,now).length,1);
  const html=`<div class="tplJobListWrap"><table>${row.replace("~01/15(금)","채용시 마감")}</table></div>`;
  assert.equal(parseJobkoreaList(html,now)[0].deadlineAt,null);
});
test("마감일은 한국시간 날짜·연도 경계와 유효한 달력을 지킨다",()=>{
  assert.equal(listingDeadline("D-0",now),"2026-12-02T14:59:59.000Z");assert.equal(listingDeadline("D-3",now),"2026-12-05T14:59:59.000Z");
  assert.equal(listingDeadline("~12/30",Date.parse("2027-01-01T00:00:00Z")),"2026-12-30T14:59:59.000Z");
  assert.equal(listingDeadline("~2026.02.31",now),null);assert.equal(listingDeadline("~02/31",now),null);assert.equal(listingDeadline("상시채용",now),null);
});
test("사람인·잡코리아는 인증키 대기 상태로 시작하지 않는다",()=>{
  for(const source of ["saramin","jobkorea"])assert.equal(defaultStates().find(s=>s.source===source)?.status,"pending");
  assert.throws(()=>parseSaraminList("<html>changed</html>"));assert.throws(()=>parseJobkoreaList("<html>changed</html>"));
});
