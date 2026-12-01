import * as cheerio from "cheerio";
import { classify,koreaDate,type Candidate } from "../lib/classify";
import { type Posting,type SourceId } from "../lib/jobs";
import { fetchText,clean,jsonLd,absolute } from "./http";
import { collectBoard } from "./boards";
type Dict=Record<string,any>;
const pageLimit=()=>Math.min(20,Math.max(1,Number(process.env.MAX_LIST_PAGES)||6));
const detailLimit=()=>Math.min(150,Math.max(1,Number(process.env.MAX_DETAILS_PER_SOURCE)||60));
const arr=(v:any):any[]=>v==null?[]:Array.isArray(v)?v:[v];
const schemaEmployment=(v:any)=>arr(v).map(e=>e==="FULL_TIME"?"정규직":e==="CONTRACTOR"?"계약직":e==="INTERN"?"인턴":String(e)).join(" ");
const schemaLocation=(v:any)=>arr(v).map(j=>{const a=j?.address??j;if(typeof a==="string")return a;const parts=[a?.addressRegion,a?.addressLocality,a?.streetAddress].filter(Boolean) as string[];return parts.filter((p,i)=>!parts.slice(i+1).some(other=>other.includes(p))).join(" ");}).join(" / ");
function apollo(html:string):Dict{
  const $=cheerio.load(html);const text=$("#__NEXT_DATA__").text();if(!text)throw new Error("목록 데이터 구조가 변경됐어요");
  const state=JSON.parse(text).props?.pageProps?.__APOLLO_STATE__;if(!state)throw new Error("공고 데이터 구조가 변경됐어요");return state;
}
function resolved(state:Dict,value:any):any{return value?.__ref?state[value.__ref]??{}:value??{};}
function names(state:Dict,values:any){return arr(values).map(v=>resolved(state,v).name??"").filter(Boolean).join(" ");}
export function parseLinkareerList(html:string):Candidate[]{
  const state=apollo(html),root=state.ROOT_QUERY??{},key=Object.keys(root).find(k=>k.startsWith("activities("));
  if(!key||!Array.isArray(root[key]?.nodes))throw new Error("목록 데이터 구조가 변경됐어요");
  return root[key].nodes.map((ref:any)=>{
    const a=resolved(state,ref),types: string[]=a.jobTypes??[];
    const careerText=types.includes("NEW")?types.includes("CAREER")?"신입 경력":"신입":types.includes("INTERN")?"신입":"경력";
    const intern=arr(a.recruitInformations).flatMap(r=>arr(resolved(state,r).internTypes));
    const internText=names(state,intern);
    return {source:"linkareer",sourceJobId:String(a.id),company:a.organizationName??"",title:a.title??"",location:`${names(state,a.regions)} ${names(state,a.regionDistricts)}`,categoryText:names(state,a.categories),careerText,employmentText:types.includes("INTERN")?`인턴 ${internText}`:"",deadlineAt:koreaDate(a.recruitCloseAt),deadlineLabel:a.recruitType==="ALWAYS"?"상시채용":a.recruitType==="ASAP"?"채용시 마감":"접수 마감",url:`https://linkareer.com/activity/${a.id}`};
  });
}
export function parseLinkareerDetail(html:string,base:Candidate):Candidate{
  const state=apollo(html),a=state[`Activity:${base.sourceJobId}`];if(!a)throw new Error("상세 공고 구조가 변경됐어요");
  const ld=jsonLd(html),description=clean(resolved(state,a.detailText).text??ld?.description??"");
  const interns=names(state,a.distinctInternTypes);
  let employmentText=schemaEmployment(ld?.employmentType)||base.employmentText;
  if((a.jobTypes??[]).includes("INTERN"))employmentText=`인턴 ${interns} ${base.employmentText??""}`;
  return {...base,company:a.organizationName??base.company,title:a.title??base.title,employmentText,description,location:schemaLocation(ld?.jobLocation)||base.location,postedAt:koreaDate(ld?.datePosted??a.createdAt),deadlineAt:koreaDate(ld?.validThrough??a.recruitCloseAt),applyUrl:absolute(a.applyDetail,base.url),salary:a.salary?String(a.salary):null,closed:a.status==="CLOSED"};
}
export function parseIncruitList(html:string):Candidate[]{
  const $=cheerio.load(html),result:Candidate[]=[];
  $(".cell_mid .cl_top a[href*='jobpost.asp?job=']").each((_,el)=>{
    const row=$(el).closest("li"),url=absolute($(el).attr("href"),"https://job.incruit.com/");if(!url||!row.length)return;
    const spans=row.find(".cell_mid .cl_md span").map((_,e)=>$(e).text().trim()).get();
    result.push({source:"incruit",sourceJobId:new URL(url).searchParams.get("job")!,company:row.find(".cpname").first().text().trim(),title:$(el).text().trim(),location:spans[0]??"",careerText:spans[1]??"",employmentText:spans[3]??"",categoryText:row.find(".cell_mid .cl_btm").text(),deadlineLabel:row.find(".cell_last .cl_btm span").first().text().trim()||"마감일 확인",url});
  });
  if(!result.length&&!/검색결과가 없습니다|검색된 채용정보가 없습니다/.test($.text()))throw new Error("목록 구조가 변경됐어요");return result;
}
export function parseIncruitDetail(html:string,base:Candidate):Candidate{
  const ld=jsonLd(html);if(!ld)throw new Error("상세 공고 구조가 변경됐어요");
  return {...base,title:ld.title??base.title,company:ld.hiringOrganization?.name??base.company,description:clean(ld.description??""),location:schemaLocation(ld.jobLocation)||base.location,employmentText:schemaEmployment(ld.employmentType)||base.employmentText,careerText:clean(typeof ld.experienceRequirements==="string"?ld.experienceRequirements:ld.experienceRequirements?.description??base.careerText??""),postedAt:koreaDate(ld.datePosted),deadlineAt:koreaDate(ld.validThrough),salary:ld.baseSalary?clean(JSON.stringify(ld.baseSalary)):null};
}
export function parseAlioList(html:string):Candidate[]{
  const $=cheerio.load(html),out:Candidate[]=[];
  $("a[href^='/recruitview.do?idx=']").each((_,el)=>{const td=$(el).closest("tr").find("td"),url=absolute($(el).attr("href"),"https://job.alio.go.kr")!;
    if(td.length<8)return;const close=td.eq(7).text().match(/(?:20)?(\d{2})\.(\d{2})\.(\d{2})/);out.push({source:"alio",sourceJobId:new URL(url).searchParams.get("idx")!,company:td.eq(3).text().trim(),title:$(el).text().trim(),location:td.eq(4).text().trim(),categoryText:"경영·회계·사무",employmentText:td.eq(5).text().trim(),careerText:"신입",postedAt:koreaDate(td.eq(6).text().trim()),deadlineAt:close?koreaDate(`20${close[1]}.${close[2]}.${close[3]}`,true):null,deadlineLabel:"접수 마감",url,closed:td.eq(8).text().includes("마감")});});
  if(!out.length&&!/검색된.*없|조회된.*없|자료가 없습니다|등록된.*없|존재하지/.test($.text())&&!/기관명/.test($("thead").text()))throw new Error("목록 구조가 변경됐어요");return out;
}
export function parseAlioDetail(html:string,base:Candidate):Candidate{
  const $=cheerio.load(html),fields:Record<string,string>={};$("th").each((_,el)=>{const key=$(el).text().replace(/\s+/g,"");fields[key]=$(el).next("td").text().replace(/\s+/g," ").trim();});
  if(!fields["채용구분"])throw new Error("상세 공고 구조가 변경됐어요");
  const dates=fields["채용기간"]?.match(/20\d{2}[.\-/]\d{2}[.\-/]\d{2}/g);
  const sections=$(".interviewName").map((_,e)=>$(e).text().trim()).get();
  return {...base,careerText:fields["채용구분"],categoryText:fields["표준직무(NCS)"]??base.categoryText,employmentText:fields["고용형태"]??base.employmentText,location:fields["근무지"]??base.location,description:[...sections,fields["응시자격"],fields["결격사유"]].filter(Boolean).join("\n"),salary:fields["급여정보"]||null,deadlineAt:koreaDate(dates?.at(-1),true)??base.deadlineAt,postedAt:koreaDate(fields["등록일"])??base.postedAt};
}
export type CollectionResult={postings:Posting[];scanned:number;failed:number;pages:number};
export async function collectPublic(source:SourceId):Promise<CollectionResult>{
  if(source==="saramin"||source==="jobkorea")return collectBoard(source);
  const seen=new Set<string>(),candidates:Candidate[]=[];let pages=0;
  for(let page=1;page<=pageLimit();page++){
    let items:Candidate[];
    if(source==="linkareer")items=parseLinkareerList(await fetchText(`https://linkareer.com/list/recruit?page=${page}`));
    else if(source==="incruit")items=parseIncruitList(await fetchText(`https://job.incruit.com/jobdb_list/searchjob.asp?ct=3&ty=2&cd=11&kw=%BB%E7%B9%AB&page=${page}`,{encoding:"euc-kr"}));
    else items=parseAlioList(await fetchText(`https://job.alio.go.kr/recruit.do?detail_code=R600002&work_type=R1010&work_type=R1070&pageSet=50&pageNo=${page}`));
    pages++;const fresh=items.filter(c=>!seen.has(c.sourceJobId));for(const c of fresh){seen.add(c.sourceJobId);candidates.push(c);}if(!fresh.length)break;
  }
  const postings:Posting[]=[];let failed=0,details=0;
  for(const c of candidates){
    // Alio bulk listings need detail classification even when the first listed mode is a contract.
    const prelim=classify(source==="alio"?{...c,employmentText:""}:c);if(!prelim)continue;
    if(details>=detailLimit())break;details++;
    try{const html=await fetchText(c.url,{encoding:source==="incruit"?"euc-kr":"utf-8"});const detail=source==="linkareer"?parseLinkareerDetail(html,c):source==="incruit"?parseIncruitDetail(html,c):parseAlioDetail(html,c);const job=classify(detail);if(job)postings.push(job);}
    catch{failed++;}
  }
  return {postings,scanned:candidates.length,failed,pages};
}
