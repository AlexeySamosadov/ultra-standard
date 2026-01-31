import { toNano, beginCell, contractAddress } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const nftCode = await compile('UepNftItem');
    const collectionCode = await compile('UepNftCollection');
    
    const owner = provider.sender().address!;
    
    const data = beginCell()
        .storeAddress(owner)      // admin
        .storeUint(0, 64)         // next_nft_id
        .storeRef(nftCode)        // nft_item_code
        .storeUint(0, 64)         // floor_price
        .storeUint(0, 120)        // total_volume
        .storeUint(0, 32)         // sale_count
        .storeDict(null)          // unique_buyers
        .storeDict(null)          // collaterals
        .endCell();
    
    const addr = contractAddress(0, { code: collectionCode, data });
    
    console.log('Deploying UEP-NFT Collection to:', addr.toString());
    
    await provider.sender().send({
        to: addr,
        value: toNano('0.1'),
        init: { code: collectionCode, data }
    });
    
    console.log('Done!');
}
