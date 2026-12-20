import test from 'node:test';
import assert from 'node:assert/strict';
import {allowsProof,finalizedRegistryVersion} from './mabolla-registry.mjs';
const hash='0x263622e42364eb7f21c7442027822c67cb37bb424232eff0803a0e9394e7d087';
const policy='0x863c99fbfccf08487842655a10f1994e3c5f1f6f70f0fc9370285d7f912d8d9f';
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
