import { Address } from "@ton/ton";

async function main() {
    console.log("=== FINDING SOVA TIP ADDRESSES ===\n");
    
    // Стратегия: найдём адреса которые получают много мелких платежей
    // от разных отправителей - это характерно для tip collectors
    
    // Получим последние блоки и проанализируем транзакции
    const headResp = await fetch("https://tonapi.io/v2/blockchain/masterchain-head");
    const head = await headResp.json();
    
    const allTxs: any[] = [];
    
    // Соберём транзакции из нескольких блоков
    for (let i = 0; i < 20; i++) {
        try {
            const seqno = head.seqno - i;
            const resp = await fetch(
                `https://tonapi.io/v2/blockchain/masterchain/${seqno}/transactions?limit=128`
            );
            const data = await resp.json();
            if (data.transactions) {
                allTxs.push(...data.transactions);
            }
        } catch {}
    }
    
    console.log(`Collected ${allTxs.length} transactions from masterchain\n`);
    
    // Ищем получателей мелких платежей (0.03-0.1 TON)
    const receivers: Record<string, {count: number, senders: Set<string>, total: number}> = {};
    
    for (const tx of allTxs) {
        const value = tx.in_msg?.value || 0;
        const dest = tx.account?.address;
        const src = tx.in_msg?.source?.address;
        
        // Типичный tip: 0.03-0.1 TON
        if (value >= 30000000 && value <= 100000000 && dest && src) {
            if (!receivers[dest]) {
                receivers[dest] = {count: 0, senders: new Set(), total: 0};
            }
            receivers[dest].count++;
            receivers[dest].senders.add(src);
            receivers[dest].total += value;
        }
    }
    
    // Фильтруем - нужны адреса с много разных отправителей
    const tipCandidates = Object.entries(receivers)
        .filter(([_, data]) => data.senders.size >= 3)
        .sort((a, b) => b[1].senders.size - a[1].senders.size)
        .slice(0, 10);
    
    console.log("Potential TIP ADDRESSES (many unique senders):\n");
    
    for (const [addr, data] of tipCandidates) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            const avgTip = data.total / data.count / 1e9;
            
            // Получим инфо
            const info = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await info.json();
            
            console.log(`${friendly}`);
            console.log(`  Tips received: ${data.count}`);
            console.log(`  Unique senders: ${data.senders.size}`);
            console.log(`  Avg tip: ${avgTip.toFixed(4)} TON`);
            console.log(`  Balance: ${(acc.balance/1e9).toFixed(2)} TON`);
            if (acc.name) console.log(`  Name: ${acc.name}`);
            if (acc.interfaces) console.log(`  Type: ${acc.interfaces.join(', ')}`);
            console.log();
        } catch {}
    }
    
    // Теперь посмотрим на workchain 0 (где DEX)
    console.log("\n=== CHECKING WORKCHAIN 0 ===\n");
    
    const wc0Txs: any[] = [];
    for (let i = 0; i < 10; i++) {
        try {
            const seqno = head.seqno - i;
            // Получим шарды
            const shardsResp = await fetch(
                `https://tonapi.io/v2/blockchain/masterchain/${seqno}/shards`
            );
            const shards = await shardsResp.json();
            
            for (const shard of shards.shards || []) {
                if (shard.workchain === 0) {
                    const shardTxResp = await fetch(
                        `https://tonapi.io/v2/blockchain/blocks/(${shard.workchain},${shard.shard},${shard.seqno})/transactions?limit=50`
                    );
                    const shardTxs = await shardTxResp.json();
                    if (shardTxs.transactions) {
                        wc0Txs.push(...shardTxs.transactions);
                    }
                }
            }
        } catch {}
    }
    
    console.log(`Collected ${wc0Txs.length} transactions from workchain 0`);
    
    // Повторим анализ для workchain 0
    const wc0Receivers: Record<string, {count: number, senders: Set<string>}> = {};
    
    for (const tx of wc0Txs) {
        const value = tx.in_msg?.value || 0;
        const dest = tx.account?.address;
        const src = tx.in_msg?.source?.address;
        
        if (value >= 40000000 && value <= 60000000 && dest && src) {
            if (!wc0Receivers[dest]) {
                wc0Receivers[dest] = {count: 0, senders: new Set()};
            }
            wc0Receivers[dest].count++;
            wc0Receivers[dest].senders.add(src);
        }
    }
    
    const wc0Tips = Object.entries(wc0Receivers)
        .filter(([_, data]) => data.senders.size >= 2)
        .sort((a, b) => b[1].count - a[1].count)
        .slice(0, 5);
    
    console.log("\nPotential SOVA tips in workchain 0:\n");
    for (const [addr, data] of wc0Tips) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            console.log(`${friendly}: ${data.count} tips from ${data.senders.size} senders`);
        } catch {}
    }
}

main().catch(console.error);
