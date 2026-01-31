import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const collection = Address.parse('EQBLiFPoUSqIcJts3aY-t3-eulfOI78tEmHDYA9Fmh5wjSpL');
    const to = provider.sender().address!;
    
    const body = beginCell()
        .storeUint(0x1, 32)   // op::mint
        .storeUint(0, 64)     // query_id
        .storeAddress(to)
        .endCell();
    
    console.log('Minting UEP-NFT #0 to:', to.toString());
    
    await provider.sender().send({
        to: collection,
        value: toNano('0.1'),
        body
    });
    
    console.log('Done!');
}
