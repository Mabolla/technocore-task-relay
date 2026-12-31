import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reservedGate} from './mabolla-reservation.mjs';
import {githubGate} from './mabolla-github-lock.mjs';
import {guardedSessionSigner,validatePayload} from './mabolla-signer.mjs';
import {readFileSync} from 'node:fs';
const root=new URL('../.sdk020/',import.meta.url);
const pkg=JSON.parse(readFileSync(new URL('package-lock.json',root))).packages['node_modules/@flop-labs/sdk'];
assert(pkg.version==='0.20.0' && pkg.integrity==='sha512-pJSD5m9D4hPeAVR12CHDNyyisnu2+JhMUJ1TcnDp6kksyFLMnzrUJfJ+oII3P0/N9Go9gqwmDcpvVY7+8PgJsw==');
const sdk=file=>import(new URL('node_modules/@flop-labs/sdk/dist/compute-channel/'+file+'.js',root));
const {channelIdV1}=await sdk('transcript');
test('SDK accepts the pinned one-turn request before any wallet operation',async()=>{
  const {prepareOneTurn}=await import('./mabolla-settlement.mjs');
  const {encodeChatTurnEnvelope}=await sdk('protocol');
  const miner='5'.repeat(48);
  const {options}=prepareOneTurn({openingQuote(){throw Error('no network');}},
    {channel:'0x'+'1'.repeat(64),miner,escrow:9n,fees:2n,approvedTotal:11n,free:20n,
      minimum:2n,registryVersion:'1',persist:async x=>x,
      catalogEntry:{id:'qwen/qwen3-8b',supported_parameters:['max_tokens'],'x-flop':{
        registry_model:'Qwen/Qwen3-8B',registry_version:'1',precision:2,
        model_hash:'0x2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55',
        decode_policy_hash:'0xe991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9',
        fixed_sampling:{temperature:0.7,top_p:0.95,top_k:40}}}},
    {offer:{miner,nonce:3n,minEscrow:9n,feeProfile:1,precision:2,
      modelHash:Buffer.from('2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55','hex')}},
    async()=>{throw Error('no lock');});
  assert(encodeChatTurnEnvelope(options.chat).length>0);
});
test('pinned SDK supports Testnet 1014062; upstream requests a lease, our adapter does not',async t=>{
  const {SUPPORTED_SPEC_VERSIONS,listDirectSessionOffers}=await import(new URL('node_modules/@flop-labs/sdk/dist/index.js',root));
  assert(SUPPORTED_SPEC_VERSIONS.includes(1014062));
  const {listUnleasedOffers}=await import('./mabolla-direct-offers.mjs');
  const indexerUrl='https://mailbox.testnet.flop.network';
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    requests.push([new URL(url),opts]);
    return Response.json({data:[]});
  });
  const chainGenesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
  const api={genesisHash:{toU8a:()=>Buffer.from(chainGenesis.slice(2),'hex'),toHex:()=>chainGenesis},
    rpc:{chain:{getFinalizedHead:()=> '0x'+'1'.repeat(64),getHeader:()=>({number:12})}},
    at:()=>({query:{},consts:{computeChannel:{maxSettlementTurns:1}}})};
  const result=await listDirectSessionOffers({api,indexerUrl,miner:encodeAddress(Buffer.alloc(32,2),42),
    modelHash:Buffer.alloc(32,3),precision:2,maxFlop:1n});
  assert.deepEqual(result.offers,[]);
  assert.equal(requests.length,1);
  const [[url,opts]]=requests;
  assert.equal(opts.method??'GET','GET');
  assert.equal(url.origin,indexerUrl);
  assert.equal(url.pathname,'/api/session-offers');
  assert.equal(url.searchParams.get('lease'),'1');
  const query={api,indexerUrl,miner:encodeAddress(Buffer.alloc(32,2),42),
    modelHash:Buffer.alloc(32,3),precision:2,maxFlop:1n};
  assert.deepEqual((await listUnleasedOffers(query)).offers,[]);
  assert.equal(requests.length,2);
  const [readOnly,readOptions]=requests[1];
  assert.deepEqual([...readOnly.searchParams.keys()].sort(),['limit','minExpiry','miner','model']);
  assert.equal(readOptions.redirect,'error');
  assert.equal(readOptions.credentials,'omit');
  await assert.rejects(listUnleasedOffers(query,async()=>Response.json({data:[]},
    {headers:{'x-flop-offer-lease':'leased'}})));
});
const {offerOpenCall}=await sdk('chain');
const {decodeAddress,encodeAddress,base58Decode}=await import(new URL('node_modules/@polkadot/util-crypto/index.js',root));
const {TypeRegistry}=await import(new URL('node_modules/@polkadot/types/create/index.js',root));
const modelHash=Buffer.from('2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55','hex');
const offer={miner:'5GWuVgcoBp6C6ADhqdzbPzFF3LjPJmXonj6GjVrFZu95BQx5',modelHash,
  precision:2,enclaveKey:Buffer.alloc(32,2),minEscrow:50n,maxTurns:1,maxDuration:60n,
  reattestEvery:1,capacityHint:1,expiry:20n,nonce:99n,feeProfile:1};
