import { toNano, Address, beginCell, Cell, contractAddress } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';
import * as fs from 'fs';

export async function run(provider: NetworkProvider) {
    const admin = provider.sender().address!;
    const shardCode = Cell.fromBoc(Buffer.from(
        JSON.parse(fs.readFileSync('./build/ShardV8.compiled.json', 'utf8')).hex, 'hex'))[0];
    
    // Config for ShardV8
    const config = beginCell()
        .storeUint(5, 16).storeUint(10, 16).storeUint(5, 16).storeUint(80, 16)
        .storeUint(50, 16).storeUint(30, 16).storeUint(50, 16).storeUint(10, 16).storeUint(50, 16)
        .endCell();
    
    // Use a different master address to get new shard address
    const master = Address.parseRaw('0:0000000000000000000000000000000000000000000000000000000000000002');
    const shardId = 4;  // Wallet is in shard 4!
    
    const data = beginCell()
        .storeAddress(master)
        .storeUint(shardId, 4)
        .storeAddress(admin)
        .storeUint(0, 1)  // not paused
        .storeRef(config)
        .storeRef(beginCell().endCell())  // empty pending
        .storeDict(null)  // empty users
        .endCell();
    
    const stateInit = { code: shardCode, data };
    const shardAddr = contractAddress(0, stateInit);
    
    console.log('Deploying uULT Shard 6...');
    console.log('Shard:', shardAddr.toString());
    console.log('Master:', master.toString());
    
    // Send empty message with state_init to deploy
    await provider.sender().send({
        to: shardAddr,
        value: toNano('0.05'),
        init: stateInit,
    });
    
    console.log('Tx sent!');
}
