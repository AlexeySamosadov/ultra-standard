import { Address, toNano } from '@ton/core';
import { TokenMaster } from '../wrappers/TokenMaster';
import { NetworkProvider } from '@ton/blueprint';

const MASTER = 'EQ...';  // Set after deploy

export async function run(provider: NetworkProvider) {
    const master = provider.open(TokenMaster.createFromAddress(Address.parse(MASTER)));
    
    const to = provider.sender().address!;
    const amount = toNano('1000000');  // 1M ULTRA
    
    await master.sendMint(provider.sender(), to, amount);
    console.log('Minted', amount, 'to', to);
}
