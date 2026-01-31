import { Address } from "@ton/ton";

async function main() {
    console.log("=== ПОИСК ПРИБЫЛЬНЫХ MEV БОТОВ ===\n");
    
    // Стратегия: ищем адреса которые делают много свапов на STON.fi
    // и имеют большой баланс (= прибыль)
    
    const STONFI = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    // Собираем трейдеров за много транзакций
    const traders = new Map<string, {swaps: number, volume: number}>();
    
    for (let offset = 0; offset < 1000; offset += 200) {
        const resp = await fetch(
            `https://tonapi.io/v2/blockchain/accounts/${STONFI}/transactions?limit=200&offset=${offset}`
        );
        const data = await resp.json();
        if (!data.transactions?.length) break;
        
        for (const tx of data.transactions) {
            const sender = tx.in_msg?.source?.address;
            const value = tx.in_msg?.value || 0;
            if (sender) {
                if (!traders.has(sender)) traders.set(sender, {swaps: 0, volume: 0});
                traders.get(sender)!.swaps++;
                traders.get(sender)!.volume += value;
            }
        }
        process.stdout.write(`\rCollected ${traders.size} traders...`);
    }
    
    console.log(`\n\nAnalyzing top traders...\n`);
    
    // Сортируем по количеству свапов
    const sorted = Array.from(traders.entries())
        .filter(([_, d]) => d.swaps >= 10) // минимум 10 свапов
        .sort((a, b) => b[1].swaps - a[1].swaps)
        .slice(0, 30);
    
    const mevBots: Array<{
        address: string;
        swaps: number;
        volume: number;
        balance: number;
        usdt: number;
        type: string;
        name: string;
    }> = [];
    
    for (const [addr, stats] of sorted) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            const accResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await accResp.json();
            
            // Пропускаем пулы и контракты DEX
            if (acc.interfaces?.some((i: string) => i.includes('pool') || i.includes('master'))) continue;
            
            const jResp = await fetch(`https://tonapi.io/v2/accounts/${friendly}/jettons`);
            const jettons = await jResp.json();
            let usdt = 0;
            for (const j of jettons.balances || []) {
                if (j.jetton.symbol === 'USD₮') {
                    usdt = parseInt(j.balance) / 1e6;
                }
            }
            
            mevBots.push({
                address: friendly,
                swaps: stats.swaps,
                volume: stats.volume / 1e9,
                balance: (acc.balance || 0) / 1e9,
                usdt,
                type: acc.interfaces?.[0] || 'wallet',
                name: acc.name || ''
            });
        } catch {}
    }
    
    // Сортируем по балансу (прибыль)
    mevBots.sort((a, b) => (b.balance + b.usdt/5.5) - (a.balance + a.usdt/5.5));
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              ТОП ПРИБЫЛЬНЫХ MEV БОТОВ                         ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    for (let i = 0; i < Math.min(10, mevBots.length); i++) {
        const bot = mevBots[i];
        console.log(`#${i+1} ${bot.address}`);
        console.log(`   Свапов: ${bot.swaps}`);
        console.log(`   Объём: ${bot.volume.toFixed(1)} TON`);
        console.log(`   Баланс: ${bot.balance.toFixed(2)} TON`);
        if (bot.usdt > 0) console.log(`   USDT: ${bot.usdt.toLocaleString()}`);
        console.log(`   Тип: ${bot.type}`);
        if (bot.name) console.log(`   Имя: ${bot.name}`);
        console.log();
    }
    
    return mevBots.slice(0, 5);
}

main().then(async (topBots) => {
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("              ДЕТАЛЬНЫЙ АНАЛИЗ СТРАТЕГИЙ");
    console.log("═══════════════════════════════════════════════════════════════\n");
    
    for (const bot of topBots.slice(0, 3)) {
        console.log(`\n>>> ${bot.address.slice(0, 40)}...`);
        
        // Получаем транзакции
        const txResp = await fetch(
            `https://tonapi.io/v2/blockchain/accounts/${bot.address}/transactions?limit=30`
        );
        const txData = await txResp.json();
        
        // Анализируем паттерн
        let inTotal = 0, outTotal = 0;
        const dests = new Map<string, number>();
        
        for (const tx of txData.transactions || []) {
            inTotal += tx.in_msg?.value || 0;
            for (const out of tx.out_msgs || []) {
                outTotal += out.value || 0;
                const d = out.destination?.address?.slice(0, 20);
                if (d) dests.set(d, (dests.get(d) || 0) + 1);
            }
        }
        
        console.log(`   IN: ${(inTotal/1e9).toFixed(2)} TON, OUT: ${(outTotal/1e9).toFixed(2)} TON`);
        console.log(`   Net: ${((inTotal-outTotal)/1e9).toFixed(2)} TON`);
        console.log(`   Уникальных контрактов: ${dests.size}`);
    }
}).catch(console.error);
