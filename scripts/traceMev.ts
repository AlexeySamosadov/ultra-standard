import { Address } from "@ton/ton";

async function main() {
    console.log("=== TRACING MEV BOT TRANSACTIONS ===\n");
    
    const SOVA_TIP = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    // Получаем транзакции где SOVA получает tips
    const txResp = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${SOVA_TIP}/transactions?limit=30`
    );
    const txData = await txResp.json();
    
    console.log("Analyzing tip senders and their MEV activity...\n");
    
    const analyzed = new Set<string>();
    
    for (const tx of (txData.transactions || []).slice(0, 15)) {
        const sender = tx.in_msg?.source?.address;
        const tipAmount = tx.in_msg?.value || 0;
        
        if (!sender || tipAmount < 40000000 || analyzed.has(sender)) continue;
        analyzed.add(sender);
        
        try {
            const friendly = Address.parseRaw(sender).toString();
            
            console.log(`\n${"=".repeat(60)}`);
            console.log(`MEV BOT: ${friendly}`);
            console.log(`Tip amount: ${(tipAmount/1e9).toFixed(4)} TON`);
            
            // Получаем инфо
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            console.log(`Balance: ${((acc.balance || 0)/1e9).toFixed(2)} TON`);
            console.log(`Type: ${acc.interfaces?.join(', ') || 'wallet'}`);
            
            // Получаем транзакции
            const botTxResp = await fetch(
                `https://tonapi.io/v2/blockchain/accounts/${friendly}/transactions?limit=10`
            );
            const botTxData = await botTxResp.json();
            
            console.log(`\nRecent transactions:`);
            
            for (const btx of (botTxData.transactions || []).slice(0, 5)) {
                const inValue = btx.in_msg?.value || 0;
                const inSrc = btx.in_msg?.source?.address;
                const outMsgs = btx.out_msgs || [];
                
                console.log(`\n  TX ${btx.hash?.slice(0, 12)}...`);
                console.log(`    IN: ${(inValue/1e9).toFixed(4)} TON`);
                
                if (outMsgs.length > 0) {
                    console.log(`    OUT (${outMsgs.length} msgs):`);
                    for (const out of outMsgs.slice(0, 3)) {
                        const dest = out.destination?.address;
                        const value = out.value || 0;
                        if (dest) {
                            const destFriendly = Address.parseRaw(dest).toString();
                            
                            // Определяем тип получателя
                            let destType = "unknown";
                            try {
                                const destInfo = await fetch(`https://tonapi.io/v2/accounts/${destFriendly}`);
                                const destAcc = await destInfo.json();
                                destType = destAcc.name || destAcc.interfaces?.[0] || "wallet";
                            } catch {}
                            
                            console.log(`      → ${(value/1e9).toFixed(4)} TON to ${destType}`);
                            console.log(`        ${destFriendly.slice(0, 45)}...`);
                        }
                    }
                }
            }
            
            // Проверяем jettons
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
            const jettons = await jResp.json();
            if (jettons.balances?.length > 0) {
                console.log(`\n  Jetton holdings:`);
                for (const j of jettons.balances.slice(0, 3)) {
                    const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
                    if (bal > 0.01) {
                        console.log(`    ${j.jetton.symbol}: ${bal.toFixed(2)}`);
                    }
                }
            }
            
        } catch (e) {
            console.log(`Error: ${e}`);
        }
    }
}

main().catch(console.error);
