import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicIpv4Set} from './mabolla-dns.mjs';
const origin='https://miner.example.org';
test('public answer permits read-only preflight only',()=>{
  const result=publicIpv4Set(origin,['8.8.8.8','1.1.1.1']);
  assert.deepEqual(result.addresses,['8.8.8.8','1.1.1.1']);
  assert.equal(Object.isFrozen(result.addresses),true);
});
for(const address of ['127.0.0.1','10.1.2.3','172.16.0.1','192.168.0.1',
  '169.254.169.254','100.64.0.1','0.0.0.0','224.0.0.1','192.0.2.1',
  '198.51.100.7','203.0.113.4','::1','001.1.1.1']){
  test('reject '+address,()=>assert.throws(()=>publicIpv4Set(origin,[address])));
}
for(const bad of ['http://miner.example.org','https://127.0.0.1',
  'https://miner.example.org/path','https://miner.example.org:8443',
  'https://miner.example.org@attacker.example']){
  test('reject origin '+bad,()=>assert.throws(()=>publicIpv4Set(bad,['8.8.8.8'])));
}
test('mixed DNS answer fails closed',()=>assert.throws(()=>publicIpv4Set(origin,['8.8.8.8','127.0.0.1'])));
