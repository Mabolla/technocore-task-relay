// Read-only discovery. An allowed policy is not a reviewed session route.
import assert from 'node:assert/strict';
const hash=x=>typeof x==='string' && /^0x[0-9a-f]{64}$/.test(x) && BigInt(x)>0n;
const gateway='https://gateway.testnet.flop.network/v1/models';
export async function readCatalog(){
  const response=await fetch(gateway,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
  assert(response.status===200 && !response.redirected);
  const parts=[];
  let size=0;
  for await(const part of response.body){
    size+=part.length;
    assert(size<=2097152);
    parts.push(part);
  }
  const {data}=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(parts)));
  assert(Array.isArray(data) && data.length>0 && data.length<=256);
  return data;
}
export function checkSampling(entry){
  const fixed=entry?.['x-flop']?.fixed_sampling;
  return Array.isArray(entry?.supported_parameters) && entry.supported_parameters.includes('max_tokens') &&
    fixed?.temperature===0.7 &&
    fixed.top_p===0.95 && fixed.top_k===40;
}
export async function compareCatalog(entries,view,resolve,now){
  assert(Number.isSafeInteger(now) && now>0);
  const reg=view.query.modelRegistry;
  const report=[];
  for(const slug of ['qwen/qwen3-1.7b','qwen/qwen3-4b']){
    const rows=entries.filter(r=>r.id===slug);
    if(rows.length!==1){report.push({slug,unique:false});continue;}
    const entry=rows[0], f=entry['x-flop'];
    assert(hash(f.model_hash) && hash(f.decode_policy_hash) && f.precision===2 && f.registry_precision==='BF16');
    const [m,p,r]=await Promise.all([reg.models(f.model_hash),reg.allowedDecodePolicies(f.model_hash),
      reg.measuredRoots(f.model_hash,'BF16')]);
    assert(m.isSome && p.isSome && r.isSome);
    const model=m.unwrap();
    const read=x=>new TextDecoder('utf8',{fatal:true}).decode(x.toU8a(true));
    const policies=Array.from(p.unwrap(),v=>v.toHex());
    const matched=model.status.toString()==='Verified' && read(model.modelName)===f.registry_model &&
      read(model.get?.('version')??model.version)===f.registry_version &&
      Array.from(model.supportedPrecisions,String).includes('BF16') &&
      r.unwrap().toHex()===f.model_hash && policies.includes(f.decode_policy_hash);
    assert(Array.isArray(f.price_sources) && f.price_sources.length<=512);
    const miners=new Set(f.price_sources.map(x=>x.miner_address));
    let priced=0;
    for(const miner of miners){
      if(typeof miner!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{48}$/.test(miner))continue;
      try{
        const terms=resolve(entry,miner,now);
        if(terms.priceExpiresAt>now && terms.price.prompt.num>0n && terms.price.completion.num>0n &&
          terms.maxOutputTokens>=32)priced++;
      }catch{ /* Expired, duplicate or malformed prices do not qualify. */ }
    }
    report.push({slug,matched,policyCount:policies.length,samplingMatches:checkSampling(entry),priced});
  }
  return {report,executionAllowed:false};
}
