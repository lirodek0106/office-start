import * as cheerio from "cheerio";
import { classify,koreaDate,type Candidate } from "../lib/classify";
import type { Posting } from "../lib/jobs";
import { fetchText } from "./http";

// Dates without a year are anchored to Korea's calendar, not the runner's UTC date.
export function listingDeadline(value:string,now=Date.now()):string|null {
  const calendar=(year:number,month:number,day:number)=>{
    const date=new Date(Date.UTC(year,month-1,day));
    return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?new Date(date.getTime()+15*3600000-1000).toISOString():null;
  };
  const full=value.match(/(20\d{2})[./-](\d{1,2})[./-](\d{1,2})/);
  if(full)return calendar(Number(full[1]),Number(full[2]),Number(full[3]));
  const today=new Date(now+9*3600000);
  const dayStart=Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate());
  const days=value.match(/D\s*-\s*(\d+)/i);
  if(days||/오늘\s*마감/.test(value))return new Date(dayStart+(days?Number(days[1]):0)*86400000+15*3600000-1000).toISOString();
  const md=value.match(/(?:~\s*)?(\d{1,2})\s*[./]\s*(\d{1,2})/);
  if(!md)return null;
  let year=today.getUTCFullYear();const month=Number(md[1]),day=Number(md[2]);
  if(month<1||month>12||day<1||day>31)return null;
  // Current listings may close early next year, while expired dates stay expired.
  if(today.getUTCMonth()>=9&&month<=2)year++;
  if(today.getUTCMonth()<=1&&month>=11)year--;
  return calendar(year,month,day);
}

export function parseSaraminList(html:string,now=Date.now()):Candidate[] {
  const $=cheerio.load(html),rows:Candidate[]=[];
  $(".item_recruit").each((_,el)=>{
    const row=$(el),link=row.find(".job_tit a[href*='rec_idx=']").first();
    const href=link.attr("href");if(!href)return;
    const id=new URL(href,"https://www.saramin.co.kr").searchParams.get("rec_idx");if(!id)return;
    const conditions=row.find(".job_condition > span").map((_,e)=>$(e).text().replace(/\s+/g," ").trim()).get();
    const dateLabel=row.find(".job_date .date").first().text().trim();
    const category=row.find(".job_sector a").map((_,e)=>$(e).text().trim()).get().join(" · ");
    const posted=row.find(".job_day").text().match(/등록일\s*(\d{2})[./](\d{2})[./](\d{2})/);
    const title=link.attr("title")||link.text().trim();
    rows.push({source:"saramin",sourceJobId:id,company:row.find(".corp_name").text().trim(),title,location:conditions[0]??"",careerText:conditions[1]??"",employmentText:conditions[3]??"",categoryText:category,salary:conditions[4]||null,postedAt:posted?koreaDate(`20${posted[1]}-${posted[2]}-${posted[3]}`):null,deadlineAt:listingDeadline(dateLabel,now),deadlineLabel:dateLabel||"마감일 확인",closed:/^마감$|접수종료/.test(dateLabel),url:`https://www.saramin.co.kr/zf_user/jobs/relay/view?rec_idx=${id}`,description:[category,...conditions].filter(Boolean).join(" · ")});
  });
  if(!rows.length&&!/검색결과가 없습니다|검색 결과가 없습니다|검색된 채용정보가 없습니다|검색결과\s*0건/.test($.text()))throw new Error("사람인 공개 목록 구조가 변경됐어요");
  return rows;
}

export function parseJobkoreaList(html:string,now=Date.now()):Candidate[] {
  const $=cheerio.load(html),rows:Candidate[]=[];
  const selector=$("#dev-gi-list").length?"#dev-gi-list tr[data-gno]":".tplJobListWrap tr[data-gno]";
  $(selector).each((_,el)=>{
    const row=$(el),id=row.attr("data-gno");if(!id)return;
    const link=row.find(".tplTit strong > a").first(),company=row.find(".tplCo > a.link").first().text().trim();
    const cells=row.find(".tplTit .etc .cell").map((_,e)=>$(e).text().replace(/\s+/g," ").trim()).get();
    const metadata=row.attr("data-brazeinfo")??row.find("[data-brazeinfo]").first().attr("data-brazeinfo")??"";
    const dates=metadata.match(/\b20\d{2}-\d{2}-\d{2}\b/g)??[];
    let locations=cells[2]??"";
    try{const info=JSON.parse(row.attr("data-gainfo")??row.find("[data-gainfo]").first().attr("data-gainfo")??"{}");if(typeof info.dimension46==="string"&&info.dimension46.trim())locations=info.dimension46;}catch{}
    const dateLabel=row.find(".date").text().replace(/\s+/g," ").trim(),category=row.find(".tplTit .dsc").text().replace(/\s+/g," ").trim();
    rows.push({source:"jobkorea",sourceJobId:id,company,title:link.attr("title")||link.text().trim(),location:locations,careerText:cells[0]??"",employmentText:cells[3]??"",categoryText:category,salary:cells[4]||null,postedAt:koreaDate(dates[0]),deadlineAt:/채용시|상시/.test(dateLabel)?null:koreaDate(dates[1],true)??listingDeadline(dateLabel,now),deadlineLabel:dateLabel||"마감일 확인",closed:/^마감$|접수종료/.test(dateLabel),url:`https://www.jobkorea.co.kr/Recruit/GI_Read/${id}`,description:[category,...cells].filter(Boolean).join(" · ")});
  });
  if(!rows.length&&!/검색된.*없|등록된.*없|조회된.*없|검색 결과가 없습니다/.test($.text()))throw new Error("잡코리아 공개 목록 구조가 변경됐어요");
  return rows;
}

export async function collectBoard(source:"saramin"|"jobkorea") {
  const limit=Math.min(8,Math.max(1,Number(process.env.MAX_LIST_PAGES)||6));
  const candidates=new Map<string,Candidate>();let pages=0,failed=0;
  for(let page=1;page<=limit;page++){
    let url:string;
    if(source==="saramin"){
      const keywords=["사무","회계","인사","총무","영업지원","무역"];
      url=`https://www.saramin.co.kr/zf_user/search?searchword=${encodeURIComponent(keywords[(page-1)%keywords.length])}&recruitSort=reg_dt&recruitPage=${Math.floor((page-1)/keywords.length)+1}`;
    }else url="https://www.jobkorea.co.kr/Recruit/Home/_GI_List/";
    try{
      // These are the same read-only HTML form requests used by the public list.
      const options=source==="jobkorea"?{method:"POST" as const,headers:{"Content-Type":"application/x-www-form-urlencoded; charset=UTF-8","X-Requested-With":"XMLHttpRequest",Referer:"https://www.jobkorea.co.kr/recruit/joblist?menucode=local&localorder=1"},body:new URLSearchParams({page:String(page),pagesize:"40",order:"2",tabindex:"0",direct:"0",onePick:"0",confirm:"0",profile:"0"}).toString()}:{};
      const html=await fetchText(url,options),items=source==="saramin"?parseSaraminList(html):parseJobkoreaList(html);
      pages++;let fresh=0;for(const c of items){if(!candidates.has(c.sourceJobId))fresh++;candidates.set(c.sourceJobId,c);}
      if(source==="jobkorea"&&!fresh)break;
    }catch(error){if(!pages)throw error;failed++;break;}
  }
  const postings=[...candidates.values()].map(classify).filter((p):p is Posting=>p!==null);
  return {postings,scanned:candidates.size,failed,pages};
}
