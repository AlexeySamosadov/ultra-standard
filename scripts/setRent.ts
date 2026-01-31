import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const nft = Address.parse('EQADVCXsOe0Nflw9qduVksUk7REBlcS3iQZWkkqDI-xbN8k5');
    const rentToken = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc'); // ULT4
    
    // op::set_rent = 0x60
    const body = beginCell()
        .storeUint(0x60, 32)
        .storeUint(0, 64)
        .storeUint(toNano('1'), 64)  // 1 ULT4 per day
        .storeAddress(rentToken)
        .endCell();
    
    console.log('Setting rent: 1 ULT4/day');
    await provider.sender().send({ to: nft, value: toNano('0.02'), body });
    console.log('Done!');
}
