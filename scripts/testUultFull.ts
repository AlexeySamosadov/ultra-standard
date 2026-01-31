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
        limit: Number(result.stack.readBigNumber()) / 1e9,
        hasCollector: Number(result.stack.readBigNumber()),
        mentorInfo: Number(result.stack.readBigNumber()),
    };
}

export async function run(provider: NetworkProvider) {
    const step = process.env.STEP || 'status';
    const shard = Address.parse(SHARD);
    const me = provider.sender().address!;
    
    if (step === 'status') {
        const u = await getUser(me.toString());
        console.log('=== USER STATUS ===');
        console.log('Balance:', u.balance, 'uULT');
        console.log('BScore:', u.bscore, '| CScore:', u.cscore);
        console.log('Repaid:', u.repaid, '| Loan:', u.loan);
        console.log('Limit:', u.limit, '| HasCollector:', u.hasCollector);
        return;
    }
    
    if (step === 'borrow') {
        // Borrow to create debt
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0x82, 32).storeUint(Date.now(), 64)
                .storeCoins(toNano('300')).endCell()
        });
        console.log('Borrowed 300 uULT');
        return;
    }
    
    if (step === 'make_overdue') {
        // Use test_mint to set due date in past (simulating overdue)
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0x11, 32).storeUint(Date.now(), 64)
                .storeAddress(me)
                .storeCoins(0)  // no extra balance
                .storeUint(0, 16).storeUint(0, 16)  // no score change
                .storeCoins(0).storeCoins(0)  // no repaid/loan change
                .storeUint(1, 32)  // due = 1 (past timestamp)
                .endCell()
        });
        console.log('Set loan as overdue');
        return;
    }
    
    if (step === 'buy_debt') {
        // Buy debt as collector (cscore >= 50)
        // op::buy_debt = 0x90, debtor address, bid amount
        // Auction price: starts at 50%, decays to 10% over 30 days
        // For fresh overdue, bid ~50% of loan = 150 uULT
        await provider.sender().send({
            to: shard, value: toNano('0.05'),
            body: beginCell().storeUint(0x90, 32).storeUint(Date.now(), 64)
                .storeAddress(me)  // debtor = self
                .storeCoins(toNano('150'))  // bid 50% of 300 loan
                .endCell()
        });
        console.log('Bought debt for 150 uULT');
        return;
    }
    
    if (step === 'settlement') {
        // Settlement - debtor pays collector
        // op::settlement = 0x92, amount
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0x92, 32).storeUint(Date.now(), 64)
                .storeCoins(toNano('300'))  // pay full amount
                .endCell()
        });
        console.log('Settlement sent');
        return;
    }
    
    if (step === 'withdraw') {
        // Withdraw to vault (unwrap uULT)
        // op::withdraw_to_vault = 0x12
        // Sends message to vault with amount to release
        const fakeVault = Address.parse('EQBqBoSul09tYmfCwgYjS_ecIKtCrUoyJuGojzhjE8O7AB9t'); // self as test
        await provider.sender().send({
            to: shard, value: toNano('0.05'),
            body: beginCell().storeUint(0x12, 32).storeUint(Date.now(), 64)
                .storeCoins(toNano('100'))  // withdraw 100 uULT
                .storeAddress(fakeVault)
                .endCell()
        });
        console.log('Withdraw 100 uULT sent');
        return;
    }

    if (step === 'propose') {
        // Propose changing score_per_repay from 5 to 6 (within ±20%)
        // op::propose = 0xD1, param_id, new_value
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0xD1, 32).storeUint(Date.now(), 64)
                .storeUint(1, 8)   // param 1 = score_per_repay
                .storeUint(6, 16)  // new value = 6
                .endCell()
        });
        console.log('Proposed: score_per_repay 5 → 6');
        return;
    }
    
    if (step === 'vote') {
        // Vote for proposal
        // op::vote = 0xD2, vote (1=for, 0=against)
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0xD2, 32).storeUint(Date.now(), 64)
                .storeUint(1, 1)  // vote for
                .endCell()
        });
        console.log('Voted FOR');
        return;
    }
    
    if (step === 'execute') {
        // Execute proposal after timelock
        // op::execute = 0xD3
        await provider.sender().send({
            to: shard, value: toNano('0.02'),
            body: beginCell().storeUint(0xD3, 32).storeUint(Date.now(), 64).endCell()
        });
        console.log('Executed proposal');
        return;
    }
    
    if (step === 'config') {
        const client = new TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC' });
        const result = await client.runMethod(shard, 'get_config', []);
        console.log('=== CONFIG ===');
        console.log('score_per_repay:', result.stack.readNumber());
        console.log('score_per_buyout:', result.stack.readNumber());
        console.log('loan_mult:', result.stack.readNumber());
        console.log('loan_pct:', result.stack.readNumber());
        return;
    }

    console.log('Unknown step:', step);
}
