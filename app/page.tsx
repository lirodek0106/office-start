import Dashboard from "../components/dashboard";
import { loadJobs,loadStates } from "../lib/store";
import { defaultStates } from "../lib/jobs";
export const dynamic="force-dynamic";
export default async function Page(){
  try{const [jobs,sources]=await Promise.all([loadJobs(),loadStates()]);return <Dashboard initialJobs={jobs} initialSources={sources}/>;}
  catch{return <Dashboard initialJobs={[]} initialSources={defaultStates()} initialError/>;}
}
