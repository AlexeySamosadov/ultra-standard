import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const tokenMaster = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc');
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // op::mint = 0x5
    const body = beginCell()
        .storeUint(0x5, 32)
        .storeUint(0, 64)
        .storeAddress(renter)
        .storeCoins(toNano('100'))  // 100 ULT4
        .endCell();
    
    console.log('Minting 100 ULT4 to renter...');
    await provider.sender().send({
        to: tokenMaster,
        value: toNano('0.1'),
        body
    });
    console.log('Done!');
}
