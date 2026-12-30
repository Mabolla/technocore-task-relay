import test from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import {EventEmitter} from 'node:events';
import {pinnedMinerFetch} from './mabolla-transport.mjs';
const origin='https://miner.example.org',ip='8.8.8.8',key=new Uint8Array(32).fill(1);
const path='/session/turn',headers={'x-flop-session-key':'0x'+'01'.repeat(32),'content-type':'application/json'};
const init={method:'POST',credentials:'omit',redirect:'error',headers,body:'{}'};

test('only exact bound miner and session routes, no bearer or offer',async t=>{
  const f=pinnedMinerFetch(origin,ip,key);
  assert.throws(()=>pinnedMinerFetch(origin,'127.0.0.1',key));
  t.mock.method(https,'request',()=>assert.fail('must not connect'));
  for(const [url,options] of [[origin+'/session/offer',init],[origin+path+'?x=1',init],
    ['https://other.example'+path,init],[origin+path,{...init,headers:{...headers,authorization:'forbidden'}}],
    [origin+path,{...init,headers:{...headers,'x-flop-session-key':'wrong'}}],[origin+path,{...init,redirect:'follow'}]])
    await assert.rejects(f(url,options));
});

for(const mode of ['ok','wrongIP','tls','port','redirect','truncated','compressed','cookie','error','challenge']){
  test('pinned transport '+mode,async t=>{
    let sent=0;
    t.mock.method(https,'request',opts=>{
      assert.equal(opts.hostname,ip);assert.equal(opts.servername,'miner.example.org');
      assert.equal(opts.rejectUnauthorized,true);assert.equal(opts.agent,false);
      const req=new EventEmitter(),socket=new EventEmitter();
      req.destroy=()=>{req.destroyed=true;};
      req.end=()=>{
        sent++;
        let h={'content-type':'application/json'};
        if(mode==='compressed')h['content-encoding']='gzip';
        if(mode==='cookie')h['set-cookie']='blocked';
        if(mode==='challenge')h['x-flop-session-challenge']='a'.repeat(64);
        const res=Object.assign(new EventEmitter(),{headers:h,statusCode:mode==='redirect'?302:mode==='error'?500:mode==='challenge'?401:200,complete:mode!=='truncated'});
        req.emit('response',res);
        res.emit('data',Buffer.from(mode==='error'?'do not expose':'{}'));res.emit('end');
      };
      queueMicrotask(()=>{
        Object.assign(socket,{authorized:mode!=='tls',remoteAddress:mode==='wrongIP'?'1.1.1.1':ip,remotePort:mode==='port'?80:443});
        req.emit('socket',socket);socket.emit('secureConnect');
      });
      return req;
    });
    const f=pinnedMinerFetch(origin,ip,key);
    const pending=mode==='challenge'?f(origin+'/session/info',{credentials:'omit',redirect:'error',headers}):f(origin+path,init);
    if(mode==='ok')assert.deepEqual(await (await pending).json(),{});
    else if(mode==='error')assert.equal(await (await pending).text(),'miner rejected request');
    else if(mode==='challenge')assert.equal((await pending).headers.get('x-flop-session-challenge'),'a'.repeat(64));
    else await assert.rejects(pending);
    assert.equal(sent,['wrongIP','tls','port'].includes(mode)?0:1);
  });
}
