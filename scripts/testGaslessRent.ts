import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const rental = Address.parse('EQABDSpCkMA9T6CpneEaLWOieZel_l56iQBzfldC0U4fR27K');
    const nft = Address.parse('EQCJrjfnIwv8n9UzMthCyY7XIh47BOoIJIgvuXcMIdM98Baf');
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // op::gasless_rent = 0x48
    // Format: nft, renter, days, paid
    const body = beginCell()
        .storeUint(0x48, 32)
        .storeUint(0, 64)
        .storeAddress(nft)
        .storeAddress(renter)
        .storeUint(1, 16)  // 1 day
        .storeCoins(toNano('1'))  // 1 ULT4 paid
        .endCell();
    
    console.log('Testing gasless rent (simulated)...');
    await provider.sender().send({
        to: rental,
        value: toNano('0.05'),
        body
    });
    console.log('Done!');
}
