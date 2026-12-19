// Read-only: never follow venue URLs, sign, or open channels.
const origin='https://mailbox.testnet.flop.network';
const model='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
export function filterRows(rows,cap){
  if(!Array.isArray(rows)||rows.length>100)throw Error('Unexpected mailbox page');
  return rows.filter(({offer:o,onChainFacts:f})=>o?.modelHash===model&&o.precision===2&&
    !o.forward&&Number.isSafeInteger(o.maxTurns)&&o.maxTurns>=1&&o.capacityHint>0&&f?.active===true&&f.blacklisted===false&&
    /^[1-9A-HJ-NP-Za-km-z]{48}$/.test(o.miner)&&typeof o.minEscrow==='string'&&
    /^[1-9][0-9]{0,38}$/.test(o.minEscrow)&&BigInt(o.minEscrow)<cap);
}
export async function inspect(api,candidates,cap,sdk){
  if(!candidates.some(c=>c.hash===model&&c.precision==='BF16'&&c.policy==='0x863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f'&&c.measuredRoot===model))throw Error('Registry mismatch');
  const resp=await fetch(origin+'/api/session-offers?model='+model+'&limit=100',{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!resp.ok)throw Error('Mailbox unavailable');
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
  cheap.sort((a,b)=>score(b)-score(a));
  const advertised=cheap.filter(r=>r.venue!=null);
  const miners=[...new Set([...advertised,...cheap].map(r=>r.offer.miner))].slice(0,3);
  const samples=[];
  for(const miner of miners){
    const result=await sdk.listDirectSessionOffers({api,indexerUrl:origin,miner,modelHash:Buffer.from(model.slice(2),'hex'),precision:2,maxFlop:cap-1n});
    const matches=result.offers.filter(({offer:o})=>Number.isSafeInteger(o.maxTurns)&&o.maxTurns>=1&&o.minEscrow>0n&&cheap.some(r=>r.offer.miner===miner&&r.offer.nonce===String(o.nonce)&&r.offer.minEscrow===String(o.minEscrow)));
    samples.push({miner,block:String(result.finalizedBlock),signedMatches:matches.length,minimumEscrowRaw:matches.map(x=>x.offer.minEscrow).sort((a,b)=>a<b?-1:a>b?1:0)[0]?.toString(),reportedSettlements:cheap.find(r=>r.offer.miner===miner)?.onChainFacts?.reliability?.settledCount});
  }
  return {page:rows.length,underCapBeforeFees:cheap.length,withVenue:advertised.length,samples,executionAllowed:false};
}