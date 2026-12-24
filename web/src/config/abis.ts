import { parseAbi } from "viem";

export const ANCHOR_TOKEN_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function priceUsd8() view returns (uint256)",
  "function faucetAmount() view returns (uint256)",
  "function faucetEnabled() view returns (bool)",
  "function faucet()",
]);

export const WETH_ABI = parseAbi([
  "function deposit() payable",
  "function withdraw(uint256 wad)",
  "function balanceOf(address) view returns (uint256)",
]);

export const DEEP_FACTORY_ABI = parseAbi([
  "function treasury() view returns (address)",
  "function getAllTokens() view returns ((address token, address pool, address anchorToken, address creator, string name, string symbol, string imageURI, string description, string socials, uint256 createdAt, uint256 totalSupply, uint16 tradeFeeBps, uint8 feeMode, bool antiSnipe, uint256 lpTokenId, int24 initTick)[])",
  "function launchWith((string name, string symbol, string imageURI, string description, string socials, address anchorToken, uint256 totalSupply, uint16 tradeFeeBps, uint8 feeMode, address[] feeRecipients, uint16[] feeSharesBps, bool antiSnipe, uint256 initialAnchorIn, uint256 minFirstBuyOut) p) returns (address tokenAddr, address poolAddr)",
  "function collectFees(address tokenAddr) returns (uint256 anchorCollected, uint256 tokenCollected)",
  "function tokenAnchorFeesClaimed(address tokenAddr) view returns (uint256)",
  "function tokenBurnedFromFees(address tokenAddr) view returns (uint256)",
  "event TokenLaunched(address indexed token, address indexed pool, address indexed anchorToken, address creator, string name, string symbol, uint256 lpTokenId, int24 initTick)",
]);

export const UNISWAP_V3_POOL_ABI = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)",
  "function liquidity() view returns (uint128)",
  "function token0() view returns (address)",
  "function token1() view returns (address)",
  "function fee() view returns (uint24)",
  "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)",
]);

export const UNISWAP_V3_QUOTER_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
  "function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

export const UNISWAP_V3_ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
  "function exactInput((bytes path, address recipient, uint256 amountIn, uint256 amountOutMinimum) params) payable returns (uint256 amountOut)",
]);

export const DEEP_POOL_ABI = parseAbi([
  "function token() view returns (address)",
  "function anchorToken() view returns (address)",
  "function creator() view returns (address)",
  "function treasury() view returns (address)",
  "function tradeFeeBps() view returns (uint16)",
  "function feeMode() view returns (uint8)",
  "function antiSnipeEnabled() view returns (bool)",
  "function launchedAt() view returns (uint256)",
  "function currentBuyFeeBps(address buyer) view returns (uint256)",
  "function getFeeRecipients() view returns (address[], uint16[])",
  "function virtualAnchorReserve() view returns (uint256)",
  "function realAnchorReserve() view returns (uint256)",
  "function tokenReserve() view returns (uint256)",
  "function spotPriceE18() view returns (uint256)",
  "function accruedAnchorCreatorFees() view returns (uint256)",
  "function accruedAnchorTreasuryFees() view returns (uint256)",
  "function accruedTokenBurnFees() view returns (uint256)",
  "function totalAnchorFeesClaimed() view returns (uint256)",
  "function totalTokensBurned() view returns (uint256)",
  "function totalAnchorVolume() view returns (uint256)",
  "function tradeCount() view returns (uint256)",
  "function quoteBuy(uint256 anchorAmountIn) view returns (uint256 tokenOut, uint256 anchorFee)",
  "function quoteSell(uint256 tokenAmountIn) view returns (uint256 anchorOut, uint256 tokenBurnCut)",
  "function buy(uint256 anchorAmountIn, uint256 minTokenOut) returns (uint256 tokenOut)",
  "function sell(uint256 tokenAmountIn, uint256 minAnchorOut) returns (uint256 anchorOut)",
  "function cycleFees()",
  "event Swap(address indexed trader, bool isBuy, uint256 anchorAmount, uint256 tokenAmount, uint256 spotPriceE18, uint256 timestamp)",
  "event FeesCycled(address indexed caller, uint256 tokensBurned, uint256 creatorAnchorPaid, uint256 treasuryAnchorPaid)",
]);

