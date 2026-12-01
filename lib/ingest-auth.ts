export async function validIngestToken(header:string|null,secret?:string){
  if(!secret||secret.length<32||!header?.startsWith("Bearer "))return false;
  const digest=async(v:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
  const [a,b]=await Promise.all([digest(header.slice(7)),digest(secret)]);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