const minerSignature=Buffer.alloc(64,3);
const call=offerOpenCall({offer,minerSignature,measuredRoot:modelHash,
  decodePolicyHash:Buffer.from('e991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9','hex'),
  agentKey:Buffer.alloc(32,1),escrow:50n,agentSignature:Buffer.alloc(64,4)});
const plan={offer:call[1][0],minerSignature,approvedTotal:55n,feeReserve:5n};
function simulation(mode='ok'){
  const refs=new Set(), records=[];
  let refreshes=0;
  async function post(url,body){
    if(url.endsWith('/tags')){
      records.push(JSON.parse(body.message));
      return {status:201,data:{...body,sha:'b'.repeat(40),object:{sha:body.object,type:'commit'}}};
    }
    assert(url.endsWith('/refs'));
    if(refs.has(body.ref))return {status:422};
    if(mode==='denied')return {status:403};
    refs.add(body.ref);
    if(mode==='timeout')throw Error('timeout');
    return {status:201,data:{ref:body.ref,object:{type:'tag',sha:body.sha}}};
  }
  const run=(id,attempt='1')=>reservedGate(plan,{post,decodeAddress,encodeAddress,channelIdV1,
    env:{GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:id,GITHUB_RUN_ATTEMPT:attempt,GITHUB_SHA:'a'.repeat(40)},
    refresh:async r=>{
      refreshes++;
      return {...r,height:19n,free:56n,reserved:0n,minimum:1n,fee:4n,
        freshProof:mode!=='stale',noPriorSession:mode!=='active'};
    }})(...call);
  return {run,refs,records,count:()=>refreshes};
}
test('real SDK call shape; two isolated gates, one ref',async()=>{
  const s=simulation();
  const res=await Promise.allSettled([s.run('10'),s.run('11')]);
  assert.equal(res.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(s.count(),1);
  assert.equal(s.refs.size,1);
  assert.equal(s.records[0].channel,s.records[1].channel);
  assert.deepEqual(Object.keys(s.records[0]),['run','genesis','wallet','miner','offerNonce','escrowRaw','channel']);
});
for(const mode of ['timeout','active','stale','denied'])test(mode,async()=>{
  const s=simulation(mode);
  await assert.rejects(s.run('10'));
  assert.equal(s.refs.size,mode==='denied'?0:1);
  assert.equal(s.count(),['timeout','denied'].includes(mode)?0:1);
});
test('rerun blocked before persistence',()=>{
  const s=simulation();
  assert.throws(()=>s.run('10','2'));
  assert.equal(s.records.length,0);
});
function transport(mode){
  const calls=[];
  let tag,ref,checks=0;
  const request=async(url,init)=>{
    calls.push(init.method);
    assert.equal(init.redirect,'error');
    assert.equal(init.credentials,'omit');
    assert(url.startsWith('https://api.github.com/repos/Mabolla/technocore-task-relay/git/'));
    const body=init.body && JSON.parse(init.body);
    const response=(data,status=body?201:200)=>({status,json:async()=>data});
    if(body && url.endsWith('/tags')){
      tag={...body,object:{type:'commit',sha:body.object},sha:'b'.repeat(40)};
      return response(tag);
    }
    if(body && url.endsWith('/refs')){
      ref={ref:body.ref,object:{type:'tag',sha:body.sha}};
      if(mode==='lost') throw Error('private server error');
      return response(ref,typeof mode==='number'?mode:201);
    }
    if(url.endsWith('/ref/tags/mabolla-testnet-first-inference-v1'))
      return response(mode==='wrongRef'?{...ref,ref:'other'}:ref);
    assert(url.endsWith('/tags/'+'b'.repeat(40)));
    return response(mode==='wrongMessage'?{...tag,message:'other'}:tag);
  };
  const gate=githubGate(plan,{githubToken:'fixture'.repeat(4),request,decodeAddress,encodeAddress,channelIdV1,
    env:{GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:'42',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40)},
    refresh:async r=>{
      checks++;
      return {...r,height:19n,free:56n,reserved:0n,minimum:1n,fee:4n,freshProof:true,noPriorSession:true};
    }});
  return {calls,run:()=>gate(...call),checks:()=>checks};
}
test('read back both ref and annotation before final refresh',async()=>{
  const t=transport('ok');
  await t.run();
  assert.deepEqual(t.calls,['POST','POST','GET','GET']);
  assert.equal(t.checks(),1);
});
const registry=new TypeRegistry();
const genesisHash='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const api={registry,genesisHash:{toHex:()=>genesisHash},
  runtimeVersion:{specVersion:{toHex:()=>'0x00000001'},transactionVersion:{toHex:()=>'0x00000001'}}};
