import type { Price } from "../types";

export interface CoinMeta { name:string; color:string; symbol:string; }
export type Range = "1H"|"1D"|"1W"|"1M";

export const COINS:Record<string,CoinMeta>={BTC:{name:"Bitcoin",color:"#F7931A",symbol:"BTC"},ETH:{name:"Ethereum",color:"#627EEA",symbol:"ETH"},SOL:{name:"Solana",color:"#9945FF",symbol:"SOL"},ADA:{name:"Cardano",color:"#0D3B9A",symbol:"ADA"},LINK:{name:"Chainlink",color:"#2A5ADA",symbol:"LINK"}};
export const RANGE_POINTS:Record<Range,number>={"1H":20,"1D":40,"1W":80,"1M":120};
export const RANGE_VOL:Record<Range,number>={"1H":.003,"1D":.008,"1W":.018,"1M":.035};
export const FB_PRICES:Record<string,Price>={
  BTC:{price:67420.50,change24h:2.34,assetType:"crypto"},
  ETH:{price:3521.80,change24h:-1.12,assetType:"crypto"},
  SOL:{price:178.40,change24h:5.67,assetType:"crypto"},
  ADA:{price:0.612,change24h:-0.45,assetType:"crypto"},
  LINK:{price:18.92,change24h:3.21,assetType:"crypto"},
  NVDA:{price:138.40,change24h:2.10,assetType:"stock"},
  AAPL:{price:226.50,change24h:-0.40,assetType:"stock"},
  MSFT:{price:428.15,change24h:1.24,assetType:"stock"},
  GOOGL:{price:176.80,change24h:0.92,assetType:"stock"},
  AMZN:{price:208.35,change24h:1.65,assetType:"stock"},
  TSLA:{price:248.90,change24h:-1.42,assetType:"stock"},
  META:{price:589.40,change24h:0.88,assetType:"stock"},
  JPM:{price:224.60,change24h:0.54,assetType:"stock"},
  V:{price:298.10,change24h:0.37,assetType:"stock"},
  COST:{price:912.75,change24h:1.12,assetType:"stock"},
};
export const COIN_STATS:Record<string,{cap:string;vol:string;supply:string}>={BTC:{cap:"$1.32T",vol:"$48.2B",supply:"19.7M"},ETH:{cap:"$423B",vol:"$22.1B",supply:"120.2M"},SOL:{cap:"$82B",vol:"$5.4B",supply:"445M"},ADA:{cap:"$22B",vol:"$1.1B",supply:"35.2B"},LINK:{cap:"$11B",vol:"$720M",supply:"587M"}};
export const COIN_DETAILS:Record<string,{about:string;rank:string;ath:string}>={BTC:{about:"The original decentralized digital asset, designed for secure peer-to-peer value transfer.",rank:"#1",ath:"$73,737"},ETH:{about:"A programmable blockchain powering decentralized apps, digital assets, and smart contracts.",rank:"#2",ath:"$4,878"},SOL:{about:"A high-performance blockchain built for fast, low-cost applications and digital markets.",rank:"#5",ath:"$260"},ADA:{about:"A research-led blockchain focused on scalable, secure, and sustainable financial infrastructure.",rank:"#10",ath:"$3.10"},LINK:{about:"A decentralized oracle network that connects smart contracts with real-world data.",rank:"#15",ath:"$52.88"}};
