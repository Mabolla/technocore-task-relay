// Operator publication: flop-labs/network#3428, issuecomment-7591732294.
// A publication is a discovery hint, NOT authorization to dial a miner.
export const candidate=Object.freeze({
  miner:'5Gjy2TuHGNkojLggYFMcXVrZvWq8hx9qt2bQKYfW9MomYWgn',
  origin:'https://testnet.ecamliflop.fyi'
});
const directory='https://hayesfloptribe.com/api/miner-endpoints?limit=500&offset=0';
const genesis='0x918abd58fb16306b30ef3886514cfaebffecb4de43e82b6f8ec4795c43cfd800';
function check(condition){if(!condition)throw Error('NO_VERIFIED_AD');}

// No redirects, wallet data, authentication, persistence or miner requests.
// Only the SDK can authenticate the ad. Never trust directory verification flags.
async function directoryRows(request){
  const response=await request(directory,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)});
  check(response.status===200 && !response.redirected);
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    check(size<=4194304);
    chunks.push(chunk);
  }
  const page=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)));
  check(page.ok===true && page.genesisHash===genesis && Array.isArray(page.data) &&
    page.data.length<=500 && page.pagination?.offset===0 && page.pagination.hasMore===false &&
    page.pagination.total===page.data.length);
  return page.data;
}
export async function operatorAd({admission,encodeAddress,request=fetch}){
  const rows=(await directoryRows(request)).filter(x=>x.miner===candidate.miner);
  check(rows.length===1 && rows[0].endpoint===candidate.origin);
  const ad=rows[0].signedAd;
  check(ad && typeof ad==='object' && !Array.isArray(ad) && Buffer.byteLength(JSON.stringify(ad))<=4096);
  const signed=admission.verifyMinerEndpointAd(ad,Buffer.from(genesis.slice(2),'hex'));
  check(signed && signed.endpoint===candidate.origin && encodeAddress(signed.account,42)===candidate.miner);
  const age=Date.now()-signed.issuedAtMs;
  check(Number.isSafeInteger(signed.issuedAtMs) && age>=0 && age<300000);
  return ad;
}

// Only query the official mailbox by account. Never follow a directory URL.
export async function discover({admission,encodeAddress,request=fetch,prices,allowsProof,wallet,lookup,maxEscrow,model}){
  const rows=await directoryRows(request);
  check(Array.isArray(prices) && prices.length<=512 && typeof maxEscrow==='bigint' &&
    maxEscrow>0n && maxEscrow<=2000000000000000000n);
  const seen=new Set(),conflicts=new Set();
  for(const r of rows){
    if(seen.has(r?.miner))conflicts.add(r.miner);
    seen.add(r?.miner);
  }
  const stats={listed:rows.length,fresh:0,priced:0,ready:0,withinLimit:0,authorized:0};
  const eligible=[];
  for(const r of rows){
    if(!r?.signedAd || r.miner===wallet || conflicts.has(r.miner))continue;
    try{
      const ad=r.signedAd;
      if(Buffer.byteLength(JSON.stringify(ad))>4096)continue;
      const signed=admission.verifyMinerEndpointAd(ad,Buffer.from(genesis.slice(2),'hex'));
      if(!signed || !Number.isSafeInteger(signed.issuedAtMs) ||
        encodeAddress(signed.account,42)!==r.miner || signed.endpoint!==r.endpoint)continue;
      const origin=new URL(signed.endpoint),now=Date.now();
      if(origin.protocol!=='https:' || origin.port || origin.origin!==signed.endpoint ||
        now<signed.issuedAtMs || now-signed.issuedAtMs>=300000)continue;
      stats.fresh++;
      const price=prices.filter(p=>p.miner_address===r.miner &&
        Date.parse(p.effective_at)<=now && Date.parse(p.expires_at)>now);
      if(price.length!==1)continue;
      stats.priced++;
      if(r.ready!==true)continue;
      stats.ready++;
      eligible.push({ad,signed,miner:r.miner,origin:origin.origin,expires:Date.parse(price[0].expires_at)});
    }catch{continue;}
  }
  const matches=[];
  check(eligible.length<=32);
  for(const e of eligible){
    const result=await lookup(e.miner);
    check(Array.isArray(result?.offers));
    for(const row of result.offers){
      const o=row.offer;
      if(o.miner!==e.miner || o.forward || o.feeProfile!==1 || o.precision!==2 ||
         !Number.isSafeInteger(o.maxTurns) || o.maxTurns<12 || !(o.capacityHint>0) ||
         typeof o.minEscrow!=='bigint' || o.minEscrow<=0n || o.minEscrow>maxEscrow ||
         Buffer.from(o.modelHash).toString('hex')!==model ||
         !Buffer.from(o.enclaveKey).equals(e.signed.enclaveKey))continue;
      stats.withinLimit++;
      if(!allowsProof(e.miner,e.origin))continue;
      stats.authorized++;
      matches.push({...e,row});
    }
  }
  const now=Date.now();
  const selected=matches.filter(e=>e.expires>now && e.signed.issuedAtMs<=now &&
    now-e.signed.issuedAtMs<300000).sort((a,b)=>a.row.offer.minEscrow<b.row.offer.minEscrow?-1:
    a.row.offer.minEscrow>b.row.offer.minEscrow?1:0)[0];
  return {stats,selected};
}