const method='0x01020304';
const payload={address:'5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn',
  method,version:4,genesisHash,nonce:'0x00000000',tip:'0x00',assetId:null,metadataHash:null,
  mode:0,withSignedTransaction:false,specVersion:'0x00000001',transactionVersion:'0x00000001',
  signedExtensions:registry.signedExtensions,blockNumber:'0x00000064',blockHash:'0x'+'ab'.repeat(32),
  era:registry.createType('ExtrinsicEra',{current:100,period:64}).toHex()};
test('real codec: mortal v4 fixture; no wallet loaded',()=>{
  validatePayload(api,payload,method,0n);
  const era=registry.createType('ExtrinsicEra',payload.era).asMortalEra;
  assert.equal(era.birth(100),100);
  assert.equal(era.death(100),164);
  assert(registry.createType('ExtrinsicPayload',payload,{version:4}).toU8a().length>0);
});
for(const [field,value] of Object.entries({address:offer.miner,genesisHash:payload.blockHash,
  method:'0x01020305',nonce:'0x01',tip:'0x01',mode:1,version:5,assetId:2,era:'0x00',
  specVersion:'0x02',transactionVersion:'0x02',withSignedTransaction:true,signedExtensions:[]})){
  test('reject changed '+field,()=>assert.throws(()=>validatePayload(api,{...payload,[field]:value},method,0n)));
}
test('unarmed SDK signer rejects before network and key access',async()=>{
  let accessed=false;
  const deny=()=>{accessed=true;throw Error('unexpected access')};
  const g=guardedSessionSigner(plan,{api,base58Decode,encodeAddress,decodeAddress,channelIdV1,
    env:{GITHUB_REPOSITORY:'Mabolla/technocore-task-relay',GITHUB_REF:'refs/heads/main',
      GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_RUN_ID:'42',GITHUB_RUN_ATTEMPT:'1',GITHUB_SHA:'a'.repeat(40)},
    request:deny,loadKey:deny,githubToken:'fixture'.repeat(4)});
  assert.equal(g.signer.address,payload.address);
  assert.equal(g.signer.signer.signRaw,undefined);
  await assert.rejects(g.signer.signer.signPayload(payload));
  await assert.rejects(g.beforeOpen(...call));
  assert.equal(accessed,false);
});
for(const mode of [302,403,409,422,429,503,'lost','wrongRef','wrongMessage']){
  test('transport stops on '+mode,async()=>{
    const t=transport(mode);
    await assert.rejects(t.run(),/Reservation outcome unknown/);
    await assert.rejects(t.run());
    assert.equal(t.checks(),0);
    assert.equal(t.calls.filter(x=>x==='POST').length,2);
  });
}

test('pinned SDK resolves the exact policy and refuses expired or duplicate prices',async()=>{
  const {target,pinnedIdentity}=await import('./mabolla-registry.mjs');
  const some=v=>({isSome:true,unwrap:()=>v});
  const bytes=v=>({toU8a:()=>Buffer.from(v)});
  const view={query:{modelRegistry:{
    models:()=>some({status:'Verified',modelName:bytes(target.name),version:bytes('1'),supportedPrecisions:['BF16']}),
    allowedDecodePolicies:()=>some([target.hash,target.policy].map(v=>({toHex:()=>v}))),
    measuredRoots:()=>some({toHex:()=>target.hash})
  }}};
  const miner='5EkgFku3wVKJusDtPJz3wbdLZ1qe8kvhWG3A2sVtexmWYwyr';
  const source={miner_address:miner,gn_per_prompt_token:'7',gn_per_completion_token:'7',
    effective_at:new Date(Date.now()-60000).toISOString(),expires_at:new Date(Date.now()+60000).toISOString()};
  const row={id:target.slug,top_provider:{max_completion_tokens:32},supported_parameters:['max_tokens'],
    'x-flop':{model_hash:target.hash,decode_policy_hash:target.policy,registry_model:target.name,
      backend_model_name:target.name,registry_version:'1',precision:2,registry_precision:'BF16',
      price_sources:[source],fixed_sampling:{temperature:0.7,top_p:0.95,top_k:40}}};
  const resolve=()=>pinnedIdentity(view,[row],miner);
  const identity=await resolve();
  assert.equal('0x'+Buffer.from(identity.decodePolicyHash).toString('hex'),target.policy);
  assert.equal('0x'+identity.measuredRoot.toString('hex'),target.hash);
  row['x-flop'].price_sources.push(source);
  await assert.rejects(resolve());
  row['x-flop'].price_sources.pop();
  source.expires_at=source.effective_at;
  await assert.rejects(resolve());
});
