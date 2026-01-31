import { Address } from "@ton/ton";

async function main() {
    const SOVA_TIP = "EQBKHCC8mm-SlPdfHIen84OotzpIOi5tyzYw3b54s8ytANhS";
    
    console.log("╔═══════════════════════════════════════════════════════════════╗");
    console.log("║              SOVA MEV ECOSYSTEM ANALYSIS                      ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝\n");
    
    // 1. SOVA Tip Address Info
    console.log("1. SOVA TIP COLLECTOR");
    console.log("   Address:", SOVA_TIP);
    
    const accInfo = await fetch(`https://tonapi.io/v2/accounts/${SOVA_TIP}`);
    const acc = await accInfo.json();
    console.log("   Balance:", (acc.balance/1e9).toFixed(2), "TON");
    console.log("   Type:", acc.interfaces?.join(', '));
    
    // USDT balance
    const jettonsResp = await fetch(`https://tonapi.io/v2/accounts/${SOVA_TIP}/jettons`);
    const jettons = await jettonsResp.json();
    for (const j of jettons.balances || []) {
        if (j.jetton.symbol === 'USD₮') {
            console.log("   USDT:", (parseInt(j.balance) / 1e6).toLocaleString());
        }
    }
    
    // 2. Recent tips analysis
    console.log("\n2. RECENT TIPS (last 100 transactions)");
    const txResp = await fetch(`https://tonapi.io/v2/blockchain/accounts/${SOVA_TIP}/transactions?limit=100`);
    const txData = await txResp.json();
    
    let totalTips = 0;
    let tipCount = 0;
    const uniqueSenders = new Set<string>();
    
    for (const tx of txData.transactions || []) {
        const value = tx.in_msg?.value || 0;
        const sender = tx.in_msg?.source?.address;
        if (value > 0 && sender) {
            totalTips += value;
            tipCount++;
            uniqueSenders.add(sender);
        }
    }
    
    console.log("   Total tips:", (totalTips/1e9).toFixed(2), "TON");
    console.log("   Tip count:", tipCount);
    console.log("   Unique MEV bots:", uniqueSenders.size);
    console.log("   Avg tip:", (totalTips/tipCount/1e9).toFixed(4), "TON");
    
    // 3. Top MEV bots
    console.log("\n3. TOP MEV BOTS (by tip count)");
    const senderCounts: Record<string, number> = {};
    for (const tx of txData.transactions || []) {
        const sender = tx.in_msg?.source?.address;
        if (sender) senderCounts[sender] = (senderCounts[sender] || 0) + 1;
    }
    
    const topBots = Object.entries(senderCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);
    
    for (const [addr, count] of topBots) {
        const friendly = Address.parseRaw(addr).toString();
        console.log(`   ${friendly.slice(0, 40)}... : ${count} tips`);
    }
    
    // 4. Estimate daily volume
    console.log("\n4. ESTIMATED DAILY VOLUME");
    // Assume 100 txs = ~1 hour based on activity
    const hourlyTips = totalTips;
    const dailyTips = hourlyTips * 24;
    console.log("   Hourly tips:", (hourlyTips/1e9).toFixed(2), "TON");
    console.log("   Daily tips (est):", (dailyTips/1e9).toFixed(2), "TON");
    console.log("   Daily tips USD (est): $", ((dailyTips/1e9) * 5.5).toFixed(0)); // ~$5.5/TON
    
    console.log("\n5. WHAT MEV BOTS DO");
    console.log("   • Send ~0.047 TON tip to SOVA");
    console.log("   • SOVA guarantees their bundle order in block");
    console.log("   • Bots execute sandwich/arbitrage");
    console.log("   • Profit from price manipulation");
    
    console.log("\n╔═══════════════════════════════════════════════════════════════╗");
    console.log("║                      CONCLUSION                               ║");
    console.log("╠═══════════════════════════════════════════════════════════════╣");
    console.log("║  SOVA provides MEV infrastructure on TON:                     ║");
    console.log("║  • Bundle ordering (not atomicity!)                           ║");
    console.log("║  • ~0.047 TON per bundle tip                                  ║");
    console.log("║  • Used for sandwich attacks & arbitrage                      ║");
    console.log("║  • NOT Flash Loans - no atomic execution                      ║");
    console.log("╚═══════════════════════════════════════════════════════════════╝");
}

main().catch(console.error);
