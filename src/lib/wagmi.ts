import { cookieStorage, createStorage, http } from "@wagmi/core";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { bsc } from "@reown/appkit/networks";

export const projectId =
  process.env.NEXT_PUBLIC_WC_PROJECT_ID || "28814c1abe6991a25160016ecbba2159";

export const networks = [bsc];

export const wagmiAdapter = new WagmiAdapter({
  storage: createStorage({
    storage: cookieStorage,
  }),
  ssr: true,
  projectId,
  networks,
  transports: {
    [bsc.id]: http("https://bsc-dataseed.binance.org"),
  },
});

export const wagmiConfig = wagmiAdapter.wagmiConfig;
