import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const nft = Address.parse('EQCJrjfnIwv8n9UzMthCyY7XIh47BOoIJIgvuXcMIdM98Baf');
    const rental = Address.parse('EQABDSpCkMA9T6CpneEaLWOieZel_l56iQBzfldC0U4fR27K');
    const paymentToken = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc'); // ULT4
    
    const listPayload = beginCell()
        .storeUint(0x44, 32)
        .storeCoins(toNano('1'))
        .storeAddress(paymentToken)
        .endCell();
    
    const transferBody = beginCell()
        .storeUint(0x5fcc3d14, 32)
        .storeUint(0, 64)
        .storeAddress(rental)
        .storeAddress(provider.sender().address!)
        .storeUint(0, 1)
        .storeCoins(toNano('0.05'))  // forward_amount increased
        .storeUint(1, 1)
        .storeRef(listPayload)
        .endCell();
    
    console.log('Listing NFT for rent: 1 ULT4/day');
    await provider.sender().send({ to: nft, value: toNano('0.15'), body: transferBody });
    console.log('Done!');
}
