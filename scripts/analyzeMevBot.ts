import { Address } from "@ton/ton";

async function main() {
    // Топ MEV бот с 3.7M TON!
    const MEV_BOT = "EQARULUYsmJq1RiZ-YiH-IJLcAZUVkVff-KBPwEmmaQGH6aC";
    
    console.log("=== ANALYZING TOP MEV BOT ===");
    console.log(`Address: ${MEV_BOT}\n`);
    
    // Получим информацию об аккаунте
    const accInfo = await fetch(`https://tonapi.io/v2/accounts/${MEV_BOT}`);
    const acc = await accInfo.json();
    console.log(`Balance: ${(acc.balance/1e9).toFixed(2)} TON`);
    console.log(`Status: ${acc.status}`);
    if (acc.name) console.log(`Name: ${acc.name}`);
    if (acc.interfaces) console.log(`Interfaces: ${acc.interfaces.join(', ')}`);
    
    // Получим последние транзакции
    console.log("\n=== RECENT TRANSACTIONS ===\n");
    const txResponse = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${MEV_BOT}/transactions?limit=50`
    );
    const txData = await txResponse.json();
    
    // Анализируем паттерны
    let totalIn = 0;
    let totalOut = 0;
    const destinations: Record<string, {count: number, total: number}> = {};
    
    for (const tx of txData.transactions || []) {
        // Входящие
        if (tx.in_msg?.value) {
            totalIn += tx.in_msg.value;
        }
        
        // Исходящие
        for (const out of tx.out_msgs || []) {
            if (out.value) {
                totalOut += out.value;
                const dest = out.destination?.address;
                if (dest) {
                    if (!destinations[dest]) destinations[dest] = {count: 0, total: 0};
                    destinations[dest].count++;
                    destinations[dest].total += out.value;
                }
            }
        }
    }
    
    console.log(`Total IN:  ${(totalIn/1e9).toFixed(2)} TON`);
    console.log(`Total OUT: ${(totalOut/1e9).toFixed(2)} TON`);
    console.log(`Net:       ${((totalIn - totalOut)/1e9).toFixed(2)} TON`);
    
    // Топ получатели
    const topDest = Object.entries(destinations)
        .sort((a, b) => b[1].total - a[1].total)
        .slice(0, 10);
    
    console.log("\n=== TOP DESTINATIONS (where money goes) ===\n");
    for (const [addr, data] of topDest) {
        try {
            const friendly = Address.parseRaw(addr).toString();
            // Проверим что это за адрес
            const info = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
            const accData = await info.json();
            const name = accData.name || accData.interfaces?.[0] || "unknown";
            
            console.log(`${friendly.slice(0, 30)}...`);
            console.log(`  Txs: ${data.count}, Total: ${(data.total/1e9).toFixed(2)} TON`);
            console.log(`  Type: ${name}`);
            console.log();
        } catch {}
    }
    
    // Посмотрим на конкретные транзакции - ищем sandwich
    console.log("=== SAMPLE TRANSACTIONS ===\n");
    for (const tx of (txData.transactions || []).slice(0, 5)) {
        console.log(`Hash: ${tx.hash?.slice(0, 20)}...`);
        console.log(`  In: ${tx.in_msg?.value ? (tx.in_msg.value/1e9).toFixed(4) : 0} TON`);
        console.log(`  Out msgs: ${tx.out_msgs?.length || 0}`);
        
        // Проверим op codes
        if (tx.in_msg?.decoded_op_name) {
            console.log(`  Op: ${tx.in_msg.decoded_op_name}`);
        }
        console.log();
    }
}

main().catch(console.error);
