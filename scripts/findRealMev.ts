import { Address } from "@ton/ton";

async function main() {
    // Поищем контракты с характерным поведением MEV бота:
    // 1. Много исходящих транзакций
    // 2. Взаимодействие с DEX
    // 3. Небольшие суммы (tips ~0.05 TON)
    
    console.log("=== SEARCHING FOR REAL MEV BOTS ===\n");
    
    // Возьмём адрес который делал sandwich и посмотрим его транзакции детально
    const CANDIDATE = "EQCoq8VU_A8RRO-ebQ9GYhCpB0Kp8RhBYj_XkeB3S07tHB-l";
    
    console.log(`Analyzing: ${CANDIDATE}\n`);
    
    const accInfo = await fetch(`https://tonapi.io/v2/accounts/${CANDIDATE}`);
    const acc = await accInfo.json();
    console.log(`Balance: ${(acc.balance/1e9).toFixed(2)} TON`);
    console.log(`Status: ${acc.status}`);
    if (acc.interfaces) console.log(`Type: ${acc.interfaces.join(', ')}`);
    
    // Транзакции
    const txResponse = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${CANDIDATE}/transactions?limit=50`
    );
    const txData = await txResponse.json();
    
    console.log(`\nLast ${txData.transactions?.length || 0} transactions:\n`);
    
    // Анализируем куда идут деньги
    const destinations: Record<string, {count: number, total: number, name?: string}> = {};
    
    for (const tx of txData.transactions || []) {
        for (const out of tx.out_msgs || []) {
            const dest = out.destination?.address;
            const value = out.value || 0;
            if (dest && value > 0) {
                if (!destinations[dest]) destinations[dest] = {count: 0, total: 0};
                destinations[dest].count++;
                destinations[dest].total += value;
            }
        }
    }
    
    // Получим имена
    for (const [addr, data] of Object.entries(destinations)) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            const info = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const accData = await info.json();
            data.name = accData.name || accData.interfaces?.[0] || "wallet";
        } catch {}
    }
    
    const sorted = Object.entries(destinations)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 15);
    
    console.log("Destinations:");
    for (const [addr, data] of sorted) {
        const friendly = Address.parseRaw(addr).toString();
        const avgValue = data.total / data.count / 1e9;
        console.log(`  ${friendly.slice(0, 40)}...`);
        console.log(`    Txs: ${data.count}, Total: ${(data.total/1e9).toFixed(3)} TON, Avg: ${avgValue.toFixed(4)} TON`);
        console.log(`    Type: ${data.name}`);
        
        // Если avg ~0.05 TON - это может быть tip address!
        if (avgValue > 0.04 && avgValue < 0.06) {
            console.log(`    ⚠️  POTENTIAL TIP ADDRESS!`);
        }
    }
    
    // Поищем ещё - кто отправляет много мелких транзакций
    console.log("\n\n=== SEARCHING MEMPOOL STYLE ACTIVITY ===\n");
    
    // Получим события с STON.fi за последний час
    const eventsResp = await fetch(
        `https://tonapi.io/v2/events?account=EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt&limit=100`
    );
    const events = await eventsResp.json();
    
    // Ищем адреса которые делают swap + отправляют tip в одной транзакции
    const mevCandidates: Record<string, number> = {};
    
    for (const event of events.events || []) {
        for (const action of event.actions || []) {
            if (action.type === 'TonTransfer' && action.TonTransfer) {
                const value = action.TonTransfer.amount;
                const sender = action.TonTransfer.sender?.address;
                // Ищем tips ~0.05 TON
                if (value >= 45000000 && value <= 55000000 && sender) {
                    mevCandidates[sender] = (mevCandidates[sender] || 0) + 1;
                }
            }
        }
    }
    
    const topMev = Object.entries(mevCandidates)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    if (topMev.length > 0) {
        console.log("Addresses sending ~0.05 TON tips:");
        for (const [addr, count] of topMev) {
            const friendly = Address.parseRaw(addr).toString();
            console.log(`  ${friendly}: ${count} tips`);
        }
    }
}

main().catch(console.error);
