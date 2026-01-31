import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const shard = Address.parse('EQBQvn1saaMuGx0MPrMwvTiggXYSSbmtzHTFaxm1rBRlPzoz');
    const to = provider.sender().address!;
    
    console.log('Test mint on uULT Shard...');
    console.log('Shard:', shard.toString());
    console.log('To:', to.toString());
    
    // op::test_mint = 0x11
    // ShardV8 always reads query_id first!
    const body = beginCell()
        .storeUint(0x11, 32)
        .storeUint(Date.now(), 64)  // query_id - required!
        .storeAddress(to)
        .storeCoins(toNano('1000'))  // 1000 uULT
        .storeUint(100, 16)  // bscore
        .storeUint(50, 16)   // cscore
        .storeCoins(toNano('500'))  // repaid
        .storeCoins(0)  // loan
        .storeUint(0, 32)  // due
        .endCell();
    
    await provider.sender().send({
        to: shard,
        value: toNano('0.02'),
        body,
    });
    
    console.log('Tx sent!');
}
