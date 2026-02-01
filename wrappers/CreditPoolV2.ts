import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode } from '@ton/core';

export type CreditPoolV2Config = {
    admin: Address;
    token: Address;         // uBTC token master
    registry: Address;      // CreditRegistry
    oracle: Address;        // PriceOracle
};

export function creditPoolV2ConfigToCell(config: CreditPoolV2Config): Cell {
    // Main cell: admin, token, balances
    // Ref1: loans dict
    // Ref2: registry, oracle, price data
    return beginCell()
        .storeAddress(config.admin)
        .storeAddress(config.token)
        .storeUint(0, 120)    // total_deposits
        .storeUint(0, 120)    // total_borrowed
        .storeUint(0, 120)    // insurance_pool
        .storeRef(beginCell().storeDict(null).endCell())  // loans dict in ref
        .storeRef(beginCell()
            .storeAddress(config.registry)
            .storeAddress(config.oracle)
            .storeUint(0, 64)     // btc_price (initially 0)
            .storeUint(0, 32)     // price_timestamp
            .endCell())
        .endCell();
}

export const Opcodes = {
    deposit: 0x80,
    withdraw: 0x81,
    borrow: 0x82,
    repay: 0x83,
    liquidate: 0x84,
    addCollateral: 0x85,
    setOracle: 0x96,
    updatePrice: 0xb2,
};

