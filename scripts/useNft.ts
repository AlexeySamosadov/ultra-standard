import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const nft = Address.parse('EQCIXZIPJm6AAe1CsqZj6M3u-lS72zA7ErOVoyfPgU1iqSy0');
    
    // op::use = 0x62
    const body = beginCell()
        .storeUint(0x62, 32)
        .storeUint(0, 64)
        .endCell();
    
    console.log('Using NFT (score +1)...');
    
    await provider.sender().send({
        to: nft,
        value: toNano('0.02'),
        body
    });
    
    console.log('Done!');
}
