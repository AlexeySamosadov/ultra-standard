import { toNano, Address, beginCell, Cell, contractAddress } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const master = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc');
    const admin = provider.sender().address!;
    
    const fs = require('fs');
    const compiled = JSON.parse(fs.readFileSync('./build/ShardV8.compiled.json', 'utf8'));
    const code = Cell.fromBoc(Buffer.from(compiled.hex, 'hex'))[0];
    
    const config = beginCell()
        .storeUint(5, 16).storeUint(10, 16).storeUint(5, 16).storeUint(80, 16)
        .storeUint(50, 16).storeUint(30, 16).storeUint(50, 16).storeUint(10, 16).storeUint(50, 16)
        .endCell();
    
    const data = beginCell()
        .storeAddress(master)
        .storeUint(4, 4)  // shard 4 (matches wallet)
        .storeAddress(admin)
        .storeUint(0, 1)  // not paused
        .storeRef(config)
        .storeRef(beginCell().endCell())  // empty pending
        .storeDict(null)  // empty users
        .endCell();
    
    const addr = contractAddress(0, { code, data });
    
    console.log('Deploying ShardV8...');
    console.log('Address:', addr.toString());
    console.log('Master:', master.toString());
    console.log('Admin:', admin.toString());
    
    await provider.sender().send({
        to: addr,
        value: toNano('0.1'),
        init: { code, data },
    });
    
    console.log('Tx sent! Waiting...');
    await new Promise(r => setTimeout(r, 15000));
    console.log('Done! ShardV8:', addr.toString());
}
