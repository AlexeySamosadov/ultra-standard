import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const collection = Address.parse('EQAimXsgcU5SHSyIKKVUYCBxg9GetIvR2byG6LulX4PKX09f');
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // Simulate 10 sales from different buyers to establish floor
    // op::report_sale = 0x70
    // For test: report sale price=1 TON, buyer=renter, seller=owner
    
    const owner = provider.sender().address!;
    
    const body = beginCell()
        .storeUint(0x70, 32)
        .storeUint(0, 64)
        .storeUint(toNano('1'), 64)  // price = 1 TON
        .storeAddress(renter)         // buyer
        .storeAddress(owner)          // seller
        .endCell();
    
    console.log('Reporting sale: 1 TON');
    await provider.sender().send({ to: collection, value: toNano('0.02'), body });
    console.log('Done!');
}
