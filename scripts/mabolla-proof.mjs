// Internal read-only adapter. Never pass an origin obtained solely from a listing.
// No wallet, token, session open or arbitrary request support.
import assert from 'node:assert/strict';
import dns from 'node:dns/promises';
import https from 'node:https';
import {publicIpv4Set} from './mabolla-dns.mjs';
import {bindEndpoint} from './mabolla-endpoint.mjs';

export async function checkPinnedProof({sdk,ad,offer,decodeAddress,approvedOrigin,registryVersion,previousIp}){
  const bound=bindEndpoint(sdk,ad,offer,decodeAddress,approvedOrigin);
  const {hostname}=new URL(approvedOrigin);
  assert(hostname.length<=253 && hostname.split('.').every(
    label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)));
  const signal=AbortSignal.timeout(10000);
  const answers=await Promise.race([
    dns.lookup(hostname,{all:true,verbatim:true}),
    new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('DNS timeout')),{once:true}))
  ]);
  const pin=publicIpv4Set(approvedOrigin,answers.map(a=>a.address));
  const ip=previousIp===undefined?pin.addresses[0]:previousIp;
  assert(pin.addresses.includes(ip) && Date.now()<bound.validUntilMs);
  const body=JSON.stringify({challenge:bound.challenge.toString('hex'),version:2});
  signal.throwIfAborted();
  const proof=await new Promise((resolve,reject)=>{
    const req=https.request({
      hostname:ip,port:443,servername:pin.host,agent:false,rejectUnauthorized:true,
      minVersion:'TLSv1.2',method:'POST',path:'/session/info-proof',signal,
      headers:{host:pin.host,'content-type':'application/json','content-length':Buffer.byteLength(body),
        'x-flop-session-key':'0x'+Buffer.from(offer.enclaveKey).toString('hex')}
    });
    function stop(){
      reject(Error('Pinned proof request failed'));
      req.destroy();
    }
    req.once('error',stop);
    req.once('upgrade',(_res,socket)=>{socket.destroy();stop();});
    req.once('socket',socket=>socket.once('secureConnect',()=>{
      if(!socket.authorized || socket.remoteAddress!==ip || socket.remotePort!==443 ||
         signal.aborted || req.destroyed) return stop();
      req.end(body);
    }));
    req.once('response',res=>{
      res.once('error',stop);
      res.once('aborted',stop);
      if(res.statusCode!==200 || res.headers['content-encoding'] ||
         !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(res.headers['content-type']??'')) return stop();
      const chunks=[];
      let size=0;
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>16384) return stop();
        chunks.push(chunk);
      });
      res.once('end',()=>{
        if(!res.complete || signal.aborted) return stop();
        try{resolve(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))));}
        catch{stop();}
      });
    });
  });
  const verified=bound.check(proof,registryVersion);
  assert(Date.now()<bound.validUntilMs);
  return Object.freeze({...verified,ip,validUntilMs:bound.validUntilMs});
}
