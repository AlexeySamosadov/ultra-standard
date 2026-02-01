import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode, Dictionary } from '@ton/core';

export type CreditRegistryConfig = {
    admin: Address;
};

export function creditRegistryConfigToCell(config: CreditRegistryConfig): Cell {
    return beginCell()
        .storeAddress(config.admin)
        .storeDict(null)  // scores dict
        .storeDict(null)  // delegations dict
        .endCell();
}

export const Opcodes = {
    addScore: 0x90,
    subScore: 0x91,
    delegate: 0x92,
    undelegate: 0x93,
    useDelegation: 0x94,
    requestBorrow: 0x95,
    borrow: 0x82,
};

export class CreditRegistry implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromAddress(address: Address) {
        return new CreditRegistry(address);
    }

    static createFromConfig(config: CreditRegistryConfig, code: Cell, workchain = 0) {
        const data = creditRegistryConfigToCell(config);
        const init = { code, data };
        return new CreditRegistry(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell().endCell(),
        });
    }

    async sendRequestBorrow(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            pool: Address;
            amount: bigint;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.requestBorrow, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeAddress(params.pool)
                .storeCoins(params.amount)
                .endCell(),
        });
    }

    async sendDelegate(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            to: Address;
            maxAmount: bigint;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.delegate, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeAddress(params.to)
                .storeCoins(params.maxAmount)
                .endCell(),
        });
    }

    async sendUndelegate(provider: ContractProvider, via: Sender, value: bigint, queryId: bigint = 0n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.undelegate, 32)
                .storeUint(queryId, 64)
                .endCell(),
        });
    }

    async sendAddScore(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            user: Address;
            amount: number;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.addScore, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeAddress(params.user)
                .storeUint(params.amount, 16)
                .endCell(),
        });
    }

    async sendSubScore(
        provider: ContractProvider,
        via: Sender,
        value: bigint,
        params: {
            user: Address;
            amount: number;
            queryId?: bigint;
        }
    ) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(Opcodes.subScore, 32)
                .storeUint(params.queryId ?? 0n, 64)
                .storeAddress(params.user)
                .storeUint(params.amount, 16)
                .endCell(),
        });
    }

    // Getters
    async getScore(provider: ContractProvider, user: Address): Promise<number> {
        const result = await provider.get('get_score', [
            { type: 'slice', cell: beginCell().storeAddress(user).endCell() }
        ]);
        return result.stack.readNumber();
    }

    async getFullScore(provider: ContractProvider, user: Address): Promise<{
        score: number;
        firstTx: number;
        volume: bigint;
        defaults: number;
    }> {
        const result = await provider.get('get_full_score', [
            { type: 'slice', cell: beginCell().storeAddress(user).endCell() }
        ]);
        return {
            score: result.stack.readNumber(),
            firstTx: result.stack.readNumber(),
            volume: result.stack.readBigNumber(),
            defaults: result.stack.readNumber(),
        };
    }

    async getDelegation(provider: ContractProvider, delegator: Address): Promise<{
        to: Address | null;
        maxAmount: bigint;
        usedAmount: bigint;
    }> {
        const result = await provider.get('get_delegation', [
            { type: 'slice', cell: beginCell().storeAddress(delegator).endCell() }
        ]);
        const toSlice = result.stack.readCell().beginParse();
        let to: Address | null = null;
        try {
            to = toSlice.loadAddress();
        } catch {}
        return {
            to,
            maxAmount: result.stack.readBigNumber(),
            usedAmount: result.stack.readBigNumber(),
        };
    }
}
