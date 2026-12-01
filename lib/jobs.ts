import { z } from "zod";
export const SOURCE_IDS = ["incruit","linkareer","alio","saramin","wanted","work24","jobkorea","remember","jobplanet","rocketpunch","jasoseol"] as const;
export type SourceId = typeof SOURCE_IDS[number];
export const SOURCES: {id:SourceId;name:string;url:string;mode:string;defaultMessage:string}[] = [
  {id:"incruit",name:"인크루트",url:"https://job.incruit.com/",mode:"공개 공고",defaultMessage:"첫 수집을 기다리고 있어요"},
  {id:"linkareer",name:"링커리어",url:"https://linkareer.com/list/recruit",mode:"공개 공고",defaultMessage:"첫 수집을 기다리고 있어요"},
  {id:"alio",name:"잡알리오",url:"https://job.alio.go.kr/recruit.do",mode:"공개 공고 · API",defaultMessage:"첫 수집을 기다리고 있어요"},
  {id:"saramin",name:"사람인",url:"https://www.saramin.co.kr/",mode:"공개 공고 · API 선택",defaultMessage:"첫 수집을 기다리고 있어요"},
  {id:"wanted",name:"원티드",url:"https://www.wanted.co.kr/",mode:"공식 API",defaultMessage:"API 인증키 설정이 필요해요"},
  {id:"work24",name:"고용24",url:"https://www.work24.go.kr/",mode:"공식 API",defaultMessage:"API 인증키 설정이 필요해요"},
  {id:"jobkorea",name:"잡코리아",url:"https://www.jobkorea.co.kr/",mode:"공개 공고 · API 선택",defaultMessage:"첫 수집을 기다리고 있어요"},
  {id:"remember",name:"리멤버",url:"https://career.rememberapp.co.kr/",mode:"연결 보류",defaultMessage:"공개 수집 경로의 접근 제한을 확인했어요"},
  {id:"jobplanet",name:"잡플래닛",url:"https://www.jobplanet.co.kr/",mode:"연결 보류",defaultMessage:"공개 수집 경로의 접근 제한을 확인했어요"},
  {id:"rocketpunch",name:"로켓펀치",url:"https://www.rocketpunch.com/",mode:"연결 보류",defaultMessage:"공개 수집 경로의 접근 제한을 확인했어요"},
  {id:"jasoseol",name:"자소설닷컴",url:"https://jasoseol.com/",mode:"연결 보류",defaultMessage:"공개 수집 경로의 접근 제한을 확인했어요"},
];
export const CATEGORIES = ["일반사무","사무보조","총무","인사","회계·경리","영업지원","구매·무역사무"] as const;
export const safeUrl = z.string().url().max(2000).refine(v=>/^https?:$/.test(new URL(v).protocol),"HTTP URL required");
export const postingSchema = z.object({
  source:z.enum(SOURCE_IDS),sourceJobId:z.string().min(1).max(160),company:z.string().min(1).max(200),title:z.string().min(1).max(500),
  location:z.string().max(500),region:z.enum(["서울","경기","인천","확인필요"]),category:z.enum(CATEGORIES),
  employment:z.enum(["정규직","전환형 인턴","확인필요"]),experience:z.enum(["신입","신입·경력","경력무관"]),
  salary:z.string().max(300).nullable(),postedAt:z.string().datetime().nullable(),deadlineAt:z.string().datetime().nullable(),
  deadlineLabel:z.string().max(100),url:safeUrl,applyUrl:safeUrl.nullable(),summary:z.string().max(1000),uncertain:z.boolean(),closed:z.boolean(),
});
export type Posting = z.infer<typeof postingSchema>;
export type Job = Posting & {id:string;firstSeenAt:string;lastSeenAt:string;sourceLinks?:{source:SourceId;url:string}[]};
export const stateSchema = z.object({source:z.enum(SOURCE_IDS),status:z.enum(["success","partial","error","blocked","needs_key","pending"]),message:z.string().max(300),scanned:z.number().int().min(0),accepted:z.number().int().min(0)});
export type CollectionState = z.infer<typeof stateSchema> & {lastAttemptAt?:string|null;lastSuccessAt?:string|null;count?:number};
export const ingestSchema = z.object({runId:z.string().regex(/^[a-zA-Z0-9_.:-]+$/).max(160),chunk:z.number().int().min(0).max(200),final:z.boolean(),postings:z.array(postingSchema).max(150),states:z.array(stateSchema).max(11)});
export function canonicalUrl(input:string) {
  try {const u=new URL(input);u.hash="";for(const k of [...u.searchParams.keys()])if(/^(utm_|ref$|referrer$|tracking)/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return u.toString().replace(/\/$/,"");}catch{return input;}
}
export function groupJobs(rows:Job[]):Job[] {
  const result=new Map<string,Job>();
  for(const row of rows){const key=row.applyUrl?`${row.company.replace(/\s+/g,"")}::${canonicalUrl(row.applyUrl)}`:row.id;const old=result.get(key);const link={source:row.source,url:row.url};
    if(old){if(!old.sourceLinks!.some(v=>v.source===row.source&&v.url===row.url))old.sourceLinks!.push(link);old.firstSeenAt=old.firstSeenAt<row.firstSeenAt?old.firstSeenAt:row.firstSeenAt;}
    else result.set(key,{...row,sourceLinks:[link]});}
  return [...result.values()];
}
export function isClosed(job:Pick<Posting,"closed"|"deadlineAt">,now=Date.now()){return job.closed||!!job.deadlineAt&&Date.parse(job.deadlineAt)<now;}
export function daysUntil(value:string,now=Date.now()){return Math.floor((Date.parse(value)+9*3600000)/86400000)-Math.floor((now+9*3600000)/86400000);}
export function defaultStates():CollectionState[]{return SOURCES.map(s=>({source:s.id,status:s.mode==="연결 보류"?"blocked":s.mode==="공식 API"?"needs_key":"pending",message:s.defaultMessage,scanned:0,accepted:0,lastAttemptAt:null,lastSuccessAt:null,count:0}));}
