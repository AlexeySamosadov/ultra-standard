import { Address } from "@ton/ton";

async function main() {
    // Ищем реальные sandwich атаки
    // Паттерн: один адрес делает 2 свапа в одном блоке (buy перед жертвой, sell после)
    
    const STONFI_ROUTER = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    
    console.log("=== SEARCHING FOR SANDWICH ATTACKS ===\n");
    
    // Получим больше транзакций
    const response = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${STONFI_ROUTER}/transactions?limit=200`
    );
    const data = await response.json();
    const txs = data.transactions || [];
    
    // Группируем по логическому времени (lt) - транзакции в одном блоке
    const byLt: Record<string, any[]> = {};
    txs.forEach((tx: any) => {
        const lt = tx.lt.toString().slice(0, -4); // группируем близкие lt
        if (!byLt[lt]) byLt[lt] = [];
        byLt[lt].push(tx);
    });
    
    // Ищем блоки где один адрес делает 2+ транзакции
    console.log("Potential sandwich patterns:\n");
    
    let sandwichCount = 0;
    for (const [lt, blockTxs] of Object.entries(byLt)) {
        if (blockTxs.length < 3) continue;
        
        // Считаем транзакции по отправителю
        const senderCounts: Record<string, any[]> = {};
        blockTxs.forEach((tx: any) => {
            const sender = tx.in_msg?.source?.address;
            if (sender) {
                if (!senderCounts[sender]) senderCounts[sender] = [];
                senderCounts[sender].push(tx);
            }
        });
        
        // Ищем отправителя с 2+ транзакциями в блоке
        for (const [sender, senderTxs] of Object.entries(senderCounts)) {
            if (senderTxs.length >= 2) {
                sandwichCount++;
                if (sandwichCount <= 5) {
                    const friendly = Address.parseRaw(sender).toString();
                    console.log(`SANDWICH CANDIDATE #${sandwichCount}`);
                    console.log(`  Attacker: ${friendly}`);
                    console.log(`  Txs in block: ${senderTxs.length}`);
                    
                    // Покажем суммы
                    const values = senderTxs.map((tx: any) => tx.in_msg?.value || 0);
                    console.log(`  Values: ${values.map((v: number) => (v/1e9).toFixed(3)).join(', ')} TON`);
                    
                    // Другие участники блока (жертвы?)
                    const others = blockTxs.filter((tx: any) => tx.in_msg?.source?.address !== sender);
                    console.log(`  Other txs in block: ${others.length}`);
                    if (others.length > 0) {
                        const victim = others[0].in_msg?.source?.address;
                        if (victim) {
                            const victimAddr = Address.parseRaw(victim).toString();
                            console.log(`  Potential victim: ${victimAddr.slice(0, 30)}...`);
                        }
                    }
                    console.log();
                }
            }
        }
    }
    
    console.log(`\nTotal sandwich patterns found: ${sandwichCount}`);
    
    // Теперь найдём самых активных "сэндвичеров"
    const attackers: Record<string, number> = {};
    for (const [lt, blockTxs] of Object.entries(byLt)) {
        if (blockTxs.length < 3) continue;
        
        const senderCounts: Record<string, number> = {};
        blockTxs.forEach((tx: any) => {
            const sender = tx.in_msg?.source?.address;
            if (sender) senderCounts[sender] = (senderCounts[sender] || 0) + 1;
        });
        
        for (const [sender, count] of Object.entries(senderCounts)) {
            if (count >= 2) {
                attackers[sender] = (attackers[sender] || 0) + 1;
            }
        }
    }
    
    const topAttackers = Object.entries(attackers)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    console.log("\n=== TOP SANDWICH ATTACKERS ===\n");
    for (const [addr, count] of topAttackers) {
        const friendly = Address.parseRaw(addr).toString();
        console.log(`${friendly}`);
        console.log(`  Sandwich attacks: ${count}`);
        
        // Проверим баланс
        try {
            const info = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const acc = await info.json();
            console.log(`  Balance: ${(acc.balance/1e9).toFixed(2)} TON`);
            if (acc.interfaces) console.log(`  Type: ${acc.interfaces.join(', ')}`);
        } catch {}
        console.log();
    }
}

main().catch(console.error);
