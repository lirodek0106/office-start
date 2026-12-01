import robotsParser from "robots-parser";
import * as cheerio from "cheerio";
export const USER_AGENT="OfficeStartBot/1.0 (+https://github.com/lirodek0106/office-start)";
const lastRequest=new Map<string,number>();
const rules=new Map<string,ReturnType<typeof robotsParser>|null>();
export class FetchError extends Error{constructor(public code:number,message:string){super(message);}}
export async function requestWithRetry(url:string,init:RequestInit={},timeout=25000):Promise<Response>{
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await fetch(url,{...init,signal:AbortSignal.timeout(timeout)});
      if(![502,503,504].includes(response.status)||attempt===1)return response;
      await response.body?.cancel();
    }catch(error){if(attempt===1)throw error;}
    await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw new Error("Request failed");
}
export async function fetchText(url:string,options:{encoding?:string;headers?:Record<string,string>;robots?:boolean;method?:"GET"|"POST";body?:string}={}):Promise<string>{
  const origin=new URL(url).origin;
  if(options.robots!==false&&!rules.has(origin)){
    const r=await requestWithRetry(`${origin}/robots.txt`,{headers:{"User-Agent":USER_AGENT}},20000);
    if(r.ok)rules.set(origin,robotsParser(`${origin}/robots.txt`,await r.text()));
    else if(r.status===404)rules.set(origin,null);
    else throw new FetchError(r.status,"robots.txt 접근을 확인하지 못했어요");
  }
  if(options.robots!==false&&rules.get(origin)?.isAllowed(url,USER_AGENT)===false)throw new FetchError(403,"robots.txt에서 수집을 제한한 경로예요");
  const delay=Math.max(1100,rules.get(origin)?.getCrawlDelay(USER_AGENT)?Number(rules.get(origin)!.getCrawlDelay(USER_AGENT))*1000:0);
  await new Promise(r=>setTimeout(r,Math.max(0,(lastRequest.get(origin)??0)+delay-Date.now())));
  lastRequest.set(origin,Date.now());
  const response=await requestWithRetry(url,{method:options.method??"GET",body:options.body,headers:{"User-Agent":USER_AGENT,Accept:"text/html,application/json,application/xml;q=0.9",...options.headers}});
  if(!response.ok)throw new FetchError(response.status,`HTTP ${response.status}`);
  const buffer=await response.arrayBuffer();
  if(buffer.byteLength>6000000)throw new FetchError(413,"응답 크기 제한을 넘었어요");
  return new TextDecoder(options.encoding??"utf-8").decode(buffer);
}
export const clean=(html:string)=>cheerio.load(html??"").text().replace(/\s+/g," ").trim();
export function jsonLd(html:string):Record<string,any>|undefined{
  const $=cheerio.load(html);let result:Record<string,any>|undefined;
  $("script[type='application/ld+json']").each((_,el)=>{try{const parsed=JSON.parse($(el).text());for(const value of (Array.isArray(parsed)?parsed:parsed["@graph"]??[parsed]))if(value["@type"]==="JobPosting")result=value;}catch{}});return result;
}
export function absolute(value:string|undefined,base:string){if(!value)return null;try{const url=new URL(value,base);return /^https?:$/.test(url.protocol)?url.toString():null;}catch{return null;}}
