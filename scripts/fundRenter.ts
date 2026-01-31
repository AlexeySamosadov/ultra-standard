import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    
    // Send 0.1 TON for gas
    console.log('Sending 0.1 TON to renter...');
    await provider.sender().send({
        to: renter,
        value: toNano('0.1')
    });
    console.log('Done!');
}
