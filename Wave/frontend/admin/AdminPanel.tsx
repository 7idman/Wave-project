import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { Modal } from "../components/PlatformPrimitives";
import { PanelLoading } from "../components/PlatformFeedback";
import { AdminCopilot } from "../components/AdminCopilot";
import { VipBriefingAssistant, VipBriefingVisualCard } from "../components/VipBriefingVisuals";
import { SupportMediaAttachment, type SupportAttachmentMeta } from "../components/SupportMediaAttachment";
import type { CryptoWalletChannel, PoolAddressSlot, User } from "../types";

type Tab="requests"|"deposits"|"withdrawals"|"kyc"|"cards"|"vip"|"support"|"guide"|"members"|"roles"|"violations"|"updates"|"search"|"strategies"|"managed"|"promotions"|"security"|"activity";
type DepositsSummary={pending:number;approved:number;rejected?:number;cardCount?:number;cardDeposits?:number;card?:number;cryptoCount?:number;cryptoDeposits?:number;crypto?:number;pendingUsd?:number;totalPendingUsd?:number;approvedUsd?:number;totalApprovedUsd?:number};
type AdminDeposit={
  id:number;request_id?:number|null;user_id?:number|null;type?:string;status:string;amount?:number;amount_cents?:number;title?:string;details?:string;
  user_email?:string;user_name?:string;created_at:string;reviewed_by_email?:string|null;reviewed_at?:string|null;
  admin_note?:string|null;method?:string|null;reference_id?:string|null;reference?:string|null;
  card_deposit_id?:number|null;cardDepositId?:number|null;card_brand?:string|null;cardBrand?:string|null;
  card_last4?:string|null;cardLast4?:string|null;exp_month?:string|number|null;expMonth?:string|number|null;
  exp_year?:string|number|null;expYear?:string|number|null;
  coin?:string|null;coin_key?:string|null;coinKey?:string|null;network?:string|null;
  tx_hash?:string|null;txHash?:string|null;tx_reference?:string|null;txReference?:string|null;
  sender_address?:string|null;senderAddress?:string|null;destination_address?:string|null;destinationAddress?:string|null;
  payload?:string|Record<string,any>|null;
};
type VipMember={
  id:number;user_id?:number;userId?:number;name?:string;user_name?:string;email?:string;user_email?:string;
  tier?:string;status?:string;fee_perk?:string|null;feePerk?:string|null;
  approved_at?:string|null;approvedAt?:string|null;created_at?:string|null;createdAt?:string|null;
};
type VipDigest={
  id:number;title?:string|null;subject?:string|null;tier_scope?:string|null;tierScope?:string|null;
  sent_count?:number;sentCount?:number;recipient_count?:number;recipientCount?:number;
  emailed_count?:number;emailedCount?:number;notified_count?:number;notifiedCount?:number;
  sent_by_email?:string|null;sentByEmail?:string|null;created_at?:string|null;sent_at?:string|null;createdAt?:string|null;
  summary?:string|null;body?:string|null;payload?:any;payload_json?:string|null;
};
type VipMoverAsset={
  symbol:string;name?:string|null;price?:number|null;change24h?:number|null;change_24h?:number|null;changePct?:number|null;
};
type VipTopCopier={
  id?:number;strategyId?:number;name?:string;strategyName?:string;traderHandle?:string|null;trader_handle?:string|null;
  subscribers?:number;followerCount?:number;follower_count?:number;totalAumUsd?:number|null;roi30d?:number|null;winRate?:number|null;
};
type VipMetrics={
  activeMonthly?:number;active_monthly?:number;
  activeLifetime?:number;active_lifetime?:number;
  pendingRequests?:number;pending_requests?:number;pendingVipRequests?:number;pending_vip_requests?:number;
  sentBriefings?:number;sent_briefings?:number;sentDigests?:number;sent_digests?:number;totalDigests?:number;
  topCrypto?:VipMoverAsset[];topCryptoCoins?:VipMoverAsset[];cryptoMovers?:VipMoverAsset[];
  topStocks?:VipMoverAsset[];topUsStocks?:VipMoverAsset[];stockMovers?:VipMoverAsset[];
  topCopiers?:VipTopCopier[];topSignalCopiers?:VipTopCopier[];topStrategies?:VipTopCopier[];
};
type WithdrawalsSummary={pending:number;locked24h:number;readyToApprove:number;approved:number;rejected:number;totalPendingUsd:number;totalApprovedUsd:number};
type AdminWithdrawal={
  id:number;request_id?:number|null;type?:string;status:string;amount?:number;title?:string;details?:string;
  user_email?:string;user_name?:string;created_at:string;reviewed_by_email?:string|null;reviewed_at?:string|null;
  admin_note?:string|null;available_at?:string|null;release_eligible_at?:string|null;
  reference_id?:string|null;reference?:string|null;network?:string|null;method?:string|null;
  destination?:string|null;destination_address?:string|null;wallet_address?:string|null;coin?:string|null;coin_key?:string|null;
  payload?:string|Record<string,any>|null;
};
type AdminRequest={id:number;type:string;status:string;amount?:number;title:string;details?:string;user_email:string;user_name:string;created_at:string;reviewed_by_email?:string;reviewed_at?:string;admin_note?:string;available_at?:string|null;kyc_submission_id?:number|null;card_deposit_id?:number|null};
type AdminMetrics={
  totalUsers:number;activeUsers:number;bannedUsers:number;kycVerifiedUsers:number;kycPendingUsers:number;
  pendingKycCount:number;pendingRequests:number;pendingWithdrawals24h:number;totalUserCashUsd:number;
  tradeVolume30dUsd:number;trades24hCount:number;completedDepositsUsd:number;completedDepositsCount:number;
  pendingDepositsCount?:number;pendingDepositsUsd?:number;
  completedWithdrawalsUsd:number;cardDepositsCount:number;cardDepositsPending:number;
  escalatedSupportCount:number;openSupportCount:number;activeAdmins:number;
};
type KycDocMeta={id:number;doc_role:string;original_filename:string;mime_type:string;byte_size:number;captured_via:string;created_at:string};
type KycSummaryItem={
  id:number;user_id:number;user_email:string;user_name:string;user_phone?:string|null;user_telegram_username?:string|null;user_cash_balance?:number;user_role?:string;user_kyc_status?:string;account_status:string;status:string;
  full_legal_name:string;nationality:string;country_of_residence:string;document_type:string;
  document_number_last4:string;tax_id_type:string;tax_id_last4:string;liveness_confirmed:number;
  created_at:string;reviewed_at?:string|null;reviewed_by_email?:string|null;review_note?:string|null;
  documents:KycDocMeta[];
};
type KycDetailItem=KycSummaryItem&{
  date_of_birth:string;residential_address:string;city:string;postal_code:string;occupation?:string;source_of_funds?:string;
  document_number?:string;document_issuing_country?:string;document_expiry_date?:string;tax_id?:string;
  liveness_metadata?:{method?:string;challenges?:Array<{id:string;label:string;passedAt?:string}>;durationMs?:number;lightingAvg?:number;faceDetectorUsed?:boolean}|null;
  has_liveness_proof?:boolean;
};
type CardDepositRow={
  id:number;user_id:number;user_email:string;user_name:string;user_phone?:string|null;user_telegram_username?:string|null;user_account_status?:string;user_kyc_status?:string;reference_id?:string;request_id?:number|null;amount:number;
  card_brand:string;card_last4:string;masked_pan:string;exp_month:string|number;exp_year:string|number;card_fingerprint?:string;
  cardholder_name:string;billing_address?:string;billing_city?:string;billing_state?:string;
  billing_zip?:string;billing_country?:string;status:string;created_at:string;
};
type RecoveryMatch={
  userId:number;email:string;name:string;phone?:string|null;telegramUsername?:string|null;
  role:string;accountStatus:string;kycStatus:string;cashBalance:number;createdAt?:string|null;
  cardMatches:Array<{
    id:number;referenceId:string;cardholderName:string;cardBrand:string;cardLast4:string;maskedPan:string;
    expMonth:string;expYear:string;cardFingerprint:string;billingAddress:string;billingCity:string;
    billingState?:string|null;billingZip:string;billingCountry:string;amount:number;status:string;createdAt:string;
  }>;
  kycMatches:Array<{
    kycSubmissionId:number;fullLegalName:string;dateOfBirth:string;countryOfResidence:string;
    residentialAddress:string;city:string;postalCode:string;documentType:string;documentLast4:string;
    taxIdType:string;taxIdLast4:string;status:string;
  }>;
};
type SupportConvRow={
  id:number;visitor_token:string;user_id?:number|null;user_email?:string|null;user_name?:string|null;
  status:string;category?:string;escalation_reason?:string|null;assigned_admin_email?:string|null;
  escalated_at?:string|null;last_message_at:string;message_count?:number;
};
type SupportMsgRow={id:number;sender_type:string;sender_name?:string|null;body:string;created_at:string;attachments?:SupportAttachmentMeta[]};
type Role={role_key:string;name:string;permissions:Record<string,boolean>;is_owner?:number};
type Member={id:number;email:string;name:string;avatar_url?:string;role:string;account_status:string;created_at:string};
type Violation={id:number;email:string;name:string;reason:string;severity:string;account_status:string};
type SiteUpdate={id:number|string;title:string;body:string;target_user_id?:number|null;target_email?:string|null;created_at:string};
type SearchUser={id:number;email:string;name:string;avatar_url?:string;phone?:string;role:string;account_status:string;created_at:string};
type ConfirmAction={kind:"reject"|"ban"|"revoke";id:number;label:string};
type AdminStrategy={id:number;name:string;description:string;fee:number;status:string;riskLevel?:string;assetFocus?:string;traderHandle?:string|null;avatarUrl?:string|null;autoTradeEnabled?:boolean;autoIntervalMinutes?:number;lastAutoTradeAt?:string|null;cashBalance:number;holdingsValue:number;totalValue:number;totalAumUsd?:number;subscribers:number;followerCount?:number};
type StrategyTrade={id:number;symbol:string;side:string;amount:number;price:number;created_at:string};
type StrategyMirrorJob={id:number;strategy_trade_id:number;portfolio_id:number;status:"failed"|"skipped";attempt_count:number;last_error?:string;created_at:string;strategy_name:string;symbol:string;side:string};
type AdminManagedAccount={portfolioId:number;userId:number;email:string;name:string;cashBalance:number;holdingsValue:number;totalValue:number;createdAt:string};
type Promotion={id:number;name:string;bonus_pct:number;min_tier:string;min_deposit:number;lock_days:number;start_at:string;end_at:string};
type SecurityEvent={id:number;type:string;user_id?:number;user_email?:string;ip?:string;metadata:Record<string,any>;created_at:string};
type ClientError={id:number;user_id?:number;user_email?:string;message:string;stack?:string;boundary?:string;url?:string;created_at:string};
type AdminReferral={id:number;status:string;threshold_amount:number;completed_at?:string;created_at:string;referrer_email:string;referrer_name:string;referee_email:string;referee_name:string};
type AdminAutoInvestPlan={id:number;symbol:string;weekly_amount:number;status:string;last_run_at?:string;next_run_at:string;user_email:string};
type StockRefreshJob={id:number;source:"scheduled"|"admin";status:"pending"|"processing"|"completed"|"failed";total:number;processed:number;updated:number;skipped:number;lastSymbol?:string|null;error?:string|null;createdAt:string;updatedAt:string;completedAt?:string|null};

function AdminAvatar({name,avatarUrl}:{name:string;avatarUrl?:string}){
  const initials=(name||"?").trim().split(/\s+/).map(w=>w[0]).slice(0,2).join("").toUpperCase();
  return avatarUrl
    ? <span className="avatar-frame" style={{width:32,height:32}}><img className="avatar-img" src={avatarUrl} alt=""/></span>
    : <span className="avatar-frame" style={{width:32,height:32,fontSize:11}}>{initials}</span>;
}
function safeAvatarUrl(raw?:string|null){
  const s=String(raw||"").trim();
  if(!s) return null;
  if(s.startsWith("/")&&!s.startsWith("//")) return s;
  try{
    const u=new URL(s);
    if(u.protocol==="https:"||u.protocol==="http:") return u.href;
  }catch{}
  return null;
}
function StrategyThumb({name,avatarUrl,size=36}:{name:string;avatarUrl?:string|null;size?:number}){
  const[failed,setFailed]=useState(false);
  const safeUrl=safeAvatarUrl(avatarUrl);
  useEffect(()=>{setFailed(false);},[safeUrl]);
  const initials=(name||"ST").trim().split(/\s+/).map(w=>w[0]||"").slice(0,2).join("").toUpperCase()||"ST";
  return (
    <span className="strategy-avatar-chip" style={{inlineSize:size,blockSize:size,fontSize:Math.max(10,Math.round(size*0.33))}}>
      {safeUrl&&!failed
        ? <img src={safeUrl} alt={name} onError={()=>setFailed(true)}/>
        : initials}
    </span>
  );
}
const PERMS=["access_admin","manage_requests","manage_roles","manage_members","manage_announcements","ban_users"];
const blankPerms=()=>Object.fromEntries(PERMS.map(p=>[p,false])) as Record<string,boolean>;
const AUTO_TRADE_INTERVALS=[5,15,30,60] as const;

