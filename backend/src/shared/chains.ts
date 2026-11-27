export interface ChainMetadata {
  chainId: number;
  name: string;
  shortName: string;
  rpcUrl: string;
  explorerUrl: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  isTestnet: boolean;
}

export const HSK_MAINNET: ChainMetadata = {
  chainId: 177,
  name: "HSK Chain Mainnet",
  shortName: "hsk-mainnet",
  rpcUrl: "https://mainnet.hsk.xyz",
  explorerUrl: "https://hsk.blockscout.com",
  nativeCurrency: {
    name: "HashKey EcoPoints",
    symbol: "HSK",
    decimals: 18
  },
  isTestnet: false
};

export const HSK_TESTNET: ChainMetadata = {
  chainId: 133,
  name: "HSK Chain Testnet",
  shortName: "hsk-testnet",
  rpcUrl: "https://testnet.hsk.xyz",
  explorerUrl: "https://testnet-explorer.hskchain.net",
  nativeCurrency: {
    name: "HashKey EcoPoints",
    symbol: "HSK",
    decimals: 18
  },
  isTestnet: true
};

export const LOCAL_ANVIL: ChainMetadata = {
  chainId: 31337,
  name: "Local Anvil",
  shortName: "anvil",
  rpcUrl: "http://127.0.0.1:8545",
  explorerUrl: "",
  nativeCurrency: {
    name: "Ether",
    symbol: "ETH",
    decimals: 18
  },
  isTestnet: true
};

export const SUPPORTED_CHAINS: Record<number, ChainMetadata> = {
  [HSK_MAINNET.chainId]: HSK_MAINNET,
  [HSK_TESTNET.chainId]: HSK_TESTNET,
  [LOCAL_ANVIL.chainId]: LOCAL_ANVIL
};

export function getChainConfig(chainId: number): ChainMetadata {
  const chain = SUPPORTED_CHAINS[chainId];
  if (!chain) {
    throw new Error(`Unsupported chain ID: ${chainId}`);
  }
  return chain;
}

export function getExplorerTxUrl(chainId: number, txHash: string): string | null {
  const chain = SUPPORTED_CHAINS[chainId];
  if (!chain || !chain.explorerUrl) return null;
  return `${chain.explorerUrl}/tx/${txHash}`;
}

export function getExplorerAddressUrl(chainId: number, address: string): string | null {
  const chain = SUPPORTED_CHAINS[chainId];
  if (!chain || !chain.explorerUrl) return null;
  return `${chain.explorerUrl}/address/${address}`;
}

