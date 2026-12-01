import { loadStates } from "../../../lib/store";
export const dynamic="force-dynamic";
export async function GET(){try{return Response.json({sources:await loadStates()},{headers:{"Cache-Control":"no-store"}});}catch{return Response.json({error:"수집 상태를 불러오지 못했어요."},{status:503});}}
