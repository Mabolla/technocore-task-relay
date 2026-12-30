// One scoped transport per attempt. No environment lookup or top-level network calls.
import {reservedGate} from './mabolla-reservation.mjs';
const base='https://api.github.com/repos/Mabolla/technocore-task-relay/git/';
const tag='mabolla-testnet-first-inference-v1';
const ref='refs/tags/'+tag;
const sha=x=>typeof x==='string' && /^[0-9a-f]{40}$/.test(x) && !/^0+$/.test(x);
function requireMatch(ok){
  if(!ok) throw Error('Unconfirmed reservation: reconcile before any further write');
}

// Use only with an Actions-scoped GitHub token, never with a FLOP key.
export function githubGate(plan,{githubToken,request=globalThis.fetch,...deps}){
  requireMatch(typeof githubToken==='string' && /^[A-Za-z0-9_.-]{20,512}$/.test(githubToken));
  const commit=deps.env.GITHUB_SHA;
  let phase=0, objectId, message;
  async function exchange(path,body){
    const response=await request(base+path,{
      method:body?'POST':'GET',redirect:'error',credentials:'omit',cache:'no-store',
      signal:AbortSignal.timeout(6000),
      headers:{accept:'application/vnd.github+json','content-type':'application/json',
        authorization:'Bearer '+githubToken},
      body:body?JSON.stringify(body):undefined
    });
    requireMatch(!response.redirected && response.status===(body?201:200));
    return response.json();
  }
  function checkTag(obj){
    requireMatch(obj?.sha===objectId && obj.tag===tag && obj.object?.type==='commit' &&
      obj.object.sha===commit && obj.message?.trim()===message);
  }
  function checkRef(obj){
    requireMatch(obj?.ref===ref && obj.object?.type==='tag' && obj.object.sha===objectId);
  }
  async function post(url,body){
    if(phase===0){
      phase=1;
      requireMatch(url===base+'tags' && body.tag===tag && body.object===commit && body.type==='commit');
      message=body.message;
      const data=await exchange('tags',body);
      requireMatch(sha(data?.sha));
      objectId=data.sha;
      checkTag(data);
      return {status:201,data};
    }
    requireMatch(phase===1 && url===base+'refs' && body.ref===ref && body.sha===objectId);
    phase=2;
    const data=await exchange('refs',body);
    checkRef(data);
    checkRef(await exchange('ref/tags/'+tag));
    checkTag(await exchange('tags/'+objectId));
    return {status:201,data};
  }
  const reserve=reservedGate(plan,{...deps,post});
  let ready=false;
  async function guarded(method,args){
    await reserve(method,args);
    ready=true;
  }
  guarded.persistOpening=async entry=>{
    requireMatch(ready && phase===2);
    phase=3;
    const lock=JSON.parse(message);
    requireMatch(entry.channel===lock.channel && entry.amount===lock.escrowRaw);
    const verifyLock=async()=>checkRef(await exchange('ref/tags/'+tag));
    return saveOpening(exchange,verifyLock,commit,objectId,entry);
  };
  return guarded;
}

// Only the create-only ref is authoritative. A timeout never permits replay.
// Store no transaction bytes, wallet material, transcript or caller-supplied fields.
export async function saveOpening(exchange,verifyLock,commit,lockId,entry){
  const name='mabolla-testnet-first-opening-v1', pointer='refs/tags/'+name;
  const {txHash,accountNonce,eraBirth,eraPeriod}=entry;
  requireMatch(sha(commit) && sha(lockId) && typeof txHash==='string' &&
    /^0x[0-9a-f]{64}$/.test(txHash) && BigInt(txHash)>0n && accountNonce==='0' &&
    typeof eraBirth==='string' && /^[1-9][0-9]{0,19}$/.test(eraBirth) && eraPeriod==='64');
  const message=JSON.stringify({lockId,txHash,accountNonce,eraBirth,eraPeriod});
  await verifyLock();
  const object=await exchange('tags',{tag:name,message,object:commit,type:'commit'});
  const id=object?.sha;
  const checkObject=x=>requireMatch(sha(id) && x?.sha===id && x.tag===name &&
    x.object?.type==='commit' && x.object.sha===commit && x.message?.trim()===message);
  const checkPointer=x=>requireMatch(x?.ref===pointer && x.object?.type==='tag' && x.object.sha===id);
  checkObject(object);
  checkPointer(await exchange('refs',{ref:pointer,sha:id}));
  const [readRef,readTag]=await Promise.all([exchange('ref/tags/'+name),exchange('tags/'+id),verifyLock()]);
  checkPointer(readRef);
  checkObject(readTag);
  return txHash;
}
