import { toNano } from '@ton/core';
import { TokenMaster, buildMetadata } from '../wrappers/TokenMaster';
import { compile, NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const shardCode = await compile('Shard');
    const masterCode = await compile('TokenMaster');
    
    const master = provider.open(TokenMaster.createFromConfig({
        admin: provider.sender().address!,
        shardCode,
        metadata: buildMetadata('Ultra Token', 'ULTRA', 9),
    }, masterCode));

    await master.sendDeploy(provider.sender(), toNano('0.1'));
    await provider.waitForDeploy(master.address);
    
    console.log('TokenMaster deployed:', master.address);
    console.log('Now mint with: npx blueprint run mint');
}
