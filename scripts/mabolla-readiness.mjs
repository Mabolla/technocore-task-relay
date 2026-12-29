// Run from repository root: node scripts/mabolla-readiness.mjs [--test]
// Requires reviewed @flop-labs/sdk@0.19.0 in .sdk019 (npm --ignore-scripts).
// No signer, transactions, miner probes or automatic fallback.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
const address='5CPgb5pfqurJbZZT6ts99wCc3Npdjtfxs4VMxNnstLap1omn';
const did='did:key:z6MkfRm7VkjC52pff11L12dbFkChhVkiZqv5Wwd7VMo3fCsG';
function withinBudget(free,reserved,minimum,escrow,fees){
  return [free,reserved,minimum,escrow,fees].every(v=>typeof v==='bigint'&&v>=0n)
    && reserved===0n && minimum>0n && escrow>0n && fees>0n
    && free>=minimum+escrow+fees;
}
if(process.argv.includes('--test')){
  await import('./mabolla-offers.test.mjs');
  await import('./mabolla-close.test.mjs');
  await import('./mabolla-endpoint.test.mjs');
  const cap=10n**18n; // test fixture only
  assert(withinBudget(cap+1n,0n,1n,cap-1n,1n));
  for(const args of [[cap,0n,1n,cap-1n,1n],[cap,0n,1n,cap,1n],
    [5n*cap,1n,1n,1n,1n],[cap,0n,1n,0n,1n],[cap,0n,1n,1n,0n],
    [cap,0n,1n,1n,undefined],[cap,0n,1n,-1n,1n]]) assert(!withinBudget(...args));
  console.log('8 budget checks passed');
}else{
  const root=new URL('file://'+process.cwd()+'/.sdk019/');
  const pkg=JSON.parse(readFileSync(new URL('package-lock.json',root))).packages['node_modules/@flop-labs/sdk'];
  assert.equal(pkg.version,'0.19.0');
  assert.equal(pkg.integrity,'sha512-n88TPcZDymlGVDYJj91eyDwV2EOb2Wj9/Y7dBw7kw0qckR7we+yOlByh83PijCl7dpuIcjAC+j5OidCUhco4rA==');
  const {connectFlopApi,SUPPORTED_SPEC_VERSIONS}=await import(new URL('node_modules/@flop-labs/sdk/dist/index.js',root));
  const {base58Decode,encodeAddress}=await import(new URL('node_modules/@polkadot/util-crypto/index.js',root));
  const key=base58Decode(did.slice(9));
  assert.equal(key.length,34);
  assert.deepEqual([...key.slice(0,2)],[237,1]);
  assert.equal(encodeAddress(key.slice(2),42),address);
  const api=await connectFlopApi('wss://testnet.flop.network',undefined,{timeoutMs:20000,expectedGenesisHash:genesis});
  try{
    const [zero,health,h]=await Promise.all([api.rpc.chain.getBlockHash(0),api.rpc.system.health(),api.rpc.chain.getFinalizedHead()]);
    assert.equal(zero.toHex(),genesis);
    assert(health.isSyncing.isFalse && health.peers.toNumber()>0);
    assert.equal(api.registry.chainDecimals[0],18);
    const at=await api.at(h), account=await at.query.system.account(address);
    const spec=at.runtimeVersion.specVersion.toNumber();
    assert(SUPPORTED_SPEC_VERSIONS.includes(spec) && api.runtimeVersion.specVersion.toNumber()===spec);
    const cap=account.data.free.toBigInt()-at.consts.balances.existentialDeposit.toBigInt();
    assert(cap>1n);
    console.log(JSON.stringify({address,block:(await api.rpc.chain.getHeader(h)).number.toString(),hash:h.toHex(),
      freeRaw:account.data.free.toString(),reservedRaw:account.data.reserved.toString(),
      nonce:account.nonce.toString(),discoveryBeforeFeesRaw:cap.toString(),executionAllowed:false,
      missing:['channel reconciliation','signed endpoint binding','calibration and HTTPS proof','fee quote and settlement path','reviewed execution workflow']}));
    const reg=at.query.modelRegistry;
    const {readCatalog,compareCatalog}=await import('./mabolla-catalog.mjs');
    const {directModelFromCatalog}=await import(new URL('node_modules/@flop-labs/sdk/dist/compute-channel/direct-catalog.js',root));
    const catalog=await readCatalog();
    console.log(JSON.stringify(await compareCatalog(catalog,at,directModelFromCatalog,Date.now())));
    const rows=await reg.models.entries();
    const candidates=[];
    for(const [k,v] of rows.slice(0,32)){
      if(!v.isSome)continue;
      const m=v.unwrap(),hash=k.args[0].toHex();
      if(m.status.toString()!=='Verified')continue;
      const policies=await reg.allowedDecodePolicies(hash);
      if(!policies.isSome||policies.unwrap().length!==1)continue;
      const policy=policies.unwrap()[0].toHex();
      for(const p of m.supportedPrecisions){
        const precision=p.toString();
        const root=await reg.measuredRoots(hash,precision);
        if(!root.isSome)continue;
        const measuredRoot=root.unwrap().toHex();
        if(![hash,policy,measuredRoot].every(x=>/^0x[0-9a-f]{64}$/.test(x)&&!/^0x0+$/.test(x)))continue;
        candidates.push({hash,precision,policy,measuredRoot,name:Buffer.from(m.modelName.toU8a(true)).toString().replace(/[^a-zA-Z0-9._/-]/g,'').slice(0,96)});
      }
    }
    const {inspect}=await import('./mabolla-offers.mjs');
    console.log(JSON.stringify(await inspect(api,candidates,cap,await import(new URL('node_modules/@flop-labs/sdk/dist/index.js',root)))));
  }finally{await api.disconnect()}
}
