import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const nft = Address.parse('EQADVCXsOe0Nflw9qduVksUk7REBlcS3iQZWkkqDI-xbN8k5');
    const collection = Address.parse('EQAimXsgcU5SHSyIKKVUYCBxg9GetIvR2byG6LulX4PKX09f');
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // Simulate gasless rent via collection
    // op::gasless_rent = 0x63
    const body = beginCell()
        .storeUint(0x63, 32)
        .storeUint(0, 64)
        .storeAddress(renter)
        .storeUint(1, 16)  // 1 day
        .endCell();
    
    console.log('Renting NFT for 1 day to:', renter.toString());
    
    // Send from collection (simulating GasStation flow)
    // For test, we send directly to NFT pretending to be collection
    await provider.sender().send({
        to: nft,
        value: toNano('0.03'),
        body
    });
    
    console.log('Done!');
}