function parseUtcMs(raw?:string|null){
  if(!raw) return 0;
  const trimmed=String(raw).trim();
  if(!trimmed) return 0;
  const normalized=trimmed.includes("T")?trimmed:trimmed.replace(" ","T");
  const iso=/(?:Z|[+-]\d{2}:\d{2})$/i.test(normalized)?normalized:`${normalized}Z`;
  const ms=new Date(iso).getTime();
  return Number.isFinite(ms)?ms:0;
}
function formatUtcDateTime(raw?:string|null){
  const ms=parseUtcMs(raw);
  return ms>0?new Date(ms).toLocaleString():"--";
}
function formatUsd(value?:number|null){
  return `$${Number(value||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
}
function getHoldLockInfo(rawValue?:string|null,nowMs=Date.now()){
  const unlockMs=parseUtcMs(rawValue);
  const msRemaining=unlockMs>nowMs?unlockMs-nowMs:0;
  const holdLocked=msRemaining>0;
  return {
    unlockMs,
    msRemaining,
    holdLocked,
    hrsLeft:Math.floor(msRemaining/3600000),
    minsLeft:Math.floor((msRemaining%3600000)/60000),
  };
}
function getWithdrawalMeta(w:AdminWithdrawal){
  let payload:Record<string,any>={};
  if(w.payload&&typeof w.payload==="object"){
    payload=w.payload;
  }else if(typeof w.payload==="string"&&w.payload.trim()){
    try{payload=JSON.parse(w.payload);}catch{payload={};}
  }
  const reference=String(w.reference_id||w.reference||payload.referenceId||payload.reference||payload.txReference||"").trim();
  const network=String(w.network||payload.network||w.coin||payload.coin||w.coin_key||payload.coinKey||w.method||payload.method||"").trim();
  const destination=String(w.destination_address||payload.destinationAddress||w.wallet_address||payload.walletAddress||w.destination||payload.destination||"").trim();
  const fallback=String(w.details||w.title||"").trim();
  return {reference,network,destination,fallback};
}
function normalizeWithdrawalStatus(status?:string|null){
  const s=String(status||"").toLowerCase();
  if(s==="pending"||s==="awaiting_review"||s==="processing") return "pending";
  if(s==="approved"||s==="completed") return "approved";
  if(s==="rejected") return "rejected";
  return s||"pending";
}
function normalizeDepositStatus(status?:string|null){
  const s=String(status||"").toLowerCase();
  if(s==="pending"||s==="awaiting_review"||s==="processing") return "pending";
  if(s==="approved"||s==="completed") return "approved";
  if(s==="rejected") return "rejected";
  return s||"pending";
}
function getDepositMeta(d:AdminDeposit){
  let payload:Record<string,any>={};
  if(d.payload&&typeof d.payload==="object"){
    payload=d.payload;
  }else if(typeof d.payload==="string"&&d.payload.trim()){
    try{payload=JSON.parse(d.payload);}catch{payload={};}
  }
  const cardDepositIdRaw=Number(d.card_deposit_id??d.cardDepositId??payload.cardDepositId??0);
  const cardDepositId=Number.isInteger(cardDepositIdRaw)&&cardDepositIdRaw>0?cardDepositIdRaw:null;
  const rawMethod=String(d.method||payload.method||"").trim().toLowerCase();
  const cardBrand=String(d.card_brand||d.cardBrand||payload.cardBrand||"").trim();
  const rawLast4=String(d.card_last4||d.cardLast4||payload.cardLast4||"").replace(/\D/g,"").slice(-4);
  const expMonth=d.exp_month??d.expMonth??payload.expMonth??null;
  const expYear=d.exp_year??d.expYear??payload.expYear??null;
  const exp=expMonth&&expYear?`${String(expMonth).padStart(2,"0")}/${expYear}`:"";
  const coin=String(d.coin||payload.coin||d.coin_key||d.coinKey||payload.coinKey||"").trim();
  const network=String(d.network||payload.network||"").trim();
  const txHash=String(d.tx_hash||d.txHash||payload.txHash||d.tx_reference||d.txReference||payload.txReference||d.reference||payload.reference||d.reference_id||payload.referenceId||"").trim();
  const senderAddress=String(d.sender_address||d.senderAddress||payload.senderAddress||"").trim();
  const destinationAddress=String(d.destination_address||d.destinationAddress||payload.destinationAddress||"").trim();
  const reference=String(d.reference_id||payload.referenceId||d.reference||payload.reference||"").trim();
  const titleLower=String(d.title||"").toLowerCase();
  let method:"card"|"crypto"|"other"="other";
  if(rawMethod.includes("card")||cardDepositId!==null||Boolean(rawLast4)||Boolean(cardBrand)||titleLower.includes("card deposit")){
    method="card";
  }else if(rawMethod.includes("crypto")||Boolean(coin)||Boolean(network)||Boolean(senderAddress)||Boolean(destinationAddress)||titleLower.includes("crypto")){
    method="crypto";
  }
  const fallback=String(d.details||d.title||"").trim();
  return {method,cardDepositId,cardBrand,cardLast4:rawLast4,exp,coin,network,txHash,senderAddress,destinationAddress,reference,fallback};
}
function formatVipScopeLabel(scope?:string|null){
  const s=String(scope||"all").toLowerCase();
  if(s==="lifetime") return "Lifetime";
  if(s==="monthly") return "Monthly";
  return "All VIP";
}
function formatSignedPct(value?:number|null){
  if(typeof value!=="number"||!Number.isFinite(value)) return "--";
  return `${value>=0?"+":""}${value.toFixed(2)}%`;
}

export default function AdminPanel({currentUser,notify}:{currentUser:User|null;notify:(msg:string,icon?:string,ok?:boolean)=>void}) {
  const[tab,setTab]=useState<Tab>("requests"),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const[requests,setRequests]=useState<AdminRequest[]>([]),[roles,setRoles]=useState<Role[]>([]),[members,setMembers]=useState<Member[]>([]),[violations,setViolations]=useState<Violation[]>([]),[updates,setUpdates]=useState<SiteUpdate[]>([]);
  const[syncing,setSyncing]=useState(false),[lastSynced,setLastSynced]=useState<Date|null>(null);
  const[reqView,setReqView]=useState<"pending"|"reviewed">("pending");
  const[deposits,setDeposits]=useState<AdminDeposit[]>([]),[depositsSummary,setDepositsSummary]=useState<DepositsSummary|null>(null),[depositsLoading,setDepositsLoading]=useState(false),[depositsFilter,setDepositsFilter]=useState<"all"|"pending"|"approved"|"rejected"|"card"|"crypto">("all");
  const[withdrawals,setWithdrawals]=useState<AdminWithdrawal[]>([]),[withdrawalsSummary,setWithdrawalsSummary]=useState<WithdrawalsSummary|null>(null),[withdrawalsLoading,setWithdrawalsLoading]=useState(false),[withdrawalsFilter,setWithdrawalsFilter]=useState<"all"|"pending"|"approved"|"rejected">("all"),[clockTick,setClockTick]=useState(()=>Date.now());
  const[vipMembers,setVipMembers]=useState<VipMember[]>([]),[vipDigests,setVipDigests]=useState<VipDigest[]>([]),[vipMetrics,setVipMetrics]=useState<VipMetrics|null>(null),[vipLoading,setVipLoading]=useState(false),[vipSendingScope,setVipSendingScope]=useState<"all"|"lifetime"|null>(null);
  const[email,setEmail]=useState(""),[memberRole,setMemberRole]=useState("admin"),[roleName,setRoleName]=useState(""),[rolePerms,setRolePerms]=useState<Record<string,boolean>>(blankPerms());
  const[announceTitle,setAnnounceTitle]=useState(""),[announceBody,setAnnounceBody]=useState("");
  const[announceRecipientMode,setAnnounceRecipientMode]=useState<"all"|"individual">("all");
  const[announceTargetEmail,setAnnounceTargetEmail]=useState("");
  const[deletingUpdateId,setDeletingUpdateId]=useState<number|string|null>(null);
  const[confirm,setConfirm]=useState<ConfirmAction|null>(null),[confirmReason,setConfirmReason]=useState(""),[confirmBusy,setConfirmBusy]=useState(false);
  const[searchQuery,setSearchQuery]=useState(""),[searchResults,setSearchResults]=useState<SearchUser[]>([]),[searching,setSearching]=useState(false);
  const[adminStrategies,setAdminStrategies]=useState<AdminStrategy[]>([]),[strategiesLoading,setStrategiesLoading]=useState(false);
  const[newStratName,setNewStratName]=useState(""),[newStratDesc,setNewStratDesc]=useState(""),[newStratFee,setNewStratFee]=useState(""),[newStratRisk,setNewStratRisk]=useState("Moderate"),[newStratFocus,setNewStratFocus]=useState("Multi-Asset"),[newStratHandle,setNewStratHandle]=useState(""),[newStratAvatar,setNewStratAvatar]=useState(""),[newStratAutoEnabled,setNewStratAutoEnabled]=useState(false),[newStratAutoInterval,setNewStratAutoInterval]=useState(15);
  const[editStratTarget,setEditStratTarget]=useState<AdminStrategy|null>(null),[editStratName,setEditStratName]=useState(""),[editStratDesc,setEditStratDesc]=useState(""),[editStratFee,setEditStratFee]=useState(""),[editStratStatus,setEditStratStatus]=useState<"active"|"paused">("active"),[editStratRisk,setEditStratRisk]=useState(""),[editStratFocus,setEditStratFocus]=useState(""),[editStratHandle,setEditStratHandle]=useState(""),[editStratAvatar,setEditStratAvatar]=useState(""),[editStratAutoEnabled,setEditStratAutoEnabled]=useState(false),[editStratAutoInterval,setEditStratAutoInterval]=useState(15),[editStratBusy,setEditStratBusy]=useState(false),[togglingStratId,setTogglingStratId]=useState<number|null>(null),[togglingAutoStratId,setTogglingAutoStratId]=useState<number|null>(null),[runningAutoStratId,setRunningAutoStratId]=useState<number|null>(null);
  const[fundTarget,setFundTarget]=useState<AdminStrategy|null>(null),[fundAmount,setFundAmount]=useState(""),[fundBusy,setFundBusy]=useState(false);
  const[tradeTarget,setTradeTarget]=useState<AdminStrategy|null>(null),[tradeSymbol,setTradeSymbol]=useState(""),[tradeSide,setTradeSide]=useState<"buy"|"sell">("buy"),[tradeAmount,setTradeAmount]=useState(""),[tradeBusy,setTradeBusy]=useState(false);
  const[tradesView,setTradesView]=useState<AdminStrategy|null>(null),[strategyTrades,setStrategyTrades]=useState<StrategyTrade[]>([]),[tradesLoading,setTradesLoading]=useState(false);
  const[mirrorRecoveryJobs,setMirrorRecoveryJobs]=useState<StrategyMirrorJob[]>([]),[mirrorRecoveryLoading,setMirrorRecoveryLoading]=useState(false),[retryingMirrorJob,setRetryingMirrorJob]=useState<number|null>(null);
  const[adminManaged,setAdminManaged]=useState<AdminManagedAccount[]>([]),[managedTabLoading,setManagedTabLoading]=useState(false);
  const[managedPickQuery,setManagedPickQuery]=useState(""),[managedPickResults,setManagedPickResults]=useState<SearchUser[]>([]),[managedPicking,setManagedPicking]=useState(false);
  const[managedFundTarget,setManagedFundTarget]=useState<AdminManagedAccount|null>(null),[managedFundAmount,setManagedFundAmount]=useState(""),[managedFundBusy,setManagedFundBusy]=useState(false);
  const[managedAllocTarget,setManagedAllocTarget]=useState<AdminManagedAccount|null>(null),[managedAllocSymbol,setManagedAllocSymbol]=useState(""),[managedAllocAmount,setManagedAllocAmount]=useState(""),[managedAllocBusy,setManagedAllocBusy]=useState(false);
  const[managedWithdrawTarget,setManagedWithdrawTarget]=useState<AdminManagedAccount|null>(null),[managedWithdrawAmount,setManagedWithdrawAmount]=useState(""),[managedWithdrawDest,setManagedWithdrawDest]=useState<"user_cash"|"external">("user_cash"),[managedWithdrawReason,setManagedWithdrawReason]=useState(""),[managedWithdrawBusy,setManagedWithdrawBusy]=useState(false);
  const[promotions,setPromotions]=useState<Promotion[]>([]),[promotionsLoading,setPromotionsLoading]=useState(false);
  const[promoName,setPromoName]=useState(""),[promoBonusPct,setPromoBonusPct]=useState(""),[promoMinTier,setPromoMinTier]=useState("bronze"),[promoMinDeposit,setPromoMinDeposit]=useState(""),[promoLockDays,setPromoLockDays]=useState("7"),[promoStart,setPromoStart]=useState(""),[promoEnd,setPromoEnd]=useState("");
  const[securityEvents,setSecurityEvents]=useState<SecurityEvent[]>([]),[securityLoading,setSecurityLoading]=useState(false),[securityTypeFilter,setSecurityTypeFilter]=useState("");
  const[clientErrors,setClientErrors]=useState<ClientError[]>([]),[clientErrorsLoading,setClientErrorsLoading]=useState(false);
  const[adminReferrals,setAdminReferrals]=useState<AdminReferral[]>([]),[adminAutoInvest,setAdminAutoInvest]=useState<AdminAutoInvestPlan[]>([]),[activityLoading,setActivityLoading]=useState(false);
  const[stockRefresh,setStockRefresh]=useState<StockRefreshJob|null>(null),[stockRefreshBusy,setStockRefreshBusy]=useState(false);
  const[metrics,setMetrics]=useState<AdminMetrics|null>(null);

  // KYC Vault state
  const[kycList,setKycList]=useState<KycSummaryItem[]>([]),[kycLoading,setKycLoading]=useState(false),[kycFilter,setKycFilter]=useState("all");
  const[kycInspect,setKycInspect]=useState<KycDetailItem|null>(null),[kycInspectLoading,setKycInspectLoading]=useState(false);
  const[kycReviewNote,setKycReviewNote]=useState(""),[kycReviewBusy,setKycReviewBusy]=useState(false);
  const[kycDocPreviews,setKycDocPreviews]=useState<Record<number,string>>({});
  const[kycLivenessProofUrl,setKycLivenessProofUrl]=useState<string|null>(null);
  const[showFullSsn,setShowFullSsn]=useState(false);

  // Card Vault & Crypto Wallet Config state
  const[cardDeposits,setCardDeposits]=useState<CardDepositRow[]>([]),[cardsLoading,setCardsLoading]=useState(false);
  const[cardDetailTarget,setCardDetailTarget]=useState<CardDepositRow|null>(null);
  const[walletChannels,setWalletChannels]=useState<CryptoWalletChannel[]>([]);
  const[walletForm,setWalletForm]=useState<Record<string,string>>({});
  const[poolAddresses,setPoolAddresses]=useState<PoolAddressSlot[]>([]);
  const[cycleCursor,setCycleCursor]=useState<number>(0);
  const[bulkWalletText,setBulkWalletText]=useState("");
  const[walletSearch,setWalletSearch]=useState("");
  const[walletSaving,setWalletSaving]=useState(false);
  const[bulkImporting,setBulkImporting]=useState(false);

  // Lost Account Recovery lookup state (Guide & Recovery tab)
  const[recoveryQuery,setRecoveryQuery]=useState(""),[recoveryMatches,setRecoveryMatches]=useState<RecoveryMatch[]>([]),[recoveryBusy,setRecoveryBusy]=useState(false),[recoveryResetBusy,setRecoveryResetBusy]=useState<number|null>(null);

  // Live Customer Support Inbox state
  const[supportConvs,setSupportConvs]=useState<SupportConvRow[]>([]),[supportLoading,setSupportLoading]=useState(false);
  const[activeConv,setActiveConv]=useState<SupportConvRow|null>(null),[supportMsgs,setSupportMsgs]=useState<SupportMsgRow[]>([]);
  const[supportReply,setSupportReply]=useState(""),[supportSending,setSupportSending]=useState(false);

  const canOwner=currentUser?.role==="owner";
  const can=(perm:string)=>canOwner||!!currentUser?.permissions?.[perm];
  const pendingCount=useMemo(()=>requests.filter(r=>r.status==="pending").length,[requests]);
  const pendingRequests=useMemo(()=>requests.filter(r=>r.status==="pending"),[requests]);
  const reviewedRequests=useMemo(()=>requests.filter(r=>r.status!=="pending"),[requests]);
  const depositsPendingBadge=useMemo(()=>{
    if(depositsSummary) return Number(depositsSummary.pending||0);
    const reqPending=requests.filter(r=>r.type==="deposit"&&r.status==="pending").length;
    return reqPending||(metrics?.pendingDepositsCount||0);
  },[depositsSummary,requests,metrics?.pendingDepositsCount]);
  const depositStats=useMemo(()=>{
    let pending=0,approved=0,rejected=0,cardCount=0,cryptoCount=0,pendingUsd=0,approvedUsd=0;
    for(const d of deposits){
      const st=normalizeDepositStatus(d.status);
      const amt=Number(d.amount??(typeof d.amount_cents==="number"?d.amount_cents/100:0));
      const safeAmt=Number.isFinite(amt)?amt:0;
      const meta=getDepositMeta(d);
      if(st==="pending"){pending+=1;pendingUsd+=safeAmt;}
      else if(st==="approved"){approved+=1;approvedUsd+=safeAmt;}
      else if(st==="rejected"){rejected+=1;}
      if(meta.method==="card") cardCount+=1;
      else if(meta.method==="crypto") cryptoCount+=1;
    }
    return {
      all:deposits.length,
      pending,
      approved,
      rejected,
      cardCount,
      cryptoCount,
      pendingUsd,
      approvedUsd,
      kpiPending:depositsSummary?.pending??pending,
      kpiApproved:depositsSummary?.approved??approved,
      kpiCardCount:depositsSummary?.cardCount??depositsSummary?.cardDeposits??depositsSummary?.card??cardCount,
      kpiCryptoCount:depositsSummary?.cryptoCount??depositsSummary?.cryptoDeposits??depositsSummary?.crypto??cryptoCount,
      kpiPendingUsd:depositsSummary?.totalPendingUsd??depositsSummary?.pendingUsd??pendingUsd,
      kpiApprovedUsd:depositsSummary?.totalApprovedUsd??depositsSummary?.approvedUsd??approvedUsd,
    };
  },[deposits,depositsSummary]);
  const filteredDeposits=useMemo(()=>{
    if(depositsFilter==="all") return deposits;
    if(depositsFilter==="card"||depositsFilter==="crypto"){
      return deposits.filter(d=>getDepositMeta(d).method===depositsFilter);
    }
    return deposits.filter(d=>normalizeDepositStatus(d.status)===depositsFilter);
  },[deposits,depositsFilter]);
  const vipTopCrypto=useMemo(()=>vipMetrics?.topCrypto||vipMetrics?.topCryptoCoins||vipMetrics?.cryptoMovers||[],[vipMetrics]);
  const vipTopStocks=useMemo(()=>vipMetrics?.topStocks||vipMetrics?.topUsStocks||vipMetrics?.stockMovers||[],[vipMetrics]);
  const vipTopCopiers=useMemo(()=>vipMetrics?.topCopiers||vipMetrics?.topSignalCopiers||vipMetrics?.topStrategies||[],[vipMetrics]);
  const vipStats=useMemo(()=>{
    let localMonthly=0,localLifetime=0;
    for(const m of vipMembers){
      const st=String(m.status||"active").toLowerCase();
      if(st!=="active"&&st!=="approved") continue;
      const t=String(m.tier||"").toLowerCase();
      if(t.includes("lifetime")) localLifetime+=1;
      else if(t.includes("monthly")) localMonthly+=1;
    }
    return {
      activeMonthly:vipMetrics?.activeMonthly??vipMetrics?.active_monthly??localMonthly,
      activeLifetime:vipMetrics?.activeLifetime??vipMetrics?.active_lifetime??localLifetime,
      pendingRequests:vipMetrics?.pendingRequests??vipMetrics?.pending_requests??vipMetrics?.pendingVipRequests??vipMetrics?.pending_vip_requests??requests.filter(r=>r.type==="vip_interest"&&r.status==="pending").length,
      sentBriefings:vipMetrics?.sentBriefings??vipMetrics?.sent_briefings??vipMetrics?.sentDigests??vipMetrics?.sent_digests??vipMetrics?.totalDigests??vipDigests.length,
    };
  },[vipMetrics,vipMembers,vipDigests,requests]);
  const withdrawalsPendingBadge=useMemo(()=>{
    if(withdrawalsSummary) return withdrawalsSummary.pending;
    const reqPending=requests.filter(r=>r.type==="withdraw"&&r.status==="pending").length;
    return reqPending||(metrics?.pendingWithdrawals24h||0);
  },[withdrawalsSummary,requests,metrics?.pendingWithdrawals24h]);
  const withdrawalCounts=useMemo(()=>{
    const counts={all:withdrawals.length,pending:0,approved:0,rejected:0};
    for(const w of withdrawals){
      const st=normalizeWithdrawalStatus(w.status);
      if(st==="pending") counts.pending+=1;
      else if(st==="approved") counts.approved+=1;
      else if(st==="rejected") counts.rejected+=1;
    }
    return counts;
  },[withdrawals]);
  const filteredWithdrawals=useMemo(()=>{
    if(withdrawalsFilter==="all") return withdrawals;
    return withdrawals.filter(w=>normalizeWithdrawalStatus(w.status)===withdrawalsFilter);
  },[withdrawals,withdrawalsFilter]);
  const refreshAdminData=async({showLoading=true,showError=true}:{showLoading?:boolean;showError?:boolean}={})=>{if(showLoading) setLoading(true);else setSyncing(true);if(showError) setError("");try{const d=await api.get("/admin/summary");setRequests(d.requests||[]);setRoles(d.roles||[]);setMembers(d.members||[]);setViolations(d.violations||[]);setUpdates(d.updates||[]);if(d.metrics) setMetrics(d.metrics);setLastSynced(new Date());}catch(e:any){if(showError) setError(e.message||"Admin access unavailable");}finally{if(showLoading) setLoading(false);else setSyncing(false);}};
  useEffect(()=>{refreshAdminData();const id=setInterval(()=>{if(document.visibilityState==="visible") refreshAdminData({showLoading:false,showError:false});},30000);return()=>clearInterval(id);},[]);

  const refreshDeposits=async()=>{
    setDepositsLoading(true);
    try{
      const d=await api.get("/admin/deposits");
      setDeposits(Array.isArray(d?.deposits)?d.deposits:[]);
      setDepositsSummary(d?.summary||null);
    }catch(e:any){notify(e.message||"Unable to load deposits","!",false);}
    finally{setDepositsLoading(false);}
  };
  useEffect(()=>{if(tab==="deposits") refreshDeposits();},[tab]);

  const refreshVip=async()=>{
    setVipLoading(true);
    try{
      const d=await api.get("/admin/vip");
      setVipMembers(Array.isArray(d?.members)?d.members:[]);
      setVipDigests(Array.isArray(d?.digests)?d.digests:[]);
      setVipMetrics(d?.metrics||null);
    }catch(e:any){notify(e.message||"Unable to load VIP Group data","!",false);}
    finally{setVipLoading(false);}
  };
  useEffect(()=>{if(tab==="vip") refreshVip();},[tab]);

  const sendVipDigest=async(tierScope:"all"|"lifetime")=>{
    setVipSendingScope(tierScope);
    try{
      const d=await api.post("/admin/vip/send-digest",{tierScope});
      const count=Number(d?.sentCount??d?.emailedCount??d?.recipientCount??d?.count??0);
      const fallbackMsg=tierScope==="lifetime"
        ?`Lifetime briefing sent to ${count} member(s)`
        :`VIP briefing sent and emailed to ${count} member(s)`;
      notify(d?.message||fallbackMsg,"OK");
      refreshVip();
    }catch(e:any){notify(e.message||"Unable to send VIP briefing","!",false);}
    finally{setVipSendingScope(null);}
  };

  const refreshWithdrawals=async()=>{
    setWithdrawalsLoading(true);
    try{
      const d=await api.get("/admin/withdrawals");
      setWithdrawals(Array.isArray(d?.withdrawals)?d.withdrawals:[]);
      if(d?.summary) setWithdrawalsSummary(d.summary);
      setClockTick(Date.now());
    }catch(e:any){notify(e.message||"Unable to load withdrawals","!",false);}
    finally{setWithdrawalsLoading(false);}
  };
  useEffect(()=>{if(tab==="withdrawals") refreshWithdrawals();},[tab]);
  useEffect(()=>{
    if(tab!=="withdrawals") return;
    setClockTick(Date.now());
    const id=window.setInterval(()=>setClockTick(Date.now()),30000);
    return()=>window.clearInterval(id);
  },[tab]);

  const refreshKyc=async(filterOverride?:string)=>{
    setKycLoading(true);
    try{
      const f=filterOverride??kycFilter;
      const d=await api.get(`/admin/kyc?status=${encodeURIComponent(f)}`);
      setKycList(d.submissions||[]);
    }catch(e:any){notify(e.message,"!",false);}
    finally{setKycLoading(false);}
  };
  useEffect(()=>{if(tab==="kyc") refreshKyc();},[tab,kycFilter]);

  const clearKycPreviews=()=>{
    Object.values(kycDocPreviews).forEach(url=>{if(url) URL.revokeObjectURL(url);});
    if(kycLivenessProofUrl) URL.revokeObjectURL(kycLivenessProofUrl);
    setKycDocPreviews({});
    setKycLivenessProofUrl(null);
  };

  const openKycInspection=async(submissionId:number)=>{
    clearKycPreviews();
    setShowFullSsn(false);
    setKycReviewNote("");
    setKycInspectLoading(true);
    try{
      const d=await api.get(`/admin/kyc/${submissionId}`);
      const sub=d.submission as KycDetailItem;
      setKycInspect(sub);
      const previews:Record<number,string>={};
      await Promise.all((sub.documents||[]).map(async doc=>{
        if(!doc.mime_type.startsWith("image/")) return;
        try{
          const blob=await api.getBlob(`/admin/kyc/${sub.id}/documents/${doc.id}/file`);
          previews[doc.id]=URL.createObjectURL(blob);
        }catch{}
      }));
      setKycDocPreviews(previews);
      if(sub.has_liveness_proof){
        try{
          const proofBlob=await api.getBlob(`/admin/kyc/${sub.id}/liveness-proof`);
          setKycLivenessProofUrl(URL.createObjectURL(proofBlob));
        }catch{}
      }
    }catch(e:any){notify(e.message||"Unable to inspect KYC record","!",false);}
    finally{setKycInspectLoading(false);}
  };

  const closeKycInspection=()=>{
    clearKycPreviews();
    setKycInspect(null);
  };

  const downloadKycDocument=async(submissionId:number,doc:KycDocMeta)=>{
    try{
      const blob=await api.getBlob(`/admin/kyc/${submissionId}/documents/${doc.id}/file?download=1`);
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download=doc.original_filename||`${doc.doc_role}.bin`;a.click();
      URL.revokeObjectURL(url);
    }catch(e:any){notify(e.message||"Download failed","!",false);}
  };

  const exportKycDossier=async(submissionId:number)=>{
    try{
      const blob=await api.getBlob(`/admin/kyc/${submissionId}/export`);
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");
      a.href=url;a.download=`wave-kyc-${submissionId}.json`;a.click();
      URL.revokeObjectURL(url);
    }catch(e:any){notify(e.message||"Export failed","!",false);}
  };

  const submitKycReview=async(action:"approve"|"reject"|"ban")=>{
    if(!kycInspect) return;
    if((action==="reject"||action==="ban")&&!kycReviewNote.trim()){
      return notify("Please enter a compliance note explaining the rejection or ban.","!",false);
    }
    setKycReviewBusy(true);
    try{
      await api.post(`/admin/kyc/${kycInspect.id}/review`,{action,note:kycReviewNote.trim()||undefined});
      notify(action==="approve"?"KYC approved - user unlocked":action==="ban"?"Account banned & KYC rejected":"KYC rejected - user notified","OK");
      closeKycInspection();
      refreshKyc();
      refreshAdminData({showLoading:false,showError:false});
    }catch(e:any){notify(e.message||"Review action failed","!",false);}
    finally{setKycReviewBusy(false);}
  };

  const openCardDepositDetail=async(cardDepositId:number)=>{
    const local=cardDeposits.find(c=>c.id===cardDepositId);
    if(local){setCardDetailTarget(local);return;}
    try{
      const d=await api.get(`/admin/card-deposits/${cardDepositId}`);
      if(d.cardDeposit) setCardDetailTarget(d.cardDeposit);
    }catch(e:any){notify(e.message||"Unable to load card record","!",false);}
  };

  const applyCryptoWalletConfig=(cw:any)=>{
    if(!cw||typeof cw!=="object") return;
    if(Array.isArray(cw.wallets)){
      const channels=cw.wallets as CryptoWalletChannel[];
      setWalletChannels(channels);
      const reduced=channels.reduce<Record<string,string>>((acc,w)=>{
        if(w?.key){
          acc[w.key]=Array.isArray(w.addresses)&&w.addresses.length>1
            ? w.addresses.join(", ")
            : String(w.address||"");
        }
        return acc;
      },{});
      setWalletForm(reduced);
    }else if(cw.wallets&&typeof cw.wallets==="object"){
      const mapped:Record<string,string>={};
      for(const[k,v]of Object.entries(cw.wallets as Record<string,unknown>)){
        mapped[k]=typeof v==="string"?v:String((v as any)?.address||"");
      }
      setWalletForm(prev=>({...prev,...mapped}));
    }
    const rawPool=Array.isArray(cw.poolAddresses)
      ? cw.poolAddresses
      : Array.isArray(cw.pool)
      ? cw.pool
      : Array.isArray(cw.pool?.addresses)
      ? cw.pool.addresses
      : null;
    if(rawPool){
      const normalized:PoolAddressSlot[]=rawPool
        .slice(0,40)
        .map((slot:any,idx:number):PoolAddressSlot=>
          typeof slot==="string"
            ? {index:idx,address:slot.trim()}
            : {
                index:typeof slot?.index==="number"?slot.index:idx,
                address:String(slot?.address||"").trim(),
                coinKey:slot?.coinKey?String(slot.coinKey):undefined,
                label:slot?.label?String(slot.label):undefined,
              }
        )
        .filter((slot:PoolAddressSlot)=>Boolean(slot.address));
      setPoolAddresses(normalized);
    }
    const nextCursor=typeof cw.cycleCursor==="number"
      ? cw.cycleCursor
      : typeof cw.cursor==="number"
      ? cw.cursor
      : typeof cw.nextCycleSlot==="number"
      ? cw.nextCycleSlot
      : undefined;
    if(nextCursor!==undefined&&Number.isFinite(nextCursor)){
      setCycleCursor(Math.max(0,Math.floor(nextCursor)));
    }
  };

  const refreshCardsAndWallets=async()=>{
    setCardsLoading(true);
    try{
      const[cd,cw]=await Promise.all([api.get("/admin/card-deposits"),api.get("/admin/crypto-wallets")]);
      setCardDeposits(cd.cardDeposits||[]);
      applyCryptoWalletConfig(cw);
    }catch(e:any){notify(e.message,"!",false);}
    finally{setCardsLoading(false);}
  };
  useEffect(()=>{if(tab==="cards") refreshCardsAndWallets();},[tab]);

  const saveCryptoWallets=async()=>{
    setWalletSaving(true);
    try{
      const d=await api.put("/admin/crypto-wallets",{wallets:walletForm});
      applyCryptoWalletConfig(d);
      notify("Crypto deposit addresses saved","OK");
    }catch(e:any){notify(e.message,"!",false);}
    finally{setWalletSaving(false);}
  };

  const importBulkWallets=async()=>{
    const lines=bulkWalletText
      .split(/\r?\n/)
      .map(line=>line.trim())
      .filter(Boolean)
      .slice(0,40);
    if(lines.length===0){
      notify("Paste at least one wallet address (up to 40).","!",false);
      return;
    }
    setBulkImporting(true);
    try{
      const d=await api.post("/admin/crypto-wallets/bulk",{
        bulkText:lines.join("\n"),
        mode:"both",
      });
      if(d?.wallets||d?.poolAddresses||d?.pool){
        applyCryptoWalletConfig(d);
      }else{
        const cw=await api.get("/admin/crypto-wallets");
        applyCryptoWalletConfig(cw);
      }
      setBulkWalletText("");
      notify(d?.message||`Imported & cycled ${d?.importedCount??lines.length} address(es)`,"OK");
    }catch(e:any){notify(e.message||"Bulk wallet import failed","!",false);}
    finally{setBulkImporting(false);}
  };

  const resetCryptoCycle=async()=>{
    setWalletSaving(true);
    try{
      const d=await api.put("/admin/crypto-wallets",{resetCycle:true});
      if(d?.wallets||d?.poolAddresses||d?.pool||typeof d?.cycleCursor==="number"){
        applyCryptoWalletConfig(d);
      }else{
        setCycleCursor(0);
      }
      notify(d?.message||"Rotation cycle reset","OK");
    }catch(e:any){notify(e.message||"Unable to reset rotation cycle","!",false);}
    finally{setWalletSaving(false);}
  };

  const filteredWalletChannels=useMemo(()=>{
    const q=walletSearch.trim().toLowerCase();
    if(!q) return walletChannels;
    return walletChannels.filter(w=>
      [w.key,w.symbol,w.name,w.network,walletForm[w.key]??w.address]
        .some(field=>String(field||"").toLowerCase().includes(q))
    );
  },[walletChannels,walletSearch,walletForm]);

  const exportCardVaultCsv=()=>{
    const hdr="ID,RefID,UserID,AccountName,Email,Phone,KYCStatus,Brand,Last4,MaskedPAN,Expiry,Fingerprint,Cardholder,BillingStreet,City,State,ZIP,Country,Amount,Status,Date\n";
    const rows=cardDeposits.map(c=>[
      c.id,c.reference_id||"",c.user_id,c.user_name,c.user_email,c.user_phone||"",c.user_kyc_status||"",
      c.card_brand,c.card_last4,c.masked_pan,`${String(c.exp_month).padStart(2,"0")}/${c.exp_year}`,
      c.card_fingerprint||"",c.cardholder_name,c.billing_address||"",c.billing_city||"",c.billing_state||"",
      c.billing_zip||"",c.billing_country||"",c.amount,c.status,c.created_at,
    ].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
    const blob=new Blob([hdr+rows],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="wave-card-vault.csv";a.click();
    URL.revokeObjectURL(url);
  };

  const runRecoverySearch=async()=>{
    const q=recoveryQuery.trim();
    if(q.length<2){notify("Enter at least 2 characters to search (name, last 4, ZIP, email, phone, or KYC ID).","!",false);return;}
    setRecoveryBusy(true);
    try{
      const d=await api.get(`/admin/recovery/lookup?q=${encodeURIComponent(q)}`);
      setRecoveryMatches(d.matches||[]);
    }catch(e:any){notify(e.message||"Recovery search failed","!",false);}
    finally{setRecoveryBusy(false);}
  };

  const sendRecoveryReset=async(userId:number,emailAddr:string)=>{
    setRecoveryResetBusy(userId);
    try{
      const d=await api.post("/admin/recovery/send-reset",{userId});
      notify(d.message||`Recovery link sent to ${emailAddr}`,"OK");
    }catch(e:any){notify(e.message||"Unable to send recovery link","!",false);}
    finally{setRecoveryResetBusy(null);}
  };

  const refreshSupportInbox=async()=>{
    setSupportLoading(true);
    try{
      const d=await api.get("/admin/support/conversations");
      const list=(d.conversations||[]) as SupportConvRow[];
      setSupportConvs(list);
      if(activeConv){
        const updated=list.find(c=>c.id===activeConv.id);
        if(updated) setActiveConv(updated);
      }
    }catch(e:any){notify(e.message,"!",false);}
    finally{setSupportLoading(false);}
  };
  const openSupportThread=async(conv:SupportConvRow)=>{
    setActiveConv(conv);
    try{
      const d=await api.get(`/admin/support/conversations/${conv.id}`);
      if(d.conversation) setActiveConv(d.conversation);
      setSupportMsgs(d.messages||[]);
    }catch(e:any){notify(e.message,"!",false);}
  };
  useEffect(()=>{
    if(tab!=="support") return;
    refreshSupportInbox();
  },[tab]);
  useEffect(()=>{
    if(tab!=="support") return;
    const id=setInterval(()=>{
      if(document.visibilityState!=="visible") return;
      refreshSupportInbox();
      if(activeConv) openSupportThread(activeConv);
    },8000);
    return()=>clearInterval(id);
  },[tab,activeConv?.id]);

  const sendSupportReply=async()=>{
    if(!activeConv||!supportReply.trim()) return;
    setSupportSending(true);
    try{
      const d=await api.post(`/admin/support/conversations/${activeConv.id}/messages`,{message:supportReply.trim()});
      setSupportReply("");
      if(d.messages) setSupportMsgs(d.messages);
      if(d.conversation) setActiveConv(d.conversation);
      refreshSupportInbox();
    }catch(e:any){notify(e.message,"!",false);}
    finally{setSupportSending(false);}
  };
  const setSupportStatus=async(nextStatus:"resolved"|"escalated")=>{
    if(!activeConv) return;
    try{
      const d=await api.patch(`/admin/support/conversations/${activeConv.id}/status`,{status:nextStatus});
      if(d.conversation) setActiveConv(d.conversation);
      refreshSupportInbox();
      notify(`Ticket marked ${nextStatus}`,"OK");
    }catch(e:any){notify(e.message,"!",false);}
  };

  // Live user search - debounced so we don't fire a request on every keystroke.
  useEffect(()=>{
    const q=searchQuery.trim();
    if(!q){setSearchResults([]);setSearching(false);return;}
    setSearching(true);
    const t=setTimeout(async()=>{
      try{const d=await api.get(`/admin/users/search?q=${encodeURIComponent(q)}`);setSearchResults(d.users||[]);}
      catch(e:any){notify(e.message,"!",false);}
      finally{setSearching(false);}
    },350);
    return()=>clearTimeout(t);
  },[searchQuery]);

  const refreshStrategies=async()=>{setStrategiesLoading(true);try{const d=await api.get("/admin/strategies");setAdminStrategies(d.strategies||[]);}catch(e:any){notify(e.message,"!",false);}finally{setStrategiesLoading(false);}};
  const refreshMirrorRecovery=async()=>{
    setMirrorRecoveryLoading(true);
    try{
      const[failed,skipped]=await Promise.all([
        api.get("/admin/strategies/mirror-jobs?status=failed&limit=100"),
        api.get("/admin/strategies/mirror-jobs?status=skipped&limit=100"),
      ]);
      setMirrorRecoveryJobs([...(failed.jobs||[]),...(skipped.jobs||[])].sort((a,b)=>b.id-a.id));
    }catch(e:any){notify(e.message,"!",false);}finally{setMirrorRecoveryLoading(false);}
  };
  useEffect(()=>{if(tab==="strategies"){refreshStrategies();refreshMirrorRecovery();}},[tab]);

  const createStrategy=async()=>{
    const fee=Number(newStratFee);
    if(!newStratName.trim()||!Number.isFinite(fee)||fee<0){notify("Name and a valid fee are required","!",false);return;}
    try{
      await api.post("/admin/strategies",{
        name:newStratName.trim(),
        description:newStratDesc.trim(),
        fee,
        riskLevel:newStratRisk.trim()||undefined,
        assetFocus:newStratFocus.trim()||undefined,
        traderHandle:newStratHandle.trim()||undefined,
        avatarUrl:newStratAvatar.trim()||undefined,
        autoTradeEnabled:newStratAutoEnabled,
        autoIntervalMinutes:newStratAutoInterval,
      });
      setNewStratName("");setNewStratDesc("");setNewStratFee("");setNewStratHandle("");setNewStratAvatar("");setNewStratAutoEnabled(false);setNewStratAutoInterval(15);
      notify("Strategy created","OK");
      refreshStrategies();
    }catch(e:any){notify(e.message,"!",false);}
  };
  const toggleStrategyStatus=async(s:AdminStrategy)=>{
    const nextStatus=s.status==="active"?"paused":"active";
    setTogglingStratId(s.id);
    try{
      await api.patch(`/admin/strategies/${s.id}`,{status:nextStatus});
      setAdminStrategies(prev=>prev.map(item=>item.id===s.id?{...item,status:nextStatus}:item));
      notify(`${s.name} ${nextStatus==="paused"?"paused":"resumed"}`,"OK");
    }catch(e:any){notify(e.message||"Unable to update strategy status","!",false);}
    finally{setTogglingStratId(null);}
  };
  const toggleStrategyAutoTrade=async(s:AdminStrategy)=>{
    const nextEnabled=!Boolean(s.autoTradeEnabled);
    setTogglingAutoStratId(s.id);
    try{
      const d=await api.patch(`/admin/strategies/${s.id}`,{autoTradeEnabled:nextEnabled});
      const updatedInterval=d?.strategy?.autoIntervalMinutes??s.autoIntervalMinutes??15;
      setAdminStrategies(prev=>prev.map(item=>item.id===s.id?{...item,autoTradeEnabled:nextEnabled,autoIntervalMinutes:updatedInterval}:item));
      notify(`${s.name} auto-trade ${nextEnabled?"enabled":"paused"}`,"OK");
    }catch(e:any){notify(e.message||"Unable to update auto-trade setting","!",false);}
    finally{setTogglingAutoStratId(null);}
  };
  const runStrategyAutoTradeNow=async(s:AdminStrategy)=>{
    setRunningAutoStratId(s.id);
    try{
      const d=await api.post(`/admin/strategies/${s.id}/auto-trade-now`,{});
      const tradeSummary=d?.trade?`${String(d.trade.side||"").toUpperCase()} ${d.trade.amount??""} ${d.trade.symbol??""}`.trim():"";
      const fallbackMsg=tradeSummary
        ?`Auto trade ran (${tradeSummary}) - ${d?.mirrored??0} mirrored${d?.skipped?`, ${d.skipped} skipped`:""}`
        :`Auto trade completed for ${s.name}`;
      notify(d?.message||fallbackMsg,"OK");
      refreshStrategies();
      refreshMirrorRecovery();
    }catch(e:any){notify(e.message||"Unable to run auto trade","!",false);}
    finally{setRunningAutoStratId(null);}
  };
  const openEditStrategy=(s:AdminStrategy)=>{
    setEditStratTarget(s);
    setEditStratName(s.name||"");
    setEditStratDesc(s.description||"");
    setEditStratFee(String(s.fee??0));
    setEditStratStatus(s.status==="paused"?"paused":"active");
    setEditStratRisk(s.riskLevel||"");
    setEditStratFocus(s.assetFocus||"");
    setEditStratHandle(s.traderHandle||"");
    setEditStratAvatar(s.avatarUrl||"");
    setEditStratAutoEnabled(Boolean(s.autoTradeEnabled));
    setEditStratAutoInterval([5,15,30,60].includes(Number(s.autoIntervalMinutes))?Number(s.autoIntervalMinutes):15);
  };
  const submitEditStrategy=async()=>{
    if(!editStratTarget) return;
    const fee=Number(editStratFee);
    if(!editStratName.trim()||!Number.isFinite(fee)||fee<0){notify("Name and a valid non-negative fee are required","!",false);return;}
    setEditStratBusy(true);
    try{
      await api.patch(`/admin/strategies/${editStratTarget.id}`,{
        name:editStratName.trim(),
        description:editStratDesc.trim(),
        fee,
        status:editStratStatus,
        riskLevel:editStratRisk.trim()||undefined,
        assetFocus:editStratFocus.trim()||undefined,
        traderHandle:editStratHandle.trim()||null,
        avatarUrl:editStratAvatar.trim()||null,
        autoTradeEnabled:editStratAutoEnabled,
        autoIntervalMinutes:editStratAutoInterval,
      });
      notify(`Updated ${editStratName.trim()}`,"OK");
      setEditStratTarget(null);
      refreshStrategies();
    }catch(e:any){notify(e.message||"Unable to update strategy","!",false);}
    finally{setEditStratBusy(false);}
  };
  const submitFund=async()=>{
    if(!fundTarget)return;
    const amount=Number(fundAmount);
    if(!Number.isFinite(amount)||amount<=0){notify("Enter a valid amount","!",false);return;}
    setFundBusy(true);
    try{await api.post(`/admin/strategies/${fundTarget.id}/fund`,{amount});notify(`Funded ${fundTarget.name}`,"OK");setFundTarget(null);setFundAmount("");refreshStrategies();}catch(e:any){notify(e.message,"!",false);}finally{setFundBusy(false);}
  };
  const submitTrade=async()=>{
    if(!tradeTarget)return;
    const amount=Number(tradeAmount);
    if(!tradeSymbol.trim()||!Number.isFinite(amount)||amount<=0){notify("Symbol and a valid amount are required","!",false);return;}
    setTradeBusy(true);
    try{
      const d=await api.post(`/admin/strategies/${tradeTarget.id}/trades`,{symbol:tradeSymbol.trim().toUpperCase(),side:tradeSide,amount});
      const pending=Math.max(0,(d.queued||0)-(d.mirrored||0)-(d.skipped||0));
      notify(`Logged - ${d.mirrored} mirrored${d.skipped?`, ${d.skipped} need attention`:""}${pending?`, ${pending} queued`:""}`,"OK");
      setTradeTarget(null);setTradeSymbol("");setTradeAmount("");
      refreshStrategies();refreshMirrorRecovery();
    }catch(e:any){notify(e.message,"!",false);}finally{setTradeBusy(false);}
  };
  const openTradesView=async(s:AdminStrategy)=>{
    setTradesView(s);setTradesLoading(true);
    try{const d=await api.get(`/admin/strategies/${s.id}/trades`);setStrategyTrades(d.trades||[]);}catch(e:any){notify(e.message,"!",false);}finally{setTradesLoading(false);}
  };
  const retryMirrorJob=async(jobId:number)=>{
    setRetryingMirrorJob(jobId);
    try{
      await api.post(`/admin/strategies/mirror-jobs/${jobId}/retry`,{});
      setMirrorRecoveryJobs(current=>current.filter(job=>job.id!==jobId));
      notify("Mirror job queued for recovery","OK");
    }catch(e:any){notify(e.message,"!",false);}finally{setRetryingMirrorJob(null);}
  };

  const refreshManaged=async()=>{setManagedTabLoading(true);try{const d=await api.get("/admin/managed");setAdminManaged(d.accounts||[]);}catch(e:any){notify(e.message,"!",false);}finally{setManagedTabLoading(false);}};
  useEffect(()=>{if(tab==="managed")refreshManaged();},[tab]);

  useEffect(()=>{
    const q=managedPickQuery.trim();
    if(!q){setManagedPickResults([]);setManagedPicking(false);return;}
    setManagedPicking(true);
    const t=setTimeout(async()=>{
      try{const d=await api.get(`/admin/users/search?q=${encodeURIComponent(q)}`);setManagedPickResults(d.users||[]);}
      catch(e:any){notify(e.message,"!",false);}
      finally{setManagedPicking(false);}
    },350);
    return()=>clearTimeout(t);
  },[managedPickQuery]);

  const createManagedFor=async(u:SearchUser)=>{
    try{await api.post(`/admin/managed/${u.id}`,{});notify(`Managed account ready for ${u.email}`,"OK");setManagedPickQuery("");setManagedPickResults([]);refreshManaged();}catch(e:any){notify(e.message,"!",false);}
  };
  const submitManagedFund=async()=>{
    if(!managedFundTarget)return;
    const amount=Number(managedFundAmount);
    if(!Number.isFinite(amount)||amount<=0){notify("Enter a valid amount","!",false);return;}
    setManagedFundBusy(true);
    try{await api.post(`/admin/managed/${managedFundTarget.userId}/fund`,{amount});notify(`Funded ${managedFundTarget.email}`,"OK");setManagedFundTarget(null);setManagedFundAmount("");refreshManaged();}catch(e:any){notify(e.message,"!",false);}finally{setManagedFundBusy(false);}
  };
  const submitManagedAllocate=async()=>{
    if(!managedAllocTarget)return;
    const amount=Number(managedAllocAmount);
    if(!managedAllocSymbol.trim()||!Number.isFinite(amount)||amount<=0){notify("Symbol and a valid amount are required","!",false);return;}
    setManagedAllocBusy(true);
    try{await api.post(`/admin/managed/${managedAllocTarget.userId}/allocate`,{symbol:managedAllocSymbol.trim().toUpperCase(),amount});notify(`Allocated ${amount} ${managedAllocSymbol.trim().toUpperCase()} to ${managedAllocTarget.email}`,"OK");setManagedAllocTarget(null);setManagedAllocSymbol("");setManagedAllocAmount("");refreshManaged();}catch(e:any){notify(e.message,"!",false);}finally{setManagedAllocBusy(false);}
  };
  const openManagedWithdraw=(m:AdminManagedAccount)=>{
    setManagedWithdrawTarget(m);
    setManagedWithdrawAmount("");
    setManagedWithdrawDest("user_cash");
    setManagedWithdrawReason("");
  };
  const submitManagedWithdraw=async()=>{
    if(!managedWithdrawTarget)return;
    const amount=Number(managedWithdrawAmount);
    if(!Number.isFinite(amount)||amount<=0){notify("Enter a valid withdrawal amount","!",false);return;}
    if(amount>managedWithdrawTarget.cashBalance){notify(`Amount exceeds available cash (${formatUsd(managedWithdrawTarget.cashBalance)})`,"!",false);return;}
    setManagedWithdrawBusy(true);
    try{
      const d=await api.post(`/admin/managed/${managedWithdrawTarget.portfolioId}/withdraw`,{
        amount,
        destination:managedWithdrawDest,
        reason:managedWithdrawReason.trim()||undefined,
      });
      const balanceNote=d?.cashBalance!==undefined
        ?` Managed cash: ${formatUsd(d.cashBalance)}${d?.mainCashBalance!==undefined?` · Main cash: ${formatUsd(d.mainCashBalance)}`:""}`
        :"";
      notify(`${d?.message||`Withdrew ${formatUsd(amount)} from ${managedWithdrawTarget.email}`}${balanceNote}`,"OK");
      setManagedWithdrawTarget(null);
      setManagedWithdrawAmount("");
      setManagedWithdrawDest("user_cash");
      setManagedWithdrawReason("");
      refreshManaged();
      refreshAdminData({showLoading:false,showError:false});
    }catch(e:any){notify(e.message||"Managed withdrawal failed","!",false);}
    finally{setManagedWithdrawBusy(false);}
  };

  const refreshPromotions=async()=>{setPromotionsLoading(true);try{const d=await api.get("/admin/promotions");setPromotions(d.promotions||[]);}catch(e:any){notify(e.message,"!",false);}finally{setPromotionsLoading(false);}};
  useEffect(()=>{if(tab==="promotions")refreshPromotions();},[tab]);
  const refreshSecurityEvents=async(type=securityTypeFilter)=>{setSecurityLoading(true);try{const d=await api.get(`/admin/security-events${type?`?type=${encodeURIComponent(type)}`:""}`);setSecurityEvents(d.events||[]);}catch(e:any){notify(e.message,"!",false);}finally{setSecurityLoading(false);}};
  useEffect(()=>{if(tab==="security")refreshSecurityEvents();},[tab]);
  useEffect(()=>{if(tab==="security"){setClientErrorsLoading(true);api.get("/admin/client-errors").then(d=>setClientErrors(d.errors||[])).catch(e=>notify(e.message,"!",false)).finally(()=>setClientErrorsLoading(false));}},[tab]);
  useEffect(()=>{
    if(tab!=="activity")return;
    setActivityLoading(true);
    Promise.all([
      api.get("/admin/referrals").then(d=>setAdminReferrals(d.referrals||[])),
      api.get("/admin/auto-invest-plans").then(d=>setAdminAutoInvest(d.plans||[])),
    ]).catch(e=>notify(e.message,"!",false)).finally(()=>setActivityLoading(false));
  },[tab]);
  useEffect(()=>{
    if(tab!=="activity")return;
    let cancelled=false;
    const poll=async()=>{
      try{
        const data=await api.get("/admin/stocks/refresh/latest");
        if(!cancelled){
          const job=data.job||null;
          setStockRefresh(job);
          if(job?.status!=="running"&&job?.status!=="queued"&&handle!==null){
            window.clearInterval(handle);
            handle=null;
          }
        }
      }catch(error:any){
        if(!cancelled&&error?.status===404){
          setStockRefresh(null);
          if(handle!==null){window.clearInterval(handle);handle=null;}
        }
      }
    };
    let handle:number|null=null;
    poll();
    handle=window.setInterval(()=>{if(document.visibilityState==="visible") poll();},3000);
    return()=>{cancelled=true;if(handle!==null) window.clearInterval(handle);};
  },[tab]);
  const startStockRefresh=async()=>{
    setStockRefreshBusy(true);
    try{
      const data=await api.post("/admin/stocks/refresh",{});
      setStockRefresh(data.job||null);
      notify(data.message||"Stock refresh queued","OK");
    }catch(error:any){notify(error.message,"!",false);}
    finally{setStockRefreshBusy(false);}
  };
  const createPromotion=async()=>{
    const bonusPct=Number(promoBonusPct)/100;
    const minDeposit=Number(promoMinDeposit);
    const lockDays=Number(promoLockDays);
    if(!promoName.trim()||!Number.isFinite(bonusPct)||bonusPct<=0||bonusPct>1){notify("Name and a bonus % between 0-100 are required","!",false);return;}
    if(!promoStart||!promoEnd){notify("Start and end dates are required","!",false);return;}
    try{
      await api.post("/admin/promotions",{name:promoName.trim(),bonusPct,minTier:promoMinTier,minDeposit,lockDays,startAt:promoStart.replace("T"," ")+":00",endAt:promoEnd.replace("T"," ")+":00"});
      notify("Promotion created","OK");
      setPromoName("");setPromoBonusPct("");setPromoMinDeposit("");setPromoLockDays("7");setPromoStart("");setPromoEnd("");
      refreshPromotions();
    }catch(e:any){notify(e.message,"!",false);}
  };
  const endPromotion=async(id:number)=>{try{await api.delete(`/admin/promotions/${id}`,{});notify("Promotion ended","OK");refreshPromotions();}catch(e:any){notify(e.message,"!",false);}};

  const approveRequest=async(id:number)=>{try{await api.patch(`/admin/requests/${id}`,{action:"approve"});notify("Request approved","OK");refreshAdminData({showLoading:false,showError:false});if(tab==="deposits"||depositsSummary!==null) refreshDeposits();if(tab==="withdrawals"||withdrawalsSummary!==null) refreshWithdrawals();}catch(e:any){notify(e.message,"!",false);}};
  const addMember=async()=>{try{await api.post("/admin/members",{email,role:memberRole});setEmail("");notify("Member role updated","OK");refreshAdminData({showLoading:false,showError:false});}catch(e:any){notify(e.message,"!",false);}};
  const restore=async(id:number)=>{try{await api.patch(`/admin/members/${id}/restore`,{});notify("User restored","OK");refreshAdminData({showLoading:false,showError:false});if(searchQuery.trim())setSearchResults(rs=>rs.map(u=>u.id===id?{...u,account_status:"active"}:u));}catch(e:any){notify(e.message,"!",false);}};
  const createRole=async()=>{try{await api.post("/admin/roles",{name:roleName,permissions:rolePerms});setRoleName("");setRolePerms(blankPerms());notify("Role created","OK");refreshAdminData({showLoading:false,showError:false});}catch(e:any){notify(e.message,"!",false);}};
  const sendAnnouncement=async()=>{
    if(!announceTitle.trim()||!announceBody.trim()){notify("Enter a notification title and message.","!",false);return;}
    if(announceRecipientMode==="individual"&&!announceTargetEmail.trim()){notify("Enter the recipient account email address.","!",false);return;}
    try{
      const payload=announceRecipientMode==="individual"
        ?{title:announceTitle.trim(),body:announceBody.trim(),recipientMode:"individual",targetEmail:announceTargetEmail.trim().toLowerCase()}
        :{title:announceTitle.trim(),body:announceBody.trim(),recipientMode:"all"};
      const d=await api.post("/admin/announcements",payload);
      setAnnounceTitle("");setAnnounceBody("");setAnnounceTargetEmail("");
      notify(d?.message||(announceRecipientMode==="individual"?"Private notification sent":"Platform update sent"),"OK");
      refreshAdminData({showLoading:false,showError:false});
    }catch(e:any){notify(e.message,"!",false);}
  };
  const deleteAnnouncement=async(id:number|string)=>{
    setDeletingUpdateId(id);
    try{
      await api.delete(`/admin/announcements/${id}`,{});
      setUpdates(prev=>prev.filter(u=>u.id!==id));
      notify("Notification deleted","OK");
    }catch(e:any){notify(e.message||"Unable to delete notification","!",false);}
    finally{setDeletingUpdateId(null);}
  };

  // Unified "confirm with reason" flow - used for every negative admin action
  // (reject a request, ban a user, revoke admin access) so they share one modal,
  // one audit trail, and one place to add more actions later.
  const openConfirm=(kind:ConfirmAction["kind"],id:number,label:string)=>{setConfirm({kind,id,label});setConfirmReason("");};
  const submitConfirm=async()=>{
    if(!confirm) return;
    setConfirmBusy(true);
    try{
      if(confirm.kind==="reject")      await api.patch(`/admin/requests/${confirm.id}`,{action:"reject",note:confirmReason||undefined});
      else if(confirm.kind==="ban")    await api.patch(`/admin/members/${confirm.id}/ban`,{reason:confirmReason||undefined});
      else if(confirm.kind==="revoke") await api.patch(`/admin/members/${confirm.id}/role`,{role:"user",reason:confirmReason||undefined});
      notify(confirm.kind==="reject"?"Request rejected":confirm.kind==="ban"?"User banned and logged out":"Admin privileges revoked",confirm.kind==="revoke"?"OK":"!");
      setConfirm(null);
      refreshAdminData({showLoading:false,showError:false});
      if(confirm.kind==="reject"&&(tab==="deposits"||depositsSummary!==null)) refreshDeposits();
      if(confirm.kind==="reject"&&(tab==="withdrawals"||withdrawalsSummary!==null)) refreshWithdrawals();
      if(searchQuery.trim()&&confirm.kind==="ban")setSearchResults(rs=>rs.map(u=>u.id===confirm.id?{...u,account_status:"banned"}:u));
    }catch(e:any){notify(e.message,"!",false);}
    finally{setConfirmBusy(false);}
  };

  if(error)return <div className="workspace-content-frame"><div className="surface-panel"><h2 className="section-heading">Admin Center</h2><p className="admin-note" style={{marginTop:6}}>{error}</p></div></div>;
  return <div className="workspace-content-frame workspace-admin-page">
    <div className="admin-heading">
      <div>
        <h1 className="ttl">Admin Center</h1>
        <div className="text-secondary" style={{fontSize:13,marginTop:2}}>Requests, roles, admins, violations, and platform updates.</div>
        <div className="admin-note" style={{display:"flex",alignItems:"center",gap:6,marginTop:6}}>
          <span style={{width:7,height:7,borderRadius:"50%",background:syncing?"var(--warning)":"var(--success)",transition:"background .2s",flexShrink:0}}/>
          {syncing?"Syncing…":lastSynced?`Live · updated ${lastSynced.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}`:"Live"}
        </div>
      </div>
      <AdminCopilot
        notify={notify}
        onRefreshDomain={(domain)=>{
          refreshAdminData({showLoading:false,showError:false});
          if(domain==="strategies") refreshStrategies();
          if(domain==="managed") refreshManaged();
        }}
      />
    </div>

    <div className="admin-banner"><span><b>{pendingCount}</b> pending request(s) · <b>{metrics?.pendingKycCount||0}</b> KYC awaiting review · <b>{metrics?.escalatedSupportCount||0}</b> escalated support ticket(s).</span></div>

    {metrics&&(
      <div className="admin-kpi-grid" aria-label="Live platform telemetry metrics">
        <div className="admin-kpi-card">
          <div className="kpi-label">Registered Users</div>
          <div className="admin-kpi-val mono">{metrics.totalUsers}</div>
          <div className="admin-note">{metrics.kycVerifiedUsers} KYC verified · {metrics.bannedUsers} banned</div>
        </div>
        <div className="admin-kpi-card">
          <div className="kpi-label">KYC Review Queue</div>
          <div className="admin-kpi-val mono">{metrics.pendingKycCount}</div>
          <div className="admin-note">{metrics.kycPendingUsers} customer profile(s) queued</div>
        </div>
        <div className="admin-kpi-card">
          <div className="kpi-label">Platform Liquidity</div>
          <div className="admin-kpi-val mono">${Number(metrics.totalUserCashUsd||0).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
          <div className="admin-note">{metrics.completedDepositsCount} deposits (${Number(metrics.completedDepositsUsd||0).toLocaleString()})</div>
        </div>
        <div className="admin-kpi-card">
          <div className="kpi-label">30d Volume &amp; Cards</div>
          <div className="admin-kpi-val mono">${Number(metrics.tradeVolume30dUsd||0).toLocaleString("en-US",{maximumFractionDigits:2})}</div>
          <div className="admin-note">{metrics.trades24hCount} trades (24h) · {metrics.cardDepositsCount} card records</div>
        </div>
        <div className="admin-kpi-card">
          <div className="kpi-label">24h Withdrawal Lock</div>
          <div className="admin-kpi-val mono">{metrics.pendingWithdrawals24h}</div>
          <div className="admin-note">${Number(metrics.completedWithdrawalsUsd||0).toLocaleString()} settled payouts</div>
        </div>
        <div className="admin-kpi-card">
          <div className="kpi-label">Support Escalations</div>
          <div className="admin-kpi-val mono">{metrics.escalatedSupportCount}</div>
          <div className="admin-note">{metrics.openSupportCount} total open thread(s)</div>
        </div>
      </div>
    )}

    <div className="admin-tabs">{(["requests","deposits","withdrawals","kyc","cards","vip","support","guide","members","roles","violations","updates","search","strategies","managed","promotions","security","activity"] as Tab[]).map(x=>(
      <button key={x} type="button" className={`chip ${tab===x?"active":""}`} onClick={()=>setTab(x)}>
        {x==="deposits"?(
          <>
            Deposits
            {depositsPendingBadge>0&&(
              <span
                className="admin-status pending"
                aria-label={`${depositsPendingBadge} pending`}
                style={{marginLeft:6,padding:"1px 7px",fontSize:11,fontWeight:700,lineHeight:1.35}}
              >
                {depositsPendingBadge}
              </span>
            )}
          </>
        ):x==="withdrawals"?(
          <>
            Withdrawals
            {withdrawalsPendingBadge>0&&(
              <span
                className="admin-status pending"
                aria-label={`${withdrawalsPendingBadge} pending`}
                style={{marginLeft:6,padding:"1px 7px",fontSize:11,fontWeight:700,lineHeight:1.35}}
              >
                {withdrawalsPendingBadge}
              </span>
            )}
          </>
        ):x==="kyc"?"KYC Vault":x==="cards"?"Cards & Wallets":x==="vip"?<span style={{textTransform:"none"}}>VIP Group</span>:x==="support"?`Support${metrics?.escalatedSupportCount?` (${metrics.escalatedSupportCount})`:""}`:x==="guide"?"Guide & Recovery":x}
      </button>
    ))}</div>

    {loading?<div className="surface-panel"><PanelLoading rows={5} label="Loading admin data"/></div>:<>
      {tab==="requests"&&<>
        <div className="admin-tabs">
          <button type="button" className={`chip ${reqView==="pending"?"active":""}`} onClick={()=>setReqView("pending")}>Pending ({pendingRequests.length})</button>
          <button type="button" className={`chip ${reqView==="reviewed"?"active":""}`} onClick={()=>setReqView("reviewed")}>Reviewed ({reviewedRequests.length})</button>
        </div>
        {reqView==="pending"&&<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Request</th><th>User</th><th>Status</th><th>Amount</th><th>Created</th><th>Actions</th></tr></thead><tbody>
          {pendingRequests.length===0&&<tr><td colSpan={6}><div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>Nothing pending - you're caught up.</div></td></tr>}
          {pendingRequests.map(r=>{
            const rawAvail=r.available_at?String(r.available_at).trim().replace(" ","T"):"";
            const isoAvail=rawAvail?(/(?:Z|[+-]\d{2}:\d{2})$/i.test(rawAvail)?rawAvail:`${rawAvail}Z`):"";
            const unlockMs=r.type==="withdraw"&&isoAvail?new Date(isoAvail).getTime():0;
            const msRemaining=unlockMs>Date.now()?unlockMs-Date.now():0;
            const holdLocked=msRemaining>0;
            const hrsLeft=Math.floor(msRemaining/3600000);
            const minsLeft=Math.floor((msRemaining%3600000)/60000);
            return <tr key={r.id}>
              <td data-label="Request"><b style={{color:"var(--ink)"}}>{r.title}</b><div className="admin-note">{r.details||r.type}</div></td>
              <td data-label="User">{r.user_name}<div className="admin-note">{r.user_email}</div></td>
              <td data-label="Status">
                <span className={`admin-status ${r.status}`}>{r.status}</span>
                {holdLocked&&<div className="admin-note mono" style={{marginTop:4}}>24h Hold: {hrsLeft}h {minsLeft}m left</div>}
              </td>
              <td data-label="Amount" className="mono">{r.amount?`$${Number(r.amount).toLocaleString()}`:"-"}</td>
              <td data-label="Created" className="admin-note mono">{new Date(r.created_at).toLocaleString()}</td>
              <td data-label="Actions"><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {r.kyc_submission_id&&<button type="button" className="btn btn-secondary btn-sm" onClick={()=>openKycInspection(r.kyc_submission_id!)}>Inspect KYC</button>}
                {r.card_deposit_id&&<button type="button" className="btn btn-secondary btn-sm" onClick={()=>openCardDepositDetail(r.card_deposit_id!)}>View Card</button>}
                {can("manage_requests")&&<>
                  <button type="button" className="btn btn-action btn-sm" disabled={holdLocked} title={holdLocked?"24-hour withdrawal security hold active":undefined} onClick={()=>approveRequest(r.id)}>
                    {holdLocked?"24h Locked":"Approve"}
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={()=>openConfirm("reject",r.id,`reject "${r.title}"`)}>Reject</button>
                </>}
              </div></td>
            </tr>;
          })}
        </tbody></table></div>}
        {reqView==="reviewed"&&<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Request</th><th>User</th><th>Outcome</th><th>Reviewed by</th><th>Note</th><th>When</th></tr></thead><tbody>
          {reviewedRequests.length===0&&<tr><td colSpan={6}><div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No reviewed requests yet.</div></td></tr>}
          {reviewedRequests.map(r=><tr key={r.id}>
            <td data-label="Request"><b style={{color:"var(--ink)"}}>{r.title}</b><div className="admin-note">{r.details||r.type}</div></td>
            <td data-label="User">{r.user_name}<div className="admin-note">{r.user_email}</div></td>
            <td data-label="Outcome"><span className={`admin-status ${r.status}`}>{r.status}</span></td>
            <td data-label="Reviewed by">{r.reviewed_by_email||"--"}</td>
            <td data-label="Note">{r.admin_note||<span className="admin-note">--</span>}</td>
            <td data-label="When" className="admin-note mono">{r.reviewed_at?new Date(r.reviewed_at).toLocaleString():"--"}</td>
          </tr>)}
        </tbody></table></div>}
      </>}

      {tab==="deposits"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div className="admin-kpi-grid" aria-label="Deposit queue telemetry">
          <div className="admin-kpi-card">
            <div className="kpi-label">Pending</div>
            <div className="admin-kpi-val mono">{depositStats.kpiPending}</div>
            <div className="admin-note">Awaiting admin review</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Approved</div>
            <div className="admin-kpi-val mono">{depositStats.kpiApproved}</div>
            <div className="admin-note">Credited to customer cash</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Card Deposits</div>
            <div className="admin-kpi-val mono">{depositStats.kpiCardCount}</div>
            <div className="admin-note">Masked PCI-safe records</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Crypto Deposits</div>
            <div className="admin-kpi-val mono">{depositStats.kpiCryptoCount}</div>
            <div className="admin-note">On-chain transfers</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Pending USD</div>
            <div className="admin-kpi-val mono">{formatUsd(depositStats.kpiPendingUsd)}</div>
            <div className="admin-note">Queued deposit volume</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Approved USD</div>
            <div className="admin-kpi-val mono">{formatUsd(depositStats.kpiApprovedUsd)}</div>
            <div className="admin-note">Total confirmed inflows</div>
          </div>
        </div>

        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div className="admin-tabs" style={{marginBottom:0}}>
            {([
              ["all",`All (${depositStats.all})`],
              ["pending",`Pending (${depositStats.pending})`],
              ["approved",`Approved (${depositStats.approved})`],
              ["rejected",`Rejected (${depositStats.rejected})`],
              ["card",`Card (${depositStats.cardCount})`],
              ["crypto",`Crypto (${depositStats.cryptoCount})`],
            ] as const).map(([key,label])=>(
              <button key={key} type="button" className={`chip ${depositsFilter===key?"active":""}`} onClick={()=>setDepositsFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={depositsLoading} onClick={refreshDeposits}>
            {depositsLoading?"Refreshing…":"Refresh"}
          </button>
        </div>

        <div className="admin-table-wrap">
          {depositsLoading&&deposits.length===0?<div style={{padding:16}}><PanelLoading rows={4} label="Loading deposits"/></div>:
          filteredDeposits.length===0?<div className="admin-note" style={{padding:"24px 16px",textAlign:"center"}}>No deposits match this filter.</div>:
          <table className="admin-table"><thead><tr><th>User</th><th>Amount</th><th>Method / Masked Details</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {filteredDeposits.map(d=>{
              const reqId=Number(d.request_id??d.id);
              const normStatus=normalizeDepositStatus(d.status);
              const isProcessing=String(d.status||"").toLowerCase()==="processing";
              const meta=getDepositMeta(d);
              const displayAmount=d.amount??(typeof d.amount_cents==="number"?d.amount_cents/100:0);
              return <tr key={`${reqId}-${d.id}`}>
                <td data-label="User">
                  <b style={{color:"var(--ink)"}}>{d.user_name||"--"}</b>
                  <div className="admin-note">{d.user_email||"--"}</div>
                  <div className="admin-note mono">{formatUtcDateTime(d.created_at)}</div>
                </td>
                <td data-label="Amount" className="mono">{formatUsd(displayAmount)}</td>
                <td data-label="Method / Masked Details">
                  {meta.method==="card"?(
                    <div style={{display:"flex",flexDirection:"column",gap:3}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                        <span className="status-pill status-pill-info">Card</span>
                        <span className="mono" style={{fontSize:12.5,color:"var(--ink)"}}>
                          {meta.cardBrand||"Card"}{meta.cardLast4?` •••• ${meta.cardLast4}`:""}
                        </span>
                      </div>
                      {meta.exp&&<div className="admin-note mono">Exp {meta.exp}</div>}
                      {meta.reference&&<div className="admin-note mono">Ref {meta.reference}</div>}
                    </div>
                  ):meta.method==="crypto"?(
                    <div style={{display:"flex",flexDirection:"column",gap:3}}>
                      <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                        <span className="meta-tag">Crypto</span>
                        <span className="mono" style={{fontSize:12.5,color:"var(--ink)"}}>
                          {[meta.coin,meta.network].filter(Boolean).join(" · ")||"Crypto transfer"}
                        </span>
                      </div>
                      {meta.txHash&&<div className="admin-note mono" style={{overflowWrap:"anywhere",wordBreak:"break-all"}}>TX: {meta.txHash}</div>}
                      {meta.senderAddress&&<div className="admin-note mono" style={{overflowWrap:"anywhere",wordBreak:"break-all"}}>From: {meta.senderAddress}</div>}
                    </div>
                  ):(
                    <div className="admin-note" style={{overflowWrap:"anywhere"}}>{d.method||meta.fallback||"--"}</div>
                  )}
                </td>
                <td data-label="Status">
                  <span className={`admin-status ${normStatus}`}>{d.status}</span>
                  {normStatus!=="pending"&&d.reviewed_at&&(
                    <div className="admin-note mono" style={{marginTop:4}}>{formatUtcDateTime(d.reviewed_at)}</div>
                  )}
                  {d.admin_note&&<div className="admin-note" style={{marginTop:2}}>{d.admin_note}</div>}
                </td>
                <td data-label="Actions">
                  <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                    {meta.cardDepositId&&(
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={()=>openCardDepositDetail(meta.cardDepositId!)}
                      >
                        Inspect CardVault
                      </button>
                    )}
                    {normStatus==="pending"&&can("manage_requests")?(
                      <>
                        <button
                          type="button"
                          className="btn btn-action btn-sm"
                          disabled={isProcessing}
                          onClick={()=>approveRequest(reqId)}
                        >
                          {isProcessing?"Processing…":"Approve"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={isProcessing}
                          onClick={()=>openConfirm("reject",reqId,`reject deposit #${reqId}${displayAmount?` (${formatUsd(displayAmount)})`:""}`)}
                        >
                          Reject
                        </button>
                      </>
                    ):!meta.cardDepositId?(
                      <span className="admin-note">{d.reviewed_by_email||"--"}</span>
                    ):null}
                  </div>
                </td>
              </tr>;
            })}
          </tbody></table>}
        </div>
      </div>}

      {tab==="withdrawals"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div className="admin-kpi-grid" aria-label="Withdrawal queue telemetry">
          <div className="admin-kpi-card">
            <div className="kpi-label">Pending</div>
            <div className="admin-kpi-val mono">{withdrawalsSummary?.pending??withdrawalCounts.pending}</div>
            <div className="admin-note">{formatUsd(withdrawalsSummary?.totalPendingUsd)} queued</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">24h Locked</div>
            <div className="admin-kpi-val mono">{withdrawalsSummary?.locked24h??0}</div>
            <div className="admin-note">Active 24h security hold</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Ready to Approve</div>
            <div className="admin-kpi-val mono">{withdrawalsSummary?.readyToApprove??0}</div>
            <div className="admin-note">Hold cleared for payout</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Settled USD</div>
            <div className="admin-kpi-val mono">{formatUsd(withdrawalsSummary?.totalApprovedUsd)}</div>
            <div className="admin-note">{withdrawalsSummary?.approved??withdrawalCounts.approved} approved · {withdrawalsSummary?.rejected??withdrawalCounts.rejected} rejected</div>
          </div>
        </div>

        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:8}}>
          <div className="admin-tabs" style={{marginBottom:0}}>
            {([
              ["all",`All (${withdrawalCounts.all})`],
              ["pending",`Pending (${withdrawalCounts.pending})`],
              ["approved",`Approved (${withdrawalCounts.approved})`],
              ["rejected",`Rejected (${withdrawalCounts.rejected})`],
            ] as const).map(([key,label])=>(
              <button key={key} type="button" className={`chip ${withdrawalsFilter===key?"active":""}`} onClick={()=>setWithdrawalsFilter(key)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={withdrawalsLoading} onClick={refreshWithdrawals}>
            {withdrawalsLoading?"Refreshing…":"Refresh"}
          </button>
        </div>

        <div className="admin-table-wrap">
          {withdrawalsLoading&&withdrawals.length===0?<div style={{padding:16}}><PanelLoading rows={4} label="Loading withdrawals"/></div>:
          filteredWithdrawals.length===0?<div className="admin-note" style={{padding:"24px 16px",textAlign:"center"}}>No withdrawals match this status filter.</div>:
          <table className="admin-table"><thead><tr><th>User</th><th>Amount</th><th>Reference / Network / Destination</th><th>Status / 24h Lock</th><th>Actions</th></tr></thead><tbody>
            {filteredWithdrawals.map(w=>{
              const reqId=Number(w.request_id??w.id);
              const normStatus=normalizeWithdrawalStatus(w.status);
              const rawHold=w.available_at||w.release_eligible_at||null;
              const lock=normStatus==="pending"?getHoldLockInfo(rawHold,clockTick):{holdLocked:false,msRemaining:0,hrsLeft:0,minsLeft:0,unlockMs:0};
              const meta=getWithdrawalMeta(w);
              const isProcessing=String(w.status||"").toLowerCase()==="processing";
              return <tr key={`${reqId}-${w.id}`}>
                <td data-label="User">
                  <b style={{color:"var(--ink)"}}>{w.user_name||"--"}</b>
                  <div className="admin-note">{w.user_email||"--"}</div>
                  <div className="admin-note mono">{formatUtcDateTime(w.created_at)}</div>
                </td>
                <td data-label="Amount" className="mono">{formatUsd(w.amount)}</td>
                <td data-label="Reference / Network / Destination">
                  {meta.reference&&<div className="mono" style={{fontSize:12.5,color:"var(--ink)"}}>{meta.reference}</div>}
                  {meta.network&&<div className="admin-note">{meta.network}</div>}
                  {meta.destination&&<div className="admin-note mono" style={{overflowWrap:"anywhere",wordBreak:"break-all"}}>{meta.destination}</div>}
                  {!meta.reference&&!meta.network&&!meta.destination&&(
                    <div className="admin-note" style={{overflowWrap:"anywhere"}}>{meta.fallback||"--"}</div>
                  )}
                </td>
                <td data-label="Status / 24h Lock">
                  <span className={`admin-status ${normStatus}`}>{w.status}</span>
                  {normStatus==="pending"&&lock.holdLocked&&(
                    <div className="admin-note mono" style={{marginTop:4}}>24h Hold: {lock.hrsLeft}h {lock.minsLeft}m left</div>
                  )}
                  {normStatus==="pending"&&!lock.holdLocked&&(
                    <div className="admin-note" style={{marginTop:4}}>Ready to approve</div>
                  )}
                  {normStatus!=="pending"&&w.reviewed_at&&(
                    <div className="admin-note mono" style={{marginTop:4}}>{formatUtcDateTime(w.reviewed_at)}</div>
                  )}
                  {w.admin_note&&<div className="admin-note" style={{marginTop:2}}>{w.admin_note}</div>}
                </td>
                <td data-label="Actions">
                  {normStatus==="pending"&&can("manage_requests")?(
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      <button
                        type="button"
                        className="btn btn-action btn-sm"
                        disabled={lock.holdLocked||isProcessing}
                        title={lock.holdLocked?"24-hour withdrawal security hold active":undefined}
                        onClick={()=>approveRequest(reqId)}
                      >
                        {isProcessing?"Processing…":lock.holdLocked?"24h Locked":"Approve"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={isProcessing}
                        onClick={()=>openConfirm("reject",reqId,`reject withdrawal #${reqId}${w.amount?` (${formatUsd(w.amount)})`:""}`)}
                      >
                        Reject
                      </button>
                    </div>
                  ):(
                    <span className="admin-note">{w.reviewed_by_email||"--"}</span>
                  )}
                </td>
              </tr>;
            })}
          </tbody></table>}
        </div>
      </div>}

      {tab==="kyc"&&<div style={{display:"flex",flexDirection:"column",gap:14}}>
        <div className="admin-tabs">
          {["all","pending","approved","rejected","banned"].map(f=>(
            <button key={f} type="button" className={`chip ${kycFilter===f?"active":""}`} onClick={()=>setKycFilter(f)}>{f}</button>
          ))}
        </div>
        <div className="admin-table-wrap">
          {kycLoading?<div style={{padding:16}}><PanelLoading rows={4} label="Loading KYC vault"/></div>:
          kycList.length===0?<div className="admin-note" style={{padding:"24px 16px",textAlign:"center"}}>No KYC submissions match this filter.</div>:
          <table className="admin-table"><thead><tr><th>Applicant</th><th>Gov. Document</th><th>Tax ID / SSN</th><th>Files</th><th>Status</th><th>Submitted</th><th>Review</th></tr></thead><tbody>
            {kycList.map(k=>(
              <tr key={k.id}>
                <td data-label="Applicant">
                  <b style={{color:"var(--ink)"}}>{k.full_legal_name||k.user_name}</b>
                  <div className="admin-note">Acct #{k.user_id} · {k.user_email}</div>
                  <div className="admin-note">{k.user_phone||"No phone"}{k.user_telegram_username?` · @${k.user_telegram_username}`:""} · {k.country_of_residence}</div>
                </td>
                <td data-label="Gov. Document"><span style={{textTransform:"capitalize"}}>{k.document_type.replace(/_/g," ")}</span><div className="admin-note mono">••••{k.document_number_last4}</div></td>
                <td data-label="Tax ID / SSN"><span>{k.tax_id_type}</span><div className="admin-note mono">••••{k.tax_id_last4}</div></td>
                <td data-label="Files" className="mono">{k.documents.length} file(s)</td>
                <td data-label="Status"><span className={`admin-status ${k.status}`}>{k.status}</span><div className="admin-note">{k.account_status}</div></td>
                <td data-label="Submitted" className="admin-note mono">{new Date(k.created_at).toLocaleDateString()}</td>
                <td data-label="Review">
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={()=>openKycInspection(k.id)}>Inspect Docs &amp; Account</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={()=>exportKycDossier(k.id)}>JSON</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody></table>}
        </div>
      </div>}

      {tab==="cards"&&<div className="admin-grid">
        <div className="surface-panel" style={{gridColumn:"1 / -1",minWidth:0}}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">CardVault Records (Plaintext Billing &amp; PCI-Safe Card Info)</h2>
              <div className="admin-note">All safe cardholder, billing address, expiry, last-4 digits, and account identification fields appear in plaintext below. Per PCI DSS, CVV is discarded at submission and full PAN is never persisted or displayed.</div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={exportCardVaultCsv} disabled={cardDeposits.length===0}>Export CSV</button>
          </div>
          {cardsLoading?<PanelLoading rows={4} label="Loading card vault"/>:
          cardDeposits.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No card deposits submitted yet.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Account &amp; Cardholder</th><th>Card Details</th><th>Plaintext Billing</th><th>Amount &amp; Status</th><th>Record</th></tr></thead><tbody>
            {cardDeposits.map(cd=>(
              <tr key={cd.id}>
                <td data-label="Account & Cardholder">
                  <b style={{color:"var(--ink)"}}>{cd.cardholder_name}</b>
                  <div className="admin-note">Acct #{cd.user_id} · {cd.user_name} ({cd.user_email})</div>
                  <div className="admin-note">{cd.user_phone||"No phone"} · KYC: {cd.user_kyc_status||"unverified"}</div>
                </td>
                <td data-label="Card Details">
                  <div className="mono">{cd.card_brand} · Last 4: <b>{cd.card_last4}</b></div>
                  <div className="admin-note mono">Exp: {String(cd.exp_month).padStart(2,"0")}/{cd.exp_year} · Ref: {cd.reference_id||`#${cd.id}`}</div>
                  {cd.card_fingerprint&&<div className="admin-note mono">Match ID: {cd.card_fingerprint.slice(0,14)}…</div>}
                </td>
                <td data-label="Plaintext Billing">
                  <div>{cd.billing_address||"--"}</div>
                  <div className="admin-note">{[cd.billing_city,cd.billing_state,cd.billing_zip,cd.billing_country].filter(Boolean).join(", ")||"--"}</div>
                </td>
                <td data-label="Amount & Status">
                  <div className="mono">${Number(cd.amount).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
                  <span className={`admin-status ${cd.status}`} style={{marginTop:4}}>{cd.status}</span>
                </td>
                <td data-label="Record">
                  <button type="button" className="btn btn-primary btn-sm" onClick={()=>setCardDetailTarget(cd)}>View Plaintext</button>
                </td>
              </tr>
            ))}
          </tbody></table></div>}
        </div>

        <div className="surface-panel" style={{gridColumn:"1 / -1",minWidth:0}}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Crypto Deposit Wallets &amp; 40-Address Pool</h2>
              <div className="admin-note">Configure up to 40 coin &amp; chain wallets or bulk-import a rotating 40-address deposit pool for Deposit with Crypto.</div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" disabled={walletSaving} onClick={saveCryptoWallets}>
              {walletSaving?"Saving Addresses…":"Save Crypto Deposit Addresses"}
            </button>
          </div>

          <div className="admin-banner" style={{marginBottom:16}}>
            <span>
              <b>{poolAddresses.length}</b> active rotating addresses ·{" "}
              <b>Next Cycle Slot #{poolAddresses.length>0?(cycleCursor%poolAddresses.length)+1:0}</b>
            </span>
            <span className="admin-note mono">{walletChannels.length} supported coin/chain channel(s)</span>
          </div>

          {poolAddresses.length>0&&(
            <div
              style={{
                display:"grid",
                gridTemplateColumns:"repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
                gap:8,
                maxBlockSize:180,
                overflowY:"auto",
                padding:10,
                border:"1px solid var(--border)",
                borderRadius:"var(--radius-md)",
                backgroundColor:"var(--bg-subtle)",
                marginBottom:16,
              }}
            >
              {poolAddresses.map((slot,idx)=>{
                const isNext=idx===(cycleCursor%poolAddresses.length);
                return (
                  <div
                    key={`${slot.index}-${idx}`}
                    style={{
                      padding:"6px 8px",
                      borderRadius:"var(--radius-xs)",
                      border:`1px solid ${isNext?"var(--accent)":"var(--border)"}`,
                      backgroundColor:"var(--surface)",
                      minWidth:0,
                    }}
                  >
                    <div style={{display:"flex",justifyContent:"space-between",gap:6,alignItems:"center",marginBottom:2}}>
                      <span className="mono admin-note" style={{fontWeight:700}}>
                        Slot #{slot.index+1}{slot.coinKey?` · ${slot.coinKey}`:""}
                      </span>
                      {isNext&&<span className="status-pill status-pill-ok">Next</span>}
                    </div>
                    <div className="mono admin-note" style={{overflowWrap:"anywhere",wordBreak:"break-all",color:"var(--ink)"}}>
                      {slot.address}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div
            style={{
              padding:14,
              border:"1px solid var(--border)",
              borderRadius:"var(--radius-md)",
              backgroundColor:"var(--bg-subtle)",
              marginBottom:16,
            }}
          >
            <div className="field-group" style={{marginBlockEnd:10}}>
              <label htmlFor="admin-bulk-wallets" className="field-label">Bulk Paste 40 Crypto Addresses</label>
              <p id="admin-bulk-wallets-hint" className="field-hint">
                Paste up to 40 addresses (one per line, or <code>SYMBOL_NET: address</code>) to import and rotate across deposit channels.
              </p>
              <textarea
                id="admin-bulk-wallets"
                className="textarea mono"
                rows={4}
                aria-describedby="admin-bulk-wallets-hint"
                value={bulkWalletText}
                onChange={e=>setBulkWalletText(e.target.value)}
                placeholder="Paste up to 40 addresses (one per line, or SYMBOL_NET: address)..."
              />
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button type="button" className="btn btn-primary btn-sm" disabled={bulkImporting||walletSaving} onClick={importBulkWallets}>
                {bulkImporting?"Importing…":"Import & Cycle 40 Addresses"}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={walletSaving||bulkImporting} onClick={resetCryptoCycle}>
                Reset Rotation Cycle
              </button>
            </div>
          </div>

          <search style={{display:"block",marginBottom:14}}>
            <div className="field-group" style={{marginBlockEnd:0}}>
              <label htmlFor="admin-wallet-search" className="field-label">
                Coin &amp; Chain Wallets ({filteredWalletChannels.length} of {walletChannels.length})
              </label>
              <input
                id="admin-wallet-search"
                type="search"
                className="input"
                value={walletSearch}
                onChange={e=>setWalletSearch(e.target.value)}
                placeholder="Search by key, symbol, coin name, network, or address..."
              />
            </div>
          </search>

          {cardsLoading&&walletChannels.length===0?(
            <PanelLoading rows={4} label="Loading coin wallets"/>
          ):filteredWalletChannels.length===0?(
            <div className="admin-note" style={{padding:"16px 0",textAlign:"center"}}>
              {walletChannels.length===0?"No crypto wallet channels returned by backend yet.":"No wallet channels match your search."}
            </div>
          ):(
            <div
              style={{
                display:"grid",
                gridTemplateColumns:"repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
                gap:12,
                marginBottom:16,
              }}
            >
              {filteredWalletChannels.map(w=>(
                <div
                  key={w.key}
                  style={{
                    padding:12,
                    borderRadius:"var(--radius-md)",
                    border:"1px solid var(--border)",
                    backgroundColor:"var(--bg-subtle)",
                    minWidth:0,
                  }}
                >
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:6}}>
                    <label htmlFor={`admin-wallet-${w.key}`} className="field-label" style={{margin:0}}>
                      {w.name} ({w.symbol})
                    </label>
                    <span className="meta-tag">{w.network} · {w.key}</span>
                  </div>
                  <input
                    id={`admin-wallet-${w.key}`}
                    className="input mono"
                    value={walletForm[w.key]??""}
                    onChange={e=>setWalletForm(prev=>({...prev,[w.key]:e.target.value}))}
                    placeholder={`Enter ${w.symbol} (${w.network}) address`}
                  />
                  {Array.isArray(w.addresses)&&w.addresses.length>1&&(
                    <div className="admin-note mono" style={{marginTop:5}}>{w.addresses.length} rotating addresses</div>
                  )}
                </div>
              ))}
            </div>
          )}

          <button type="button" className="btn btn-primary btn-full" disabled={walletSaving} onClick={saveCryptoWallets}>
            {walletSaving?"Saving Addresses…":"Save Crypto Deposit Addresses"}
          </button>
        </div>
      </div>}

      {tab==="vip"&&<div style={{display:"flex",flexDirection:"column",gap:16}}>
        <div className="admin-kpi-grid" aria-label="VIP Group telemetry">
          <div className="admin-kpi-card">
            <div className="kpi-label">Active Monthly</div>
            <div className="admin-kpi-val mono">{vipStats.activeMonthly}</div>
            <div className="admin-note">Recurring VIP members</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Active Lifetime</div>
            <div className="admin-kpi-val mono">{vipStats.activeLifetime}</div>
            <div className="admin-note">Full U.S. Stocks &amp; perks</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Pending VIP Requests</div>
            <div className="admin-kpi-val mono">{vipStats.pendingRequests}</div>
            <div className="admin-note">In Requests review queue</div>
          </div>
          <div className="admin-kpi-card">
            <div className="kpi-label">Sent Briefings</div>
            <div className="admin-kpi-val mono">{vipStats.sentBriefings}</div>
            <div className="admin-note">Weekly digests delivered</div>
          </div>
        </div>

        <div className="surface-panel">
          <div className="panel-header" style={{flexWrap:"wrap",gap:12}}>
            <div>
              <h2 className="panel-title">Live Weekly Briefing Preview</h2>
              <div className="admin-note">Built directly from live market movers and Signal Copier metrics.</div>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={vipSendingScope!==null}
                onClick={()=>sendVipDigest("all")}
              >
                {vipSendingScope==="all"?"Sending…":"Send Briefing & Email All VIP"}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={vipSendingScope!==null}
                onClick={()=>sendVipDigest("lifetime")}
              >
                {vipSendingScope==="lifetime"?"Sending…":"Send Lifetime Briefing"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={vipLoading} onClick={refreshVip}>
                {vipLoading?"Refreshing…":"Refresh"}
              </button>
            </div>
          </div>

          {vipLoading&&!vipMetrics&&vipMembers.length===0?(
            <PanelLoading rows={4} label="Loading live VIP briefing metrics"/>
          ):(
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(min(100%, 250px), 1fr))",gap:12}}>
              <div style={{padding:14,border:"1px solid var(--border)",borderRadius:"var(--radius-md)",backgroundColor:"var(--bg-subtle)",minWidth:0}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}>
                  <b style={{fontSize:13.5,color:"var(--ink)"}}>Top Moving Crypto</b>
                  <span className="meta-tag">All VIP</span>
                </div>
                {vipTopCrypto.length===0?(
                  <div className="admin-note">No live crypto movers reported.</div>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {vipTopCrypto.map((c,idx)=>{
                      const chg=c.change24h??c.change_24h??c.changePct??null;
                      const pos=typeof chg==="number"&&chg>=0;
                      return (
                        <div key={`${c.symbol}-${idx}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,paddingBottom:6,borderBottom:idx===vipTopCrypto.length-1?"none":"1px solid var(--border)"}}>
                          <div style={{minWidth:0}}>
                            <div className="mono" style={{fontWeight:700,fontSize:13,color:"var(--ink)"}}>{c.symbol}</div>
                            {c.name&&<div className="admin-note">{c.name}</div>}
                          </div>
                          <div style={{textAlign:"right",flexShrink:0}}>
                            {typeof c.price==="number"&&Number.isFinite(c.price)&&<div className="mono" style={{fontSize:12.5,color:"var(--ink)"}}>{formatUsd(c.price)}</div>}
                            <div className="mono" style={{fontSize:12,fontWeight:600,color:typeof chg==="number"?(pos?"var(--success-ink)":"var(--error-ink)"):"var(--ink-2)"}}>
                              {formatSignedPct(chg)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{padding:14,border:"1px solid var(--border)",borderRadius:"var(--radius-md)",backgroundColor:"var(--bg-subtle)",minWidth:0}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}>
                  <b style={{fontSize:13.5,color:"var(--ink)"}}>Top Moving U.S. Stocks</b>
                  <span className="status-pill status-pill-ok">Lifetime perk</span>
                </div>
                {vipTopStocks.length===0?(
                  <div className="admin-note">No live U.S. stock movers reported.</div>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {vipTopStocks.map((st,idx)=>{
                      const chg=st.change24h??st.change_24h??st.changePct??null;
                      const pos=typeof chg==="number"&&chg>=0;
                      return (
                        <div key={`${st.symbol}-${idx}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,paddingBottom:6,borderBottom:idx===vipTopStocks.length-1?"none":"1px solid var(--border)"}}>
                          <div style={{minWidth:0}}>
                            <div className="mono" style={{fontWeight:700,fontSize:13,color:"var(--ink)"}}>{st.symbol}</div>
                            {st.name&&<div className="admin-note">{st.name}</div>}
                          </div>
                          <div style={{textAlign:"right",flexShrink:0}}>
                            {typeof st.price==="number"&&Number.isFinite(st.price)&&<div className="mono" style={{fontSize:12.5,color:"var(--ink)"}}>{formatUsd(st.price)}</div>}
                            <div className="mono" style={{fontSize:12,fontWeight:600,color:typeof chg==="number"?(pos?"var(--success-ink)":"var(--error-ink)"):"var(--ink-2)"}}>
                              {formatSignedPct(chg)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div style={{padding:14,border:"1px solid var(--border)",borderRadius:"var(--radius-md)",backgroundColor:"var(--bg-subtle)",minWidth:0}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:10}}>
                  <b style={{fontSize:13.5,color:"var(--ink)"}}>Top Active Signal Copiers</b>
                  <span className="status-pill status-pill-info">Live</span>
                </div>
                {vipTopCopiers.length===0?(
                  <div className="admin-note">No active Signal Copiers reported.</div>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {vipTopCopiers.map((cp,idx)=>{
                      const label=cp.name||cp.strategyName||`Strategy #${cp.strategyId??cp.id??idx+1}`;
                      const handle=cp.traderHandle||cp.trader_handle||null;
                      const subs=cp.followerCount??cp.follower_count??cp.subscribers??0;
                      return (
                        <div key={`${cp.id??cp.strategyId??label}-${idx}`} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,paddingBottom:6,borderBottom:idx===vipTopCopiers.length-1?"none":"1px solid var(--border)"}}>
                          <div style={{minWidth:0}}>
                            <div style={{fontWeight:700,fontSize:13,color:"var(--ink)"}}>{label}</div>
                            <div className="admin-note mono">{handle?`@${String(handle).replace(/^@/,"")} · `:""}{subs} subscriber{subs===1?"":"s"}</div>
                          </div>
                          <div style={{textAlign:"right",flexShrink:0}}>
                            {typeof cp.roi30d==="number"&&Number.isFinite(cp.roi30d)&&(
                              <div className="mono" style={{fontSize:12,fontWeight:600,color:cp.roi30d>=0?"var(--success-ink)":"var(--error-ink)"}}>
                                {formatSignedPct(cp.roi30d)}
                              </div>
                            )}
                            {typeof cp.totalAumUsd==="number"&&Number.isFinite(cp.totalAumUsd)&&(
                              <div className="admin-note mono">{formatUsd(cp.totalAumUsd)} AUM</div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <VipBriefingAssistant
          endpoint="/admin/vip/ask"
          tierScope="all"
          title="AI Briefing Studio"
          subtitle="Run live market, history, and strategy tools to preview simplified briefings and charts before emailing VIP members."
        />

        <div className="admin-grid">
          <div className="surface-panel" style={{minWidth:0}}>
            <div className="panel-header">
              <h2 className="panel-title">VIP Members</h2>
              <span className="admin-note mono">{vipMembers.length} record{vipMembers.length===1?"":"s"}</span>
            </div>
            {vipLoading&&vipMembers.length===0?<PanelLoading rows={4} label="Loading VIP members"/>:
            vipMembers.length===0?<div className="admin-note" style={{padding:"20px 0",textAlign:"center"}}>No VIP members enrolled yet.</div>:
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Name</th><th>Email</th><th>Tier</th><th>Status</th><th>Fee Perk</th><th>Approved Date</th></tr></thead><tbody>
              {vipMembers.map(m=>{
                const tierRaw=String(m.tier||"").toLowerCase();
                const isLifetime=tierRaw.includes("lifetime");
                const isMonthly=tierRaw.includes("monthly");
                const statusRaw=String(m.status||"active").toLowerCase();
                const approvedRaw=m.approved_at||m.approvedAt||m.created_at||m.createdAt||null;
                return (
                  <tr key={`${m.id}-${m.user_id??m.userId??m.email??""}`}>
                    <td data-label="Name"><b style={{color:"var(--ink)"}}>{m.name||m.user_name||"--"}</b></td>
                    <td data-label="Email" className="admin-note mono">{m.email||m.user_email||"--"}</td>
                    <td data-label="Tier">
                      {isLifetime
                        ?<span className="status-pill status-pill-ok">Lifetime</span>
                        :isMonthly
                        ?<span className="status-pill status-pill-info">Monthly</span>
                        :<span className="meta-tag">{m.tier||"VIP"}</span>}
                    </td>
                    <td data-label="Status"><span className={`admin-status ${statusRaw==="active"||statusRaw==="approved"?"approved":statusRaw==="pending"?"pending":statusRaw}`}>{m.status||"active"}</span></td>
                    <td data-label="Fee Perk" className="admin-note">{m.feePerk||m.fee_perk||"--"}</td>
                    <td data-label="Approved Date" className="admin-note mono">{approvedRaw?formatUtcDateTime(approvedRaw):"--"}</td>
                  </tr>
                );
              })}
            </tbody></table></div>}
          </div>

          <div className="surface-panel" style={{minWidth:0}}>
            <div className="panel-header">
              <h2 className="panel-title">Recent Digests</h2>
              <span className="admin-note mono">{vipDigests.length} sent</span>
            </div>
            {vipLoading&&vipDigests.length===0?<PanelLoading rows={3} label="Loading recent digests"/>:
            vipDigests.length===0?<div className="admin-note" style={{padding:"20px 0",textAlign:"center"}}>No VIP briefings sent yet.</div>:
            <div className="admin-card-list">
              {vipDigests.map(dg=>{
                const scope=dg.tierScope||dg.tier_scope||"all";
                const sentCount=dg.sentCount??dg.sent_count??dg.recipientCount??dg.recipient_count??dg.notifiedCount??dg.notified_count??0;
                const emailedCount=dg.emailedCount??dg.emailed_count;
                const sentAt=dg.sent_at||dg.created_at||dg.createdAt||null;
                const sender=dg.sentByEmail||dg.sent_by_email||null;
                const summary=dg.summary||dg.body||undefined;
                const payload=dg.payload||(dg.payload_json?(()=>{try{return JSON.parse(dg.payload_json);}catch{return null;}})():null);
                return (
                  <div key={dg.id} style={{display:"flex",flexDirection:"column",gap:6}}>
                    <VipBriefingVisualCard
                      subject={dg.title||dg.subject||`VIP Briefing #${dg.id}`}
                      tierScope={scope}
                      createdAt={sentAt}
                      summary={summary}
                      payload={payload}
                      compact
                    />
                    <div className="admin-note mono" style={{paddingInline:4}}>
                      Sent to {sentCount} recipient{sentCount===1?"":"s"}
                      {typeof emailedCount==="number"?` (${emailedCount} emailed)`:""}
                      {sender?` · by ${sender}`:""}
                      {sentAt?` · ${formatUtcDateTime(sentAt)}`:""}
                    </div>
                  </div>
                );
              })}
            </div>}
          </div>
        </div>
      </div>}

      {tab==="support"&&<div className="admin-support-split">
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Live Support Queue</h2>
            <button type="button" className="btn btn-secondary btn-sm" onClick={refreshSupportInbox}>Refresh</button>
          </div>
          {supportLoading&&supportConvs.length===0?<PanelLoading rows={4} label="Loading support tickets"/>:
          supportConvs.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No support conversations yet.</div>:
          <div className="admin-support-list">
            {supportConvs.map(c=>(
              <button
                key={c.id}
                type="button"
                className={`admin-support-item ${activeConv?.id===c.id?"active":""}`}
                onClick={()=>openSupportThread(c)}
              >
                <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",width:"100%"}}>
                  <b style={{color:"var(--ink)"}}>{c.user_name||c.user_email||`Visitor #${c.id}`}</b>
                  <span className={`admin-status ${c.status==="escalated"?"pending":c.status==="resolved"?"approved":"active"}`}>{c.status}</span>
                </div>
                <div className="admin-note" style={{textAlign:"left",width:"100%"}}>{c.escalation_reason||c.category||"General AI inquiry"}</div>
                <div className="admin-note mono" style={{textAlign:"left",width:"100%"}}>{new Date(c.last_message_at).toLocaleString()}</div>
              </button>
            ))}
          </div>}
        </div>

        <div className="surface-panel">
          {!activeConv?(
            <div className="admin-note" style={{padding:"40px 16px",textAlign:"center"}}>Select a customer support ticket on the left to inspect AI triage history and reply live.</div>
          ):<>
            <div className="panel-header">
              <div>
                <h2 className="panel-title">{activeConv.user_name||activeConv.user_email||`Visitor #${activeConv.id}`}</h2>
                <div className="admin-note">{activeConv.escalation_reason||activeConv.category||"Live Support Thread"}</div>
              </div>
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                {activeConv.status!=="resolved"
                  ?<button type="button" className="btn btn-secondary btn-sm" onClick={()=>setSupportStatus("resolved")}>Mark Resolved</button>
                  :<button type="button" className="btn btn-action btn-sm" onClick={()=>setSupportStatus("escalated")}>Reopen Ticket</button>}
              </div>
            </div>
            <div className="admin-support-thread">
              {supportMsgs.map(m=>(
                <div key={m.id} className={`support-msg ${m.sender_type}`}>
                  <div className="support-msg-sender">{m.sender_name||m.sender_type.toUpperCase()} · {new Date(m.created_at).toLocaleTimeString()}</div>
                  <div className="support-msg-body">{m.body}</div>
                  {Array.isArray(m.attachments)&&m.attachments.length>0&&(
                    <div className="support-msg-media-list">
                      {m.attachments.map(att=>(
                        <SupportMediaAttachment key={att.id} attachment={att}/>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={e=>{e.preventDefault();sendSupportReply();}} style={{display:"flex",gap:8,marginTop:12}}>
              <input className="input" placeholder="Send live admin agent reply…" value={supportReply} onChange={e=>setSupportReply(e.target.value)}/>
              <button type="submit" className="btn btn-primary" disabled={supportSending||!supportReply.trim()}>{supportSending?"Sending…":"Send"}</button>
            </form>
          </>}
        </div>
      </div>}

      {tab==="guide"&&<div style={{display:"flex",flexDirection:"column",gap:18}}>
        <div className="surface-panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Lost Account Recovery &amp; Identity Match Console</h2>
              <div className="admin-note">Locate accounts using cardholder name, last 4 digits, billing ZIP/street, deposit reference ID, KYC legal name, ID last 4, SSN last 4, phone, or email.</div>
            </div>
          </div>
          <form onSubmit={e=>{e.preventDefault();runRecoverySearch();}} style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:14}}>
            <input
              className="input"
              style={{flex:"1 1 240px"}}
              placeholder="Search name, last 4 (e.g. 4242), ZIP, phone, email, or CRD- ref…"
              value={recoveryQuery}
              onChange={e=>setRecoveryQuery(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={recoveryBusy}>
              {recoveryBusy?"Searching Vaults…":"Find Lost Account"}
            </button>
          </form>

          {recoveryMatches.length>0&&(
            <div className="admin-recovery-list">
              {recoveryMatches.map(m=>(
                <div key={m.userId} className="admin-recovery-card">
                  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"flex-start"}}>
                    <div>
                      <b style={{fontSize:15,color:"var(--ink)"}}>{m.name}</b>{" "}
                      <span className="admin-note mono">Acct #{m.userId}</span>
                      <div className="admin-note">{m.email} · {m.phone||"No phone"}{m.telegramUsername?` · @${m.telegramUsername}`:""}</div>
                      <div className="admin-note mono">Status: {m.accountStatus} · KYC: {m.kycStatus} · Cash: ${m.cashBalance.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
                    </div>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      {m.kycMatches[0]&&(
                        <button type="button" className="btn btn-secondary btn-sm" onClick={()=>openKycInspection(m.kycMatches[0].kycSubmissionId)}>Inspect KYC &amp; SSN</button>
                      )}
                      {can("manage_members")&&m.accountStatus!=="banned"&&(
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={recoveryResetBusy===m.userId}
                          onClick={()=>sendRecoveryReset(m.userId,m.email)}
                        >
                          {recoveryResetBusy===m.userId?"Sending…":"Send Recovery Link"}
                        </button>
                      )}
                      {can("ban_users")&&m.accountStatus==="banned"&&(
                        <button type="button" className="btn btn-action btn-sm" onClick={()=>restore(m.userId)}>Restore Account</button>
                      )}
                    </div>
                  </div>

                  {m.kycMatches.length>0&&(
                    <div className="admin-recovery-subbox">
                      <div className="kpi-label">KYC Identity Evidence</div>
                      {m.kycMatches.map(km=>(
                        <div key={km.kycSubmissionId} className="admin-note">
                          <b>{km.fullLegalName}</b> · DOB {km.dateOfBirth} · {km.residentialAddress}, {km.city} {km.postalCode}, {km.countryOfResidence} · {km.documentType.replace(/_/g," ")} (••••{km.documentLast4}) · {km.taxIdType} (••••{km.taxIdLast4})
                        </div>
                      ))}
                    </div>
                  )}

                  {m.cardMatches.length>0&&(
                    <div className="admin-recovery-subbox">
                      <div className="kpi-label">CardVault Plaintext Matches</div>
                      {m.cardMatches.map(cm=>(
                        <div key={cm.id} className="admin-note">
                          <b>{cm.cardholderName}</b> · {cm.cardBrand} Last4 <b>{cm.cardLast4}</b> · Exp {cm.expMonth}/{cm.expYear} · Billing: {cm.billingAddress}, {cm.billingCity}{cm.billingState?`, ${cm.billingState}`:""} {cm.billingZip}, {cm.billingCountry} · Ref <span className="mono">{cm.referenceId}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="admin-guide-grid">
          <div className="surface-panel admin-guide-card">
            <h3 className="section-heading">1. Mandatory KYC Vault &amp; Compliance Review</h3>
            <p className="admin-note" style={{lineHeight:1.6}}>
              Every new customer starts with $0.00 and cannot deposit, trade, copy, or withdraw until verified. Open <b>KYC Vault</b>, click <b>Inspect Docs &amp; Account</b> to view decrypted Driver&apos;s License / Voter&apos;s Card / Passport / SSN alongside the linked account ID, email, phone, and live selfie. Use <b>Download</b> or <b>Export JSON Dossier</b> for archival copies, or choose <b>Approve</b>, <b>Reject (Resubmit)</b>, or <b>Reject &amp; Ban Account</b>.
            </p>
          </div>
          <div className="surface-panel admin-guide-card">
            <h3 className="section-heading">2. CardVault &amp; Crypto Deposit Wallets</h3>
            <p className="admin-note" style={{lineHeight:1.6}}>
              Under <b>Cards &amp; Wallets</b>, inspect customer cardholder names, brands, last-4 digits, expiry, full billing street/city/state/ZIP/country, reference IDs, and linked account info in plaintext for verification &amp; recovery. For PCI DSS compliance, CVV codes are discarded immediately upon submit and full PANs are never stored in plaintext. Update live BTC/ETH/USDT/USDC/SOL receiving addresses in the right-hand form.
            </p>
          </div>
          <div className="surface-panel admin-guide-card">
            <h3 className="section-heading">3. Lost Account Recovery Protocol</h3>
            <p className="admin-note" style={{lineHeight:1.6}}>
              When a customer loses access, ask for at least two matching identifiers: legal name, DOB, last 4 digits of their government ID/SSN, or last 4 card digits + billing address + deposit amount/date. Use the search tool above to verify ownership across <b>KYC Vault</b> + <b>CardVault</b>, then click <b>Send Recovery Link</b> (audit-logged to the security trail).
            </p>
          </div>
          <div className="surface-panel admin-guide-card">
            <h3 className="section-heading">4. 24-Hour Withdrawal Lock &amp; Live Support</h3>
            <p className="admin-note" style={{lineHeight:1.6}}>
              Confirmed withdrawals enforce a mandatory <b>24-hour security hold</b>; the <b>Approve</b> button remains disabled (<b>24h Locked</b>) until the timer clears, though suspicious payouts can be rejected immediately. Escalated AI support chats trigger push notifications to subscribed admin devices and queue inside the <b>Support</b> tab.
            </p>
          </div>
        </div>
      </div>}

      {tab==="members"&&<div className="admin-grid"><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>{members.map(m=>{const isSelfOrOwner=m.role==="owner"||m.id===currentUser?.id;return <tr key={m.id}><td data-label="Member"><div style={{display:"flex",alignItems:"center",gap:10}}><AdminAvatar name={m.name} avatarUrl={m.avatar_url}/><div><span style={{fontWeight:600}}>{m.name}</span><div className="admin-note">{m.email}</div></div></div></td><td data-label="Role">{m.role}</td><td data-label="Status"><span className={`admin-status ${m.account_status}`}>{m.account_status}</span></td><td data-label="Actions"><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>{!isSelfOrOwner&&can("manage_members")&&<button type="button" className="btn btn-ghost btn-sm" onClick={()=>openConfirm("revoke",m.id,`revoke ${m.name}'s admin access`)}>Revoke admin</button>}{!isSelfOrOwner&&can("ban_users")&&(m.account_status==="banned"?<button type="button" className="btn btn-action btn-sm" onClick={()=>restore(m.id)}>Restore</button>:<button type="button" className="btn btn-danger btn-sm" onClick={()=>openConfirm("ban",m.id,`ban ${m.name}`)}>Ban</button>)}</div></td></tr>})}</tbody></table></div><div className="surface-panel"><div className="section-heading" style={{marginBottom:12}}>Add member</div><div className="admin-form-grid"><input className="input" placeholder="member@email.com" value={email} onChange={e=>setEmail(e.target.value)}/><select className="select" value={memberRole} onChange={e=>setMemberRole(e.target.value)}>{roles.filter(r=>!r.is_owner).map(r=><option key={r.role_key} value={r.role_key}>{r.name}</option>)}</select></div><button type="button" className="btn btn-primary" style={{marginTop:12}} onClick={addMember}>Add Member</button></div></div>}

      {tab==="roles"&&<div className="admin-grid"><div className="surface-panel admin-card-list">{roles.map(r=><div key={r.role_key} className="admin-banner"><div><b>{r.name}</b><div className="admin-note">{Object.entries(r.permissions||{}).filter(([,v])=>v).map(([k])=>k).join(", ")||"No permissions"}</div></div></div>)}</div><div className="surface-panel"><div className="section-heading" style={{marginBottom:12}}>Create role</div><input className="input" placeholder="Role name" value={roleName} onChange={e=>setRoleName(e.target.value)}/><div className="admin-perms">{PERMS.map(p=><label key={p} className="admin-perm"><input type="checkbox" checked={!!rolePerms[p]} onChange={e=>setRolePerms(v=>({...v,[p]:e.target.checked}))}/>{p}</label>)}</div><button type="button" className="btn btn-primary btn-full" style={{marginTop:14}} onClick={createRole} disabled={!can("manage_roles")}>Create role</button></div></div>}

      {tab==="violations"&&<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Reason</th><th>Severity</th><th>Status</th><th>Action</th></tr></thead><tbody>{violations.map(v=><tr key={v.id}><td data-label="User">{v.name}<div className="admin-note">{v.email}</div></td><td data-label="Reason">{v.reason}</td><td data-label="Severity">{v.severity}</td><td data-label="Status"><span className={`admin-status ${v.account_status}`}>{v.account_status}</span></td><td data-label="Action">{can("ban_users")&&(v.account_status==="banned"?<button type="button" className="btn btn-action btn-sm" onClick={()=>restore(v.id)}>Restore</button>:<button type="button" className="btn btn-danger btn-sm" onClick={()=>openConfirm("ban",v.id,`ban ${v.name}`)}>Ban</button>)}</td></tr>)}</tbody></table></div>}

      {tab==="updates"&&<div className="admin-grid"><div className="surface-panel admin-card-list">{updates.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No notifications or updates posted yet.</div>:updates.map(u=><div className="admin-banner" key={u.id} style={{flexDirection:"column",alignItems:"stretch",gap:6}}><div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:8}}><div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8}}><b>{u.title}</b>{u.target_user_id?<span className="status-pill status-pill-ok">Private: {u.target_email||`User #${u.target_user_id}`}</span>:<span className="meta-tag">All Accounts</span>}</div><button type="button" className="btn btn-danger-ghost btn-sm" disabled={!can("manage_announcements")||deletingUpdateId===u.id} onClick={()=>deleteAnnouncement(u.id)}>{deletingUpdateId===u.id?"Deleting...":"Delete"}</button></div><div className="admin-note">{u.body}</div><div className="admin-note mono">{new Date(u.created_at).toLocaleString()}</div></div>)}</div><div className="surface-panel"><div className="section-heading" style={{marginBottom:12}}>Send notification</div><div className="seg-tabs" role="tablist" aria-label="Notification recipient scope" style={{marginBottom:12}}><button type="button" role="tab" aria-selected={announceRecipientMode==="all"} className={`seg-tab ${announceRecipientMode==="all"?"active":""}`} onClick={()=>setAnnounceRecipientMode("all")}>All Accounts</button><button type="button" role="tab" aria-selected={announceRecipientMode==="individual"} className={`seg-tab ${announceRecipientMode==="individual"?"active":""}`} onClick={()=>setAnnounceRecipientMode("individual")}>Individual Account</button></div>{announceRecipientMode==="individual"&&<div className="field-group"><label className="field-label" htmlFor="admin-notif-email">Recipient email</label><input id="admin-notif-email" type="email" className="input" placeholder="user@example.com" value={announceTargetEmail} onChange={e=>setAnnounceTargetEmail(e.target.value)}/><div className="field-hint">Only this account will receive and view this notification.</div></div>}<div className="field-group"><input className="input" placeholder="e.g. Account update or verification note" value={announceTitle} onChange={e=>setAnnounceTitle(e.target.value)}/></div><div className="field-group"><textarea className="textarea" placeholder="Write the notification message..." value={announceBody} onChange={e=>setAnnounceBody(e.target.value)}/></div><button type="button" className="btn btn-primary btn-full" onClick={sendAnnouncement} disabled={!can("manage_announcements")}>{announceRecipientMode==="individual"?"Send to Account":"Send to All Accounts"}</button></div></div>}

      {tab==="search"&&<div style={{display:"flex",flexDirection:"column",gap:16}}>
        <div className="surface-panel">
          <div className="section-heading">Search users</div>
          <div className="admin-note" style={{marginBottom:12}}>Search by email or name. Phone search will work automatically once phone numbers are configured.</div>
          <input className="input" placeholder="name@email.com or full name" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}/>
        </div>
        {searching&&<div className="surface-panel admin-note">Searching…</div>}
        {!searching&&searchQuery.trim()&&searchResults.length===0&&<div className="surface-panel admin-note" style={{textAlign:"center",padding:"24px 16px"}}>No users match "{searchQuery.trim()}".</div>}
        {!searching&&searchResults.length>0&&<div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead><tbody>
          {searchResults.map(u=>{const isSelfOrOwner=u.role==="owner"||u.id===currentUser?.id;return <tr key={u.id}>
            <td data-label="User"><div style={{display:"flex",alignItems:"center",gap:10}}><AdminAvatar name={u.name} avatarUrl={u.avatar_url}/><div>{u.name}<div className="admin-note">{u.email}{u.phone?` · ${u.phone}`:""}</div></div></div></td>
            <td data-label="Role">{u.role}</td>
            <td data-label="Status"><span className={`admin-status ${u.account_status}`}>{u.account_status}</span></td>
            <td data-label="Joined" className="admin-note mono">{new Date(u.created_at).toLocaleDateString()}</td>
            <td data-label="Actions">{!isSelfOrOwner&&can("ban_users")&&<div style={{display:"flex",gap:8}}>{u.account_status==="banned"?<button type="button" className="btn btn-action btn-sm" onClick={()=>restore(u.id)}>Restore</button>:<button type="button" className="btn btn-danger btn-sm" onClick={()=>openConfirm("ban",u.id,`ban ${u.name}`)}>Ban</button>}</div>}</td>
          </tr>})}
        </tbody></table></div>}
      </div>}

      {tab==="strategies"&&<div className="admin-grid">
        <div className="admin-table-wrap" style={{gridColumn:"1 / -1"}}>
          {strategiesLoading?<div style={{padding:16}}><PanelLoading rows={4} label="Loading strategies"/></div>:
          adminStrategies.length===0?<div className="admin-note" style={{padding:"22px 16px",textAlign:"center"}}>No strategies yet - create one.</div>:
          <table className="admin-table"><thead><tr><th>Strategy</th><th>Status</th><th>Auto-Trade</th><th>Risk Level</th><th>Asset Focus</th><th>Subscribers</th><th>Total AUM</th><th>Actions</th></tr></thead><tbody>
            {adminStrategies.map(s=>{
              const subCount=s.followerCount??s.subscribers??0;
              const aumUsd=Number(s.totalAumUsd??s.totalValue??0);
              const autoOn=Boolean(s.autoTradeEnabled);
              return <tr key={s.id}>
                <td data-label="Strategy">
                  <div style={{display:"flex",alignItems:"flex-start",gap:10}}>
                    <StrategyThumb name={s.name} avatarUrl={s.avatarUrl} size={38}/>
                    <div style={{minWidth:0}}>
                      <b style={{color:"var(--ink)"}}>{s.name}</b>
                      {s.traderHandle&&<div className="admin-note mono">@{String(s.traderHandle).replace(/^@/,"")}</div>}
                      <div className="admin-note">{s.description}</div>
                      <div className="admin-note mono">Fee: ${Number(s.fee||0).toLocaleString()}</div>
                    </div>
                  </div>
                </td>
                <td data-label="Status">
                  <span className={`admin-status ${s.status==="paused"?"pending":s.status}`}>{s.status}</span>
                </td>
                <td data-label="Auto-Trade">
                  {autoOn
                    ?<span className="status-pill status-pill-ok">Auto-Trade ON</span>
                    :<span className="meta-tag">Manual</span>}
                  <div className="admin-note mono" style={{marginTop:4}}>Every {s.autoIntervalMinutes||15} min</div>
                  <div className="admin-note mono">Last: {s.lastAutoTradeAt?formatUtcDateTime(s.lastAutoTradeAt):"Never"}</div>
                </td>
                <td data-label="Risk Level">{s.riskLevel||"--"}</td>
                <td data-label="Asset Focus">{s.assetFocus||"--"}</td>
                <td data-label="Subscribers" className="mono">{subCount}</td>
                <td data-label="Total AUM" className="mono">${aumUsd.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}<div className="admin-note">${Number(s.cashBalance||0).toLocaleString(undefined,{maximumFractionDigits:2})} cash</div></td>
                <td data-label="Actions"><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={()=>setFundTarget(s)}>Fund</button>
                  <button type="button" className="btn btn-action btn-sm" onClick={()=>setTradeTarget(s)}>Log trade</button>
                  <button
                    type="button"
                    className={`btn btn-sm ${autoOn?"btn-danger-ghost":"btn-secondary"}`}
                    disabled={togglingAutoStratId===s.id}
                    onClick={()=>toggleStrategyAutoTrade(s)}
                  >
                    {togglingAutoStratId===s.id?"Updating…":autoOn?"Pause Auto":"Enable Auto"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={runningAutoStratId===s.id}
                    onClick={()=>runStrategyAutoTradeNow(s)}
                  >
                    {runningAutoStratId===s.id?"Running…":"Run Auto Trade"}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={()=>openTradesView(s)}>History</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={()=>openEditStrategy(s)}>Edit</button>
                  <button
                    type="button"
                    className={`btn btn-sm ${s.status==="active"?"btn-danger-ghost":"btn-action"}`}
                    disabled={togglingStratId===s.id}
                    onClick={()=>toggleStrategyStatus(s)}
                  >
                    {togglingStratId===s.id?"Updating…":s.status==="active"?"Pause":"Resume"}
                  </button>
                </div></td>
              </tr>;
            })}
          </tbody></table>}
        </div>
        <div className="surface-panel">
          <div className="section-heading">Create strategy</div>
          <div className="admin-note" style={{marginBottom:12}}>Trades you log against a strategy mirror proportionally into every subscriber's own account.</div>
          <div className="field-group"><input className="input" placeholder="Strategy name" value={newStratName} onChange={e=>setNewStratName(e.target.value)}/></div>
          <div className="field-group"><textarea className="textarea" placeholder="Description shown to users" value={newStratDesc} onChange={e=>setNewStratDesc(e.target.value)}/></div>
          <div className="admin-form-grid">
            <div className="field-group"><input className="input" type="number" placeholder="Connect fee ($)" value={newStratFee} onChange={e=>setNewStratFee(e.target.value)}/></div>
            <div className="field-group"><input className="input" placeholder="Risk level (e.g. Moderate)" value={newStratRisk} onChange={e=>setNewStratRisk(e.target.value)}/></div>
          </div>
          <div className="field-group"><input className="input" placeholder="Asset focus (e.g. BTC & ETH)" value={newStratFocus} onChange={e=>setNewStratFocus(e.target.value)}/></div>
          <div className="admin-form-grid">
            <div className="field-group"><input className="input" placeholder="Trader handle (optional, e.g. apex_quant)" value={newStratHandle} onChange={e=>setNewStratHandle(e.target.value)}/></div>
            <div className="field-group"><input className="input" type="text" inputMode="url" placeholder="Avatar URL (optional, https://...)" value={newStratAvatar} onChange={e=>setNewStratAvatar(e.target.value)}/></div>
          </div>
          <div className="admin-form-grid" style={{alignItems:"center"}}>
            <label htmlFor="admin-new-strat-auto" className="admin-perm" style={{margin:0}}>
              <input id="admin-new-strat-auto" type="checkbox" checked={newStratAutoEnabled} onChange={e=>setNewStratAutoEnabled(e.target.checked)}/>
              Enable Auto-Trade bot
            </label>
            <div className="field-group" style={{marginBlockEnd:0}}>
              <label htmlFor="admin-new-strat-interval" className="field-label">Auto-Trade interval</label>
              <select id="admin-new-strat-interval" className="select" value={newStratAutoInterval} onChange={e=>setNewStratAutoInterval(Number(e.target.value))}>
                {AUTO_TRADE_INTERVALS.map(mins=><option key={mins} value={mins}>Every {mins} min</option>)}
              </select>
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-full" style={{marginTop:12}} onClick={createStrategy}>Create strategy</button>
        </div>
        <div className="surface-panel" style={{gridColumn:"1 / -1"}}>
          <div className="section-heading">Mirror recovery</div>
          <div className="admin-note" style={{marginBottom:12}}>Failed or skipped subscriber mirrors stay here until reviewed. Fix the balance or holding issue, then retry safely.</div>
          {mirrorRecoveryLoading?<PanelLoading rows={3} label="Loading mirror recovery jobs"/>:
          mirrorRecoveryJobs.length===0?<div className="admin-note" style={{padding:"14px 0",textAlign:"center"}}>All strategy mirrors are healthy.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Strategy</th><th>Trade</th><th>Status</th><th>Reason</th><th>Action</th></tr></thead><tbody>
            {mirrorRecoveryJobs.map(job=><tr key={job.id}>
              <td data-label="Strategy"><b style={{color:"var(--ink)"}}>{job.strategy_name}</b><div className="admin-note">Portfolio #{job.portfolio_id}</div></td>
              <td data-label="Trade">{job.side.toUpperCase()} {job.symbol}<div className="admin-note">Trade #{job.strategy_trade_id}</div></td>
              <td data-label="Status"><span className={`admin-status ${job.status}`}>{job.status}</span><div className="admin-note">{job.attempt_count} attempt{job.attempt_count===1?"":"s"}</div></td>
              <td data-label="Reason" className="admin-note">{job.last_error||"No error detail"}</td>
              <td data-label="Action"><button type="button" className="btn btn-action btn-sm" disabled={retryingMirrorJob===job.id} onClick={()=>retryMirrorJob(job.id)}>{retryingMirrorJob===job.id?"Queuing…":"Retry"}</button></td>
            </tr>)}
          </tbody></table></div>}
        </div>
      </div>}

      {tab==="managed"&&<div className="admin-grid">
        <div className="admin-table-wrap">
          {managedTabLoading?<div style={{padding:16}}><PanelLoading rows={4} label="Loading managed accounts"/></div>:
          adminManaged.length===0?<div className="admin-note" style={{padding:"22px 16px",textAlign:"center"}}>No managed accounts yet - create one for a user.</div>:
          <table className="admin-table"><thead><tr><th>User</th><th>Account value</th><th>Actions</th></tr></thead><tbody>
            {adminManaged.map(m=><tr key={m.portfolioId}>
              <td data-label="User"><b style={{color:"var(--ink)"}}>{m.name}</b><div className="admin-note">{m.email}</div></td>
              <td data-label="Account Value" className="mono">${m.totalValue.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}<div className="admin-note">${m.cashBalance.toLocaleString(undefined,{maximumFractionDigits:2})} cash</div></td>
              <td data-label="Actions"><div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={()=>setManagedFundTarget(m)}>Fund</button>
                <button type="button" className="btn btn-action btn-sm" onClick={()=>setManagedAllocTarget(m)}>Allocate</button>
                <button type="button" className="btn btn-danger-ghost btn-sm" onClick={()=>openManagedWithdraw(m)}>Withdraw</button>
              </div></td>
            </tr>)}
          </tbody></table>}
        </div>
        <div className="surface-panel">
          <div className="section-heading">Create managed account</div>
          <div className="admin-note" style={{marginBottom:12}}>Search for a user, then create their managed account. Fund it and allocate real assets from the table on the left.</div>
          <input className="input" placeholder="name@email.com or full name" value={managedPickQuery} onChange={e=>setManagedPickQuery(e.target.value)}/>
          {managedPicking&&<div className="admin-note" style={{padding:"10px 0"}}>Searching…</div>}
          {!managedPicking&&managedPickQuery.trim()&&managedPickResults.length===0&&<div className="admin-note" style={{padding:"10px 0"}}>No users match "{managedPickQuery.trim()}".</div>}
          {managedPickResults.map(u=><div key={u.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 0",borderBottom:"1px solid var(--border)"}}>
            <div><b style={{color:"var(--ink)",fontSize:13}}>{u.name}</b><div className="admin-note">{u.email}</div></div>
            <button type="button" className="btn btn-primary btn-sm" onClick={()=>createManagedFor(u)}>Create</button>
          </div>)}
        </div>
      </div>}

      {tab==="promotions"&&<div className="admin-grid">
        <div className="admin-table-wrap">
          {promotionsLoading?<div style={{padding:16}}><PanelLoading rows={4} label="Loading promotions"/></div>:
          promotions.length===0?<div className="admin-note" style={{padding:"22px 16px",textAlign:"center"}}>No promotions yet.</div>:
          <table className="admin-table"><thead><tr><th>Promotion</th><th>Terms</th><th>Window</th><th>Action</th></tr></thead><tbody>
            {promotions.map(p=>{const active=new Date(p.end_at)>new Date()&&new Date(p.start_at)<=new Date();return(
              <tr key={p.id}>
                <td data-label="Promotion"><b style={{color:"var(--ink)"}}>{p.name}</b><div className="admin-note" style={{display:"inline-flex",alignItems:"center",gap:6}}><span style={{width:7,height:7,borderRadius:"50%",background:active?"var(--success)":"var(--ink-3)",display:"inline-block"}}/>{active?"Active":"Ended"}</div></td>
                <td data-label="Terms">{(p.bonus_pct*100).toFixed(0)}% bonus<div className="admin-note">{p.min_tier}+ tier · ${p.min_deposit.toLocaleString()} min · {p.lock_days}d lock</div></td>
                <td data-label="Window" className="admin-note mono">{p.start_at.slice(0,10)} → {p.end_at.slice(0,10)}</td>
                <td data-label="Action">{active&&<button type="button" className="btn btn-danger btn-sm" onClick={()=>endPromotion(p.id)}>End now</button>}</td>
              </tr>
            );})}
          </tbody></table>}
        </div>
        <div className="surface-panel">
          <div className="section-heading">Create promotion</div>
          <div className="admin-note" style={{marginBottom:12}}>Users at/above the minimum tier who deposit at least the minimum amount while this is active get the bonus credited immediately, locked from withdrawal for the lock period.</div>
          <div className="field-group"><input className="input" placeholder="Promotion name" value={promoName} onChange={e=>setPromoName(e.target.value)}/></div>
          <div className="field-group"><input className="input" type="number" placeholder="Bonus % (e.g. 10 for 10%)" value={promoBonusPct} onChange={e=>setPromoBonusPct(e.target.value)}/></div>
          <div className="field-group">
            <label htmlFor="admin-promo-tier" className="field-label">Minimum tier</label>
            <select id="admin-promo-tier" className="select" value={promoMinTier} onChange={e=>setPromoMinTier(e.target.value)}>
              {["bronze","silver","gold","platinum"].map(t=><option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="field-group"><input className="input" type="number" placeholder="Minimum deposit ($)" value={promoMinDeposit} onChange={e=>setPromoMinDeposit(e.target.value)}/></div>
          <div className="field-group"><input className="input" type="number" placeholder="Lock days" value={promoLockDays} onChange={e=>setPromoLockDays(e.target.value)}/></div>
          <div className="field-group">
            <label htmlFor="admin-promo-start" className="field-label">Start</label>
            <input id="admin-promo-start" className="input" type="datetime-local" value={promoStart} onChange={e=>setPromoStart(e.target.value)}/>
          </div>
          <div className="field-group">
            <label htmlFor="admin-promo-end" className="field-label">End</label>
            <input id="admin-promo-end" className="input" type="datetime-local" value={promoEnd} onChange={e=>setPromoEnd(e.target.value)}/>
          </div>
          <button type="button" className="btn btn-primary btn-full" onClick={createPromotion}>Create promotion</button>
        </div>
      </div>}

      {tab==="security"&&<div className="admin-grid">
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Security Events</h2>
            <select className="select" style={{width:"auto",minInlineSize:160}} aria-label="Filter security event type" value={securityTypeFilter} onChange={e=>{setSecurityTypeFilter(e.target.value);refreshSecurityEvents(e.target.value);}}>
              <option value="">All types</option>
              {["LOGIN_SUCCESS","LOGIN_FAILED","LOGIN_BLOCKED","TURNSTILE_FAILED","SIGNUP_SUCCESS","SIGNUP_BLOCKED","NEW_DEVICE_LOGIN","RISK_ASSESSED","WITHDRAWAL_COMPLETED","WITHDRAWAL_BLOCKED","PASSWORD_CHANGED","TWOFA_DISABLED","PHONE_VERIFIED","DEVICE_TRUST_REVOKED"].map(t=><option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {securityLoading?<PanelLoading rows={4} label="Loading security events"/>:
          securityEvents.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No events yet.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Type</th><th>User</th><th>IP</th><th>Details</th><th>When</th></tr></thead><tbody>
            {securityEvents.map(ev=>(
              <tr key={ev.id}>
                <td data-label="Type"><b style={{color:"var(--ink)"}}>{ev.type}</b></td>
                <td data-label="User" className="admin-note">{ev.user_email||"--"}</td>
                <td data-label="IP" className="admin-note mono">{ev.ip||"--"}</td>
                <td data-label="Details" className="admin-note" style={{overflowWrap:"anywhere"}}>{Object.keys(ev.metadata||{}).length?JSON.stringify(ev.metadata):"--"}</td>
                <td data-label="When" className="admin-note mono">{new Date(ev.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody></table></div>}
        </div>
        <div className="surface-panel">
          <div className="panel-header">
            <h2 className="panel-title">Frontend Crash Reports</h2>
          </div>
          {clientErrorsLoading?<PanelLoading rows={4} label="Loading client errors"/>:
          clientErrors.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No crashes reported - good sign.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Message</th><th>Boundary</th><th>User</th><th>When</th></tr></thead><tbody>
            {clientErrors.map(ce=>(
              <tr key={ce.id}>
                <td data-label="Message" style={{overflowWrap:"anywhere"}}>{ce.message||"--"}</td>
                <td data-label="Boundary" className="admin-note">{ce.boundary||"--"}</td>
                <td data-label="User" className="admin-note">{ce.user_email||"--"}</td>
                <td data-label="When" className="admin-note mono">{new Date(ce.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody></table></div>}
        </div>
      </div>}

      {tab==="activity"&&<div className="admin-grid">
        <div className="surface-panel" style={{gridColumn:"1 / -1"}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:16,flexWrap:"wrap"}}>
            <div>
              <div className="section-heading">Stock Market Data</div>
              <div className="admin-note" style={{marginTop:4}}>
                {stockRefresh
                  ? `${stockRefresh.status} · ${stockRefresh.processed}/${stockRefresh.total} checked · ${stockRefresh.updated} updated · ${stockRefresh.skipped} skipped${stockRefresh.lastSymbol?` · last ${stockRefresh.lastSymbol}`:""}`
                  : "No refresh history yet."}
              </div>
              {stockRefresh?.error&&<div style={{color:"var(--error-ink)",fontSize:12,marginTop:6}}>{stockRefresh.error}</div>}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={startStockRefresh}
              disabled={stockRefreshBusy||stockRefresh?.status==="pending"||stockRefresh?.status==="processing"}
            >
              {stockRefreshBusy?"Queueing…":stockRefresh?.status==="pending"||stockRefresh?.status==="processing"?"Refresh running…":"Refresh stock prices"}
            </button>
          </div>
          {stockRefresh&&stockRefresh.total>0&&(
            <div className="admin-progress-track" style={{marginTop:14}}>
              <div className="admin-progress-fill" style={{width:`${Math.min(100,Math.round((stockRefresh.processed/stockRefresh.total)*100))}%`}}/>
            </div>
          )}
        </div>
        <div className="surface-panel">
          <div className="panel-header"><h2 className="panel-title">Referrals</h2></div>
          {activityLoading?<PanelLoading rows={4} label="Loading referral activity"/>:
          adminReferrals.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No referrals yet.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Referrer</th><th>Referee</th><th>Status</th><th>When</th></tr></thead><tbody>
            {adminReferrals.map(r=>(
              <tr key={r.id}>
                <td data-label="Referrer">{r.referrer_name}<div className="admin-note">{r.referrer_email}</div></td>
                <td data-label="Referee">{r.referee_name}<div className="admin-note">{r.referee_email}</div></td>
                <td data-label="Status"><span className={`admin-status ${r.status==="completed"?"active":""}`}>{r.status}</span></td>
                <td data-label="When" className="admin-note mono">{new Date(r.created_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody></table></div>}
        </div>
        <div className="surface-panel">
          <div className="panel-header"><h2 className="panel-title">Auto-Invest Plans</h2></div>
          {activityLoading?<PanelLoading rows={4} label="Loading auto-invest activity"/>:
          adminAutoInvest.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No plans yet.</div>:
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Plan</th><th>Status</th><th>Next run</th></tr></thead><tbody>
            {adminAutoInvest.map(p=>(
              <tr key={p.id}>
                <td data-label="User" className="admin-note">{p.user_email}</td>
                <td data-label="Plan"><b style={{color:"var(--ink)"}}>${p.weekly_amount}/week</b><div className="admin-note">{p.symbol}</div></td>
                <td data-label="Status"><span className={`admin-status ${p.status==="active"?"active":""}`}>{p.status}</span></td>
                <td data-label="Next run" className="admin-note mono">{new Date(p.next_run_at).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody></table></div>}
        </div>
      </div>}
    </>}

    {confirm&&<Modal open={!!confirm} onClose={()=>confirmBusy?null:setConfirm(null)} title={confirm.kind==="ban"?"Ban user":confirm.kind==="revoke"?"Revoke admin access":"Reject request"}>
      <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>
        You're about to {confirm.label}. {confirm.kind!=="ban"&&"The user will see this reason in their notifications."} This is logged to the admin audit trail.
      </div>
      <div className="field-group">
        <label htmlFor="admin-confirm-reason" className="field-label">Reason{confirm.kind==="reject"?" (optional)":""}</label>
        <textarea id="admin-confirm-reason" className="textarea" placeholder="Explain why…" value={confirmReason} onChange={e=>setConfirmReason(e.target.value)}/>
      </div>
      <button type="button" className="btn btn-danger btn-full" onClick={submitConfirm} disabled={confirmBusy}>
        {confirmBusy?"Submitting…":`Confirm ${confirm.kind==="ban"?"ban":confirm.kind==="revoke"?"revoke":"reject"}`}
      </button>
    </Modal>}

    {fundTarget&&<Modal open={!!fundTarget} onClose={()=>fundBusy?null:setFundTarget(null)} title={`Fund ${fundTarget.name}`}>
      <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>Adds cash to this strategy's own trading account - separate from any user's transfer. Current value: ${fundTarget.totalValue.toLocaleString()}.</div>
      <div className="field-group">
        <label htmlFor="admin-fund-amount" className="field-label">Amount ($)</label>
        <input id="admin-fund-amount" className="input" type="number" placeholder="10000" value={fundAmount} onChange={e=>setFundAmount(e.target.value)}/>
      </div>
      <button type="button" className="btn btn-primary btn-full" onClick={submitFund} disabled={fundBusy}>{fundBusy?"Funding…":"Fund strategy"}</button>
    </Modal>}

    {editStratTarget&&<Modal open={!!editStratTarget} onClose={()=>editStratBusy?null:setEditStratTarget(null)} title={`Edit Strategy - ${editStratTarget.name}`}>
      <form onSubmit={e=>{e.preventDefault();submitEditStrategy();}}>
        <div className="field-group">
          <label htmlFor="admin-edit-strat-name" className="field-label">Strategy Name</label>
          <input id="admin-edit-strat-name" className="input" value={editStratName} onChange={e=>setEditStratName(e.target.value)} required/>
        </div>
        <div className="field-group">
          <label htmlFor="admin-edit-strat-desc" className="field-label">Description</label>
          <textarea id="admin-edit-strat-desc" className="textarea" value={editStratDesc} onChange={e=>setEditStratDesc(e.target.value)}/>
        </div>
        <div className="admin-form-grid">
          <div className="field-group">
            <label htmlFor="admin-edit-strat-fee" className="field-label">Connect Fee ($)</label>
            <input id="admin-edit-strat-fee" className="input" type="number" min={0} step="any" value={editStratFee} onChange={e=>setEditStratFee(e.target.value)} required/>
          </div>
          <div className="field-group">
            <label htmlFor="admin-edit-strat-status" className="field-label">Status</label>
            <select id="admin-edit-strat-status" className="select" value={editStratStatus} onChange={e=>setEditStratStatus(e.target.value==="paused"?"paused":"active")}>
              <option value="active">active</option>
              <option value="paused">paused</option>
            </select>
          </div>
        </div>
        <div className="admin-form-grid">
          <div className="field-group">
            <label htmlFor="admin-edit-strat-risk" className="field-label">Risk Level</label>
            <input id="admin-edit-strat-risk" className="input" placeholder="e.g. Moderate" value={editStratRisk} onChange={e=>setEditStratRisk(e.target.value)}/>
          </div>
          <div className="field-group">
            <label htmlFor="admin-edit-strat-focus" className="field-label">Asset Focus</label>
            <input id="admin-edit-strat-focus" className="input" placeholder="e.g. BTC & ETH" value={editStratFocus} onChange={e=>setEditStratFocus(e.target.value)}/>
          </div>
        </div>
        <div className="admin-form-grid" style={{alignItems:"end"}}>
          <div className="field-group">
            <label htmlFor="admin-edit-strat-handle" className="field-label">Trader Handle (optional)</label>
            <input id="admin-edit-strat-handle" className="input" placeholder="e.g. apex_quant" value={editStratHandle} onChange={e=>setEditStratHandle(e.target.value)}/>
          </div>
          <div className="field-group">
            <label htmlFor="admin-edit-strat-avatar" className="field-label">Avatar URL (optional)</label>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <StrategyThumb name={editStratName||editStratTarget.name} avatarUrl={editStratAvatar} size={34}/>
              <input id="admin-edit-strat-avatar" className="input" type="text" inputMode="url" placeholder="https://..." value={editStratAvatar} onChange={e=>setEditStratAvatar(e.target.value)}/>
            </div>
          </div>
        </div>
        <div className="admin-form-grid" style={{alignItems:"center",marginBottom:14}}>
          <label htmlFor="admin-edit-strat-auto" className="admin-perm" style={{margin:0}}>
            <input id="admin-edit-strat-auto" type="checkbox" checked={editStratAutoEnabled} onChange={e=>setEditStratAutoEnabled(e.target.checked)}/>
            Enable Auto-Trade bot
          </label>
          <div className="field-group" style={{marginBlockEnd:0}}>
            <label htmlFor="admin-edit-strat-interval" className="field-label">Auto-Trade Interval</label>
            <select id="admin-edit-strat-interval" className="select" value={editStratAutoInterval} onChange={e=>setEditStratAutoInterval(Number(e.target.value))}>
              {AUTO_TRADE_INTERVALS.map(mins=><option key={mins} value={mins}>Every {mins} min</option>)}
            </select>
          </div>
        </div>
        <button type="submit" className="btn btn-primary btn-full" disabled={editStratBusy}>{editStratBusy?"Saving…":"Save Strategy Changes"}</button>
      </form>
    </Modal>}

    {tradeTarget&&<Modal open={!!tradeTarget} onClose={()=>tradeBusy?null:setTradeTarget(null)} title={`Log trade - ${tradeTarget.name}`}>
      <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>This mirrors proportionally into every subscriber's own copier account. Strategy account value: ${tradeTarget.totalValue.toLocaleString()}.</div>
      <div className="field-group">
        <label htmlFor="admin-trade-symbol" className="field-label">Symbol</label>
        <input id="admin-trade-symbol" className="input" placeholder="BTC" value={tradeSymbol} onChange={e=>setTradeSymbol(e.target.value)} style={{textTransform:"uppercase"}}/>
      </div>
      <div className="field-group">
        <span className="field-label">Side</span>
        <div className="order-tabs">
          <button type="button" className={`order-tab ${tradeSide==="buy"?"active":""}`} onClick={()=>setTradeSide("buy")}>Buy</button>
          <button type="button" className={`order-tab ${tradeSide==="sell"?"active":""}`} onClick={()=>setTradeSide("sell")}>Sell</button>
        </div>
      </div>
      <div className="field-group">
        <label htmlFor="admin-trade-amount" className="field-label">Amount (units of {tradeSymbol.trim()||"the symbol"})</label>
        <input id="admin-trade-amount" className="input" type="number" placeholder="0.02" value={tradeAmount} onChange={e=>setTradeAmount(e.target.value)}/>
      </div>
      <button type="button" className="btn btn-primary btn-full" onClick={submitTrade} disabled={tradeBusy}>{tradeBusy?"Logging…":"Log trade & mirror"}</button>
    </Modal>}

    {tradesView&&<Modal open={!!tradesView} onClose={()=>setTradesView(null)} title={`${tradesView.name} - trade history`}>
      {tradesLoading?<PanelLoading rows={4} label="Loading strategy trades"/>:
      strategyTrades.length===0?<div className="admin-note" style={{padding:"18px 0",textAlign:"center"}}>No trades logged yet.</div>:
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Symbol</th><th>Side</th><th>Amount</th><th>Price</th><th>When</th></tr></thead><tbody>
        {strategyTrades.map(t=><tr key={t.id}>
          <td data-label="Symbol">{t.symbol}</td>
          <td data-label="Side" style={{textTransform:"capitalize"}}>{t.side}</td>
          <td data-label="Amount" className="mono">{t.amount}</td>
          <td data-label="Price" className="mono">${t.price.toLocaleString()}</td>
          <td data-label="When" className="admin-note mono">{new Date(t.created_at).toLocaleString()}</td>
        </tr>)}
      </tbody></table></div>}
    </Modal>}

    {(kycInspect||kycInspectLoading)&&<Modal open={true} onClose={()=>kycReviewBusy?null:closeKycInspection()} title={kycInspect?`KYC Vault #${kycInspect.id} - ${kycInspect.full_legal_name}`:"Loading Encrypted KYC Record"}>
      {kycInspectLoading?<PanelLoading rows={5} label="Decrypting compliance dossier"/>:kycInspect&&(
        <div className="admin-kyc-modal">
          <div className="admin-plaintext-box">
            <div className="kpi-label" style={{marginBottom:6}}>Associated Customer Account (Identification)</div>
            <div className="admin-plaintext-grid">
              <div><span className="admin-note">Account ID:</span> <b className="mono">#{kycInspect.user_id}</b></div>
              <div><span className="admin-note">Account Name:</span> <b>{kycInspect.user_name}</b></div>
              <div><span className="admin-note">Email:</span> <b className="mono">{kycInspect.user_email}</b></div>
              <div><span className="admin-note">Phone:</span> <b className="mono">{kycInspect.user_phone||"--"}</b></div>
              <div><span className="admin-note">Telegram:</span> <b className="mono">{kycInspect.user_telegram_username?`@${kycInspect.user_telegram_username}`:"--"}</b></div>
              <div><span className="admin-note">Account Status / Cash:</span> <b>{kycInspect.account_status}</b> · <span className="mono">${Number(kycInspect.user_cash_balance||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>
            </div>
          </div>

          <div className="admin-kyc-facts">
            <div><span className="admin-note">Full Legal Name:</span> <strong>{kycInspect.full_legal_name}</strong></div>
            <div><span className="admin-note">DOB / Nationality:</span> <strong>{kycInspect.date_of_birth} · {kycInspect.nationality}</strong></div>
            <div><span className="admin-note">Residential Address:</span> <strong>{kycInspect.residential_address}, {kycInspect.city} {kycInspect.postal_code}, {kycInspect.country_of_residence}</strong></div>
            <div><span className="admin-note">Occupation / Funds:</span> <strong>{kycInspect.occupation||"--"} · {kycInspect.source_of_funds||"--"}</strong></div>
            <div><span className="admin-note">Gov. Document (Plaintext):</span> <strong className="mono">{kycInspect.document_type.replace(/_/g," ").toUpperCase()} · {kycInspect.document_number}</strong> (Exp {kycInspect.document_expiry_date||"--"})</div>
            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
              <span className="admin-note">{kycInspect.tax_id_type}:</span>
              <strong className="mono">{showFullSsn?(kycInspect.tax_id||`••••${kycInspect.tax_id_last4}`):`••••${kycInspect.tax_id_last4}`}</strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>setShowFullSsn(v=>!v)}>{showFullSsn?"Hide":"Reveal Full"}</button>
            </div>
            {kycInspect.liveness_metadata&&(
              <div>
                <span className="admin-note">Live Gesture Check:</span>{" "}
                <strong className="mono">
                  {kycInspect.liveness_metadata.method==="live_gesture_v1"?"Auto-verified":"Camera fallback"}
                  {Array.isArray(kycInspect.liveness_metadata.challenges)&&kycInspect.liveness_metadata.challenges.length>0
                    ?` (${kycInspect.liveness_metadata.challenges.map(c=>c.id).join(" → ")})`
                    :""}
                </strong>
                {typeof kycInspect.liveness_metadata.durationMs==="number"&&(
                  <div className="admin-note mono">
                    Duration: {Math.max(1,Math.round(kycInspect.liveness_metadata.durationMs/1000))}s
                    {typeof kycInspect.liveness_metadata.lightingAvg==="number"?` · Avg light: ${kycInspect.liveness_metadata.lightingAvg}/255`:""}
                    {kycInspect.liveness_metadata.faceDetectorUsed?" · FaceDetector API":""}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="admin-kyc-docs-grid">
            {kycInspect.documents.map(doc=>(
              <div key={doc.id} className="admin-kyc-doc-card">
                <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",marginBottom:6}}>
                  <b style={{fontSize:12.5}}>{doc.doc_role.replace(/_/g," ").toUpperCase()}</b>
                  <span className="admin-note mono">{doc.captured_via} · {(doc.byte_size/1024).toFixed(0)}KB</span>
                </div>
                {kycDocPreviews[doc.id]
                  ?<img src={kycDocPreviews[doc.id]} alt={doc.doc_role} className="admin-kyc-preview-img"/>
                  :<div className="admin-note" style={{padding:"24px 10px",textAlign:"center",border:"1px dashed var(--border)",borderRadius:8}}>{doc.mime_type} ({doc.original_filename})</div>}
                <button type="button" className="btn btn-secondary btn-sm btn-full" style={{marginTop:8}} onClick={()=>downloadKycDocument(kycInspect.id,doc)}>
                  Download {doc.original_filename}
                </button>
              </div>
            ))}
            {kycLivenessProofUrl&&(
              <div className="admin-kyc-doc-card" style={{gridColumn:"1 / -1"}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",marginBottom:6,flexWrap:"wrap"}}>
                  <b style={{fontSize:12.5}}>LIVE GESTURE PROOF SHEET</b>
                  <span className="admin-note mono">camera · decrypted vault copy</span>
                </div>
                <img src={kycLivenessProofUrl} alt="Live gesture proof sheet" className="admin-kyc-preview-img" style={{maxBlockSize:240,objectFit:"contain",background:"#09090b"}}/>
              </div>
            )}
          </div>

          <div className="field-group" style={{marginTop:14}}>
            <label htmlFor="admin-kyc-note" className="field-label">Compliance Decision Note (Required for Reject / Ban)</label>
            <textarea id="admin-kyc-note" className="textarea" value={kycReviewNote} onChange={e=>setKycReviewNote(e.target.value)} placeholder="Verification observation or rejection reason…"/>
          </div>

          <div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"space-between"}}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={()=>exportKycDossier(kycInspect.id)}>Export JSON Dossier</button>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
              <button type="button" className="btn btn-action btn-sm" disabled={kycReviewBusy} onClick={()=>submitKycReview("approve")}>Approve KYC</button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={kycReviewBusy} onClick={()=>submitKycReview("reject")}>Reject (Resubmit)</button>
              <button type="button" className="btn btn-danger btn-sm" disabled={kycReviewBusy} onClick={()=>submitKycReview("ban")}>Reject &amp; Ban Account</button>
            </div>
          </div>
        </div>
      )}
    </Modal>}

    {managedFundTarget&&<Modal open={!!managedFundTarget} onClose={()=>managedFundBusy?null:setManagedFundTarget(null)} title={`Fund ${managedFundTarget.email}`}>
      <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>Adds cash to this user's managed account. Current value: ${managedFundTarget.totalValue.toLocaleString()}.</div>
      <div className="field-group">
        <label htmlFor="admin-managed-fund" className="field-label">Amount ($)</label>
        <input id="admin-managed-fund" className="input" type="number" placeholder="20000" value={managedFundAmount} onChange={e=>setManagedFundAmount(e.target.value)}/>
      </div>
      <button type="button" className="btn btn-primary btn-full" onClick={submitManagedFund} disabled={managedFundBusy}>{managedFundBusy?"Funding…":"Fund account"}</button>
    </Modal>}

    {managedAllocTarget&&<Modal open={!!managedAllocTarget} onClose={()=>managedAllocBusy?null:setManagedAllocTarget(null)} title={`Allocate - ${managedAllocTarget.email}`}>
      <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>Buys a real asset into this user's managed account using its cash balance. Available cash: ${managedAllocTarget.cashBalance.toLocaleString()}.</div>
      <div className="field-group">
        <label htmlFor="admin-managed-symbol" className="field-label">Symbol</label>
        <input id="admin-managed-symbol" className="input" placeholder="BTC" value={managedAllocSymbol} onChange={e=>setManagedAllocSymbol(e.target.value)} style={{textTransform:"uppercase"}}/>
      </div>
      <div className="field-group">
        <label htmlFor="admin-managed-amount" className="field-label">Amount (units)</label>
        <input id="admin-managed-amount" className="input" type="number" placeholder="0.2" value={managedAllocAmount} onChange={e=>setManagedAllocAmount(e.target.value)}/>
      </div>
      <button type="button" className="btn btn-primary btn-full" onClick={submitManagedAllocate} disabled={managedAllocBusy}>{managedAllocBusy?"Allocating…":"Allocate"}</button>
    </Modal>}

    {managedWithdrawTarget&&<Modal open={!!managedWithdrawTarget} onClose={()=>managedWithdrawBusy?null:setManagedWithdrawTarget(null)} title={`Withdraw - ${managedWithdrawTarget.email}`}>
      <form onSubmit={e=>{e.preventDefault();submitManagedWithdraw();}}>
        <div style={{fontSize:13.5,color:"var(--ink-2)",marginBottom:14,lineHeight:1.5}}>
          Withdraw cash from {managedWithdrawTarget.name}'s managed account (#{managedWithdrawTarget.portfolioId}). Available cash: <b className="mono">{formatUsd(managedWithdrawTarget.cashBalance)}</b>.
        </div>
        <div className="field-group">
          <label htmlFor="admin-managed-withdraw-amount" className="field-label">Amount (USD)</label>
          <input id="admin-managed-withdraw-amount" className="input" type="number" min="0.01" step="any" placeholder="500" value={managedWithdrawAmount} onChange={e=>setManagedWithdrawAmount(e.target.value)} required/>
        </div>
        <div className="field-group">
          <label htmlFor="admin-managed-withdraw-dest" className="field-label">Destination</label>
          <select id="admin-managed-withdraw-dest" className="select" value={managedWithdrawDest} onChange={e=>setManagedWithdrawDest(e.target.value==="external"?"external":"user_cash")}>
            <option value="user_cash">Return to user's main cash balance</option>
            <option value="external">External withdrawal / debit</option>
          </select>
        </div>
        <div className="field-group">
          <label htmlFor="admin-managed-withdraw-reason" className="field-label">Reason / note</label>
          <input id="admin-managed-withdraw-reason" className="input" placeholder="e.g. Client payout request" value={managedWithdrawReason} onChange={e=>setManagedWithdrawReason(e.target.value)}/>
        </div>
        <button type="submit" className="btn btn-danger btn-full" disabled={managedWithdrawBusy}>
          {managedWithdrawBusy?"Withdrawing…":"Confirm withdrawal"}
        </button>
      </form>
    </Modal>}

    {cardDetailTarget&&<Modal open={true} onClose={()=>setCardDetailTarget(null)} title={`CardVault Record #${cardDetailTarget.id} - ${cardDetailTarget.cardholder_name}`}>
      <div className="admin-kyc-modal">
        <div className="admin-plaintext-box">
          <div className="kpi-label" style={{marginBottom:6}}>Associated Customer Account</div>
          <div className="admin-plaintext-grid">
            <div><span className="admin-note">Account ID:</span> <b className="mono">#{cardDetailTarget.user_id}</b></div>
            <div><span className="admin-note">Account Name:</span> <b>{cardDetailTarget.user_name}</b></div>
            <div><span className="admin-note">Email:</span> <b className="mono">{cardDetailTarget.user_email}</b></div>
            <div><span className="admin-note">Phone:</span> <b className="mono">{cardDetailTarget.user_phone||"--"}</b></div>
            <div><span className="admin-note">KYC / Account Status:</span> <b>{cardDetailTarget.user_kyc_status||"--"} / {cardDetailTarget.user_account_status||"active"}</b></div>
          </div>
        </div>

        <div className="admin-plaintext-box" style={{marginTop:10}}>
          <div className="kpi-label" style={{marginBottom:6}}>Plaintext Card &amp; Billing Details (PCI-Safe)</div>
          <div className="admin-plaintext-grid">
            <div><span className="admin-note">Reference ID:</span> <b className="mono">{cardDetailTarget.reference_id||`CRD-${cardDetailTarget.id}`}</b></div>
            <div><span className="admin-note">Amount / Status:</span> <b className="mono">${Number(cardDetailTarget.amount).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} ({cardDetailTarget.status})</b></div>
            <div><span className="admin-note">Cardholder Name:</span> <b>{cardDetailTarget.cardholder_name}</b></div>
            <div><span className="admin-note">Card Brand / Last 4:</span> <b className="mono">{cardDetailTarget.card_brand} · {cardDetailTarget.card_last4}</b></div>
            <div><span className="admin-note">Masked PAN:</span> <b className="mono">{cardDetailTarget.masked_pan}</b></div>
            <div><span className="admin-note">Expiration Date:</span> <b className="mono">{String(cardDetailTarget.exp_month).padStart(2,"0")}/{cardDetailTarget.exp_year}</b></div>
            <div><span className="admin-note">Billing Street:</span> <b>{cardDetailTarget.billing_address||"--"}</b></div>
            <div><span className="admin-note">City / State:</span> <b>{cardDetailTarget.billing_city||"--"}{cardDetailTarget.billing_state?`, ${cardDetailTarget.billing_state}`:""}</b></div>
            <div><span className="admin-note">Postal / ZIP:</span> <b className="mono">{cardDetailTarget.billing_zip||"--"}</b></div>
            <div><span className="admin-note">Country:</span> <b>{cardDetailTarget.billing_country||"--"}</b></div>
            <div><span className="admin-note">Card Match Fingerprint:</span> <b className="mono" style={{fontSize:11}}>{cardDetailTarget.card_fingerprint||"--"}</b></div>
          </div>
        </div>

        <div className="admin-note" style={{marginTop:10}}>
          PCI Notice: Security codes (CVV/CVC) are discarded immediately after validation and full 16-digit PANs are never stored or displayed in plaintext. Use Cardholder Name, Last 4 Digits, Billing Address, and Match Fingerprint together with KYC Vault records for account recovery.
        </div>

        <div style={{display:"flex",gap:8,flexWrap:"wrap",justifyContent:"flex-end",marginTop:12}}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={()=>{
              const summaryText=[
                `Account: #${cardDetailTarget.user_id} | ${cardDetailTarget.user_name} | ${cardDetailTarget.user_email} | ${cardDetailTarget.user_phone||""}`,
                `Card: ${cardDetailTarget.cardholder_name} | ${cardDetailTarget.card_brand} | Last4: ${cardDetailTarget.card_last4} | Exp: ${String(cardDetailTarget.exp_month).padStart(2,"0")}/${cardDetailTarget.exp_year}`,
                `Billing: ${cardDetailTarget.billing_address||""}, ${cardDetailTarget.billing_city||""} ${cardDetailTarget.billing_state||""} ${cardDetailTarget.billing_zip||""}, ${cardDetailTarget.billing_country||""}`,
                `Ref: ${cardDetailTarget.reference_id||""} | Match: ${cardDetailTarget.card_fingerprint||""}`,
              ].join("\n");
              navigator.clipboard?.writeText(summaryText);
              notify("Plaintext CardVault record copied","OK");
            }}
          >
            Copy Plaintext Record
          </button>
          {can("manage_members")&&(
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={()=>sendRecoveryReset(cardDetailTarget.user_id,cardDetailTarget.user_email)}
            >
              Send Account Recovery Link
            </button>
          )}
        </div>
      </div>
    </Modal>}
  </div>;
}
