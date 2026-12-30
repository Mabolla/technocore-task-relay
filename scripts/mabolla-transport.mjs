// SDK 0.19.0 miner-side fetch adapter: exact HTTPS origin, public IPv4 and enclave route.
// No cookies, bearer, redirect, discovery, new offer or arbitrary requests.
import https from 'node:https';
import assert from 'node:assert/strict';
import {publicIpv4Set} from './mabolla-dns.mjs';

const posts=new Set(['/session/info-proof','/session/open','/session/turn','/session/ack','/session/checkpoint','/session/close']);
const headersAllowed=new Set(['content-type','accept','prefer','x-flop-session-key','x-flop-channel',
  'x-flop-timestamp','x-flop-nonce','x-flop-challenge','x-flop-signature']);
export function pinnedMinerFetch(origin,ip,enclaveKey){
  const pin=publicIpv4Set(origin,[ip]);
  assert(enclaveKey instanceof Uint8Array && enclaveKey.length===32);
  const key='0x'+Buffer.from(enclaveKey).toString('hex');
  return async (input,init={})=>{
    assert(typeof input==='string');
    const u=new URL(input),method=init.method??'GET';
    assert(u.origin===origin && !u.username && !u.password && !u.search && !u.hash &&
      input===origin+u.pathname && ((method==='GET' && u.pathname==='/session/info') ||
        (method==='POST' && posts.has(u.pathname))));
    assert(init.credentials==='omit' && init.redirect==='error');
    const headers=new Headers(init.headers);
    assert(headers.get('x-flop-session-key')===key);
    for(const [name,value] of headers){
      assert(headersAllowed.has(name) && value.length<=4096);
    }
    assert(method==='GET'?init.body===undefined:typeof init.body==='string');
    const body=init.body??'';
    assert(Buffer.byteLength(body)<=2*1024*1024);
    const deadline=AbortSignal.timeout(150000);
    const signal=init.signal?AbortSignal.any([init.signal,deadline]):deadline;
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const req=https.request({hostname:ip,port:443,servername:pin.host,agent:false,
        rejectUnauthorized:true,minVersion:'TLSv1.2',method,path:u.pathname,signal,
        headers:{...Object.fromEntries(headers),host:pin.host,
          ...(method==='POST'?{'content-length':Buffer.byteLength(body)}:{})}});
      let certified=false;
      const fail=()=>{reject(Error('Pinned miner connection failed'));req.destroy();};
      req.once('error',fail);
      req.once('upgrade',(_r,s)=>{s.destroy();fail();});
      req.once('socket',s=>s.once('secureConnect',()=>{
        if(!s.authorized || s.remoteAddress!==ip || s.remotePort!==443 || signal.aborted || req.destroyed)return fail();
        certified=true;
        req.end(method==='POST'?body:undefined);
      }));
      req.once('response',res=>{
        res.once('error',fail);res.once('aborted',fail);
        const status=res.statusCode;
        if(!certified || !Number.isInteger(status) || status<200 || status>599 ||
          (status>=300 && status<400) || res.headers['content-encoding'] || res.headers['set-cookie'])return fail();
        const type=res.headers['content-type']??'';
        const h=new Headers();
        if(type && /^(application\/(json|x-ndjson)|text\/plain)(?:\s*;\s*charset=utf-8)?$/i.test(type))h.set('content-type',type);
        const ch=res.headers['x-flop-session-challenge'];
        if(status===401 && typeof ch==='string' && /^[0-9a-f]{64}$/.test(ch))h.set('x-flop-session-challenge',ch);
        const parts=[];let size=0;
        res.on('data',b=>{if((size+=b.length)>32*1024*1024)return fail();parts.push(b);});
        res.once('end',()=>{
          if(!res.complete || signal.aborted)return fail();
          // Never relay arbitrary error text. Retain just the documented open-visibility condition.
          let payload=Buffer.concat(parts);
          if(status>=400)payload=Buffer.from(status===400 && u.pathname==='/session/open' &&
            payload.toString('utf8').includes('channel not found on-chain')?'channel not found on-chain':'miner rejected request');
          try{resolve(new Response(status===204||status===205?null:payload,{status,headers:h}));}
          catch{fail();}
        });
      });
    });
  };
}
