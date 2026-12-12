import {canonicalPayFastString} from './payfast.js';
const LIVE='https://www.payfast.co.za/eng/query/validate';
const SANDBOX='https://sandbox.payfast.co.za/eng/query/validate';
export async function confirmPayFastServer(fields,{sandbox=false,fetchImpl=fetch,timeoutMs=7000}={}){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);try{
    const body=canonicalPayFastString(fields,'');
    const r=await fetchImpl(sandbox?SANDBOX:LIVE,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded','user-agent':'TargetTutors/4.2'},body,signal:controller.signal,redirect:'error'});
    if(!r.ok)return false;return (await r.text()).trim()==='VALID';
  }catch{return false;}finally{clearTimeout(timer);}
}
