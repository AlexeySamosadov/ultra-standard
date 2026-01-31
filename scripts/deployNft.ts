import { toNano, beginCell, contractAddress, Address } from '@ton/core';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const code = await compile('TestNft');
    const owner = provider.sender().address!;
    const data = beginCell().storeAddress(owner).endCell();
    const addr = contractAddress(0, { code, data });
    
    console.log('Deploying TestNft to:', addr.toString());
    console.log('Owner:', owner.toString());
    
    await provider.sender().send({
        to: addr,
        value: toNano('0.05'),
        init: { code, data }
    });
    
    console.log('TestNft deployed!');
}
