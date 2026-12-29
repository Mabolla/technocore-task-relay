import test from 'node:test';
import assert from 'node:assert/strict';
import {compareCatalog,checkSampling} from './mabolla-catalog.mjs';
import {allowsProof,finalizedRegistryVersion} from './mabolla-registry.mjs';
const hash='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const policy='0x863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f';
for(const mode of ['ok','sampling','missing','policy','root','expired','duplicate','wrongVersion']){
  test('catalog evidence only: '+mode,async()=>{
    const f={model_hash:hash,decode_policy_hash:policy,precision:2,registry_precision:'BF16',
      registry_model:'fixture',registry_version:'1',price_sources:[{miner_address:'5'.repeat(48)}],
      fixed_sampling:{temperature:mode==='sampling'?0.7:0,top_p:1,top_k:0}};
    const row={id:'qwen/qwen4-35b-a3b-fp8','x-flop':f,supported_parameters:['max_tokens']};
    if(mode==='missing')delete f.fixed_sampling;
    assert.equal(checkSampling(row),!['sampling','missing'].includes(mode));
    const bytes=x=>({toU8a:()=>Buffer.from(x)});
    const some=x=>({isSome:true,unwrap:()=>x});
    const modelRegistry={
      models:()=>some({status:'Verified',supportedPrecisions:['BF16'],modelName:bytes('fixture'),
        version:bytes(mode==='wrongVersion'?'2':'1')}),
      allowedDecodePolicies:()=>some([{toHex:()=>hash},{toHex:()=>mode==='policy'?hash:policy}]),
      measuredRoots:()=>some({toHex:()=>mode==='root'?policy:hash})};
    const result=await compareCatalog(mode==='duplicate'?[row,row]:[row],{query:{modelRegistry}},
      ()=>({priceExpiresAt:mode==='expired'?100:101,maxOutputTokens:32,
        price:{prompt:{num:1n},completion:{num:2n}}}),100);
    assert.equal(result.executionAllowed,false);
    const out=result.report[1];
    if(mode==='duplicate')return assert.equal(out.unique,false);
    assert.equal(out.policyCount,2);
    assert.equal(out.matched,!['wrongVersion','policy','root'].includes(mode));
    assert.equal(out.priced,mode==='expired'?0:1);
  });
}
test('workflow input cannot authorize network contact',()=>{
  assert.equal(allowsProof('fixture','https://miner.example.org'),false);
});
for(const mode of ['ok','missing','status','name','precision','version','root','policy','extra']){
  test('finalized registry: '+mode,async()=>{
    const bytes=s=>({toU8a:()=>Buffer.from(s)});
    const some=value=>({isSome:mode!=='missing',unwrap:()=>value});
    const entry={status:mode==='status'?'Pending':'Verified',
      modelName:bytes(mode==='name'?'other':'Qwen/Qwen3-1.7B'),
      supportedPrecisions:[mode==='precision'?'FP16':'BF16'],
      get:k=>k==='version'?bytes(mode==='version'?'':'v1'):undefined};
    const reg={
      models:k=>{assert.equal(k,hash);return some(entry);},
      allowedDecodePolicies:k=>{assert.equal(k,hash);return some(Array(mode==='extra'?2:1).fill({toHex:()=>mode==='policy'?hash:policy}));},
      measuredRoots:(k,p)=>{assert.equal(k,hash);assert.equal(p,'BF16');return some({toHex:()=>mode==='root'?policy:hash});}
    };
    const check=finalizedRegistryVersion({query:{modelRegistry:reg}});
    if(mode==='ok')assert.equal(await check,'v1');
    else await assert.rejects(check);
  });
}
