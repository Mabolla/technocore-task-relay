import {operatorAd,candidate} from './mabolla-directory.mjs';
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
