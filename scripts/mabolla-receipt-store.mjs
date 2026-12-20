// Offline-reviewed adapter only; no credentials or network at import time.
// Persist a commitment, never a transcript, signature, payload or response body.
import {oneTurnSettlement} from './mabolla-settlement.mjs';
const repo='Mabolla/technocore-task-relay';
const base='https://api.github.com/repos/'+repo+'/git/';
const lock='mabolla-testnet-first-inference-v1';
const tag='mabolla-testnet-first-receipt-v1';
const genesis='918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const wallet='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const model='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const sha=x=>typeof x==='string' && /^[a-f0-9]{40}$/.test(x) && !/^0+$/.test(x);
const hash=x=>typeof x==='string' && /^0x[a-f0-9]{64}$/.test(x) && BigInt(x)>0n;
function ensure(ok){
  if(!ok)throw Error('Receipt unconfirmed; reconcile only');
}
function compact(row,channel,miner){
  ensure(Object.keys(row).sort().join(',')==='channel,gn,miner,model,outputHash,root');
  const {model:identity,root,outputHash,gn}=row;
  ensure(row.channel===channel && row.miner===miner && identity===model);
  ensure(hash(root) && hash(outputHash) && typeof gn==='string' &&
    /^[1-9][0-9]{0,19}$/.test(gn) && BigInt(gn)<2n**64n);
  return Object.freeze({channel,miner,model,root,outputHash,gn});
}
// The original reservation fields must come from the reviewed opening plan.
export function receiptStore({githubToken,env,channel,miner,escrow,offerNonce,request=globalThis.fetch}){
  const {GITHUB_SHA:commit,GITHUB_RUN_ID:run}=env;
  ensure(env.GITHUB_REPOSITORY===repo && env.GITHUB_REF==='refs/heads/main' &&
    env.GITHUB_EVENT_NAME==='workflow_dispatch' && env.GITHUB_RUN_ATTEMPT==='1');
  ensure(sha(commit) && typeof run==='string' && /^[1-9][0-9]{0,19}$/.test(run));
  ensure(typeof githubToken==='string' && /^[A-Za-z0-9_.-]{20,512}$/.test(githubToken));
  ensure(hash(channel) && typeof miner==='string' && /^[1-9A-HJ-NP-Za-km-z]{48}$/.test(miner) && miner!==wallet);
  ensure(typeof escrow==='bigint' && escrow>0n && escrow<2n**128n);
  ensure(typeof offerNonce==='bigint' && offerNonce>=0n && offerNonce<2n**64n);
  const intent=JSON.stringify({run,genesis,wallet,miner,offerNonce:String(offerNonce),escrowRaw:String(escrow),channel});
  async function exchange(path,body){
    try{
      const r=await request(base+path,{method:body?'POST':'GET',redirect:'error',cache:'no-store',
        credentials:'omit',signal:AbortSignal.timeout(6000),
        headers:{accept:'application/vnd.github+json','content-type':'application/json',
          authorization:'Bearer '+githubToken},body:body?JSON.stringify(body):undefined});
      ensure(r.redirected===false && r.status===(body?201:200));
      return await r.json();
    }catch{throw Error('Receipt storage unavailable or ambiguous; reconcile only');}
  }
  function refId(r,name){
    ensure(r?.ref==='refs/tags/'+name && r.object?.type==='tag' && sha(r.object.sha));
    return r.object.sha;
  }
  function message(obj,name,id){
    ensure(obj?.sha===id && obj.tag===name && obj.object?.type==='commit' && obj.object.sha===commit);
    ensure(typeof obj.message==='string' && obj.message.length<=2048);
    return obj.message.trim();
  }
  async function read(name){
    const id=refId(await exchange('ref/tags/'+name),name);
    return {id,text:message(await exchange('tags/'+id),name,id)};
  }
  async function reservation(){
    const obj=await read(lock);
    ensure(obj.text===intent);
    return obj.id;
  }
  async function reconcile(){
    used=true;
    const lockId=await reservation();
    const saved=await read(tag);
    let parsed;
    try{parsed=JSON.parse(saved.text);}catch{throw Error('Invalid receipt record');}
    const receipt=compact(parsed.receipt,channel,miner);
    ensure(saved.text===JSON.stringify({run,lockId,receipt}));
    return receipt;
  }
  let used=false;
  async function persist(row){
    ensure(!used);
    used=true;
    const receipt=compact(row,channel,miner);
    const lockId=await reservation();
    const existing=await exchange('matching-refs/tags/'+tag);
    ensure(Array.isArray(existing) && existing.length===0);
    const text=JSON.stringify({run,lockId,receipt});
    const obj=await exchange('tags',{tag,message:text,object:commit,type:'commit'});
    ensure(sha(obj?.sha) && message(obj,tag,obj.sha)===text);
    const ref=await exchange('refs',{ref:'refs/tags/'+tag,sha:obj.sha});
    ensure(refId(ref,tag)===obj.sha);
    const saved=await read(tag);
    ensure(saved.id===obj.sha && saved.text===text && await reservation()===lockId);
    return compact(JSON.parse(saved.text).receipt,channel,miner);
  }
  return Object.freeze({persist,reconcile});
}
export function recordedSettlement(runtime,plan,{env,githubToken}){
  const {channel,miner,escrow,offerNonce}=plan;
  const store=receiptStore({env,githubToken,channel,miner,escrow,offerNonce});
  return oneTurnSettlement(runtime,{...plan,persist:store.persist});
}
