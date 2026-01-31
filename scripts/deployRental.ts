import { toNano, beginCell, contractAddress } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const code = await compile('RentalManager');
    const data = beginCell().storeDict(null).endCell();
    
    const addr = contractAddress(0, { code, data });
    console.log('Deploying RentalManager to:', addr.toString());
    
    await provider.deploy({ address: addr, init: { code, data } } as any, toNano('0.05'));
    console.log('RentalManager deployed!');
}
