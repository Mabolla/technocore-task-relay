import {operatorAd,candidate,discover} from './mabolla-directory.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
const genesisHash='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const row={miner:candidate.miner,endpoint:candidate.origin,signedAd:{fixture:true}};
const run=(page={},verified={},status=200)=>operatorAd({
  request:async(url,opts)=>{
    assert.equal(new URL(url).origin,'https://hayesfloptribe.com');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    return Response.json({ok:true,genesisHash,data:[row],pagination:{offset:0,total:1,hasMore:false},...page},{status});
  },
  admission:{verifyMinerEndpointAd:(ad,g)=>{
    assert.equal('0x'+g.toString('hex'),genesisHash);
    return verified===null?null:{endpoint:candidate.origin,account:candidate.miner,issuedAtMs:Date.now(),...verified};
  }},
  encodeAddress:x=>x
});
test('operator record passes only after SDK verification',async()=>assert.deepEqual(await run(),row.signedAd));
test('fail closed on directory errors, inconsistent or ambiguous data',async()=>{
  for(const p of [{ok:false},{genesisHash:'wrong'},{data:[]},{data:[row,row],pagination:{total:2,offset:0,hasMore:false}},
    {data:[{...row,signedAd:null}]},{data:[{...row,endpoint:'https://other.invalid'}]},{pagination:{hasMore:true}}])
    await assert.rejects(run(p),/NO_VERIFIED_AD/);
  await assert.rejects(run({}, {},503),/NO_VERIFIED_AD/);
});
test('reject unverified, unrelated, old or future ads',async()=>{
  for(const v of [null,{account:'other'},{endpoint:'http://example.invalid'},{issuedAtMs:0},{issuedAtMs:Date.now()+60000}])
    await assert.rejects(run({},v),/NO_VERIFIED_AD/);
});

test('multi-miner discovery requires approval and exact terms',async()=>{
  const miner='another',origin='https://second.example.org',key=Buffer.alloc(32,2);
  const record={miner,endpoint:origin,signedAd:{fixture:true},ready:true};
  const now=Date.now(),model='11'.repeat(32);
  const prices=[{miner_address:miner,effective_at:new Date(now-60000).toISOString(),
    expires_at:new Date(now+60000).toISOString()}];
  const options={model,wallet:'payer',maxEscrow:2000000000000000000n,prices,
    encodeAddress:x=>x,admission:{verifyMinerEndpointAd:()=>({account:miner,endpoint:origin,
      issuedAtMs:now,enclaveKey:key})},allowsProof:(m,o)=>m===miner && o===origin};
  const offer={miner,minEscrow:options.maxEscrow,modelHash:Buffer.from(model,'hex'),
    enclaveKey:key,precision:2,feeProfile:1,maxTurns:12,capacityHint:1};
  const scan=(rows,delta={},config={})=>discover({...options,request:async()=>Response.json({
    ok:true,genesisHash,data:rows,pagination:{offset:0,total:rows.length,hasMore:false}}),
    lookup:async m=>{assert.equal(m,miner);return {offers:[{offer:{...offer,...delta}}]};},...config});
  const result=await scan([row,record]);
  assert.equal(result.selected.miner,miner);
  assert.equal(result.stats.authorized,1);
  for(const delta of [{forward:true},{minEscrow:options.maxEscrow+1n},{miner:'other'},
    {enclaveKey:Buffer.alloc(32,3)},{maxTurns:11},{feeProfile:0},{modelHash:key}])
    assert.equal((await scan([record],delta)).selected,undefined);
  assert.equal((await scan([record,record])).selected,undefined);
  assert.equal((await scan([record],{},{allowsProof:()=>false})).selected,undefined);
  const never=async()=>{throw Error('unexpected lookup');};
  assert.equal((await scan([{...record,ready:false}],{},{lookup:never})).selected,undefined);
  assert.equal((await scan([record],{},{lookup:never,prices:[]})).selected,undefined);
  await assert.rejects(scan([record],{},{lookup:never}),/unexpected lookup/);
});
