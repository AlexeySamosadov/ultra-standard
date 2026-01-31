import { Address, beginCell, Cell, Contract, contractAddress, ContractProvider, Sender, SendMode } from '@ton/core';

export type GasStationConfig = { admin: Address };

export function gasStationConfigToCell(config: GasStationConfig): Cell {
    return beginCell().storeAddress(config.admin).storeDict(null).endCell();
}

export class GasStation implements Contract {
    constructor(readonly address: Address, readonly init?: { code: Cell; data: Cell }) {}

    static createFromConfig(config: GasStationConfig, code: Cell, workchain = 0) {
        const data = gasStationConfigToCell(config);
        const init = { code, data };
        return new GasStation(contractAddress(workchain, init), init);
    }

    async sendDeploy(provider: ContractProvider, via: Sender, value: bigint) {
        await provider.internal(via, { value, sendMode: SendMode.PAY_GAS_SEPARATELY, body: beginCell().endCell() });
    }

    async getBalance(provider: ContractProvider): Promise<bigint> {
        const res = await provider.get('get_ton_balance', []);
        return res.stack.readBigNumber();
    }
}
