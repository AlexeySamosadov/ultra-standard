import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const tokenMaster = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc');
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // UEP-1 transfer: op=1, query_id, amount, to
    const body = beginCell()
        .storeUint(1, 32)  // op::transfer
        .storeUint(0, 64)  // query_id
        .storeCoins(toNano('10'))  // 10 ULT4
        .storeAddress(renter)
        .endCell();
    
    console.log('Sending 10 ULT4 to renter...');
    await provider.sender().send({
        to: tokenMaster,
        value: toNano('0.05'),
        body
    });
    console.log('Done!');
}