export const DEEPX_VAULT_FACTORY_ABI = parseAbi([
  "function owner() view returns (address)",
  "function treasury() view returns (address)",
  "function getVaultCount() view returns (uint256)",
  "function getAllVaults() view returns ((address vault, address anchorToken, string name, string symbol, string underlyingSymbol, uint8 leverage, uint256 tvlCapAnchor)[])",
  "function createVault(string name_, string symbol_, address anchorToken_, string underlyingSymbol_, uint8 leverage_, uint256 tvlCapAnchor_, uint256 initialNavPerShareE18_, uint256 initialReferencePriceUsd8_) returns (address vaultAddr)",
  "event VaultCreated(address indexed vault, address indexed anchorToken, string symbol, uint8 leverage, uint256 tvlCapAnchor)",
]);

export const DEEPX_VAULT_ABI = parseAbi([
  "function owner() view returns (address)",
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function anchorToken() view returns (address)",
  "function underlyingSymbol() view returns (string)",
  "function leverage() view returns (uint8)",
  "function tvlCapAnchor() view returns (uint256)",
  "function navPerShareE18() view returns (uint256)",
  "function lastReferencePriceUsd8() view returns (uint256)",
  "function totalAnchorDeposited() view returns (uint256)",
  "function vaultBalanceAnchor() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function quoteMint(uint256 anchorAmountIn) view returns (uint256 sharesOut, uint256 fee)",
  "function quoteRedeem(uint256 sharesIn) view returns (uint256 anchorOut, uint256 fee)",
  "function mint(uint256 anchorAmountIn) returns (uint256 sharesOut)",
  "function redeem(uint256 sharesIn) returns (uint256 anchorOut)",
  "function rebalance(uint256 newPriceUsd8)",
  "function setTvlCap(uint256 newCapAnchor)",
  "event Minted(address indexed user, uint256 anchorIn, uint256 sharesOut, uint256 navPerShareE18)",
  "event Redeemed(address indexed user, uint256 sharesIn, uint256 anchorOut, uint256 navPerShareE18)",
  "event Rebalanced(uint256 oldPriceUsd8, uint256 newPriceUsd8, uint256 oldNavE18, uint256 newNavE18)",
]);

export const MERIDIAN_STAKING_ABI = parseAbi([
  "function owner() view returns (address)",
  "function stakingToken() view returns (address)",
  "function rewardToken() view returns (address)",
  "function totalStaked() view returns (uint256)",
  "function stakerCount() view returns (uint256)",
  "function totalRewardsDistributed() view returns (uint256)",
  "function undistributedRewards() view returns (uint256)",
  "function rewardRate() view returns (uint256)",
  "function periodFinish() view returns (uint256)",
  "function totalMrdnRewardsDistributed() view returns (uint256)",
  "function undistributedMrdnRewards() view returns (uint256)",
  "function mrdnRewardRate() view returns (uint256)",
  "function mrdnPeriodFinish() view returns (uint256)",
  "function stakedBalance(address user) view returns (uint256)",
  "function pendingRewards(address user) view returns (uint256)",
  "function pendingMrdnRewards(address user) view returns (uint256)",
  "function stake(uint256 amount)",
  "function unstake(uint256 amount)",
  "function claim() returns (uint256, uint256)",
  "function exit()",
  "function distributeRewards(uint256 amount)",
  "function fundRewardStream(uint256 amount, uint256 duration)",
  "function withdrawUndistributedRewards(address to, uint256 amount)",
  "function distributeMrdnRewards(uint256 amount)",
  "function fundMrdnRewardStream(uint256 amount, uint256 duration)",
  "function withdrawUndistributedMrdnRewards(address to, uint256 amount)",
  "event Staked(address indexed user, uint256 amount)",
  "event Unstaked(address indexed user, uint256 amount)",
  "event RewardsClaimed(address indexed user, uint256 wethAmount, uint256 mrdnAmount)",
  "event RewardsDistributed(address indexed caller, uint256 amount)",
  "event RewardStreamFunded(address indexed caller, uint256 amount, uint256 duration, uint256 rewardRate)",
  "event UndistributedWithdrawn(address indexed to, uint256 amount)",
  "event MrdnRewardsDistributed(address indexed caller, uint256 amount)",
  "event MrdnRewardStreamFunded(address indexed caller, uint256 amount, uint256 duration, uint256 rewardRate)",
  "event UndistributedMrdnWithdrawn(address indexed to, uint256 amount)",
]);
