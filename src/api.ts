export async function api<T>(path:string,method='GET',body?:unknown):Promise<T> {
 let response: Response;
 try { response=await fetch('/api'+path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined}); }
 catch { throw new Error('Cannot connect to the school server. You can explore the demo instead.'); }
 const data=await response.json().catch(()=>({error:'School server is unavailable. You can explore the demo instead.'}));
 if(!response.ok || data.error) throw new Error(data.error || 'Request failed.');
 return data as T;
}
