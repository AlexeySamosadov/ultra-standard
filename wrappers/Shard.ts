import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode } from '@ton/core';

export type ShardConfig = {
    master: Address;
    shardId: number;
};

export function shardConfigToCell(config: ShardConfig): Cell {
    return beginCell()
        .storeAddress(config.master)
        .storeUint(config.shardId, 4)
        .storeDict(null)
        .endCell();
}

export class Shard implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromConfig(config: ShardConfig, code: Cell, workchain = 0) {
        const data = shardConfigToCell(config);
        const init = { code, data };
        return new Shard(contractAddress(workchain, init), init);
    }

    async sendTransfer(provider: ContractProvider, via: Sender, to: Address, amount: bigint, value: bigint = 30000000n) {
        await provider.internal(via, {
            value,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x1, 32)  // op::transfer
                .storeUint(0, 64)
                .storeCoins(amount)
                .storeAddress(to)
                .endCell(),
        });
    }

    async sendBurn(provider: ContractProvider, via: Sender, amount: bigint) {
        await provider.internal(via, {
            value: 30000000n,
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x4, 32)  // op::burn
                .storeUint(0, 64)
                .storeCoins(amount)
                .endCell(),
        });
    }

    async getUserData(provider: ContractProvider, addr: Address): Promise<{ balance: bigint; score: number }> {
        const res = await provider.get('get_user_data', [
            { type: 'slice', cell: beginCell().storeAddress(addr).endCell() }
        ]);
        return { balance: res.stack.readBigNumber(), score: res.stack.readNumber() };
    }

    async getShardId(provider: ContractProvider): Promise<number> {
        const res = await provider.get('get_shard', []);
        return res.stack.readNumber();
    }
}
