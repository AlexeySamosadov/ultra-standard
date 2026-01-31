import { Address } from "@ton/ton";

async function main() {
    console.log("=== SEARCHING FOR BIG MEV BOTS ON STON.fi ===\n");
    
    const STONFI_ROUTER = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    // Получаем много транзакций с роутера
    const txResp = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${STONFI_ROUTER}/transactions?limit=500`
    );
    const txData = await txResp.json();
    
    console.log(`Analyzing ${txData.transactions?.length || 0} STON.fi transactions...\n`);
    
    // Считаем объём по каждому адресу
    const traders: Record<string, {count: number, volume: number, avgSize: number}> = {};
    
    for (const tx of txData.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        const value = tx.in_msg?.value || 0;
        
        if (sender && value > 0) {
            if (!traders[sender]) traders[sender] = {count: 0, volume: 0, avgSize: 0};
            traders[sender].count++;
            traders[sender].volume += value;
        }
    }
    
    // Вычисляем средний размер
    for (const addr in traders) {
        traders[addr].avgSize = traders[addr].volume / traders[addr].count;
    }
    
    // Сортируем по количеству транзакций (активные трейдеры = боты)
    const sorted = Object.entries(traders)
        .filter(([_, data]) => data.count >= 5) // минимум 5 свапов
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 20);
    
    console.log("TOP ACTIVE TRADERS (potential MEV bots):\n");
    
    const candidates: string[] = [];
    
    for (const [addr, data] of sorted) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            
            // Получаем баланс
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            
            const balance = (acc.balance || 0) / 1e9;
            const volume = data.volume / 1e9;
            const avgSize = data.avgSize / 1e9;
            
            // Фильтруем - ищем ботов (много мелких транзакций или большой баланс)
            if (data.count >= 5 && (balance > 10 || data.count >= 10)) {
                console.log(`${friendly}`);
                console.log(`  Swaps: ${data.count}, Volume: ${volume.toFixed(2)} TON`);
                console.log(`  Avg swap: ${avgSize.toFixed(3)} TON`);
                console.log(`  Balance: ${balance.toFixed(2)} TON`);
                console.log(`  Type: ${acc.interfaces?.join(', ') || 'unknown'}`);
                
                // Проверяем jettons
                const jResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
                const jettons = await jResp.json();
                const usdtBal = jettons.balances?.find((j: any) => j.jetton.symbol === 'USD₮');
                if (usdtBal) {
                    console.log(`  USDT: ${(parseInt(usdtBal.balance) / 1e6).toLocaleString()}`);
                }
                console.log();
                
                if (balance > 100 || data.count >= 15) {
                    candidates.push(friendly);
                }
            }
        } catch {}
    }
    
    return candidates.slice(0, 5);
}

main().then(async (candidates) => {
    if (candidates.length === 0) {
        console.log("No big MEV bots found in recent transactions");
        return;
    }
    
    console.log("\n╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              DETAILED ANALYSIS OF TOP BOTS                    ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (const addr of candidates.slice(0, 3)) {
        console.log(`\n=== ${addr} ===\n`);
        
        // Получаем последние транзакции
        const txResp = await fetch(
            `https://tonapi.io/v2/blockchain/accounts/${addr}/transactions?limit=30`
        );
        const txData = await txResp.json();
        
        console.log("Recent activity pattern:");
        
        let swapCount = 0;
        let tipCount = 0;
        const destinations = new Set<string>();
        
        for (const tx of (txData.transactions || []).slice(0, 20)) {
            for (const out of tx.out_msgs || []) {
                const dest = out.destination?.address;
                if (dest) {
                    destinations.add(dest.slice(0, 30));
                    
                    // Проверяем SOVA tip
                    if (dest.includes("4a1c20bc9a6f9294f75f1c87a7f383a8b73a483a")) {
                        tipCount++;
                    }
                    
                    // Проверяем DEX
                    if (dest.includes("b77ddc8e5") || dest.includes("3b5e6e")) {
                        swapCount++;
                    }
                }
            }
        }
        
        console.log(`  SOVA tips: ${tipCount}`);
        console.log(`  Unique destinations: ${destinations.size}`);
        console.log(`  Sample destinations:`);
        Array.from(destinations).slice(0, 5).forEach(d => console.log(`    ${d}...`));
    }
}).catch(console.error);
