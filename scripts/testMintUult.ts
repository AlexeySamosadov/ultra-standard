import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const master = Address.parseRaw('0:f3c0ea178be886026c0d4fef30401f0e8059db840ec892c88e2baa71076a863b');
    const to = provider.sender().address!;
    
    console.log('Test mint uULT...');
    console.log('Master:', master.toString());
    console.log('To:', to.toString());
    
    // op::test_mint = 0x11
    const body = beginCell()
        .storeUint(0x11, 32)
        .storeUint(Date.now(), 64)
        .storeAddress(to)
        .storeCoins(toNano('1000'))  // 1000 uULT
        .endCell();
    
    await provider.sender().send({
        to: master,
        value: toNano('0.15'),
        body,
    });
    
    console.log('Tx sent!');
}
