import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const rental = Address.parse('EQBG1NmRZfTQfA1t2IbAuWMdwo_Wk-5_cJYe30UZVLhEAqHg');
    const nft = Address.parse('EQCJrjfnIwv8n9UzMthCyY7XIh47BOoIJIgvuXcMIdM98Baf');
    
    // op::delist = 0x45
    const body = beginCell()
        .storeUint(0x45, 32)
        .storeUint(0, 64)
        .storeAddress(nft)
        .endCell();
    
    console.log('Delisting NFT...');
    await provider.sender().send({
        to: rental,
        value: toNano('0.1'),
        body
    });
    console.log('Done! NFT should return to owner.');
}
