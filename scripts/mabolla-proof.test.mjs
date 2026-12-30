import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import dns from 'node:dns/promises';
import https from 'node:https';
import {checkPinnedProof} from './mabolla-proof.mjs';

const origin='https://miner.example.org';
const key=Buffer.alloc(32,1);
const modelHash=Buffer.from('2dc476dabd39fb86d216e04f3c50313a22fa9e5bfa65f8e236557c30ddfaba55','hex');
const decodePolicyHash=Buffer.from('e991156ea50360c72a72245ce48f13dda2b4fb5a3abf146872abe93b2c0587a9','hex');
for(const mode of ['ok','reordered','changed','stale','origin','mixed','reserved','peer','tls','port','redirect','large','invalid','truncated','proof','registry']){
  test('proof transport: '+mode,async t=>{
    let calls=0,sent=0,challenge;
    t.mock.method(dns,'lookup',async()=>[
      {address:mode==='reordered'?'9.9.9.9':'8.8.8.8'},{address:mode==='mixed'?'127.0.0.1':mode==='reserved'?'192.88.99.1':mode==='reordered'?'8.8.8.8':'1.1.1.1'}]);
    t.mock.method(https,'request',opts=>{
      calls++;
      assert.equal(opts.hostname,'8.8.8.8');
      assert.equal(opts.servername,'miner.example.org');
      assert.equal(opts.headers.host,opts.servername);
      assert.equal(opts.rejectUnauthorized,true);
      assert.equal(opts.agent,false);
      assert.equal(opts.path,'/session/info-proof');
      const req=new EventEmitter(),socket=new EventEmitter();
      req.destroy=()=>{req.destroyed=true;};
      req.end=body=>{
        sent++;
        challenge=JSON.parse(body).challenge;
        assert.match(challenge,/^[a-f0-9]{64}$/);
        assert.deepEqual(JSON.parse(body),{challenge,version:2});
        const res=Object.assign(new EventEmitter(),{statusCode:mode==='redirect'?302:200,
          headers:{'content-type':'application/json'},complete:mode!=='truncated'});
        req.emit('response',res);
        res.emit('data',Buffer.from(mode==='large'?' '.repeat(17000)+'{}':mode==='invalid'?'?':'{}'));
        res.emit('end');
      };
      queueMicrotask(()=>{
        Object.assign(socket,{authorized:mode!=='tls',remoteAddress:mode==='peer'?'1.1.1.1':'8.8.8.8',remotePort:mode==='port'?80:443});
        req.emit('socket',socket);
        socket.emit('secureConnect');
      });
      return req;
    });
    const sdk={
      verifyMinerEndpointAd:()=>({endpoint:mode==='origin'?'https://other.example.org':origin,
        issuedAtMs:Date.now()-(mode==='stale'?310000:0),account:key,enclaveKey:key}),
      verifySessionInfoProof:(_,expected)=>mode==='proof'||expected.challenge.toString('hex')!==challenge?
        undefined:{modelIdentity:{registryModel:'Qwen/Qwen3-8B',registryVersion:'1',precision:2,
        modelHash,measuredRoot:modelHash,decodePolicyHash}}
    };
    const result=checkPinnedProof({sdk,ad:{},offer:{miner:'fixture',enclaveKey:key,modelHash,precision:2},
      previousIp:mode==='changed'?'9.9.9.9':mode==='reordered'?'8.8.8.8':undefined,
      decodeAddress:()=>key,approvedOrigin:origin,registryVersion:mode==='registry'?'v2':'1'});
    if(mode==='ok'||mode==='reordered'){
      const p=await result;
      assert.equal(p.ip,'8.8.8.8');
      assert(p.validUntilMs>Date.now() && p.validUntilMs<=Date.now()+15000);
      assert(p.proofVerified && !p.executionAllowed && Object.isFrozen(p));
    }
    else await assert.rejects(result);
    assert.equal(calls,['changed','stale','origin','mixed','reserved'].includes(mode)?0:1);
    assert.equal(sent,['peer','tls','port'].includes(mode)?0:calls);
  });
}
