import { toNano, Address, beginCell } from '@ton/core';
import { NetworkProvider } from '@ton/blueprint';

export async function run(provider: NetworkProvider) {
    const factory = Address.parse('EQAnxOJ7r9RufhfjWY8qRWETFYjcPWKSjxYrlPoyodQ1DcK9');
    const jettonMaster = Address.parse('EQAA7l9-EoUaHf1RjML6R0V2zgd4YwicyQr56KUzNXinqYMc'); // ULT
    
    console.log('Creating wrapped token uULT...');
    console.log('Factory:', factory.toString());
    console.log('Jetton:', jettonMaster.toString());
    
    const body = beginCell()
        .storeUint(0x60, 32)  // op::create_wrapped
        .storeUint(Date.now(), 64)
        .storeAddress(jettonMaster)
        .storeRef(beginCell().storeStringTail('ULT').endCell())
        .endCell();
    
    await provider.sender().send({
        to: factory,
        value: toNano('0.25'),  // enough for deploying vault + master
        body,
    });
    
    console.log('Tx sent! Creating uULT...');
}
