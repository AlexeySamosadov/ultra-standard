import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const master = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc');
    const wallet = provider.sender().address!;
    
    console.log('Minting 1000 ULT4 to:', wallet.toString());
    
    // op::mint = 0x5
    const body = beginCell()
        .storeUint(0x5, 32)  // op::mint
        .storeUint(Date.now(), 64)
        .storeAddress(wallet)
        .storeCoins(toNano('1000'))
        .endCell();
    
    await provider.sender().send({
        to: master,
        value: toNano('0.1'),
        body,
    });
    
    console.log('Mint tx sent!');
}
