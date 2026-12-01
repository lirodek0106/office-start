import { env } from "cloudflare:workers";
import { ingestSchema } from "../../../lib/jobs";
import { validIngestToken } from "../../../lib/ingest-auth";
import { ingest } from "../../../lib/store";
export const dynamic="force-dynamic";
export async function POST(request:Request){
  if(!await validIngestToken(request.headers.get("authorization"),env.INGEST_TOKEN))return Response.json({error:"Unauthorized"},{status:401});
  if(Number(request.headers.get("content-length")??0)>1500000)return Response.json({error:"Payload too large"},{status:413});
  let body:unknown;try{const text=await request.text();if(text.length>1500000)return Response.json({error:"Payload too large"},{status:413});body=JSON.parse(text);}catch{return Response.json({error:"Invalid JSON"},{status:400});}
  const parsed=ingestSchema.safeParse(body);if(!parsed.success)return Response.json({error:"Invalid payload",fields:parsed.error.issues.map(i=>i.path.join("."))},{status:400});
  try{return Response.json(await ingest(parsed.data));}catch{return Response.json({error:"Storage unavailable. Retry this chunk."},{status:503});}
}
