// Limit SDK 0.16.0 recovery paths to read-only reconciliation. No signer here.
export function cooperativeRuntime(runtime){
  let opened=false,closed=false;
  const stop=()=>{throw Error('Stop writes and reconcile the original channel');};
  const chain=Object.freeze({
    openChannelWithOffer(p){
      if(opened || closed || p?.offer?.feeProfile!==1 || p.offer.forward)stop();
      opened=true;
      return runtime.chain.openChannelWithOffer(p);
    }
  });
  return Object.freeze({...runtime,chain,
    async close(...args){
      if(!opened || closed)stop();
      closed=true;
      try{
        const result=await runtime.close(...args);
        if(!result)stop();
        return result;
      }catch{
        throw Object.assign(Error('Verify cooperative settlement on chain'),{code:'RECONCILIATION_UNKNOWN'});
      }
    }
  });
}
