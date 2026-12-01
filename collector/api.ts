import { XMLParser } from "fast-xml-parser";
import { classify,koreaDate,type Candidate } from "../lib/classify";
import type { SourceId,Posting } from "../lib/jobs";
import { fetchText,clean } from "./http";
const xml=new XMLParser({ignoreAttributes:false,attributeNamePrefix:"@_",parseTagValue:false});
const list=(v:any):any[]=>v==null?[]:Array.isArray(v)?v:[v];
const text=(v:any):string=>v==null?"":typeof v==="object"?String(v.name??v["#text"]??v.detail?.name??""):String(v);
export function parseSaramin(data:any):Candidate[]{
  if(!data.jobs)throw new Error("API 응답 또는 인증정보를 확인해 주세요");
  return list(data.jobs.job).map(j=>({source:"saramin",sourceJobId:String(j.id),company:text(j.company.detail),title:j.position.title,location:text(j.position.location),categoryText:text(j.position["job-code"]),employmentText:text(j.position["job-type"]),careerText:text(j.position["experience-level"]),salary:text(j.salary),url:j.url,postedAt:koreaDate(Number(j["posting-timestamp"])*1000),deadlineAt:Number(j["close-type"]?.code)===1?koreaDate(Number(j["expiration-timestamp"])*1000):null,deadlineLabel:text(j["close-type"])||"마감일 확인",closed:Number(j.active)===0}));
}
export function parseWork24(data:any):Candidate[]{
  const root=data.wantedRoot;if(!root||root.error)throw new Error("API 응답 또는 인증정보를 확인해 주세요");
  return list(root.wanted).map(j=>({source:"work24",sourceJobId:text(j.wantedAuthNo),company:text(j.company),title:text(j.title),location:text(j.region),categoryText:text(j.jobsNm),careerText:text(j.career),employmentText:({"10":"정규직","11":"계약직","20":"시간제","21":"시간제"} as Record<string,string>)[text(j.empTpCd)]??"",salary:`${text(j.salTpNm)} ${text(j.sal)}`.trim(),postedAt:koreaDate(text(j.regDt)),deadlineAt:koreaDate(text(j.closeDt),true),deadlineLabel:text(j.closeDt)||"마감일 확인",url:text(j.wantedInfoUrl),closed:false}));
}
export function apiConfigured(source:SourceId){return source==="saramin"?!!process.env.SARAMIN_ACCESS_KEY:source==="work24"?!!process.env.WORK24_AUTH_KEY:source==="wanted"?!!process.env.WANTED_API_URL:source==="jobkorea"?!!process.env.JOBKOREA_API_URL:false;}
export async function collectApi(source:SourceId):Promise<{postings:Posting[];scanned:number;failed:number;pages:number}>{
  let candidates:Candidate[]=[];
  if(source==="saramin"){
    // Seven keyword calls/run = 168/day, within the documented 500-call ceiling.
    for(const keyword of ["사무","총무","인사","회계","경리","영업지원","무역"]){const u=new URL("https://oapi.saramin.co.kr/job-search");u.search=new URLSearchParams({"access-key":process.env.SARAMIN_ACCESS_KEY!,keywords:keyword,count:"110",sort:"ud","job_type":"1,10","fields":"posting-date,expiration-date"}).toString();candidates.push(...parseSaramin(JSON.parse(await fetchText(u.toString(),{robots:false,headers:{Accept:"application/json"}}))));}
  }else if(source==="work24"){
    for(const region of ["11000","41000","28000"]){const u=new URL("https://www.work24.go.kr/cm/openApi/call/wk/callOpenApiSvcInfo210L01.do");u.search=new URLSearchParams({authKey:process.env.WORK24_AUTH_KEY!,callTp:"L",returnType:"XML",startPage:"1",display:"100",region,occupation:"02",career:"N|Z",empTp:"10"}).toString();candidates.push(...parseWork24(xml.parse(await fetchText(u.toString(),{robots:false}))));}
  }else{
    // Partner feeds differ by approved contract. Require an explicit field map,
    // rather than treating an unknown response shape as zero vacancies.
    const prefix=source.toUpperCase(),endpoint=process.env[`${prefix}_API_URL`]!,mapping=process.env[`${prefix}_FIELD_MAP`];
    if(!mapping)throw new Error("승인된 API 응답 필드 매핑 설정이 필요해요");
    const map=JSON.parse(mapping) as Record<string,string>,raw=await fetchText(endpoint,{robots:false,headers:process.env[`${prefix}_API_KEY`]?{Authorization:`Bearer ${process.env[`${prefix}_API_KEY`]}`}:{}});
    const data=raw.trim().startsWith("<")?xml.parse(raw):JSON.parse(raw);const get=(v:any,path:string)=>path.split(".").reduce((a,k)=>a?.[k],v);
    const items=get(data,map.items);if(items===undefined)throw new Error("API 응답 필드 구조가 변경됐어요");
    candidates=list(items).map(j=>{const candidate:any={source};for(const [field,path]of Object.entries(map))if(field!=="items")candidate[field]=text(get(j,path));candidate.description=clean(candidate.description??"");candidate.postedAt=koreaDate(candidate.postedAt);candidate.deadlineAt=koreaDate(candidate.deadlineAt,true);return candidate as Candidate;});
  }
  const unique=[...new Map(candidates.map(c=>[c.sourceJobId,c])).values()];
  return {postings:unique.map(classify).filter((p):p is Posting=>p!==null),scanned:unique.length,failed:0,pages:1};
}
