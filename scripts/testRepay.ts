import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const shardV8 = Address.parse('EQBDzRZ7nwq-Wlaqjl29FhpseVOdQL2RumB1xrIGVd8Vt26R');
    
    console.log('Testing repay 300 tokens...');
    
    const repayBody = beginCell()
        .storeUint(0x83, 32)  // op::repay
        .storeUint(Date.now(), 64)
        .storeCoins(toNano('300'))
        .endCell();
    
    await provider.sender().send({
        to: shardV8,
        value: toNano('0.02'),
        body: repayBody,
    });
    
    console.log('Repay tx sent!');
}
