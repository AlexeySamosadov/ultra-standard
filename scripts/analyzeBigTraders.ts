import { Address } from "@ton/ton";

async function main() {
    const bigTraders = [
        "EQAycgAncudyLgNgFygWjgOS9HNDMDxc-lo7X0jt0Vy3GKQN", // 614 TON
        "EQC4K4-LhVt9SogLD4baF4gqc_6vWbTqzQ00KeWqJPCHCmiS", // 203 TON
        "EQAPVJX8EFGxHacY54wnpVcAKStsvfGjkkpNDyhBqJdIxJJu", // 159 TON
    ];
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              ANALYZING BIG TRADERS / MEV BOTS                 ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (const addr of bigTraders) {
        console.log(`\n${"═".repeat(60)}`);
        console.log(`ADDRESS: ${addr}`);
        console.log(`${"═".repeat(60)}\n`);
        
        try {
            // Account info
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${addr}`);
            const acc = await accResp.json();
            
            console.log(`Balance: ${((acc.balance || 0)/1e9).toLocaleString()} TON`);
            console.log(`Type: ${acc.interfaces?.join(', ') || 'wallet'}`);
            if (acc.name) console.log(`Name: ${acc.name}`);
            
            // Jettons
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${addr}/jettons`);
            const jettons = await jResp.json();
            
            let totalUsdValue = 0;
            console.log(`\nJetton Holdings:`);
            for (const j of (jettons.balances || []).slice(0, 8)) {
                const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
                if (bal > 0.01) {
                    console.log(`  ${j.jetton.symbol}: ${bal.toLocaleString()}`);
                    if (j.jetton.symbol === 'USD₮') totalUsdValue += bal;
                }
            }
            
            // Transactions
            const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${addr}/transactions?limit=30`);
            const txData = await txResp.json();
            
            console.log(`\nTransaction Analysis (last ${txData.transactions?.length || 0}):`);
            
            let totalIn = 0;
            let totalOut = 0;
            let swapCount = 0;
            let tipCount = 0;
            const interactedWith = new Set<string>();
            
            for (const tx of txData.transactions || []) {
                totalIn += tx.in_msg?.value || 0;
                
                for (const out of tx.out_msgs || []) {
                    totalOut += out.value || 0;
                    const dest = out.destination?.address;
                    
                    if (dest) {
                        interactedWith.add(dest.slice(0, 20));
                        
                        // Check for SOVA tip
                        if (dest.includes("4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a")) {
                            tipCount++;
                        }
                        
                        // Check for DEX interaction
                        if (dest.includes("b77ddc8e5") || dest.includes("3b5e6e") || 
                            dest.includes("b113a994b5024a16")) {
                            swapCount++;
                        }
                    }
                }
            }
            
            console.log(`  Total IN:  ${(totalIn/1e9).toFixed(2)} TON`);
            console.log(`  Total OUT: ${(totalOut/1e9).toFixed(2)} TON`);
            console.log(`  Net flow:  ${((totalIn - totalOut)/1e9).toFixed(2)} TON`);
            console.log(`  SOVA tips: ${tipCount}`);
            console.log(`  Unique contracts: ${interactedWith.size}`);
            
            // Check if this is MEV bot
            const isMevBot = tipCount > 0 || (swapCount > 5 && interactedWith.size < 10);
            console.log(`\n  🤖 MEV Bot likelihood: ${isMevBot ? 'HIGH' : 'LOW'}`);
            
            // Sample recent transactions
            console.log(`\nSample Transactions:`);
            for (const tx of (txData.transactions || []).slice(0, 3)) {
                const inVal = (tx.in_msg?.value || 0) / 1e9;
                const outVal = (tx.out_msgs || []).reduce((s: number, m: any) => s + (m.value || 0), 0) / 1e9;
                const outCount = tx.out_msgs?.length || 0;
                
                console.log(`  ${tx.hash?.slice(0, 12)}... IN: ${inVal.toFixed(3)} OUT: ${outVal.toFixed(3)} (${outCount} msgs)`);
            }
            
        } catch (e) {
            console.log(`Error: ${e}`);
        }
    }
    
    // Теперь найдём реальных MEV ботов через паттерн sandwich
    console.log("\n\n╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              SEARCHING SANDWICH PATTERN                        ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // Получим блоки и ищем паттерн: один адрес делает 2 свапа вокруг другого
    const STONFI = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${STONFI}/transactions?limit=200`);
    const txData = await txResp.json();
    
    // Группируем по lt (логическое время)
    const byLt: Record<string, any[]> = {};
    for (const tx of txData.transactions || []) {
        const ltGroup = tx.lt.toString().slice(0, -5);
        if (!byLt[ltGroup]) byLt[ltGroup] = [];
        byLt[ltGroup].push(tx);
    }
    
    // Ищем группы где один адрес делает 2+ транзакции
    let sandwichFound = 0;
    
    for (const [lt, txs] of Object.entries(byLt)) {
        if (txs.length < 3) continue;
        
        const senderCounts: Record<string, any[]> = {};
        for (const tx of txs) {
            const sender = tx.in_msg?.source?.address;
            if (sender) {
                if (!senderCounts[sender]) senderCounts[sender] = [];
                senderCounts[sender].push(tx);
            }
        }
        
        for (const [sender, senderTxs] of Object.entries(senderCounts)) {
            if (senderTxs.length >= 2 && sandwichFound < 3) {
                sandwichFound++;
                const friendly = Address.parseRaw(sender).toString();
                
                console.log(`SANDWICH #${sandwichFound}`);
                console.log(`  Attacker: ${friendly}`);
                console.log(`  Txs in block: ${senderTxs.length}`);
                
                // Получим инфо об атакующем
                const attackerResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
                const attacker = await attackerResp.json();
                console.log(`  Balance: ${((attacker.balance || 0)/1e9).toFixed(2)} TON`);
                console.log(`  Type: ${attacker.interfaces?.[0] || 'unknown'}`);
                
                // Жертвы
                const victims = txs.filter(t => t.in_msg?.source?.address !== sender);
                console.log(`  Victims in block: ${victims.length}`);
                
                if (victims.length > 0) {
                    const victimAddr = Address.parseRaw(victims[0].in_msg.source.address).toString();
                    console.log(`  Sample victim: ${victimAddr.slice(0, 40)}...`);
                }
                console.log();
            }
        }
    }
}

main().catch(console.error);
