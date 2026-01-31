import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const rental = Address.parse('EQBG1NmRZfTQfA1t2IbAuWMdwo_Wk-5_cJYe30UZVLhEAqHg');
    const nft = Address.parse('EQCJrjfnIwv8n9UzMthCyY7XIh47BOoIJIgvuXcMIdM98Baf');
    
    // Check rental info
    console.log('Checking rental info...');
    console.log('NFT:', nft.toString());
    console.log('RentalManager:', rental.toString());
}
