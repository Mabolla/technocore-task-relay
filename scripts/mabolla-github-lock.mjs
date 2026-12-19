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
  return reservedGate(plan,{...deps,post});
}
