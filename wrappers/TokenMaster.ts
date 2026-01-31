import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode } from '@ton/core';

export type TokenMasterConfig = {
    admin: Address;
    shardCode: Cell;
    metadata: Cell;
};

export function tokenMasterConfigToCell(config: TokenMasterConfig): Cell {
    return beginCell()
        .storeAddress(config.admin)
        .storeUint(0, 120)  // initial supply = 0
        .storeRef(config.shardCode)
        .storeRef(config.metadata)
        .endCell();
}

export function buildMetadata(name: string, symbol: string, decimals: number): Cell {
    return beginCell()
        .storeStringTail(name)
        .storeRef(beginCell().storeStringTail(symbol).storeUint(decimals, 8).endCell())
        .endCell();
}

export class TokenMaster implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromConfig(config: TokenMasterConfig, code: Cell, workchain = 0) {
        const data = tokenMasterConfigToCell(config);
        const init = { code, data };
        return new TokenMaster(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, { value, sendMode: SendMode.PAY_GAS_SEPARATELY, body: beginCell().endCell() });
    }

    async sendMint(provider: ContractProvider, via: Sender, to: Address, amount: bigint) {
        await provider.internal(via, {
            value: 100000000n,  // 0.1 TON for shard deploy
            sendMode: SendMode.PAY_GAS_SEPARATELY,
            body: beginCell()
                .storeUint(0x5, 32)  // op::mint
                .storeUint(0, 64)
                .storeAddress(to)
                .storeCoins(amount)
                .endCell(),
        });
    }

    async getTotalSupply(provider: ContractProvider): Promise<bigint> {
        const res = await provider.get('get_total_supply', []);
        return res.stack.readBigNumber();
    }

    async getMetadata(provider: ContractProvider): Promise<Cell> {
        const res = await provider.get('get_metadata', []);
        return res.stack.readCell();
    }

    // Calculate shard address for a user
    static getShardAddress(masterAddr: Address, shardCode: Cell, shardId: number): Address {
        const data = beginCell()
            .storeAddress(masterAddr)
            .storeUint(shardId, 4)
            .storeDict(null)
            .endCell();
        const state = { code: shardCode, data };
        return contractAddress(0, state);
    }

    // Get shard ID for an address
    static getShardIdForAddress(addr: Address): number {
        const hash = beginCell().storeAddress(addr).endCell().hash();
        return hash[0] >> 4;  // first nibble
    }
}
