import { Address } from "@ton/ton";

async function main() {
    // Получим последний блок
    const response = await fetch("https://tonapi.io/v2/blockchain/masterchain-head");
    const head = await response.json();
    console.log("Current block:", head.seqno);
    
    // Получим транзакции из нескольких блоков
    let allTips: any[] = [];
    
    for (let i = 0; i < 5; i++) {
        const seqno = head.seqno - i;
        try {
            const txResponse = await fetch(
                `https://tonapi.io/v2/blockchain/blocks/(0,8000000000000000,${seqno})/transactions?limit=100`
            );
            const txData = await txResponse.json();
            
            // Ищем транзакции с 0.05 TON
            const tipTxs = txData.transactions?.filter((tx: any) => {
                const value = tx.in_msg?.value;
                return value >= 45000000 && value <= 55000000;
            }) || [];
            
            allTips.push(...tipTxs);
        } catch (e) {}
    }
    
    console.log(`\nFound ${allTips.length} potential tip transactions (~0.05 TON)`);
    
    // Группируем по получателю
    const receivers: Record<string, {count: number, senders: Set<string>}> = {};
    allTips.forEach((tx: any) => {
        const dest = tx.in_msg?.destination?.address;
        const src = tx.in_msg?.source?.address;
        if (dest) {
            if (!receivers[dest]) receivers[dest] = {count: 0, senders: new Set()};
            receivers[dest].count++;
            if (src) receivers[dest].senders.add(src);
        }
    });
    
    // Сортируем - ищем адреса с много разных отправителей (tip collectors)
    const sorted = Object.entries(receivers)
        .filter(([_, data]) => data.senders.size > 1)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 10);
    
    console.log("\nPotential SOVA tip addresses (multiple senders):");
    for (const [addr, data] of sorted) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            console.log(`  ${friendly}`);
            console.log(`    Tips: ${data.count}, Unique senders: ${data.senders.size}`);
        } catch {}
    }
    
    // Также посмотрим на отправителей - кто платит tips
    const senders: Record<string, number> = {};
    allTips.forEach((tx: any) => {
        const src = tx.in_msg?.source?.address;
        if (src) senders[src] = (senders[src] || 0) + 1;
    });
    
    const topSenders = Object.entries(senders)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    console.log("\nTop tip senders (MEV searchers?):");
    for (const [addr, count] of topSenders) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            console.log(`  ${friendly}: ${count} tips sent`);
        } catch {}
    }
}

main().catch(console.error);
