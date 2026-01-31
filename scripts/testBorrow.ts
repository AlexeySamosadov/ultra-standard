import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const shardV8 = Address.parse('EQBDzRZ7nwq-Wlaqjl29FhpseVOdQL2RumB1xrIGVd8Vt26R');
    
    console.log('Testing borrow 300 tokens (limit is 400)...');
    
    const borrowBody = beginCell()
        .storeUint(0x82, 32)  // op::borrow
        .storeUint(Date.now(), 64)
        .storeCoins(toNano('300'))
        .endCell();
    
    await provider.sender().send({
        to: shardV8,
        value: toNano('0.02'),
        body: borrowBody,
    });
    
    console.log('Borrow tx sent!');
}
