import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import { defineChain } from "viem";
import { HSK_MAINNET, HSK_TESTNET, LOCAL_ANVIL } from "@proofpay/shared";

export const hskMainnetChain = defineChain({
  id: HSK_MAINNET.chainId,
  name: HSK_MAINNET.name,
  nativeCurrency: HSK_MAINNET.nativeCurrency,
  rpcUrls: {
    default: { http: [HSK_MAINNET.rpcUrl] }
  },
  blockExplorers: {
    default: { name: "HSK Blockscout", url: HSK_MAINNET.explorerUrl }
  }
});

export const hskTestnetChain = defineChain({
  id: HSK_TESTNET.chainId,
  name: HSK_TESTNET.name,
  nativeCurrency: HSK_TESTNET.nativeCurrency,
  rpcUrls: {
    default: { http: [HSK_TESTNET.rpcUrl] }
  },
  blockExplorers: {
    default: { name: "HSK Testnet Explorer", url: HSK_TESTNET.explorerUrl }
  },
  testnet: true
});

export const localAnvilChain = defineChain({
  id: LOCAL_ANVIL.chainId,
  name: LOCAL_ANVIL.name,
  nativeCurrency: LOCAL_ANVIL.nativeCurrency,
  rpcUrls: {
    default: { http: [LOCAL_ANVIL.rpcUrl] }
  },
  testnet: true
});

export const wagmiConfig = createConfig({
  chains: [hskTestnetChain, hskMainnetChain, localAnvilChain],
  connectors: [injected()],
  transports: {
    [hskTestnetChain.id]: http(HSK_TESTNET.rpcUrl),
    [hskMainnetChain.id]: http(HSK_MAINNET.rpcUrl),
    [localAnvilChain.id]: http(LOCAL_ANVIL.rpcUrl)
  }
});

