import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

const SHARD = 'EQDQ3oE6P1oe0mjX4StmWJISKRlNCFKyCd5pWLJG46qagClD';

export async function run(provider: NetworkProvider) {
    const shardV8 = Address.parse(SHARD);
    const wallet = provider.sender().address!;
    
    const action = process.env.ACTION || 'mint';
    
    if (action === 'mint') {
        console.log('Minting 1000 tokens, score 100, repaid 500...');
        const body = beginCell()
            .storeUint(0x11, 32)
            .storeUint(Date.now(), 64)
            .storeAddress(wallet)
            .storeCoins(toNano('1000'))
            .storeUint(100, 16)
            .storeCoins(toNano('500'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (action === 'borrow') {
        console.log('Borrowing 300 tokens...');
        const body = beginCell()
            .storeUint(0x82, 32)
            .storeUint(Date.now(), 64)
            .storeCoins(toNano('300'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    if (action === 'repay') {
        console.log('Repaying 300 tokens...');
        const body = beginCell()
            .storeUint(0x83, 32)
            .storeUint(Date.now(), 64)
            .storeCoins(toNano('300'))
            .endCell();
        await provider.sender().send({ to: shardV8, value: toNano('0.02'), body });
    }
    
    console.log('Tx sent!');
}
