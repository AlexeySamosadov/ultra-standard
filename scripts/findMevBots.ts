import { Address } from "@ton/ton";

async function main() {
    // Известные DEX роутеры - там много MEV активности
    const STONFI_ROUTER = "EQB3ncyBUTjZUA5EnFKR5_EnOMI9V1tTEAAPaiU71gc4TiUt";
    const DEDUST_VAULT = "EQDa4VOnTYlLvDJ0gZjNYm5PXfSmmtL6Vs6A_CZEtXCNICq_";
    
    console.log("Analyzing STON.fi router transactions for MEV patterns...\n");
    
    // Получим последние транзакции STON.fi роутера
    const response = await fetch(
        `https://tonapi.io/v2/blockchain/accounts/${STONFI_ROUTER}/transactions?limit=100`
    );
    const data = await response.json();
    
    // Ищем паттерны sandwich: buy-victim-sell в коротком промежутке
    const txs = data.transactions || [];
    console.log(`Got ${txs.length} transactions`);
    
    // Группируем по времени (блоку)
    const byBlock: Record<number, any[]> = {};
    txs.forEach((tx: any) => {
        const lt = Math.floor(tx.lt / 1000000); // группируем по времени
        if (!byBlock[lt]) byBlock[lt] = [];
        byBlock[lt].push(tx);
    });
    
    // Ищем блоки с 3+ транзакциями (потенциальный sandwich)
    const suspicious = Object.entries(byBlock)
        .filter(([_, txs]) => txs.length >= 3)
        .slice(0, 5);
    
    console.log(`\nBlocks with 3+ swaps (potential sandwich):`);
    for (const [lt, txs] of suspicious) {
        console.log(`\n  Block ~${lt}:`);
        for (const tx of txs.slice(0, 5)) {
            const from = tx.in_msg?.source?.address;
            const value = tx.in_msg?.value;
            if (from) {
                try {
                    const addr = Address.parseRaw(from).toString();
                    console.log(`    ${addr.slice(0, 20)}... ${(value/1e9).toFixed(2)} TON`);
                } catch {}
            }
        }
    }
    
    // Найдём адреса которые делают много свапов
    const swappers: Record<string, number> = {};
    txs.forEach((tx: any) => {
        const from = tx.in_msg?.source?.address;
        if (from) swappers[from] = (swappers[from] || 0) + 1;
    });
    
    const topSwappers = Object.entries(swappers)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);
    
    console.log(`\n\nTop swappers (potential MEV bots):`);
    for (const [addr, count] of topSwappers) {
        if (count >= 2) {
            try {
                const friendly = Address.parseRaw(addr).toString();
                console.log(`  ${friendly}`);
                console.log(`    Swaps: ${count}`);
                
                // Проверим баланс и активность
                const info = await fetch(`https://tonapi.io/v2/accounts/${friendly}`);
                const acc = await info.json();
                console.log(`    Balance: ${(acc.balance/1e9).toFixed(2)} TON`);
                if (acc.name) console.log(`    Name: ${acc.name}`);
            } catch {}
        }
    }
}

main().catch(console.error);
