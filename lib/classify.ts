import type { Posting } from "./jobs";
export type Candidate = {source:Posting["source"];sourceJobId:string;company:string;title:string;location?:string;categoryText?:string;employmentText?:string;careerText?:string;description?:string;salary?:string|null;postedAt?:string|null;deadlineAt?:string|null;deadlineLabel?:string;url:string;applyUrl?:string|null;closed?:boolean};
export function isOfficeTitleCandidate(title:string):boolean {
  if(/보험설계사|방문판매|텔레마케터|콜센터 상담|생산직|건설현장|요양보호사/.test(title))return false;
  const officeTitle=/사무|행정|총무|인사|회계|경리|재무|세무|무역|구매|영업\s*지원|영업\s*관리|경영\s*지원/.test(title);
  return officeTitle||!/디자이너|개발자|프로그래머|엔지니어|퍼블리셔|간호사|약사|물리치료사|영상편집|영업담당|영업사원|영업부|영업직|마케터/.test(title);
}
export function classify(c:Candidate):Posting|null {
  if(!c.company.trim()||!c.title.trim()||!isOfficeTitleCandidate(c.title))return null;
  const text=`${c.title} ${(c.categoryText??"").replace(/경영[·.ㆍ]?회계[·.ㆍ]?사무/g,"일반사무")}`.replace(/\s+/g," "), description=c.description??"";
  let category:Posting["category"]|undefined;
  if(/회계|경리|재무|세무|전표|결산/.test(text))category="회계·경리";
  else if(/영업\s*지원|영업\s*관리|영업\s*사무|수주\s*관리/.test(text))category="영업지원";
  else if(/구매|무역\s*사무|수출입|무역\s*관리|수입\s*사무|수출\s*사무|자재\s*관리/.test(text))category="구매·무역사무";
  else if(/인사|채용\s*담당|급여\s*관리|\bHRM?\b/i.test(text))category="인사";
  else if(/총무/.test(text))category="총무";
  else if(/사무\s*보조|행정\s*보조|문서\s*관리|자료\s*입력|데이터\s*입력/.test(text))category="사무보조";
  else if(/일반\s*사무|일반\s*행정|행정직|사무직|사무원|경영\s*지원|경영.?회계.?사무|사무.?행정|행정.?사무|사업\s*지원|운영\s*지원/.test(text))category="일반사무";
  if(!category)return null;
  const career=`${c.careerText??""} ${c.title}`;
  if(/(?:경력|실무\s*경험)\s*[:：]?\s*[1-9]\d*\s*년/.test(c.careerText??"")&&!/신입|경력\s*무관/.test(c.careerText??""))return null;
  if(/(?:필수|자격요건|지원자격)[^.!\n]{0,45}(?:경력|실무\s*경험)\s*[1-9]\d*\s*년\s*이상/.test(description)||/(?:경력|실무\s*경험)\s*[1-9]\d*\s*년\s*이상[^.!\n]{0,15}(?:필수|보유자)/.test(description))return null;
  let experience:Posting["experience"];
  if(/신입/.test(career))experience=/경력/.test(career)?"신입·경력":"신입";
  else if(/경력\s*무관|경력\s*없음|경험\s*무관|경력제한\s*없음/.test(career))experience="경력무관";
  else return null;
  const emp=c.employmentText??"";
  let employment:Posting["employment"]="확인필요";
  if(/정규직/.test(emp)&&(/계약직|기간제|체험형|인턴/.test(emp)||/외\s*$/.test(emp))&&!/전환형|채용연계|정규직전환/.test(emp))employment="확인필요";
  else if(/인턴|intern/i.test(emp)){
    if(/체험형|전환\s*불가|전환\s*없음/.test(`${emp} ${c.title}`))return null;
    if(/채용\s*연계|채용형|전환형|정규직\s*전환|전환\s*가능/.test(`${emp} ${c.title} ${description}`))employment="전환형 인턴";else return null;
  }else if(/정규직/.test(emp)){
    // Bulk mixed-contract postings need manual confirmation, not a regular-job label.
    employment=/계약직|기간제|체험형/.test(emp)?"확인필요":"정규직";
  }else if(/계약|파견|아르바이트|시간제|프리랜서|기간제|위촉|일용|무기계약/.test(emp))return null;
  else if(/정규직/.test(c.title))employment="정규직";
  const location=(c.location??"").trim();
  const region:Posting["region"]=/서울/.test(location)?"서울":/경기|수원|성남|판교|용인|고양|안양|부천|안산|화성|평택|의정부|시흥|파주|김포|광명|과천|군포|의왕|하남|남양주|구리|양주|오산|이천|안성|포천|여주|동두천|가평|양평|연천/.test(location)?"경기":/인천/.test(location)?"인천":"확인필요";
  if(region==="확인필요"&&location&&!/전국|미정|협의|확인/.test(location))return null;
  const date=(v?:string|null)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
  return {source:c.source,sourceJobId:c.sourceJobId,company:c.company.trim().slice(0,200),title:c.title.trim().slice(0,500),location:location.slice(0,500),region,category,employment,experience,salary:c.salary?.slice(0,300)||null,postedAt:date(c.postedAt),deadlineAt:date(c.deadlineAt),deadlineLabel:c.deadlineLabel?.slice(0,100)||"마감일 확인",url:c.url,applyUrl:c.applyUrl||null,summary:description.replace(/\s+/g," ").trim().slice(0,1000),uncertain:region==="확인필요"||employment==="확인필요",closed:!!c.closed};
}
export function koreaDate(value?:string|number|null,end=false):string|null{
  if(!value)return null;const s=String(value);if(typeof value==="number"||/^\d{13}$/.test(s)){const d=new Date(Number(value));return Number.isFinite(d.getTime())?d.toISOString():null;}
  const m=s.match(/(20\d{2})[.\-/]?(\d{2})[.\-/]?(\d{2})/);if(m&&!s.includes("T")){const d=new Date(`${m[1]}-${m[2]}-${m[3]}T${end?"23:59:59":"00:00:00"}+09:00`);return Number.isFinite(d.getTime())?d.toISOString():null;}return Number.isFinite(Date.parse(s))?new Date(s).toISOString():null;
}
