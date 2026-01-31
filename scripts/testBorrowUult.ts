import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const shard = Address.parse('EQB-vpfh-cTI7uYCmn2638SzDK3LLmuXxOWXg5C6Fa4XGI3R');
    
    console.log('Testing borrow...');
    
    // op::borrow = 0x82
    const body = beginCell()
        .storeUint(0x82, 32)
        .storeUint(Date.now(), 64)
        .storeCoins(toNano('200'))  // borrow 200 uULT (within 400 limit)
        .endCell();
    
    await provider.sender().send({
        to: shard,
        value: toNano('0.02'),
        body,
    });
    
    console.log('Tx sent!');
}
