import { env } from "cloudflare:workers";
import { desc,eq } from "drizzle-orm";
import { getDb } from "../db";
import { jobs,sourceStates,collectionRuns } from "../db/schema";
import { defaultStates,groupJobs,type Job,type CollectionState,type ingestSchema } from "./jobs";
import { isOfficeTitleCandidate } from "./classify";
import type { z } from "zod";
export async function loadJobs():Promise<Job[]>{
  const rows=await getDb().select().from(jobs).orderBy(desc(jobs.firstSeenAt)).limit(15000);
  return groupJobs(rows.filter(r=>isOfficeTitleCandidate(r.title)).map(r=>({...JSON.parse(r.data),id:r.id,firstSeenAt:r.firstSeenAt,lastSeenAt:r.lastSeenAt})));
}
export async function loadStates():Promise<CollectionState[]>{
  const rows=await getDb().select().from(sourceStates);
  const counts=await env.DB!.prepare("SELECT source,COUNT(*) AS total FROM jobs WHERE closed=0 AND (deadline_at IS NULL OR deadline_at>=?) GROUP BY source").bind(new Date().toISOString()).all<{source:string;total:number}>();
  return defaultStates().map(s=>({...s,...rows.find(r=>r.source===s.source),count:counts.results.find(r=>r.source===s.source)?.total??0})) as CollectionState[];
}
export async function ingest(payload:z.infer<typeof ingestSchema>){
  const now=new Date().toISOString(),chunkId=`${payload.runId}:${payload.chunk}`;
  if((await getDb().select({id:collectionRuns.id}).from(collectionRuns).where(eq(collectionRuns.id,chunkId)).limit(1)).length)return {accepted:0,duplicate:true};
  const statements:D1PreparedStatement[]=[];
  for(const p of payload.postings){
    statements.push(env.DB!.prepare(`INSERT INTO jobs (id,source,source_job_id,company,title,region,category,employment,experience,uncertain,deadline_at,closed,first_seen_at,last_seen_at,data)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET company=excluded.company,title=excluded.title,region=excluded.region,category=excluded.category,employment=excluded.employment,experience=excluded.experience,uncertain=excluded.uncertain,deadline_at=excluded.deadline_at,closed=excluded.closed,last_seen_at=excluded.last_seen_at,data=excluded.data`)
      .bind(`${p.source}:${p.sourceJobId}`,p.source,p.sourceJobId,p.company,p.title,p.region,p.category,p.employment,p.experience,p.uncertain?1:0,p.deadlineAt,p.closed?1:0,now,now,JSON.stringify(p)));
  }
  if(payload.final)for(const s of payload.states){
    statements.push(env.DB!.prepare(`INSERT INTO source_states (source,status,message,last_attempt_at,last_success_at,scanned,accepted) VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(source) DO UPDATE SET status=excluded.status,message=excluded.message,last_attempt_at=excluded.last_attempt_at,last_success_at=CASE WHEN excluded.last_success_at IS NULL THEN source_states.last_success_at ELSE excluded.last_success_at END,scanned=excluded.scanned,accepted=excluded.accepted`)
      .bind(s.source,s.status,s.message,now,s.status==="success"?now:null,s.scanned,s.accepted));
  }
  statements.push(env.DB!.prepare("INSERT INTO collection_runs (id,completed_at,accepted,sources) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(chunkId,now,payload.postings.length,JSON.stringify(payload.states)));
  await env.DB!.batch(statements);
  if(payload.final)await env.DB!.batch([
    env.DB!.prepare("DELETE FROM collection_runs WHERE completed_at<?").bind(new Date(Date.now()-30*86400000).toISOString()),
    env.DB!.prepare("DELETE FROM jobs WHERE (closed=1 OR deadline_at<?) AND last_seen_at<?").bind(now,new Date(Date.now()-90*86400000).toISOString()),
  ]);
  return {accepted:payload.postings.length,duplicate:false};
}
