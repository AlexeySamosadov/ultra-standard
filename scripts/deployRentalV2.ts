import { toNano, beginCell, contractAddress } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const code = await compile('RentalManagerV2');
    const data = beginCell().storeDict(null).endCell();
    const addr = contractAddress(0, { code, data });
    
    console.log('Deploying RentalManagerV2 to:', addr.toString());
    
    await provider.sender().send({
        to: addr,
        value: toNano('0.05'),
        init: { code, data }
    });
    console.log('Done!');
}
