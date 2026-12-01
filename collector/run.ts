import { mkdir,writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { SOURCES,postingSchema,type Posting,type CollectionState } from "../lib/jobs";
import { collectPublic } from "./public";
import { collectApi,apiConfigured } from "./api";
import { FetchError } from "./http";
const dry=process.argv.includes("--dry-run"),runId=process.env.GITHUB_RUN_ID?`gh-${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT}`:randomUUID();
const selectedSources=process.argv.find(a=>a.startsWith("--only="))?.split("=")[1]??process.env.COLLECT_SOURCES??"";
const only=selectedSources.trim()?selectedSources.split(",").map(s=>s.trim()).filter(Boolean):undefined;
const states:CollectionState[]=[],postings:Posting[]=[];
async function main(){
  if(only?.some(id=>!SOURCES.some(source=>source.id===id)))throw new Error("Unknown source ID");
  if(!dry&&(!process.env.SITE_URL||!process.env.INGEST_TOKEN))throw new Error("SITE_URL and INGEST_TOKEN are required");
  await Promise.all(SOURCES.filter(s=>!only||only.includes(s.id)).map(async source=>{
    let state:CollectionState;
    if(source.mode==="연결 보류")state={source:source.id,status:"blocked",message:source.defaultMessage,scanned:0,accepted:0};
    else if(source.mode==="공식 API"&&!apiConfigured(source.id))state={source:source.id,status:"needs_key",message:source.defaultMessage,scanned:0,accepted:0};
    else try{
      const r=apiConfigured(source.id)?await collectApi(source.id):await collectPublic(source.id);
      let invalid=0;for(const p of r.postings){const v=postingSchema.safeParse(p);if(v.success)postings.push(v.data);else invalid++;}
      const accepted=r.postings.length-invalid;
      state={source:source.id,status:r.failed||invalid?"partial":"success",message:`최근 목록 ${r.pages}페이지 · ${r.scanned}건 확인${r.failed?` · 상세 ${r.failed}건 확인 실패`:""}${invalid?` · 형식 오류 ${invalid}건`:""}`,scanned:r.scanned,accepted};
    }catch(error){
      // Log the failure type/code without exposing URLs, API keys, or response bodies.
      const failure=error as {name?:string;cause?:{code?:string};code?:string};
      const code=String(failure.cause?.code??failure.code??"").replace(/[^A-Z0-9_]/gi,"").slice(0,60);
      console.error(`${source.id}: ${failure.name??"Error"}${code?` (${code})`:""}`);
      state={source:source.id,status:error instanceof FetchError&&(error.code===403||error.code===429)?"blocked":"error",message:error instanceof FetchError?`접근 응답 ${error.code} · 다음 실행에서 다시 확인해요`:error instanceof Error&&/API|구조|매핑/.test(error.message)?error.message.slice(0,300):`수집 중 연결 오류가 발생했어요${code?` (${code})`:""}. 다음 실행에서 다시 시도해요`,scanned:0,accepted:0};
    }
    states.push(state);console.log(`${source.name}: ${state.status} / ${state.accepted}개 공고 / ${state.message}`);
  }));
  const unique=[...new Map(postings.map(p=>[`${p.source}:${p.sourceJobId}`,p])).values()];
  if(dry){await mkdir("outputs",{recursive:true});await writeFile("outputs/collection.json",JSON.stringify({runId,postings:unique,states},null,2));console.log(`Dry run: ${unique.length} postings, outputs/collection.json`);return;}
  const endpoint=new URL("/api/ingest",process.env.SITE_URL!);if(endpoint.protocol!=="https:"&&!/^(127\.0\.0\.1|localhost)$/.test(endpoint.hostname))throw new Error("HTTPS SITE_URL required");
  const chunks=Math.max(1,Math.ceil(unique.length/100));
  for(let chunk=0;chunk<chunks;chunk++){
    const body=JSON.stringify({runId,chunk,final:chunk===chunks-1,postings:unique.slice(chunk*100,(chunk+1)*100),states:chunk===chunks-1?states:[]});
    let success=false;
    for(let attempt=0;attempt<3;attempt++){
      try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${process.env.INGEST_TOKEN}`},body,signal:AbortSignal.timeout(45000)});if(r.ok){success=true;break;}if(r.status<500)throw new Error(`Ingest rejected (${r.status})`);}catch(error){if(error instanceof Error&&error.message.startsWith("Ingest rejected"))throw error;}
      await new Promise(resolve=>setTimeout(resolve,2000*(attempt+1)));
    }if(!success)throw new Error("Ingest failed after retries");
  }
  console.log(`Uploaded ${unique.length} postings and ${states.length} source states`);
  if(states.some(s=>["error","blocked"].includes(s.status)&&!["remember","jobplanet","rocketpunch","jasoseol"].includes(s.source)))process.exitCode=1;
}
main().catch(()=>{console.error("Collection failed. Check source states, runner configuration, and ingest service availability.");process.exitCode=1;});
