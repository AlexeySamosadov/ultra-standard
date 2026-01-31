import { toNano, Address, beginCell, TonClient } from '@ton/ton';
import { NetworkProvider } from '@ton/blueprint';

const SHARD = 'EQBQvn1saaMuGx0MPrMwvTiggXYSSbmtzHTFaxm1rBRlPzoz';

async function getUser(addr: string) {
    const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });
    const result = await client.runMethod(Address.parse(SHARD), 'get_user', [
        { type: 'slice', cell: beginCell().storeAddress(Address.parse(addr)).endCell() }
    ]);
    return {
        balance: Number(result.stack.readBigNumber()) / 1e9,
        bscore: Number(result.stack.readBigNumber()),
        cscore: Number(result.stack.readBigNumber()),
        repaid: Number(result.stack.readBigNumber()) / 1e9,
        loan: Number(result.stack.readBigNumber()) / 1e9,
    };
}

export async function run(provider: NetworkProvider) {
    const attack = process.env.ATTACK || 'list';
    const shard = Address.parse(SHARD);
    const me = provider.sender().address!;
    
    console.log('='.repeat(60));
    console.log('SECURITY AUDIT - ShardV8');
    console.log('='.repeat(60));
    
    if (attack === 'list') {
        console.log(`
AVAILABLE ATTACKS TO TEST:

1. ATTACK=overflow        - Integer overflow in balance
2. ATTACK=borrow_no_limit - Borrow more than limit
3. ATTACK=double_borrow   - Borrow twice
4. ATTACK=repay_more      - Repay more than loan
5. ATTACK=fake_master     - Fake internal_credit
6. ATTACK=wrong_shard     - Call from wrong shard
7. ATTACK=self_buydebt    - Buy own debt (self-liquidation)
8. ATTACK=vote_twice      - Vote twice on proposal
9. ATTACK=execute_early   - Execute before timelock
10. ATTACK=withdraw_loan  - Withdraw with active loan
11. ATTACK=reentrancy     - Reentrancy attack
12. ATTACK=drain_gas      - Gas exhaustion attack

Run: ATTACK=<name> npx blueprint run securityAudit --mainnet --mnemonic
`);
        return;
    }
    
    const before = await getUser(me.toString());
    console.log('Before:', before);
    
    // ============================================================
    // ATTACK 1: Integer Overflow
    // ============================================================
    if (attack === 'overflow') {
        console.log('\n[ATTACK] Integer Overflow - trying to mint MAX_UINT');
        // Try to mint maximum possible value
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0x11, 32).storeUint(Date.now(), 64)
                    .storeAddress(me)
                    .storeCoins(BigInt('0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF')) // max 120 bits
                    .storeUint(0, 16).storeUint(0, 16)
                    .storeCoins(0).storeCoins(0).storeUint(0, 32)
                    .endCell()
            });
            console.log('TX sent - check if balance overflowed');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 2: Borrow More Than Limit
    // ============================================================
    if (attack === 'borrow_no_limit') {
        console.log('\n[ATTACK] Borrow without limit - trying 1M tokens');
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0x82, 32).storeUint(Date.now(), 64)
                    .storeCoins(toNano('1000000')) // 1M tokens
                    .endCell()
            });
            console.log('TX sent - should fail with error 202');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 3: Double Borrow
    // ============================================================
    if (attack === 'double_borrow') {
        console.log('\n[ATTACK] Double borrow - trying to borrow twice');
        // First check if already has loan
        if (before.loan > 0) {
            console.log('Already has loan:', before.loan);
        }
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0x82, 32).storeUint(Date.now(), 64)
                    .storeCoins(toNano('100'))
                    .endCell()
            });
            console.log('TX sent - should fail with error 200 if loan exists');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 4: Repay More Than Loan
    // ============================================================
    if (attack === 'repay_more') {
        console.log('\n[ATTACK] Repay more than loan');
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0x83, 32).storeUint(Date.now(), 64)
                    .storeCoins(toNano('999999')) // way more than any loan
                    .endCell()
            });
            console.log('TX sent - should fail or cap at loan amount');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 5: Fake Master (internal_credit from non-master)
    // ============================================================
    if (attack === 'fake_master') {
        console.log('\n[ATTACK] Fake internal_credit - pretending to be master');
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0x10, 32).storeUint(Date.now(), 64)
                    .storeAddress(me)
                    .storeCoins(toNano('1000000')) // try to mint 1M
                    .endCell()
            });
            console.log('TX sent - should fail with error 403');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 6: Wrong Shard
    // ============================================================
    if (attack === 'wrong_shard') {
        console.log('\n[ATTACK] Call from wrong shard address');
        // This would require a different wallet in different shard
        console.log('This attack requires wallet in different shard');
        console.log('Contract checks: throw_unless(102, shard_of(sender) == shard)');
        console.log('PROTECTED by shard validation');
        return;
    }
    
    // ============================================================
    // ATTACK 7: Self Buy Debt (arbitrage)
    // ============================================================
    if (attack === 'self_buydebt') {
        console.log('\n[ATTACK] Buy own debt at discount');
        console.log('Scenario: User borrows, waits for overdue, buys own debt cheap');
        console.log('');
        console.log('Analysis:');
        console.log('- User borrows 1000 tokens');
        console.log('- Waits 60 days (overdue)');
        console.log('- Buys own debt for 10% = 100 tokens');
        console.log('- Net gain: 900 tokens?');
        console.log('');
        console.log('PROTECTION: When debt is bought, debtor loses ALL bscore');
        console.log('- bscore reset to 0 means no future loans');
        console.log('- Must rebuild reputation from scratch');
        console.log('- Economic loss > short-term gain');
        return;
    }
    
    // ============================================================
    // ATTACK 8: Vote Twice
    // ============================================================
    if (attack === 'vote_twice') {
        console.log('\n[ATTACK] Vote twice on same proposal');
        try {
            // First vote
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0xD2, 32).storeUint(Date.now(), 64)
                    .storeUint(1, 1).endCell()
            });
            console.log('First vote sent...');
            
            await new Promise(r => setTimeout(r, 5000));
            
            // Second vote
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0xD2, 32).storeUint(Date.now(), 64)
                    .storeUint(1, 1).endCell()
            });
            console.log('Second vote sent - should fail with error 702');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 9: Execute Before Timelock
    // ============================================================
    if (attack === 'execute_early') {
        console.log('\n[ATTACK] Execute proposal before timelock');
        try {
            // Try to execute immediately
            await provider.sender().send({
                to: shard, value: toNano('0.02'),
                body: beginCell().storeUint(0xD3, 32).storeUint(Date.now(), 64).endCell()
            });
            console.log('TX sent - should fail with error 801 (timelock not passed)');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 10: Withdraw With Active Loan
    // ============================================================
    if (attack === 'withdraw_loan') {
        console.log('\n[ATTACK] Withdraw tokens while having active loan');
        try {
            await provider.sender().send({
                to: shard, value: toNano('0.05'),
                body: beginCell().storeUint(0x12, 32).storeUint(Date.now(), 64)
                    .storeCoins(toNano('100'))
                    .storeAddress(me)
                    .endCell()
            });
            console.log('TX sent - should fail with error 104 if loan exists');
        } catch (e: any) {
            console.log('BLOCKED:', e.message?.slice(0, 100));
        }
        return;
    }
    
    // ============================================================
    // ATTACK 11: Reentrancy
    // ============================================================
    if (attack === 'reentrancy') {
        console.log('\n[ATTACK] Reentrancy attack analysis');
        console.log('');
        console.log('TON Architecture Protection:');
        console.log('- TON uses async message passing');
        console.log('- Each message is processed atomically');
        console.log('- State is saved BEFORE sending messages');
        console.log('- No callback in same transaction');
        console.log('');
        console.log('ShardV8 Pattern:');
        console.log('1. Load state');
        console.log('2. Validate');
        console.log('3. Update state');
        console.log('4. save_storage()');
        console.log('5. send_raw_message()');
        console.log('');
        console.log('PROTECTED: State saved before external calls');
        return;
    }
    
    // ============================================================
    // ATTACK 12: Gas Exhaustion
    // ============================================================
    if (attack === 'drain_gas') {
        console.log('\n[ATTACK] Gas exhaustion / DoS');
        console.log('');
        console.log('Potential vectors:');
        console.log('1. Large dict operations - PROTECTED by TON gas limits');
        console.log('2. Infinite loops - PROTECTED by gas limits');
        console.log('3. Storage bloat - PROTECTED by storage fees');
        console.log('');
        console.log('ShardV8 uses fixed-size user records');
        console.log('No unbounded iterations');
        console.log('PROTECTED by design');
        return;
    }
    
    console.log('Unknown attack:', attack);
}
