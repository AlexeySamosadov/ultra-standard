import { Address } from "@ton/ton";

async function main() {
    console.log("=== FINDING REAL MEV BOT OWNERS ===\n");
    
    // Первый бот отправляет на EQBe9peAOkEGm4SWMVM1T6qwUH82OrUbkWM-H1Lu_5vCg
    // Это может быть owner
    
    const candidates = [
        "EQBe9peAOkEGm4SWMVM1T6qwUH82OrUbkWM-H1Lu_5vCgJJu", // из первого бота
        "EQAigd8MjqsJejMuIB0UPhErOlGe22dezkpjvpWt9kOrtJJu", // из другого бота
    ];
    
    for (const addr of candidates) {
        console.log(`\n${"=".repeat(60)}`);
        console.log(`Analyzing: ${addr}\n`);
        
        try {
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${addr}`);
            const acc = await accResp.json();
            
            console.log(`Balance: ${((acc.balance || 0)/1e9).toFixed(2)} TON`);
            console.log(`Type: ${acc.interfaces?.join(', ') || 'unknown'}`);
            if (acc.name) console.log(`Name: ${acc.name}`);
            
            // Jettons
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${addr}/jettons`);
            const jettons = await jResp.json();
            if (jettons.balances?.length > 0) {
                console.log(`\nJetton holdings:`);
                for (const j of jettons.balances.slice(0, 5)) {
                    const bal = parseInt(j.balance) / Math.pow(10, j.jetton.decimals);
                    if (bal > 0) {
                        console.log(`  ${j.jetton.symbol}: ${bal.toLocaleString()}`);
                    }
                }
            }
            
            // Транзакции
            const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${addr}/transactions?limit=20`);
            const txData = await txResp.json();
            
            console.log(`\nRecent activity (${txData.transactions?.length || 0} txs):`);
            
            // Анализируем паттерн
            let dexInteractions = 0;
            let tipsSent = 0;
            const destinations = new Map<string, number>();
            
            for (const tx of txData.transactions || []) {
                for (const out of tx.out_msgs || []) {
                    const dest = out.destination?.address;
                    const value = out.value || 0;
                    
                    if (dest) {
                        const key = dest.slice(0, 30);
                        destinations.set(key, (destinations.get(key) || 0) + 1);
                        
                        // Проверяем SOVA tip
                        if (dest.includes("4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a")) {
                            tipsSent++;
                        }
                    }
                }
            }
            
            console.log(`  SOVA tips sent: ${tipsSent}`);
            console.log(`  Unique destinations: ${destinations.size}`);
            
            // Топ destinations
            const topDest = Array.from(destinations.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5);
            
            console.log(`\n  Top destinations:`);
            for (const [dest, count] of topDest) {
                const fullAddr = (txData.transactions || [])
                    .flatMap((tx: any) => tx.out_msgs || [])
                    .find((m: any) => m.destination?.address?.startsWith(dest))
                    ?.destination?.address;
                
                if (fullAddr) {
                    const friendly = Address.parseRaw(fullAddr).toString();
                    const infoResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
                    const info = await infoResp.json();
                    const type = info.name || info.interfaces?.[0] || "unknown";
                    console.log(`    ${count}x → ${type}`);
                    console.log(`       ${friendly.slice(0, 45)}...`);
                }
            }
            
        } catch (e) {
            console.log(`Error: ${e}`);
        }
    }
    
    // Теперь поищем крупных игроков через events API
    console.log("\n\n=== SEARCHING FOR BIG PLAYERS VIA EVENTS ===\n");
    
    // Ищем крупные свапы на STON.fi
    const STONFI = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    const eventsResp = await fetch(
        `https://tonapi.io/v2/accounts/${STONFI}/events?limit=50`
    );
    const events = await eventsResp.json();
    
    // Ищем крупные свапы
    const bigSwaps: Array<{account: string, amount: number}> = [];
    
    for (const event of events.events || []) {
        for (const action of event.actions || []) {
            if (action.type === 'JettonSwap' && action.JettonSwap) {
                const amount = parseInt(action.JettonSwap.ton_in || action.JettonSwap.ton_out || '0');
                const account = action.JettonSwap.user_wallet?.address;
                
                if (amount > 100000000000 && account) { // > 100 TON
                    bigSwaps.push({account, amount});
                }
            }
        }
    }
    
    console.log(`Found ${bigSwaps.length} big swaps (>100 TON)`);
    
    // Уникальные трейдеры
    const bigTraders = new Map<string, number>();
    for (const swap of bigSwaps) {
        bigTraders.set(swap.account, (bigTraders.get(swap.account) || 0) + swap.amount);
    }
    
    const sortedTraders = Array.from(bigTraders.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    console.log("\nTop big traders:");
    for (const [addr, volume] of sortedTraders) {
        const friendly = Address.parseRaw(addr).toString();
        console.log(`  ${friendly.slice(0, 40)}...`);
        console.log(`    Volume: ${(volume/1e9).toFixed(0)} TON`);
    }
}

main().catch(console.error);
