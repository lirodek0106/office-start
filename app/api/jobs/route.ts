import { loadJobs } from "../../../lib/store";
export const dynamic="force-dynamic";
export async function GET(){try{return Response.json({jobs:await loadJobs()},{headers:{"Cache-Control":"public, max-age=30"}});}catch{return Response.json({error:"공고를 불러오지 못했어요. 잠시 후 다시 시도해 주세요."},{status:503});}}
