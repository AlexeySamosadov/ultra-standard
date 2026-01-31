import { toNano, beginCell, Address } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const collection = Address.parse('EQBLiFPoUSqIcJts3aY-t3-eulfOI78tEmHDYA9Fmh5wjSpL');
    const owner = provider.sender().address!;
    
    // Different "buyers" (just different addresses for testing)
    const buyers = [
        'EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR',
        'EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc',
        'EQDihzaxAc7O5hfBJ8ke-mZxWNtZ5lZ2l_hjLr7EJdeGvAjy',
        'EQC5V8FMCkHD7MDaJiz1aBqqBzG8kLRLyOTlArUMB2zaWdud',
        'EQDZjaRmoIX15VUhhKDiz6pk_llnxczx_hVdqU67xayalCyP',
    ];
    
    console.log('Reporting 10 sales from 5 unique buyers...');
    
    for (let i = 0; i < 10; i++) {
        const buyer = Address.parse(buyers[i % 5]);
        const body = beginCell()
            .storeUint(0x70, 32)
            .storeUint(i, 64)
            .storeUint(toNano('1'), 64)
            .storeAddress(buyer)
            .storeAddress(owner)
            .endCell();
        
        await provider.sender().send({ to: collection, value: toNano('0.015'), body });
        console.log(`Sale ${i + 1}/10`);
    }
    
    console.log('Done!');
}
