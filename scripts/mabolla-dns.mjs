// Read-only DNS preflight. This does not pin the subsequent HTTP transport.
// Reject every non-IPv4 answer until a reviewed transport enforces the exact IP.
import assert from 'node:assert/strict';
import {isIP} from 'node:net';
const forbidden=[
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],
  ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['224.0.0.0',4],['240.0.0.0',4]
];
function inCidr(n,base,bits){
  const mask=bits===0?0:(0xffffffff << (32-bits))>>>0;
  return ((n & mask)>>>0)===((base & mask)>>>0);
}
function ipNumber(s){
  assert.equal(isIP(s),4);
  const octets=s.split('.').map(Number);
  assert(octets.every((v,i)=>Number.isInteger(v)&&v>=0&&v<256&&String(v)===s.split('.')[i]));
  return octets.reduce((n,v)=>((n<<8)|v)>>>0,0);
}
export function publicIpv4Set(origin,records){
  const url=new URL(origin);
  assert(url.protocol==='https:' && url.origin===origin && !url.username && !url.password &&
    !url.port && !url.search && !url.hash && url.pathname==='/');
  assert(isIP(url.hostname)===0 && /^[a-z0-9.-]+$/.test(url.hostname) &&
    url.hostname.includes('.') && !url.hostname.endsWith('.'));
  assert(Array.isArray(records) && records.length>=1 && records.length<=8);
  const addresses=records.map(r=>{
    assert(typeof r==='string');
    const n=ipNumber(r);
    assert(!forbidden.some(([base,bits])=>inCidr(n,ipNumber(base),bits)));
    // Additional RFC 5737 and IETF special-use blocks.
    assert(!inCidr(n,ipNumber('192.0.2.0'),24));
    assert(!inCidr(n,ipNumber('198.51.100.0'),24));
    assert(!inCidr(n,ipNumber('203.0.113.0'),24));
    return r;
  });
  assert.equal(new Set(addresses).size,addresses.length);
  return Object.freeze({origin,host:url.hostname,addresses:Object.freeze(addresses)});
}
