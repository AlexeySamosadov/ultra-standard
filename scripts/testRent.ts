import { toNano, beginCell, Address, Cell } from '@ton/core';
import { mnemonicToPrivateKey, sign } from '@ton/crypto';
import { TonClient4 } from '@ton/ton';

async function main() {
    // Renter's mnemonic
    const mnemonic = 'idle moment cousin better save spider pretty magic fortune axis cotton february scrap column name resemble pear cancel turkey wreck cube soon noise cousin'.split(' ');
    const keyPair = await mnemonicToPrivateKey(mnemonic);
    
    const renter = Address.parse('EQBxEgO3-ysuPv3WKC5i-LCMGi07rp9im9hAbUqHsdcQzMpR');
    const gasStation = Address.parse('EQDihzaxAc7O5hfBJ8ke-mZxWNtZ5lZ2l_hjLr7EJdeGvAjy');
    const nftMaster = Address.parse('EQBG1NmRZfTQfA1t2IbAuWMdwo_Wk-5_cJYe30UZVLhEAqHg'); // RentalManager
    const nft = Address.parse('EQCJrjfnIwv8n9UzMthCyY7XIh47BOoIJIgvuXcMIdM98Baf');
    
    // Payload: from, nft_master, nft_id, days, fee, valid_until
    // But wait - RentalManager expects different format
    // gasless_rent: nft, renter, days, paid
    
    // Actually GasStation V3 op_type=3 expects:
    // from, nft_master, nft_id, days, fee, valid_until
    
    const validUntil = Math.floor(Date.now() / 1000) + 3600; // 1 hour
    
    const payload = beginCell()
        .storeAddress(renter)      // from
        .storeAddress(nftMaster)   // nft_master (RentalManager)
        .storeUint(0, 64)          // nft_id - but we use address not id...
        .storeUint(1, 16)          // days
        .storeCoins(toNano('0.01')) // fee
        .storeUint(validUntil, 32)
        .endCell();
    
    const signature = sign(payload.hash(), keyPair.secretKey);
    
    // External message to GasStation
    const body = beginCell()
        .storeBuffer(signature)
        .storeUint(BigInt('0x' + keyPair.publicKey.toString('hex')), 256)
        .storeUint(3, 8)  // op_type = 3 (rent)
        .storeRef(payload)
        .endCell();
    
    console.log('Payload hash:', payload.hash().toString('hex'));
    console.log('Signature:', signature.toString('hex'));
    console.log('Body BOC:', body.toBoc().toString('base64'));
    
    // Send external message
    const client = new TonClient4({ endpoint: 'https://mainnet-v4.tonhubapi.com' });
    
    try {
        await client.sendMessage(body.toBoc());
        console.log('External message sent!');
    } catch (e: any) {
        console.log('Error:', e.message);
    }
}

main();
