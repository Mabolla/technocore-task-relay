// Read-only: never follow venue URLs, sign, or open channels.
const origin='https://mailbox.testnet.flop.network';
const model='0x2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55';
export function filterRows(rows,cap){
  if(!Array.isArray(rows)||rows.length>100)throw Error('Unexpected mailbox page');
  return rows.filter(({offer:o,onChainFacts:f})=>o?.modelHash===model&&o.precision===2&&
    !o.forward&&Number.isSafeInteger(o.maxTurns)&&o.maxTurns>=1&&o.capacityHint>0&&f?.active===true&&f.blacklisted===false&&
    /^[1-9A-HJ-NP-Za-km-z]{48}$/.test(o.miner)&&typeof o.minEscrow==='string'&&
    /^[1-9][0-9]{0,38}$/.test(o.minEscrow)&&BigInt(o.minEscrow)<cap);
}
export async function inspect(api,candidates,cap,sdk){
  if(!candidates.some(c=>c.hash===model&&c.precision==='BF16'&&c.policy==='0xe991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9'&&c.measuredRoot===model))throw Error('Registry mismatch');
  const resp=await fetch(origin+'/api/session-offers?model='+model+'&limit=100',{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!resp.ok||resp.redirected||resp.headers.has('x-flop-offer-lease'))throw Error('Mailbox unavailable or leased');
  let size=0,parts=[];
  for await(const chunk of resp.body){
    if((size+=chunk.length)>1048576)throw Error('Oversize page');
    parts.push(chunk);
  }
  const rows=JSON.parse(Buffer.concat(parts)).data, cheap=filterRows(rows,cap);
  const score=r=>{
    const f=r.onChainFacts.reliability;
    if(!f || ![f.settledCount,f.timeoutCount,f.voidedCount,f.fraudUpheld].every(n=>Number.isSafeInteger(n)&&n>=0)||f.fraudUpheld)return -1;
    return f.settledCount/(f.settledCount+f.timeoutCount+f.voidedCount+10);
  };
  // Venue is untrusted metadata. Disqualify conflicting reports across the page.
  const stats=new Map(), rejected=new Set();
  for(const row of rows){
    const id=row.offer?.miner, facts=row.onChainFacts;
    if(facts?.active!==true || facts.blacklisted!==false || score(row)<=0){
      rejected.add(id);
      continue;
    }
    const f=facts.reliability;
    const key=[f.settledCount,f.timeoutCount,f.voidedCount,f.fraudUpheld].join(':');
    if(stats.has(id)&&stats.get(id)!==key)rejected.add(id);
    stats.set(id,key);
  }
  cheap.sort((a,b)=>score(b)-score(a) ||
    (BigInt(a.offer.minEscrow)<BigInt(b.offer.minEscrow)?-1:
     BigInt(a.offer.minEscrow)>BigInt(b.offer.minEscrow)?1:0));
  const advertised=cheap.filter(r=>r.venue!=null);
  const pool12=cheap.filter(r=>twelveTurnFloor(r.offer)&&!rejected.has(r.offer.miner));
  const miners=[...new Set([...pool12,...cheap].map(r=>r.offer.miner).filter(id=>!rejected.has(id)))].slice(0,3);
  const samples=[];
  for(const miner of miners){
    const result=await sdk.listDirectSessionOffers({api,indexerUrl:origin,miner,modelHash:Buffer.from(model.slice(2),'hex'),precision:2,maxFlop:cap-1n});
    const matches=result.offers.filter(({offer:o})=>o.miner===miner && !o.forward &&
      o.feeProfile===1 && o.precision===2 && o.capacityHint>0 &&
      Buffer.from(o.modelHash).equals(Buffer.from(model.slice(2),'hex')) &&
      Number.isSafeInteger(o.maxTurns)&&o.maxTurns>=1&&o.minEscrow>0n&&
      cheap.some(r=>r.offer.miner===miner&&r.offer.nonce===String(o.nonce)&&r.offer.minEscrow===String(o.minEscrow)));
    const sdk12=matches.filter(({offer:o})=>o.maxTurns>=12 && o.minEscrow<=limit12 &&
      pool12.some(({offer:r})=>r.miner===miner && r.nonce===String(o.nonce) &&
        r.minEscrow===String(o.minEscrow) && r.maxTurns===o.maxTurns));
    samples.push({miner,twelveTurnFloorMatches:sdk12.length,block:String(result.finalizedBlock),signedMatches:matches.length,minimumEscrowRaw:matches.map(x=>x.offer.minEscrow).sort((a,b)=>a<b?-1:a>b?1:0)[0]?.toString(),reportedSettlements:cheap.find(r=>r.offer.miner===miner)?.onChainFacts?.reliability?.settledCount});
  }
  return {page:rows.length,twelveTurnCandidates:pool12.length,underCapBeforeFees:cheap.length,withVenue:advertised.length,samples,executionAllowed:false};
}

// Candidate-specific read-only check. Not evidence of campaign-wide uniqueness.
export async function checkCandidate(view,wallet,miner,nonce,id){
  if(!(id instanceof Uint8Array) || id.length!==32 || !id.some(Boolean) ||
    typeof nonce!=='bigint' || nonce<0n || nonce>=2n**64n || miner===wallet)throw Error('CANDIDATE');
  const q=view.query.computeChannel;
  const [account,used,channel]=await Promise.all([
    view.query.system.account(wallet),q.usedOfferNonces(miner,nonce),q.channels(id)
  ]);
  if(account.nonce.toBigInt()!==0n || account.data.reserved.toBigInt()!==0n ||
    account.data.frozen.toBigInt()!==0n || used.isSome!==false || channel.isSome!==false)
    throw Error('RECONCILE');
  return account;
}

// Discovery only. minEscrow is a floor, not a fee quote or a voucher estimate.
const limit12=2000000000000000000n;
export function twelveTurnFloor(o){
  return o?.feeProfile===1 && !o.forward && Number.isSafeInteger(o.maxTurns) &&
    o.maxTurns>=12 && Number.isSafeInteger(o.capacityHint) && o.capacityHint>0 &&
    typeof o.minEscrow==='string' && /^[1-9][0-9]{0,38}$/.test(o.minEscrow) &&
    BigInt(o.minEscrow)<=limit12;
}

// Late inclusion: poll only the original opening at finalized heads.
// Never resubmit, top up, switch miner or assume absence after an RPC failure.
export async function reconcileOpening({tx,channel,from,death,readFinalized,polls=12}){
  const hash=s=>typeof s==='string' && /^0x[0-9a-f]{64}$/.test(s) && !/^0x0+$/.test(s);
  if(!hash(tx)||!hash(channel)||!Number.isSafeInteger(from)||from<0||
     !Number.isSafeInteger(death)||death<=from||!Number.isInteger(polls)||polls<1||polls>64)
    throw Error('Invalid opening reference');
  const result=status=>({status,executionAllowed:false,retryAllowed:false});
  let next=from;
  try{
    for(let i=0;i<polls;i++){
      const page=await readFinalized({tx,channel,from:next,through:death-1});
      if(page?.finalized!==true||page.from!==next||!Number.isSafeInteger(page.through)||
        page.through<next||page.through>=death||!Array.isArray(page.matches))break;
      if(page.matches.length){
        const [m]=page.matches;
        if(page.matches.length!==1||m?.tx!==tx||m.channel!==channel||m.success!==true||
          !Number.isSafeInteger(m.block)||m.block<next||m.block>page.through)break;
        return result('opening_seen');
      }
      next=page.through+1;
      if(next===death)return result('expired_without_match');
    }
  }catch{}
  return result('unknown');
}