export class CreditPoolV2 implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromAddress(address: Address) {
        return new CreditPoolV2(address);
    }

    static createFromConfig(config: CreditPoolV2Config, code: Cell, workchain = 0) {
        const data = creditPoolV2ConfigToCell(config);
        const init = { code, data };
        return new CreditPoolV2(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, { value, sendMode: SendMode.PAY_GAS_SEPARATELY, body: beginCell().endCell() });
    }

    // op::deposit = 0x80
    async sendDeposit(provider: ContractProvider, via: Sender, amount: bigint, value: bigint = 50000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x80, 32)   // op::deposit
                .storeUint(0, 64)      // query_id
                .storeCoins(amount)    // amount in satoshi
                .endCell(),
        });
    }

    // op::withdraw = 0x81
    async sendWithdraw(provider: ContractProvider, via: Sender, amount: bigint, value: bigint = 50000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x81, 32)   // op::withdraw
                .storeUint(0, 64)      // query_id
                .storeCoins(amount)    // amount in satoshi
                .endCell(),
        });
    }

    // op::borrow = 0x82
    // Note: In production, borrows go through CreditRegistry which verifies score
    async sendBorrow(provider: ContractProvider, via: Sender, amount: bigint, collateral: bigint = 0n, value: bigint = 100000000n) {
        const body = beginCell()
            .storeUint(0x82, 32)   // op::borrow
            .storeUint(0, 64)      // query_id
            .storeAddress(via.address!)  // borrower (for direct calls from registry)
            .storeCoins(amount)    // amount in satoshi
            .storeUint(500, 16);   // score (placeholder, registry provides real score)

        if (collateral > 0n) {
            body.storeUint(collateral, 120);
        }

        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: body.endCell(),
        });
    }

    // op::repay = 0x83
    async sendRepay(provider: ContractProvider, via: Sender, amount: bigint, value: bigint = 50000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x83, 32)   // op::repay
                .storeUint(0, 64)      // query_id
                .storeCoins(amount)    // amount in satoshi
                .endCell(),
        });
    }

    // op::liquidate = 0x84
    async sendLiquidate(provider: ContractProvider, via: Sender, user: Address, value: bigint = 100000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x84, 32)   // op::liquidate
                .storeUint(0, 64)      // query_id
                .storeAddress(user)    // borrower to liquidate
                .endCell(),
        });
    }

    // op::add_collateral = 0x85
    async sendAddCollateral(provider: ContractProvider, via: Sender, amount: bigint, value: bigint = 50000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x85, 32)   // op::add_collateral
                .storeUint(0, 64)      // query_id
                .storeCoins(amount)    // collateral in satoshi
                .endCell(),
        });
    }

    // op::set_oracle = 0x96
    async sendSetOracle(provider: ContractProvider, via: Sender, oracleAddress: Address, value: bigint = 30000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x96, 32)      // op::set_oracle
                .storeUint(0, 64)         // query_id
                .storeAddress(oracleAddress)
                .endCell(),
        });
    }

    // op::update_price = 0xb2 (called by oracle)
    async sendUpdatePrice(provider: ContractProvider, via: Sender, btcPrice: bigint, value: bigint = 30000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0xb2, 32)      // op::update_price
                .storeUint(0, 64)         // query_id
                .storeUint(btcPrice, 64)  // BTC price in USD cents
                .endCell(),
        });
    }

    // get_max_loan_usd(score) - returns max loan in USD cents for a score
    async getMaxLoanUsd(provider: ContractProvider, score: number): Promise<bigint> {
        const res = await provider.get('get_max_loan_usd', [
            { type: 'int', value: BigInt(score) }
        ]);
        return res.stack.readBigNumber();
    }

    // get_max_loan_btc(score) - returns max loan in satoshi at current BTC price
    async getMaxLoanBtc(provider: ContractProvider, score: number): Promise<bigint> {
        const res = await provider.get('get_max_loan_btc', [
            { type: 'int', value: BigInt(score) }
        ]);
        return res.stack.readBigNumber();
    }

    // get_collateral_ratio(user) - returns collateral ratio in percent
    async getCollateralRatio(provider: ContractProvider, user: Address): Promise<number> {
        const res = await provider.get('get_collateral_ratio', [
            { type: 'slice', cell: beginCell().storeAddress(user).endCell() }
        ]);
        return res.stack.readNumber();
    }

    // is_oracle_valid() - check if oracle price is fresh
    async isOracleValid(provider: ContractProvider): Promise<boolean> {
        const res = await provider.get('is_oracle_valid', []);
        return res.stack.readNumber() !== 0;
    }

    // get_pool_stats() - returns (deposits, borrowed, insurance) in satoshi
    async getPoolStats(provider: ContractProvider): Promise<{
        deposits: bigint;
        borrowed: bigint;
        insurance: bigint;
    }> {
        const res = await provider.get('get_pool_stats', []);
        return {
            deposits: res.stack.readBigNumber(),
            borrowed: res.stack.readBigNumber(),
            insurance: res.stack.readBigNumber(),
        };
    }

    // get_loan(user) - returns loan details
    async getLoan(provider: ContractProvider, user: Address): Promise<{
        amountSat: bigint;
        dueDate: number;
        collateralSat: bigint;
        debtUsd: bigint;
    }> {
        const res = await provider.get('get_loan', [
            { type: 'slice', cell: beginCell().storeAddress(user).endCell() }
        ]);
        return {
            amountSat: res.stack.readBigNumber(),
            dueDate: res.stack.readNumber(),
            collateralSat: res.stack.readBigNumber(),
            debtUsd: res.stack.readBigNumber(),
        };
    }

    // get_btc_price() - returns (price, timestamp)
    async getBtcPrice(provider: ContractProvider): Promise<{
        price: bigint;
        timestamp: number;
    }> {
        const res = await provider.get('get_btc_price', []);
        return {
            price: res.stack.readBigNumber(),
            timestamp: res.stack.readNumber(),
        };
    }

    // get_oracle() - returns oracle address
    async getOracle(provider: ContractProvider): Promise<Address> {
        const res = await provider.get('get_oracle', []);
        return res.stack.readAddress();
    }

    // get_liquidation_ratio() - returns 120 (120%)
    async getLiquidationRatio(provider: ContractProvider): Promise<number> {
        const res = await provider.get('get_liquidation_ratio', []);
        return res.stack.readNumber();
    }

    // is_liquidatable(user) - returns 0=no, 1=undercollateralized, 2=overdue, 3=both
    async isLiquidatable(provider: ContractProvider, user: Address): Promise<number> {
        const res = await provider.get('is_liquidatable', [
            { type: 'slice', cell: beginCell().storeAddress(user).endCell() }
        ]);
        return res.stack.readNumber();
    }

    // Helper: Calculate available liquidity
    async getAvailableLiquidity(provider: ContractProvider): Promise<bigint> {
        const stats = await this.getPoolStats(provider);
        return stats.deposits - stats.borrowed;
    }

    // Helper: Check if user has active loan
    async hasActiveLoan(provider: ContractProvider, user: Address): Promise<boolean> {
        const loan = await this.getLoan(provider, user);
        return loan.amountSat > 0n;
    }
}
