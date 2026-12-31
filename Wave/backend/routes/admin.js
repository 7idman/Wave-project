const crypto=require("crypto");
const router=require("express").Router();
const { queryOne, queryAll, execute, withTransaction }=require("../db");
const { sendPasswordResetEmail, sendEmail }=require("../services/email");
const { sendWeeklyVipDigest }=require("../services/vipDigest");
const { generateAiMarketBriefing }=require("../services/briefingAi");
const { requirePermission, requireOwner }=require("../middleware/auth");
const { notifyAdmins, configured, notifyUserPush }=require("../services/push");
const { valuePortfolio, valuePortfolios }=require("../services/portfolioValuation");
const { checkReferralBonus }=require("../services/referrals");
const { applyDepositBonus }=require("../services/promotions");
const {
  enqueueStrategyMirrorJobs,
  processStrategyMirrorJobsForTrade,
  retryStrategyMirrorJob,
  listStrategyMirrorJobs,
}=require("../services/strategyMirroring");
const { executeAutoTradeForStrategy, VALID_PROFILES }=require("../services/autoStrategyEngine");
const { generateReferenceId }=require("../utils/referenceId");
const { parseMoneyToCents, roundMoneyToCents, dollarsFromCents }=require("../utils/money");
const {
  enqueueStockRefresh,
  getStockRefreshJob,
  getLatestStockRefreshJob,
  triggerStockRefreshProcessing,
}=require("../services/stockRefreshJobs");
const { decryptBuffer, decryptText }=require("../services/vaultCrypto");
const {
  CRYPTO_CHANNELS,
  CHANNEL_BY_KEY,
  MAX_POOL_SLOTS,
  POOL_SETTING_KEY,
  CURSOR_SETTING_KEY,
  parseAddressList,
  normalizePoolEntries,
  getPoolAddresses,
  getCycleCursor,
  getAllCryptoWalletConfigs,
}=require("../services/depositMethods");
const { logSecurityEvent }=require("../middleware/security");
const { handleAdminCopilot }=require("../services/adminCopilot");
const slug=s=>String(s||"").trim().toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40)||"role";
const parse=v=>{try{return JSON.parse(v||"{}");}catch{return {};}};
// Writes a row the user will see in Notifications > Recent Activity. Reuses
// activity_log (already read by GET /notifications/activity) instead of a new table.
async function notifyUser(userId,type,label){await execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[userId,type,label]);}
// Audit trail for admin actions that had nowhere to log a reason (revoke had none;
// ban/reject already partly persisted theirs but weren't in one queryable place).
async function logAdminAction(admin,action,targetUserId,reason){await execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[admin.id,admin.email,action,targetUserId,reason||null]);}
function requestError(message,status=409){const error=new Error(message);error.status=status;return error;}

async function computeAdminMetrics(){
  const [
    userCounts,
    kycCounts,
    pendingDeposits,
    pendingWithdrawals,
    completedDeposits,
    completedWithdrawals,
    supportCounts,
    security24h,
    cardDepositsCount,
    pendingKycRow,
    totalPendingReqRow,
    tradeVolRow,
  ] = await Promise.all([
    queryOne(`SELECT
      COUNT(*) AS total_users,
      COALESCE(SUM(CASE WHEN account_status='active' THEN 1 ELSE 0 END),0) AS active_users,
      COALESCE(SUM(CASE WHEN account_status='banned' THEN 1 ELSE 0 END),0) AS banned_users,
      COALESCE(SUM(CASE WHEN role IN ('owner','admin') THEN 1 ELSE 0 END),0) AS active_admins,
      COALESCE(SUM(CASE WHEN telegram_id IS NOT NULL THEN 1 ELSE 0 END),0) AS telegram_users,
      COALESCE(SUM(cash_balance_cents),0) AS total_cash_cents
      FROM users`),
    queryOne(`SELECT
      COALESCE(SUM(CASE WHEN kyc_status='verified' OR (kyc_id_status='verified' AND kyc_addr_status='verified') THEN 1 ELSE 0 END),0) AS verified,
      COALESCE(SUM(CASE WHEN kyc_status='pending_review' THEN 1 ELSE 0 END),0) AS pending_review,
      COALESCE(SUM(CASE WHEN kyc_status='rejected' THEN 1 ELSE 0 END),0) AS rejected,
      COALESCE(SUM(CASE WHEN kyc_status='unverified' AND NOT (kyc_id_status='verified' AND kyc_addr_status='verified') THEN 1 ELSE 0 END),0) AS unverified
      FROM users`),
    queryOne(`SELECT COUNT(*) AS count, COALESCE(SUM(amount_cents),0) AS total_cents
      FROM admin_requests WHERE type='deposit' AND status='pending'`),
    queryOne(`SELECT
      COUNT(*) AS count,
      COALESCE(SUM(amount_cents),0) AS total_cents,
      COALESCE(SUM(CASE WHEN available_at IS NOT NULL AND available_at > datetime('now') THEN 1 ELSE 0 END),0) AS held_24h_count
      FROM admin_requests WHERE type='withdraw' AND status='pending'`),
    queryOne(`SELECT COUNT(*) AS count, COALESCE(SUM(total_cents),0) AS total_cents
      FROM transactions WHERE type='deposit' AND status='completed'`),
    queryOne(`SELECT COUNT(*) AS count, COALESCE(SUM(amount_cents),0) AS total_cents
      FROM transactions WHERE type='withdraw' AND status='completed'`),
    queryOne(`SELECT
      COALESCE(SUM(CASE WHEN status='escalated' THEN 1 ELSE 0 END),0) AS escalated,
      COALESCE(SUM(CASE WHEN status='ai_active' THEN 1 ELSE 0 END),0) AS ai_active
      FROM support_conversations`),
    queryOne("SELECT COUNT(*) AS count FROM security_events WHERE created_at > datetime('now', '-24 hours')"),
    queryOne("SELECT COUNT(*) AS count, COALESCE(SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END),0) AS pending_count FROM card_deposits"),
    queryOne("SELECT COUNT(*) AS count FROM kyc_submissions WHERE status='pending_review'"),
    queryOne("SELECT COUNT(*) AS count FROM admin_requests WHERE status='pending'"),
    queryOne(`SELECT
      COALESCE(SUM(CASE WHEN created_at > datetime('now', '-30 days') AND status='completed' THEN total_cents ELSE 0 END),0) AS volume_30d_cents,
      COALESCE(SUM(CASE WHEN created_at > datetime('now', '-24 hours') THEN 1 ELSE 0 END),0) AS trades_24h_count
      FROM transactions`),
  ]);

  const cashUsd = dollarsFromCents(Number(userCounts?.total_cash_cents || 0));
  const pendingKycCount = Number(pendingKycRow?.count || 0);
  const held24h = Number(pendingWithdrawals?.held_24h_count || 0);
  const escalatedCount = Number(supportCounts?.escalated || 0);
  const aiActiveCount = Number(supportCounts?.ai_active || 0);
  const storedCardsCount = Number(cardDepositsCount?.count || 0);

  return {
    totalUsers: Number(userCounts?.total_users || 0),
    activeUsers: Number(userCounts?.active_users || 0),
    bannedUsers: Number(userCounts?.banned_users || 0),
    activeAdmins: Number(userCounts?.active_admins || 0),
    telegramUsers: Number(userCounts?.telegram_users || 0),
    totalPlatformCashUsd: cashUsd,
    totalUserCashUsd: cashUsd,
    kycVerifiedUsers: Number(kycCounts?.verified || 0),
    kycPendingUsers: Number(kycCounts?.pending_review || 0),
    pendingKycCount,
    kycRejectedUsers: Number(kycCounts?.rejected || 0),
    kycUnverifiedUsers: Number(kycCounts?.unverified || 0),
    pendingRequests: Number(totalPendingReqRow?.count || 0),
    pendingDepositsCount: Number(pendingDeposits?.count || 0),
    pendingDepositsUsd: dollarsFromCents(Number(pendingDeposits?.total_cents || 0)),
    pendingWithdrawalsCount: Number(pendingWithdrawals?.count || 0),
    pendingWithdrawalsUsd: dollarsFromCents(Number(pendingWithdrawals?.total_cents || 0)),
    withdrawalsIn24hHoldCount: held24h,
    pendingWithdrawals24h: held24h,
    completedDepositsCount: Number(completedDeposits?.count || 0),
    completedDepositsUsd: dollarsFromCents(Number(completedDeposits?.total_cents || 0)),
    completedWithdrawalsCount: Number(completedWithdrawals?.count || 0),
    completedWithdrawalsUsd: dollarsFromCents(Number(completedWithdrawals?.total_cents || 0)),
    tradeVolume30dUsd: dollarsFromCents(Number(tradeVolRow?.volume_30d_cents || 0)),
    trades24hCount: Number(tradeVolRow?.trades_24h_count || 0),
    escalatedSupportCount: escalatedCount,
    activeAiSupportCount: aiActiveCount,
    openSupportCount: escalatedCount + aiActiveCount,
    securityEvents24h: Number(security24h?.count || 0),
    storedCardsCount,
    cardDepositsCount: storedCardsCount,
    cardDepositsPending: Number(cardDepositsCount?.pending_count || 0),
  };
}

async function applyRequest(r,admin,action,note){
  const postCommit=await withTransaction(async tx=>{
    const claim=await tx.execute("UPDATE admin_requests SET status='processing' WHERE id=? AND status='pending'",[r.id]);
    if(claim.rowsAffected===0)throw requestError("Request already reviewed");

    let result=null;
    if(action==="approve"){
      if(r.type==="deposit"){
        const amountCents=Number(r.amount_cents||0);
        if(!Number.isSafeInteger(amountCents)||amountCents<=0)throw requestError("Deposit request has an invalid amount",400);
        const amount=dollarsFromCents(amountCents);
        const credited=await tx.execute("UPDATE users SET cash_balance_cents=cash_balance_cents+?,updated_at=datetime('now') WHERE id=?",[amountCents,r.user_id]);
        if(credited.rowsAffected===0)throw requestError("Deposit user no longer exists",404);
        const payload=parse(r.payload);
        const txMetadata=JSON.stringify({
          method:payload.method||null,
          ...(payload.coinKey?{
            coin:payload.coin||null,
            coinKey:payload.coinKey,
            network:payload.network||null,
            destinationAddress:payload.destinationAddress||null,
            senderAddress:payload.senderAddress||null,
            txReference:payload.reference||null,
          }:{}),
          ...(payload.cardLast4?{cardBrand:payload.cardBrand||null,cardLast4:payload.cardLast4}:{}),
        });
        const inserted=await tx.execute(
          "INSERT INTO transactions (user_id,type,symbol,amount,amount_cents,price,fee,fee_cents,total,total_cents,status,reference_id,source,coin_key,network,destination_address,metadata) VALUES (?,?,?,?,?,1,0,0,?,?,'completed',?,?,?,?,?,?)",
          [
            r.user_id,
            "deposit",
            "USD",
            amount,
            amountCents,
            amount,
            amountCents,
            payload.referenceId||generateReferenceId("DEP"),
            payload.method||null,
            payload.coinKey||null,
            payload.network||null,
            payload.destinationAddress||null,
            txMetadata,
          ]
        );
        if(r.card_deposit_id){
          await tx.execute("UPDATE card_deposits SET status='approved',updated_at=datetime('now') WHERE id=?",[r.card_deposit_id]);
        }
        const user=await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id=?",[r.user_id]);
        result={type:"deposit",amount,transactionId:inserted.lastInsertRowid,cashBalance:dollarsFromCents(user.cash_balance_cents)};
      }else if(r.type==="withdraw"){
        const payload=parse(r.payload);
        const transaction=await tx.queryOne("SELECT id,amount_cents,total_cents,release_eligible_at FROM transactions WHERE id=? AND user_id=? AND type='withdraw' AND status='awaiting_review'",[payload.transactionId,r.user_id]);
        if(!transaction)throw requestError("This withdrawal is no longer awaiting review — it may have already been processed.");
        const holdUntil=r.available_at||transaction.release_eligible_at||payload.releaseEligibleAt;
        if(holdUntil){
          const normalizedHold=String(holdUntil).replace(" ","T");
          const unlockMs=new Date(normalizedHold+(normalizedHold.endsWith("Z")?"":"Z")).getTime();
          if(!Number.isFinite(unlockMs)){
            throw requestError("24-hour withdrawal security hold timestamp is invalid; manual review required before release.",409);
          }
          if(unlockMs>Date.now()){
            const remainingMins=Math.ceil((unlockMs-Date.now())/60000);
            const h=Math.floor(remainingMins/60),m=remainingMins%60;
            throw requestError(`24-hour withdrawal security hold active. Eligible for release in ${h}h ${m}m (${holdUntil} UTC).`,409);
          }
        }
        const deducted=await tx.execute(`UPDATE users SET cash_balance_cents=cash_balance_cents-?,updated_at=datetime('now') WHERE id=? AND cash_balance_cents>=? AND (cash_balance_cents-(SELECT COALESCE(SUM(amount_cents),0) FROM bonus_grants WHERE user_id=? AND unlock_at>datetime('now'))-(SELECT COALESCE(SUM(amount_cents),0) FROM referral_bonus_grants WHERE user_id=? AND unlock_at>datetime('now')))>=?`,[transaction.total_cents,r.user_id,transaction.total_cents,r.user_id,r.user_id,transaction.total_cents]);
        if(deducted.rowsAffected===0)throw requestError("Cannot approve — this user no longer has sufficient available balance for this withdrawal.",400);
        const completed=await tx.execute("UPDATE transactions SET status='completed' WHERE id=? AND user_id=? AND type='withdraw' AND status='awaiting_review'",[payload.transactionId,r.user_id]);
        if(completed.rowsAffected===0)throw requestError("This withdrawal was processed by another reviewer.");
        const user=await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id=?",[r.user_id]);
        result={type:"withdraw",amount:dollarsFromCents(transaction.amount_cents),cashBalance:dollarsFromCents(user.cash_balance_cents)};
      }else if(r.type==="kyc"){
        const payload=parse(r.payload);
        const submissionId=r.kyc_submission_id||payload.submissionId;
        if(submissionId){
          await tx.execute("UPDATE kyc_submissions SET status='approved',reviewed_by=?,reviewed_by_email=?,review_note=?,reviewed_at=datetime('now'),updated_at=datetime('now') WHERE id=?",[admin.id,admin.email,note||null,submissionId]);
        }
        await tx.execute("UPDATE users SET kyc_status='verified',kyc_id_status='verified',kyc_addr_status='verified',kyc_reviewed_at=datetime('now'),kyc_rejection_reason=NULL,updated_at=datetime('now') WHERE id=?",[r.user_id]);
        await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[r.user_id,"kyc_approved","Your identity verification (KYC) was approved. Full account access is now unlocked."]);
        result={type:"kyc",approved:true};
      }else if(r.type==="consultation"){
        await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[r.user_id,"consultation_approved","Your managed account consultation request was approved. Our team will follow up by email."]);
        result={type:"consultation",approved:true};
      }else if(r.type==="vip_interest"){
        const payload=parse(r.payload);
        await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[r.user_id,"vip_interest_approved",`Your ${payload.tier||"VIP"} interest request was received and reviewed.`]);
        result={type:"vip_interest",approved:true};
      }else if(r.type==="vip_membership"){
        const payload=parse(r.payload);
        const tier=payload.tier==="lifetime"?"lifetime":"monthly";
        const withdrawalFeePct=tier==="lifetime"?0:1.0;
        await tx.execute(
          `INSERT INTO vip_memberships (user_id,tier,status,withdrawal_fee_pct,approved_by,approved_at,updated_at)
           VALUES (?,?,'active',?,?,datetime('now'),datetime('now'))
           ON CONFLICT(user_id) DO UPDATE SET
             tier=excluded.tier,
             status='active',
             withdrawal_fee_pct=excluded.withdrawal_fee_pct,
             approved_by=excluded.approved_by,
             approved_at=datetime('now'),
             updated_at=datetime('now')`,
          [r.user_id,tier,withdrawalFeePct,admin.id]
        );
        const label=tier==="lifetime"
          ? "Your VIP Lifetime Membership is now active (0% withdrawal fee & full weekly digests)."
          : "Your VIP Monthly Membership is now active (1.0% withdrawal fee & weekly market digests).";
        await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[r.user_id,"vip_membership_approved",label]);
        const memberUser=await tx.queryOne("SELECT email,name FROM users WHERE id=?",[r.user_id]);
        result={type:"vip_membership",tier,withdrawalFeePct,userEmail:memberUser?.email||r.user_email,userName:memberUser?.name||r.user_name};
      }else if(r.type==="account_deletion"){
        const postedStrategy=await tx.queryOne("SELECT id FROM strategy_trades WHERE admin_id=? LIMIT 1",[r.user_id]);
        if(postedStrategy) throw requestError("This admin account authored strategy trades and cannot be deleted without preserving audit history. Ban/revoke the account instead.",409);
        const uid=r.user_id;
        // Null out non-cascading audit/reference columns so deletion works cleanly on Turso with foreign_keys=ON.
        await tx.execute("UPDATE users SET referred_by=NULL WHERE referred_by=?",[uid]);
        await tx.execute("UPDATE platform_settings SET updated_by=NULL WHERE updated_by=?",[uid]);
        await tx.execute("UPDATE stock_refresh_jobs SET requested_by=NULL WHERE requested_by=?",[uid]);
        await tx.execute("UPDATE security_events SET user_id=NULL WHERE user_id=?",[uid]);
        await tx.execute("UPDATE kyc_submissions SET reviewed_by=NULL WHERE reviewed_by=?",[uid]);
        await tx.execute("UPDATE support_conversations SET user_id=NULL WHERE user_id=?",[uid]);
        await tx.execute("UPDATE support_conversations SET assigned_admin_id=NULL WHERE assigned_admin_id=?",[uid]);
        // Delete child rows explicitly in safe order for legacy SQLite/Turso schemas lacking ON DELETE CASCADE.
        await tx.execute("DELETE FROM strategy_trade_mirrors WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM strategy_mirror_jobs WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM kyc_documents WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM kyc_submissions WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM card_deposits WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM crypto_deposit_assignments WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM internal_transfers WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM portfolio_holdings WHERE portfolio_id IN (SELECT id FROM portfolios WHERE user_id=?)",[uid]);
        await tx.execute("DELETE FROM portfolios WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM holdings WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM transactions WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM investment_plans WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM auto_invest_plans WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM price_alerts WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM bonus_grants WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM referral_bonus_grants WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM referrals WHERE referrer_id=? OR referee_id=?",[uid,uid]);
        await tx.execute("DELETE FROM user_preferences WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM vip_memberships WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM mfa_challenges WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM email_verification_tokens WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM password_reset_tokens WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM trusted_devices WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM refresh_tokens WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM sessions WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM push_subscriptions WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM user_dismissed_updates WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM site_updates WHERE target_user_id=?",[uid]);
        await tx.execute("DELETE FROM activity_log WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM admin_actions WHERE admin_id=?",[uid]);
        await tx.execute("DELETE FROM admin_requests WHERE user_id=?",[uid]);
        await tx.execute("DELETE FROM users WHERE id=?",[uid]);
      }
    }else{
      if(r.type==="deposit"&&r.card_deposit_id){
        await tx.execute("UPDATE card_deposits SET status='rejected',updated_at=datetime('now') WHERE id=?",[r.card_deposit_id]);
      }else if(r.type==="withdraw"){
        const payload=parse(r.payload);
        await tx.execute("UPDATE transactions SET status='rejected' WHERE id=? AND status='awaiting_review'",[payload.transactionId]);
      }else if(r.type==="kyc"){
        const payload=parse(r.payload);
        const submissionId=r.kyc_submission_id||payload.submissionId;
        if(submissionId){
          await tx.execute("UPDATE kyc_submissions SET status='rejected',reviewed_by=?,reviewed_by_email=?,review_note=?,reviewed_at=datetime('now'),updated_at=datetime('now') WHERE id=?",[admin.id,admin.email,note||"Documents did not meet verification standards",submissionId]);
        }
        await tx.execute("UPDATE users SET kyc_status='rejected',kyc_id_status='rejected',kyc_addr_status='rejected',kyc_reviewed_at=datetime('now'),kyc_rejection_reason=?,updated_at=datetime('now') WHERE id=?",[note||"Documents did not meet verification standards",r.user_id]);
      }else if(r.type==="vip_membership"){
        await tx.execute("UPDATE vip_memberships SET status='revoked',updated_at=datetime('now') WHERE user_id=? AND status='pending'",[r.user_id]);
        result={type:"vip_membership_rejected"};
      }
      await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[r.user_id,"request_rejected",`Your ${r.type.replace(/_/g," ")} request was rejected${note?`: ${note}`:""}`]);
    }

    if(!(action==="approve"&&r.type==="account_deletion")){
      const reviewed=await tx.execute("UPDATE admin_requests SET status=?,reviewed_by=?,reviewed_by_email=?,reviewed_at=datetime('now'),admin_note=? WHERE id=? AND status='processing'",[action==="approve"?"approved":"rejected",admin.id,admin.email,note||null,r.id]);
      if(reviewed.rowsAffected===0)throw requestError("Request could not be finalized");
    }
    return result;
  });

  if(postCommit?.type==="deposit"){
    try{await notifyUserPush(r.user_id,{type:"balance_update",title:"Deposit confirmed",body:`$${postCommit.amount.toLocaleString()} was added to your balance`,cashBalance:postCommit.cashBalance});}catch(error){console.error("Deposit approved but balance push failed:",error.message);}
    try{await applyDepositBonus(r.user_id,postCommit.amount,postCommit.transactionId);}catch(error){console.error("Deposit bonus check failed (deposit itself still succeeded):",error.message);}
    try{await checkReferralBonus(r.user_id);}catch(error){console.error("Referral bonus check failed (deposit itself still succeeded):",error.message);}
  }else if(postCommit?.type==="withdraw"){
    try{await notifyUserPush(r.user_id,{type:"balance_update",title:"Withdrawal approved",body:`$${postCommit.amount.toLocaleString()} withdrawal approved`,cashBalance:postCommit.cashBalance});}catch(error){console.error("Withdrawal approved but balance push failed:",error.message);}
  }else if(postCommit?.type==="kyc"){
    try{await notifyUserPush(r.user_id,{type:"kyc_update",title:"KYC Approved",body:"Your identity verification is complete. Full platform access is unlocked."});}catch(error){console.error("KYC approved push failed:",error.message);}
  }else if(postCommit?.type==="vip_membership"){
    const tierTitle=postCommit.tier==="lifetime"?"VIP Lifetime Membership":"VIP Monthly Membership";
    try{await notifyUserPush(r.user_id,{type:"vip_update",title:`${tierTitle} Active`,body:`Your ${tierTitle} has been approved (${postCommit.withdrawalFeePct}% withdrawal fee).`});}catch(error){console.error("VIP approved push failed:",error.message);}
    if(postCommit.userEmail&&!String(postCommit.userEmail).endsWith("@telegram.wave.local")){
      try{
        const subject=`Welcome to Wave ${tierTitle}`;
        const text=`Hi ${postCommit.userName||"there"},\n\nYour ${tierTitle} is now active.\nWithdrawal fee tier: ${postCommit.withdrawalFeePct}%\nYou will receive factual weekly market metric digests directly in your Wave account and inbox.`;
        const html=`<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px;color:#111827"><h1 style="margin:0 0 12px;font-size:22px">Welcome to Wave ${tierTitle}</h1><p style="line-height:1.6;color:#4b5563">Hi ${String(postCommit.userName||"there").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}, your ${tierTitle} is now active.</p><p style="line-height:1.6;color:#374151"><strong>Withdrawal fee rate:</strong> ${postCommit.withdrawalFeePct}%</p><p style="line-height:1.6;color:#6b7280;font-size:13px">Factual weekly market metric digests will appear in your VIP dashboard and inbox.</p></div>`;
        const mailRes=await sendEmail({to:postCommit.userEmail,subject,text,html,tags:[{name:"type",value:"vip_welcome"}]});
        if(mailRes?.error)console.warn("VIP welcome email skipped/failed:",mailRes.error.message||mailRes.error);
      }catch(error){console.warn("VIP welcome email failed:",error.message);}
    }
  }else if(postCommit?.type==="vip_membership_rejected"){
    try{await notifyUserPush(r.user_id,{type:"vip_update",title:"VIP Membership Request Update",body:`Your VIP membership request was not approved${note?`: ${note}`:"."}`});}catch(error){console.error("VIP rejected push failed:",error.message);}
  }
}

// ── Strategy trade mirroring ────────────────────────────────────────────
// One admin-logged trade against the strategy's own account gets mirrored,
// proportionally, into every subscriber's own copier portfolio. Proportion
// is (trade $ value) / (strategy account's total value *before* this
// trade) — that ratio then gets applied to each subscriber's own total
// value, so someone who put in $250 and someone who put in $2,500 both see
// the same %, scaled to their own account.
//
// The strategy trade writes durable subscriber jobs in the same database
// transaction. services/strategyMirroring.js applies each job atomically and
// resumes pending or stale work after a restart.
function sanitizeStrategyAvatarUrl(raw){
  if(raw===null||raw===undefined) return null;
  const s=String(raw).trim().slice(0,500);
  if(!s) return null;
  if(s.startsWith("/")) return s;
  try{
    const u=new URL(s);
    if(u.protocol==="https:"||u.protocol==="http:") return u.toString();
  }catch{}
  return null;
}

router.post("/strategies",requirePermission("access_admin"),async(req,res)=>{try{
  const name=String(req.body.name||"").trim();
  const description=String(req.body.description||"").trim();
  const riskLevel=String(req.body.riskLevel||"Balanced").trim().slice(0,60)||"Balanced";
  const assetFocus=String(req.body.assetFocus||"Crypto & U.S. Equities").trim().slice(0,120)||"Crypto & U.S. Equities";
  const traderHandle=req.body.traderHandle?String(req.body.traderHandle).trim().replace(/^@+/,"").slice(0,60)||null:null;
  const avatarUrl=sanitizeStrategyAvatarUrl(req.body.avatarUrl);
  const feeCents=parseMoneyToCents(req.body.fee,{allowZero:true});
  const fee=dollarsFromCents(feeCents);
  const autoTradeEnabled=req.body.autoTradeEnabled?1:0;
  let autoIntervalMinutes=15;
  if(req.body.autoIntervalMinutes!==undefined){
    const parsed=Number(req.body.autoIntervalMinutes);
    if(!Number.isInteger(parsed)||parsed<1||parsed>1440)return res.status(400).json({error:"autoIntervalMinutes must be an integer between 1 and 1440"});
    autoIntervalMinutes=parsed;
  }
  const autoTradeProfile=req.body.autoTradeProfile!==undefined
    ? String(req.body.autoTradeProfile||"").trim().toLowerCase()
    : "balanced";
  if(!VALID_PROFILES.includes(autoTradeProfile))return res.status(400).json({error:`autoTradeProfile must be one of: ${VALID_PROFILES.join(", ")}`});
  if(!name)return res.status(400).json({error:"Name and a valid non-negative fee are required"});
  const created=await withTransaction(async tx=>{
    const portfolio=await tx.execute("INSERT INTO portfolios (user_id,type,cash_balance,cash_balance_cents) VALUES (NULL,'strategy',0,0)");
    const strategy=await tx.execute(
      "INSERT INTO strategies (name,description,fee,fee_cents,portfolio_id,status,risk_level,asset_focus,avatar_url,trader_handle,auto_trade_enabled,auto_interval_minutes,auto_trade_profile) VALUES (?,?,?,?,?, 'active',?,?,?,?,?,?,?)",
      [name,description,fee,feeCents,portfolio.lastInsertRowid,riskLevel,assetFocus,avatarUrl,traderHandle,autoTradeEnabled,autoIntervalMinutes,autoTradeProfile]
    );
    await tx.execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[req.user.id,req.user.email,"create_strategy",req.user.id,name]);
    return {strategyId:strategy.lastInsertRowid,portfolioId:portfolio.lastInsertRowid};
  });
  res.status(201).json({message:"Strategy created",...created});
}catch(err){res.status(err instanceof TypeError||err instanceof RangeError?400:500).json({error:err.message});}});

router.patch("/strategies/:id",requirePermission("access_admin"),async(req,res)=>{try{
  const strategyId=parseInt(req.params.id,10);
  if(!Number.isInteger(strategyId)||strategyId<=0)return res.status(400).json({error:"Invalid strategy id"});
  const existing=await queryOne("SELECT * FROM strategies WHERE id=?",[strategyId]);
  if(!existing)return res.status(404).json({error:"Strategy not found"});

  const {name,description,fee,status,riskLevel,assetFocus,avatarUrl,traderHandle,autoTradeEnabled,autoIntervalMinutes,autoTradeProfile}=req.body||{};
  const sets=[];
  const vals=[];
  if(name!==undefined){
    const cleanName=String(name).trim().slice(0,120);
    if(!cleanName)return res.status(400).json({error:"name cannot be empty"});
    sets.push("name=?");vals.push(cleanName);
  }
  if(description!==undefined){
    sets.push("description=?");vals.push(String(description||"").trim().slice(0,500));
  }
  if(fee!==undefined){
    const feeCents=parseMoneyToCents(fee,{allowZero:true});
    sets.push("fee=?","fee_cents=?");vals.push(dollarsFromCents(feeCents),feeCents);
  }
  if(status!==undefined){
    const cleanStatus=String(status).trim().toLowerCase();
    if(!["active","paused","inactive"].includes(cleanStatus))return res.status(400).json({error:"status must be active, paused, or inactive"});
    sets.push("status=?");vals.push(cleanStatus);
  }
  if(riskLevel!==undefined){
    const cleanRisk=String(riskLevel).trim().slice(0,60);
    if(!cleanRisk)return res.status(400).json({error:"riskLevel cannot be empty"});
    sets.push("risk_level=?");vals.push(cleanRisk);
  }
  if(assetFocus!==undefined){
    const cleanFocus=String(assetFocus).trim().slice(0,120);
    if(!cleanFocus)return res.status(400).json({error:"assetFocus cannot be empty"});
    sets.push("asset_focus=?");vals.push(cleanFocus);
  }
  if(traderHandle!==undefined){
    const cleanHandle=traderHandle?String(traderHandle).trim().replace(/^@+/,"").slice(0,60)||null:null;
    sets.push("trader_handle=?");vals.push(cleanHandle);
  }
  if(avatarUrl!==undefined){
    const cleanAvatar=sanitizeStrategyAvatarUrl(avatarUrl);
    sets.push("avatar_url=?");vals.push(cleanAvatar);
  }
  if(autoTradeEnabled!==undefined){
    sets.push("auto_trade_enabled=?");vals.push(autoTradeEnabled?1:0);
  }
  if(autoIntervalMinutes!==undefined){
    const parsed=Number(autoIntervalMinutes);
    if(!Number.isInteger(parsed)||parsed<1||parsed>1440)return res.status(400).json({error:"autoIntervalMinutes must be an integer between 1 and 1440"});
    sets.push("auto_interval_minutes=?");vals.push(parsed);
  }
  if(autoTradeProfile!==undefined){
    const cleanProfile=String(autoTradeProfile||"").trim().toLowerCase();
    if(!VALID_PROFILES.includes(cleanProfile))return res.status(400).json({error:`autoTradeProfile must be one of: ${VALID_PROFILES.join(", ")}`});
    sets.push("auto_trade_profile=?");vals.push(cleanProfile);
  }
  if(!sets.length)return res.status(400).json({error:"No strategy fields provided to update"});

  vals.push(strategyId);
  await execute(`UPDATE strategies SET ${sets.join(",")} WHERE id=?`,vals);
  await logAdminAction(req.user,"update_strategy",req.user.id,`strategy ${strategyId}`);
  const updated=await queryOne("SELECT id,name,description,fee,portfolio_id,status,risk_level,asset_focus,avatar_url,trader_handle,auto_trade_enabled,auto_interval_minutes,last_auto_trade_at,auto_trade_profile FROM strategies WHERE id=?",[strategyId]);
  res.json({
    message:"Strategy updated",
    strategy:{
      id:updated.id,
      name:updated.name,
      description:updated.description,
      fee:updated.fee,
      status:updated.status,
      riskLevel:updated.risk_level,
      assetFocus:updated.asset_focus,
      avatarUrl:updated.avatar_url||null,
      traderHandle:updated.trader_handle||null,
      autoTradeEnabled:Boolean(updated.auto_trade_enabled),
      autoIntervalMinutes:Number(updated.auto_interval_minutes||15),
      lastAutoTradeAt:updated.last_auto_trade_at||null,
      autoTradeProfile:updated.auto_trade_profile||"balanced",
    },
  });
}catch(err){res.status(err instanceof TypeError||err instanceof RangeError?400:500).json({error:err.message});}});

// Fund the strategy's own trading account so it can actually hold a real
// position (separate from a user's transfer — this is the platform seeding
// its own paper account, e.g. "give Apex Momentum $10,000 to trade with").
router.post("/strategies/:id/fund",requirePermission("access_admin"),async(req,res)=>{try{const amountCents=parseMoneyToCents(req.body.amount);const amount=dollarsFromCents(amountCents);const outcome=await withTransaction(async tx=>{const strategy=await tx.queryOne("SELECT id,portfolio_id FROM strategies WHERE id=?",[req.params.id]);if(!strategy)return {error:"Strategy not found"};await tx.execute("UPDATE portfolios SET cash_balance_cents=cash_balance_cents+?,updated_at=datetime('now') WHERE id=?",[amountCents,strategy.portfolio_id]);await tx.execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[req.user.id,req.user.email,"fund_strategy",req.user.id,`$${amount} to strategy ${strategy.id}`]);return {};});if(outcome.error)return res.status(404).json({error:outcome.error});res.json({message:`Funded strategy with $${amount.toLocaleString()}`});}catch(err){res.status(err instanceof TypeError||err instanceof RangeError?400:500).json({error:err.message});}});

router.post("/strategies/:id/trades",requirePermission("access_admin"),async(req,res)=>{
  try{
    const strategyId=parseInt(req.params.id,10);
    const symbol=String(req.body.symbol||"").toUpperCase().trim();
    const side=String(req.body.side||"").toLowerCase();
    const amount=Number(req.body.amount);
    if(!symbol||!["buy","sell"].includes(side)||!Number.isFinite(amount)||amount<=0)
      return res.status(400).json({error:"symbol, side (buy/sell), and a positive amount are required"});

    const strategy=await queryOne("SELECT id,name,portfolio_id FROM strategies WHERE id=?",[strategyId]);
    if(!strategy)return res.status(404).json({error:"Strategy not found"});

    const priceRow=await queryOne("SELECT price FROM price_cache WHERE symbol=?",[symbol]);
    if(!priceRow)return res.status(404).json({error:`Unknown symbol: ${symbol}`});
    const price=priceRow.price;
    const subtotal=amount*price;
    const subtotalCents=roundMoneyToCents(subtotal);

    const before=await valuePortfolio(strategy.portfolio_id);
    if(!before||before.totalValue<=0)
      return res.status(400).json({error:"Fund the strategy's account before logging trades against it"});
    const proportion=subtotal/before.totalValue;

    const outcome=await withTransaction(async tx=>{
      if(side==="buy"){
        const deduct=await tx.execute("UPDATE portfolios SET cash_balance_cents=cash_balance_cents-?,updated_at=datetime('now') WHERE id=? AND cash_balance_cents>=?",[subtotalCents,strategy.portfolio_id,subtotalCents]);
        if(deduct.rowsAffected===0)return {error:"Strategy account has insufficient cash for this trade"};
        await tx.execute("INSERT INTO portfolio_holdings (portfolio_id,symbol,amount,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(portfolio_id,symbol) DO UPDATE SET amount=amount+excluded.amount,updated_at=excluded.updated_at",[strategy.portfolio_id,symbol,amount]);
      }else{
        const deduct=await tx.execute("UPDATE portfolio_holdings SET amount=amount-?,updated_at=datetime('now') WHERE portfolio_id=? AND symbol=? AND amount>=?",[amount,strategy.portfolio_id,symbol,amount]);
        if(deduct.rowsAffected===0)return {error:"Strategy account doesn't hold enough of this symbol to sell"};
        await tx.execute("UPDATE portfolios SET cash_balance_cents=cash_balance_cents+?,updated_at=datetime('now') WHERE id=?",[subtotalCents,strategy.portfolio_id]);
      }
      const inserted=await tx.execute("INSERT INTO strategy_trades (strategy_id,symbol,side,amount,price,admin_id) VALUES (?,?,?,?,?,?)",[strategyId,symbol,side,amount,price,req.user.id]);
      await tx.execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[req.user.id,req.user.email,"log_strategy_trade",req.user.id,`${side} ${amount} ${symbol} on ${strategy.name}`]);
      const queued=await enqueueStrategyMirrorJobs(tx,{strategyId,tradeId:inserted.lastInsertRowid,proportion});
      return {tradeId:inserted.lastInsertRowid,queued};
    });
    if(outcome.error)return res.status(400).json({error:outcome.error});
    let mirrorResults=[];
    let recoveryScheduled=false;
    try{
      mirrorResults=await processStrategyMirrorJobsForTrade(outcome.tradeId);
    }catch(error){
      // The core trade and jobs are already committed. Report success so an
      // admin retry cannot duplicate the strategy trade; the worker resumes it.
      recoveryScheduled=true;
      console.error(`Immediate strategy mirror processing failed for trade ${outcome.tradeId}:`,error.message);
    }
    res.status(201).json({
      message:`Logged ${side} ${amount} ${symbol} for ${strategy.name}`,
      tradeId:outcome.tradeId,
      proportion,
      queued:outcome.queued,
      mirrored:mirrorResults.filter(result=>result.status==="completed").length,
      skipped:mirrorResults.filter(result=>result.status==="skipped").length,
      recoveryScheduled,
      mirrorResults,
    });
  }catch(err){res.status(500).json({error:err.message});}
});

router.post("/strategies/:id/auto-trade-now",requirePermission("access_admin"),async(req,res)=>{try{
  const strategyId=parseInt(req.params.id,10);
  if(!Number.isInteger(strategyId)||strategyId<=0)return res.status(400).json({error:"Invalid strategy id"});
  const result=await executeAutoTradeForStrategy(strategyId,{adminId:req.user.id});
  if(result.notFound)return res.status(404).json({error:result.error||"Strategy not found"});
  if(result.skipped)return res.status(400).json({error:result.error||"Automated trade skipped",reason:result.reason,skipped:true});
  await logAdminAction(req.user,"auto_trade_strategy",req.user.id,`${result.side} ${result.amount} ${result.symbol} on ${result.strategyName}`);
  res.status(201).json({
    message:`Executed ${result.side} ${result.amount} ${result.symbol} for ${result.strategyName}`,
    ...result,
  });
}catch(err){res.status(500).json({error:err.message});}});

router.get("/strategies",requirePermission("access_admin"),async(req,res)=>{try{
  const strategies=await queryAll("SELECT id,name,description,fee,portfolio_id,status,risk_level,asset_focus,avatar_url,trader_handle,auto_trade_enabled,auto_interval_minutes,last_auto_trade_at,auto_trade_profile FROM strategies ORDER BY id DESC");
  if(!strategies.length)return res.json({strategies:[]});
  const strategyIds=strategies.map(s=>s.id);
  const placeholders=strategyIds.map(()=>"?").join(",");
  const [valuesByPortfolio,subRows]=await Promise.all([
    valuePortfolios(strategies.map(s=>s.portfolio_id)),
    queryAll(`SELECT strategy_id, COUNT(*) AS c FROM portfolios WHERE type='copier' AND strategy_id IN (${placeholders}) GROUP BY strategy_id`,strategyIds),
  ]);
  const subsByStrategy=new Map(subRows.map(r=>[Number(r.strategy_id),Number(r.c||0)]));
  const enriched=strategies.map(s=>{
    const value=valuesByPortfolio.get(Number(s.portfolio_id));
    return {
      id:s.id,
      name:s.name,
      description:s.description,
      fee:s.fee,
      status:s.status,
      riskLevel:s.risk_level||"Balanced",
      assetFocus:s.asset_focus||"Crypto & U.S. Equities",
      avatarUrl:s.avatar_url||null,
      traderHandle:s.trader_handle||null,
      autoTradeEnabled:Boolean(s.auto_trade_enabled),
      autoIntervalMinutes:Number(s.auto_interval_minutes||15),
      lastAutoTradeAt:s.last_auto_trade_at||null,
      autoTradeProfile:s.auto_trade_profile||"balanced",
      cashBalance:value?.cashBalance??0,
      holdingsValue:value?.holdingsValue??0,
      totalValue:value?.totalValue??0,
      subscribers:subsByStrategy.get(Number(s.id))??0,
    };
  });
  res.json({strategies:enriched});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/strategies/mirror-jobs",requirePermission("access_admin"),async(req,res)=>{try{
  const status=req.query.status?String(req.query.status):null;
  const allowed=["pending","processing","retry","completed","skipped","failed"];
  if(status&&!allowed.includes(status))return res.status(400).json({error:`status must be one of: ${allowed.join(", ")}`});
  const jobs=await listStrategyMirrorJobs({status,limit:req.query.limit});
  res.json({jobs});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/strategies/mirror-jobs/:jobId/retry",requirePermission("access_admin"),async(req,res)=>{try{
  const retried=await retryStrategyMirrorJob(req.params.jobId);
  if(!retried)return res.status(409).json({error:"Only failed or skipped mirror jobs can be retried"});
  res.json({message:"Mirror job queued for retry"});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/strategies/:id/trades",requirePermission("access_admin"),async(req,res)=>{try{const trades=await queryAll("SELECT id,symbol,side,amount,price,created_at FROM strategy_trades WHERE strategy_id=? ORDER BY created_at DESC LIMIT 50",[req.params.id]);res.json({trades});}catch(err){res.status(500).json({error:err.message});}});

// ── Managed accounts (admin-set-up, not self-service) ──────────────────
async function getOrCreateManagedPortfolio(userId){
  return withTransaction(async tx=>{
    const portfolio=await tx.queryOne("SELECT id FROM portfolios WHERE user_id=? AND type='managed'",[userId]);
    if(portfolio)return portfolio.id;
    const created=await tx.execute("INSERT INTO portfolios (user_id,type,cash_balance,cash_balance_cents) VALUES (?, 'managed', 0, 0)",[userId]);
    return created.lastInsertRowid;
  });
}

router.get("/managed",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll("SELECT p.id,p.user_id,u.email,u.name,p.created_at FROM portfolios p JOIN users u ON u.id=p.user_id WHERE p.type='managed' ORDER BY p.created_at DESC");
  const valuesByPortfolio=await valuePortfolios(rows.map(r=>r.id));
  const enriched=rows.map(r=>{
    const value=valuesByPortfolio.get(Number(r.id))||{cashBalance:0,holdingsValue:0,totalValue:0};
    return {portfolioId:r.id,userId:r.user_id,email:r.email,name:r.name,cashBalance:value.cashBalance,holdingsValue:value.holdingsValue,totalValue:value.totalValue,createdAt:r.created_at};
  });
  res.json({accounts:enriched});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/managed/:userId",requirePermission("access_admin"),async(req,res)=>{try{
  const targetUser=await queryOne("SELECT id,email FROM users WHERE id=?",[req.params.userId]);
  if(!targetUser)return res.status(404).json({error:"User not found"});
  const portfolioId=await getOrCreateManagedPortfolio(targetUser.id);
  await logAdminAction(req.user,"create_managed_account",targetUser.id,targetUser.email);
  res.status(201).json({message:`Managed account ready for ${targetUser.email}`,portfolioId});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/managed/:userId/fund",requirePermission("access_admin"),async(req,res)=>{try{
  const amountCents=parseMoneyToCents(req.body.amount);
  const amount=dollarsFromCents(amountCents);
  const targetUser=await queryOne("SELECT id,email FROM users WHERE id=?",[req.params.userId]);
  if(!targetUser)return res.status(404).json({error:"User not found"});
  const portfolioId=await getOrCreateManagedPortfolio(targetUser.id);
  await withTransaction(async tx=>{
    await tx.execute("UPDATE portfolios SET cash_balance_cents=cash_balance_cents+?,updated_at=datetime('now') WHERE id=?",[amountCents,portfolioId]);
    await tx.execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[req.user.id,req.user.email,"fund_managed_account",targetUser.id,`$${amount} to ${targetUser.email}`]);
  });
  res.json({message:`Added $${amount.toLocaleString()} to ${targetUser.email}'s managed account`});
}catch(err){res.status(500).json({error:err.message});}});

// Allocate real assets into a managed account — same guarded atomic
// deduct-then-hold pattern as strategy trades, just with no mirroring
// (a managed account has no subscribers, it's just that one user's account).
router.post("/managed/:userId/allocate",requirePermission("access_admin"),async(req,res)=>{try{
  const symbol=String(req.body.symbol||"").toUpperCase().trim();
  const amount=Number(req.body.amount);
  if(!symbol||!Number.isFinite(amount)||amount<=0)return res.status(400).json({error:"symbol and a positive amount are required"});
  const targetUser=await queryOne("SELECT id,email FROM users WHERE id=?",[req.params.userId]);
  if(!targetUser)return res.status(404).json({error:"User not found"});
  const priceRow=await queryOne("SELECT price FROM price_cache WHERE symbol=?",[symbol]);
  if(!priceRow)return res.status(404).json({error:`Unknown symbol: ${symbol}`});
  const portfolioId=await getOrCreateManagedPortfolio(targetUser.id);
  const cost=amount*priceRow.price;
  const costCents=roundMoneyToCents(cost);
  const outcome=await withTransaction(async tx=>{
    const deduct=await tx.execute("UPDATE portfolios SET cash_balance_cents=cash_balance_cents-?,updated_at=datetime('now') WHERE id=? AND cash_balance_cents>=?",[costCents,portfolioId,costCents]);
    if(deduct.rowsAffected===0)return {error:"Managed account has insufficient cash — fund it first"};
    await tx.execute("INSERT INTO portfolio_holdings (portfolio_id,symbol,amount,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(portfolio_id,symbol) DO UPDATE SET amount=amount+excluded.amount,updated_at=excluded.updated_at",[portfolioId,symbol,amount]);
    await tx.execute("INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",[req.user.id,req.user.email,"allocate_managed_account",targetUser.id,`${amount} ${symbol} for ${targetUser.email}`]);
    await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[targetUser.id,"managed_allocation",`Your managed account allocated ${amount} ${symbol}`]);
    return {};
  });
  if(outcome.error)return res.status(400).json({error:outcome.error});
  res.status(201).json({message:`Allocated ${amount} ${symbol} to ${targetUser.email}'s managed account`});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/managed/:portfolioId/withdraw",requirePermission("access_admin"),async(req,res)=>{try{
  const portfolioId=Number(req.params.portfolioId);
  if(!Number.isInteger(portfolioId)||portfolioId<=0)return res.status(400).json({error:"Invalid portfolioId"});
  const destination=String(req.body?.destination||"user_cash").trim().toLowerCase();
  if(!["user_cash","external"].includes(destination))return res.status(400).json({error:"destination must be 'user_cash' or 'external'"});
  const reason=String(req.body?.reason||"").trim().slice(0,240);
  const amountCents=parseMoneyToCents(req.body?.amount);
  const amount=dollarsFromCents(amountCents);
  const referenceId=generateReferenceId("TRF");

  const outcome=await withTransaction(async tx=>{
    const portfolio=await tx.queryOne("SELECT id,user_id,type,cash_balance_cents FROM portfolios WHERE id=? AND type='managed'",[portfolioId]);
    if(!portfolio)return {error:"Managed account not found",status:404};
    const deducted=await tx.execute(
      "UPDATE portfolios SET cash_balance_cents=cash_balance_cents-?,updated_at=datetime('now') WHERE id=? AND type='managed' AND cash_balance_cents>=?",
      [amountCents,portfolioId,amountCents]
    );
    if(deducted.rowsAffected===0)return {error:"Insufficient cash balance in managed account",status:400};

    if(destination==="user_cash"){
      const credited=await tx.execute(
        "UPDATE users SET cash_balance_cents=cash_balance_cents+?,updated_at=datetime('now') WHERE id=?",
        [amountCents,portfolio.user_id]
      );
      if(credited.rowsAffected===0)throw requestError("Managed account owner no longer exists",404);
      await tx.execute(
        `INSERT INTO internal_transfers (user_id,direction,portfolio_id,amount,amount_cents,reference_id,verification_status,status)
         VALUES (?,'from_portfolio',?,?,?,?,'not_required','completed')`,
        [portfolio.user_id,portfolioId,amount,amountCents,referenceId]
      );
    }

    const actionDetail=`${destination==="user_cash"?"to user_cash":"external"} $${amount.toLocaleString()}${reason?` — ${reason}`:""} (portfolio #${portfolioId})`;
    await tx.execute(
      "INSERT INTO admin_actions (admin_id,admin_email,action,target_user_id,reason) VALUES (?,?,?,?,?)",
      [req.user.id,req.user.email,"withdraw_managed_account",portfolio.user_id,actionDetail]
    );
    const destText=destination==="user_cash"?"returned to your main cash balance":"withdrawn externally";
    await tx.execute(
      "INSERT INTO activity_log (user_id,type,label,amount,amount_cents) VALUES (?,'managed_withdraw',?,?,?)",
      [portfolio.user_id,`$${amount.toLocaleString()} ${destText} from your managed account (${referenceId})${reason?`: ${reason}`:""}`,amount,amountCents]
    );

    const updatedPortfolio=await tx.queryOne("SELECT cash_balance_cents FROM portfolios WHERE id=?",[portfolioId]);
    const updatedUser=await tx.queryOne("SELECT cash_balance_cents FROM users WHERE id=?",[portfolio.user_id]);
    return {
      referenceId,
      destination,
      amount,
      cashBalance:dollarsFromCents(Number(updatedPortfolio?.cash_balance_cents||0)),
      mainCashBalance:dollarsFromCents(Number(updatedUser?.cash_balance_cents||0)),
    };
  });

  if(outcome.error)return res.status(outcome.status||400).json({error:outcome.error});
  res.json({
    message:destination==="user_cash"
      ? `Returned $${amount.toLocaleString()} from managed account to user main cash balance`
      : `Debited $${amount.toLocaleString()} externally from managed account`,
    ...outcome,
  });
}catch(err){res.status(err.status||(err instanceof TypeError||err instanceof RangeError?400:500)).json({error:err.message});}});

router.get("/deposits",requirePermission("manage_requests"),async(req,res)=>{try{
  const rows=await queryAll(
    "SELECT * FROM admin_requests WHERE type='deposit' ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC, id DESC"
  );
  const parsedPayloads=new Map();
  const cardIds=[];
  const reqIds=[];
  const txIds=[];
  const refIds=[];
  for(const r of rows){
    const payload=parse(r.payload);
    parsedPayloads.set(r.id,payload);
    reqIds.push(Number(r.id));
    const cdId=Number(r.card_deposit_id||payload.cardDepositId);
    if(Number.isInteger(cdId)&&cdId>0)cardIds.push(cdId);
    const txId=Number(payload.transactionId);
    if(Number.isInteger(txId)&&txId>0)txIds.push(txId);
    if(payload.referenceId)refIds.push(String(payload.referenceId));
  }

  const uniqueCardIds=Array.from(new Set(cardIds));
  const uniqueReqIds=Array.from(new Set(reqIds));
  const cardById=new Map();
  const cardByReqId=new Map();
  if(uniqueCardIds.length||uniqueReqIds.length){
    const conds=[];
    const args=[];
    if(uniqueCardIds.length){
      conds.push(`id IN (${uniqueCardIds.map(()=>"?").join(",")})`);
      args.push(...uniqueCardIds);
    }
    if(uniqueReqIds.length){
      conds.push(`admin_request_id IN (${uniqueReqIds.map(()=>"?").join(",")})`);
      args.push(...uniqueReqIds);
    }
    const cardRows=await queryAll(
      `SELECT id,user_id,reference_id,amount,amount_cents,cardholder_name,card_brand,card_last4,
              masked_pan,exp_month,exp_year,billing_address,billing_city,billing_state,billing_zip,
              billing_country,status,admin_request_id,created_at
       FROM card_deposits
       WHERE ${conds.join(" OR ")}`,
      args
    );
    for(const c of cardRows){
      cardById.set(Number(c.id),c);
      if(c.admin_request_id!=null)cardByReqId.set(Number(c.admin_request_id),c);
      if(c.reference_id)refIds.push(String(c.reference_id));
    }
  }

  const uniqueTxIds=Array.from(new Set(txIds));
  const uniqueRefIds=Array.from(new Set(refIds.filter(Boolean)));
  const txById=new Map();
  const txByRef=new Map();
  if(uniqueTxIds.length||uniqueRefIds.length){
    const conds=[];
    const args=[];
    if(uniqueTxIds.length){
      conds.push(`id IN (${uniqueTxIds.map(()=>"?").join(",")})`);
      args.push(...uniqueTxIds);
    }
    if(uniqueRefIds.length){
      conds.push(`reference_id IN (${uniqueRefIds.map(()=>"?").join(",")})`);
      args.push(...uniqueRefIds);
    }
    const txRows=await queryAll(
      `SELECT id,status,reference_id,source,coin_key,network,destination_address,metadata,created_at
       FROM transactions
       WHERE ${conds.join(" OR ")}`,
      args
    );
    for(const t of txRows){
      txById.set(Number(t.id),t);
      if(t.reference_id)txByRef.set(String(t.reference_id),t);
    }
  }

  let pending=0,approved=0,rejected=0,cardCount=0,cryptoCount=0;
  let totalPendingCents=0,totalApprovedCents=0;
  const deposits=rows.map(r=>{
    const payload=parsedPayloads.get(r.id)||{};
    const cdId=Number(r.card_deposit_id||payload.cardDepositId);
    const card=(Number.isInteger(cdId)&&cardById.get(cdId))||cardByReqId.get(Number(r.id))||null;
    const txId=Number(payload.transactionId);
    const refId=payload.referenceId||card?.reference_id||null;
    const tx=(Number.isInteger(txId)&&txById.get(txId))||(refId&&txByRef.get(String(refId)))||null;
    const txMeta=parse(tx?.metadata);
    const rawMethod=payload.method||(card?"card":(tx?.source||(payload.coinKey||payload.coin||tx?.coin_key?"crypto":"unknown")));
    const method=String(rawMethod||"unknown").toLowerCase();
    const amountCents=Number(r.amount_cents??roundMoneyToCents(Number(r.amount||0)));

    if(r.status==="pending"){pending+=1;totalPendingCents+=amountCents;}
    else if(r.status==="approved"){approved+=1;totalApprovedCents+=amountCents;}
    else if(r.status==="rejected"){rejected+=1;}

    if(method==="card")cardCount+=1;
    else if(method==="crypto")cryptoCount+=1;

    const billingParts=[
      card?.billing_address||payload.billingAddress,
      card?.billing_city||payload.billingCity,
      card?.billing_state||payload.billingState,
      card?.billing_zip||payload.billingZip,
      card?.billing_country||payload.billingCountry,
    ].map(v=>String(v||"").trim()).filter(Boolean);

    return {
      ...r,
      method,
      reference_id:tx?.reference_id||refId||null,
      card_brand:card?.card_brand||payload.cardBrand||null,
      card_last4:card?.card_last4||payload.cardLast4||null,
      masked_pan:card?.masked_pan||payload.maskedPan||(card?.card_last4?`•••• •••• •••• ${card.card_last4}`:null),
      cardholder_name:card?.cardholder_name||payload.cardholderName||null,
      exp_month:card?.exp_month||payload.expMonth||null,
      exp_year:card?.exp_year||payload.expYear||null,
      billing_summary:billingParts.length?billingParts.join(", "):null,
      billing_city:card?.billing_city||payload.billingCity||null,
      billing_state:card?.billing_state||payload.billingState||null,
      billing_zip:card?.billing_zip||payload.billingZip||null,
      billing_country:card?.billing_country||payload.billingCountry||null,
      card_status:card?.status||null,
      coin:payload.coin||txMeta.coin||null,
      coin_key:tx?.coin_key||payload.coinKey||txMeta.coinKey||null,
      network:tx?.network||payload.network||txMeta.network||null,
      destination_address:tx?.destination_address||payload.destinationAddress||txMeta.destinationAddress||null,
      sender_address:payload.senderAddress||txMeta.senderAddress||null,
      tx_hash:payload.reference||txMeta.txReference||txMeta.txHash||payload.txHash||null,
      tx_status:tx?.status||null,
      tx_id:tx?.id||null,
    };
  });

  res.json({
    deposits,
    summary:{
      pending,
      approved,
      rejected,
      cardCount,
      cryptoCount,
      totalPendingUsd:dollarsFromCents(totalPendingCents),
      totalApprovedUsd:dollarsFromCents(totalApprovedCents),
    },
  });
}catch(err){res.status(500).json({error:err.message});}});

router.get("/vip",requirePermission("manage_announcements"),async(req,res)=>{try{
  const [memberships,digests]=await Promise.all([
    queryAll(
      `SELECT vm.id,vm.user_id,vm.tier,vm.status,vm.withdrawal_fee_pct,vm.approved_by,vm.approved_at,vm.created_at,vm.updated_at,
              u.email AS user_email,u.name AS user_name,u.avatar_url AS user_avatar_url
       FROM vip_memberships vm
       JOIN users u ON u.id=vm.user_id
       ORDER BY CASE vm.status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END, vm.updated_at DESC`
    ),
    queryAll(
      "SELECT id,tier_scope,subject,summary,payload_json,sent_count,created_at FROM vip_digests ORDER BY created_at DESC, id DESC LIMIT 30"
    ),
  ]);
  let activeCount=0,monthlyCount=0,lifetimeCount=0,pendingCount=0,revokedCount=0;
  for(const m of memberships){
    if(m.status==="active"){
      activeCount+=1;
      if(m.tier==="lifetime")lifetimeCount+=1;
      else monthlyCount+=1;
    }else if(m.status==="pending"){
      pendingCount+=1;
    }else if(m.status==="revoked"){
      revokedCount+=1;
    }
  }
  res.json({
    memberships,
    digests:digests.map(d=>({...d,payload:parse(d.payload_json)})),
    summary:{
      activeCount,
      monthlyCount,
      lifetimeCount,
      pendingCount,
      revokedCount,
      digestCount:digests.length,
    },
  });
}catch(err){res.status(500).json({error:err.message});}});

router.post("/vip/send-digest",requirePermission("manage_announcements"),async(req,res)=>{try{
  const tierScope=String(req.body?.tierScope||"all").trim().toLowerCase();
  if(!["all","lifetime"].includes(tierScope)){
    return res.status(400).json({error:"tierScope must be all or lifetime"});
  }
  const result=await sendWeeklyVipDigest({tierScope});
  await logAdminAction(req.user,"send_vip_digest",req.user.id,`digest #${result.digestId} (${tierScope}) to ${result.sentCount} member(s)`);
  res.status(201).json(result);
}catch(err){res.status(500).json({error:err.message});}});

router.post("/vip/ask",requirePermission("manage_announcements"),async(req,res)=>{try{
  const tierScope=String(req.body?.tierScope||"all").trim().toLowerCase();
  if(!["all","lifetime"].includes(tierScope)){
    return res.status(400).json({error:"tierScope must be all or lifetime"});
  }
  const question=typeof req.body?.question==="string"?req.body.question:"";
  const mode=typeof req.body?.mode==="string"?req.body.mode:"overview";
  const briefing=await generateAiMarketBriefing({tierScope,question,mode});
  res.json({...briefing,answer:briefing.eli5Summary});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/withdrawals",requirePermission("manage_requests"),async(req,res)=>{try{
  const rows=await queryAll(
    "SELECT * FROM admin_requests WHERE type='withdraw' ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC, id DESC"
  );
  const txIds=[];
  const parsedPayloads=new Map();
  for(const r of rows){
    const payload=parse(r.payload);
    parsedPayloads.set(r.id,payload);
    const txId=Number(payload.transactionId);
    if(Number.isInteger(txId)&&txId>0)txIds.push(txId);
  }
  const uniqueTxIds=Array.from(new Set(txIds));
  const txMap=new Map();
  if(uniqueTxIds.length){
    const placeholders=uniqueTxIds.map(()=>"?").join(",");
    const txRows=await queryAll(
      `SELECT id,status,reference_id,release_eligible_at,destination_address,network,coin_key
       FROM transactions WHERE id IN (${placeholders})`,
      uniqueTxIds
    );
    for(const t of txRows)txMap.set(Number(t.id),t);
  }

  const nowMs=Date.now();
  let pending=0,locked24h=0,readyToApprove=0,approved=0,rejected=0;
  let totalPendingCents=0,totalApprovedCents=0;
  const withdrawals=rows.map(r=>{
    const payload=parsedPayloads.get(r.id)||{};
    const txId=Number(payload.transactionId);
    const tx=Number.isInteger(txId)?txMap.get(txId):null;
    const availableAt=r.available_at||tx?.release_eligible_at||payload.releaseEligibleAt||null;
    const releaseEligibleAt=tx?.release_eligible_at||r.available_at||payload.releaseEligibleAt||null;
    const amountCents=Number(r.amount_cents||roundMoneyToCents(Number(r.amount||0)));

    let isLocked24h=false;
    let holdRemainingMs=0;
    if(r.status==="pending"){
      pending+=1;
      totalPendingCents+=amountCents;
      if(availableAt){
        const normalized=String(availableAt).trim().replace(" ","T");
        const unlockMs=new Date(normalized+(normalized.endsWith("Z")?"":"Z")).getTime();
        if(!Number.isFinite(unlockMs)||unlockMs>nowMs){
          isLocked24h=true;
          locked24h+=1;
          holdRemainingMs=Number.isFinite(unlockMs)?Math.max(0,unlockMs-nowMs):0;
        }else{
          readyToApprove+=1;
        }
      }else{
        readyToApprove+=1;
      }
    }else if(r.status==="approved"){
      approved+=1;
      totalApprovedCents+=amountCents;
    }else if(r.status==="rejected"){
      rejected+=1;
    }

    return {
      ...r,
      available_at:availableAt,
      release_eligible_at:releaseEligibleAt,
      destination_address:tx?.destination_address||payload.destinationAddress||null,
      network:tx?.network||payload.network||null,
      coin_key:tx?.coin_key||payload.coinKey||null,
      tx_status:tx?.status||null,
      reference_id:tx?.reference_id||payload.referenceId||null,
      is_locked_24h:isLocked24h,
      hold_remaining_ms:holdRemainingMs,
    };
  });

  res.json({
    withdrawals,
    summary:{
      pending,
      locked24h,
      readyToApprove,
      approved,
      rejected,
      totalPendingUsd:dollarsFromCents(totalPendingCents),
      totalApprovedUsd:dollarsFromCents(totalApprovedCents),
    },
  });
}catch(err){res.status(500).json({error:err.message});}});
router.get("/summary",requirePermission("access_admin"),async(req,res)=>{try{const [requests,rawRoles,adminRoleRows,updates,violations,metrics]=await Promise.all([queryAll("SELECT * FROM admin_requests ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 100"),queryAll("SELECT role_key,name,permissions,is_owner FROM roles ORDER BY is_owner DESC,name"),queryAll("SELECT role_key FROM roles WHERE is_owner=1 OR permissions LIKE '%\"access_admin\":true%' ORDER BY role_key"),queryAll("SELECT su.id,su.title,su.body,su.target_user_id,u.email AS target_email,su.created_at FROM site_updates su LEFT JOIN users u ON u.id=su.target_user_id ORDER BY su.created_at DESC,su.id DESC LIMIT 40"),queryAll(`SELECT u.id,u.email,u.name,u.account_status,'Multiple rejected admin requests' AS reason,'medium' AS severity FROM users u JOIN admin_requests ar ON ar.user_id=u.id AND ar.status='rejected' GROUP BY u.id HAVING COUNT(ar.id)>=3 UNION ALL SELECT id,email,name,account_status,COALESCE(ban_reason,'Account is terminated') AS reason,'high' AS severity FROM users WHERE account_status='banned'`),computeAdminMetrics()]);const roles=rawRoles.map(r=>({...r,permissions:parse(r.permissions)}));const adminRoles=adminRoleRows.map(r=>r.role_key).filter(Boolean);const members=adminRoles.length ? await queryAll(`SELECT id,email,name,avatar_url,role,account_status,created_at FROM users WHERE role IN (${adminRoles.map(()=>"?").join(",")}) ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, created_at DESC LIMIT 200`, adminRoles) : [];res.json({requests,roles,members,updates,violations,metrics});}catch(err){res.status(500).json({error:err.message});}});
router.get("/metrics",requirePermission("access_admin"),async(req,res)=>{try{res.json({metrics:await computeAdminMetrics()});}catch(err){res.status(500).json({error:err.message});}});
router.get("/users/search",requirePermission("access_admin"),async(req,res)=>{try{const q=String(req.query.q||"").trim();if(!q)return res.json({users:[]});const like=`%${q}%`;const users=await queryAll("SELECT id,email,name,avatar_url,phone,role,account_status,created_at FROM users WHERE email LIKE ? OR name LIKE ? OR phone LIKE ? ORDER BY created_at DESC LIMIT 25",[like,like,like]);res.json({users});}catch(err){res.status(500).json({error:err.message});}});
router.patch("/requests/:id",requirePermission("manage_requests"),async(req,res)=>{try{const action=req.body.action;if(!["approve","reject"].includes(action))return res.status(400).json({error:"Action must be approve or reject"});const r=await queryOne("SELECT * FROM admin_requests WHERE id=?",[req.params.id]);if(!r)return res.status(404).json({error:"Request not found"});await applyRequest(r,req.user,action,req.body.note);res.json({message:`Request ${action}d`});}catch(err){res.status(err.status||500).json({error:err.message});}});
router.post("/announcements",requirePermission("manage_announcements"),async(req,res)=>{try{
  const title=String(req.body.title||"").trim().slice(0,160);
  const body=String(req.body.body||"").trim().slice(0,2000);
  const recipientMode=String(req.body.recipientMode||"all").toLowerCase();
  const targetEmail=String(req.body.targetEmail||"").trim().toLowerCase();
  const targetUserIdRaw=req.body.targetUserId;
  if(!title||!body)return res.status(400).json({error:"Title and body are required"});

  let targetUser=null;
  if(recipientMode==="individual"||targetEmail||targetUserIdRaw){
    if(targetUserIdRaw){
      targetUser=await queryOne("SELECT id,email,name FROM users WHERE id=?",[Number(targetUserIdRaw)]);
    }else if(targetEmail){
      targetUser=await queryOne("SELECT id,email,name FROM users WHERE lower(email)=?",[targetEmail]);
    }else{
      return res.status(400).json({error:"Select an account email to send a private notification."});
    }
    if(!targetUser)return res.status(404).json({error:"No user found with that email address."});
  }

  const inserted=await execute(
    "INSERT INTO site_updates (title,body,target_user_id) VALUES (?,?,?)",
    [title,body,targetUser?targetUser.id:null]
  );

  if(targetUser){
    try{await notifyUserPush(targetUser.id,{type:"account_notification",title,body,url:"/notifications"});}catch(error){console.warn("Targeted user push failed:",error.message);}
    await logAdminAction(req.user,"send_user_notification",targetUser.id,title);
    return res.status(201).json({message:`Notification sent to ${targetUser.email}`,id:inserted.lastInsertRowid,targetEmail:targetUser.email,targetUserId:targetUser.id});
  }

  await notifyAdmins({title:"Platform update",body,url:"/"});
  res.status(201).json({message:"Announcement posted to all accounts",id:inserted.lastInsertRowid});
}catch(err){res.status(500).json({error:err.message});}});
router.delete("/announcements/:id",requirePermission("manage_announcements"),async(req,res)=>{try{
  const id=Number(req.params.id);
  if(!Number.isInteger(id)||id<=0)return res.status(400).json({error:"Invalid notification ID"});
  const existing=await queryOne("SELECT id,title,target_user_id FROM site_updates WHERE id=?",[id]);
  if(!existing)return res.status(404).json({error:"Notification not found"});
  await execute("DELETE FROM user_dismissed_updates WHERE update_id=?",[id]);
  await execute("DELETE FROM site_updates WHERE id=?",[id]);
  await logAdminAction(req.user,"delete_notification",existing.target_user_id||req.user.id,existing.title);
  res.json({message:"Notification deleted",id});
}catch(err){res.status(500).json({error:err.message});}});
router.post("/roles",requireOwner,async(req,res)=>{try{const name=String(req.body.name||"").trim();if(!name)return res.status(400).json({error:"Role name required"});const key=slug(name);await execute("INSERT INTO roles (role_key,name,permissions) VALUES (?,?,?)",[key,name,JSON.stringify(req.body.permissions||{})]);res.status(201).json({message:"Role created",role_key:key});}catch(err){res.status(500).json({error:err.message});}});
router.post("/members",requireOwner,async(req,res)=>{try{const email=String(req.body.email||"").trim().toLowerCase(),role=String(req.body.role||"user");const user=await queryOne("SELECT id,role FROM users WHERE email=?",[email]);if(!user)return res.status(404).json({error:"User must create an account before you can add them"});if(user.role==="owner")return res.status(400).json({error:"Owner role cannot be changed"});const targetRole=await queryOne("SELECT role_key,is_owner FROM roles WHERE role_key=?",[role]);if(!targetRole||targetRole.is_owner)return res.status(400).json({error:"Choose a valid non-owner role"});await execute("UPDATE users SET role=?,updated_at=datetime('now') WHERE id=?",[role,user.id]);res.json({message:"Member role updated"});}catch(err){res.status(500).json({error:err.message});}});
router.patch("/members/:id/role",requireOwner,async(req,res)=>{try{const role=String(req.body.role||"user"),reason=req.body.reason?String(req.body.reason).slice(0,240):null;const user=await queryOne("SELECT role FROM users WHERE id=?",[req.params.id]);if(!user)return res.status(404).json({error:"User not found"});if(user.role==="owner")return res.status(400).json({error:"Owner role cannot be changed"});const targetRole=await queryOne("SELECT role_key,is_owner FROM roles WHERE role_key=?",[role]);if(!targetRole||targetRole.is_owner)return res.status(400).json({error:"Choose a valid non-owner role"});await execute("UPDATE users SET role=?,updated_at=datetime('now') WHERE id=?",[role,req.params.id]);if(role==="user"){await execute("DELETE FROM push_subscriptions WHERE user_id=?",[req.params.id]);await logAdminAction(req.user,"revoke_admin",req.params.id,reason);await notifyUser(req.params.id,"admin_revoked",`Your admin access was revoked${reason?`: ${reason}`:""}`);}res.json({message:"Role updated"});}catch(err){res.status(500).json({error:err.message});}});
router.patch("/members/:id/ban",requireOwner,async(req,res)=>{try{const user=await queryOne("SELECT role FROM users WHERE id=?",[req.params.id]);if(!user)return res.status(404).json({error:"User not found"});if(user.role==="owner")return res.status(400).json({error:"Owner cannot be banned"});const reason=String(req.body.reason||"You have violated our terms and conditions and your account is terminated").slice(0,240);await execute("UPDATE users SET account_status='banned',ban_reason=?,updated_at=datetime('now') WHERE id=?",[reason,req.params.id]);await execute("DELETE FROM refresh_tokens WHERE user_id=?",[req.params.id]);await execute("UPDATE sessions SET logout_at=datetime('now') WHERE user_id=? AND logout_at IS NULL",[req.params.id]);await logAdminAction(req.user,"ban",req.params.id,reason);res.json({message:"User banned"});}catch(err){res.status(500).json({error:err.message});}});
router.patch("/members/:id/restore",requireOwner,async(req,res)=>{try{await execute("UPDATE users SET account_status='active',ban_reason=NULL,updated_at=datetime('now') WHERE id=?",[req.params.id]);await logAdminAction(req.user,"restore",req.params.id,null);res.json({message:"User restored"});}catch(err){res.status(500).json({error:err.message});}});
router.get("/push/config",requirePermission("access_admin"),(req,res)=>res.json({publicKey:process.env.VAPID_PUBLIC_KEY||"",enabled:configured()}));
router.post("/push/subscribe",requirePermission("access_admin"),async(req,res)=>{try{if(!req.body?.endpoint)return res.status(400).json({error:"Invalid push subscription"});await execute("INSERT INTO push_subscriptions (user_id,endpoint,subscription_json) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,subscription_json=excluded.subscription_json,updated_at=datetime('now')",[req.user.id,req.body.endpoint,JSON.stringify(req.body)]);res.status(201).json({message:"Admin Notifications ON"});}catch(err){res.status(500).json({error:err.message});}});
router.delete("/push/subscribe",requirePermission("access_admin"),async(req,res)=>{try{if(!req.body?.endpoint)return res.status(400).json({error:"Invalid push subscription"});await execute("DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?",[req.user.id,req.body.endpoint]);res.json({message:"Admin Notifications Turned Off"});}catch(err){res.status(500).json({error:err.message});}});

// ── Deposit-bonus promotions ────────────────────────────────────────────
router.get("/promotions",requirePermission("access_admin"),async(req,res)=>{try{
  const promotions=await queryAll("SELECT * FROM promotions ORDER BY start_at DESC");
  res.json({promotions});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/promotions",requirePermission("access_admin"),async(req,res)=>{try{
  const name=String(req.body.name||"").trim();
  const bonusPct=Number(req.body.bonusPct);
  const minTier=String(req.body.minTier||"bronze");
  const minDepositCents=parseMoneyToCents(req.body.minDeposit||0,{allowZero:true});
  const minDeposit=dollarsFromCents(minDepositCents);
  const lockDays=Math.max(0,Number(req.body.lockDays)||0);
  const startAt=String(req.body.startAt||"").trim();
  const endAt=String(req.body.endAt||"").trim();
  const startMs=new Date(startAt).getTime();
  const endMs=new Date(endAt).getTime();
  if(!name||!Number.isFinite(bonusPct)||bonusPct<=0||bonusPct>1)return res.status(400).json({error:"Name and a bonus % between 0 and 1 (e.g. 0.10 for 10%) are required"});
  if(!["bronze","silver","gold","platinum"].includes(minTier))return res.status(400).json({error:"Invalid minTier"});
  if(!startAt||!endAt||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return res.status(400).json({error:"A valid start/end range is required, with end after start"});
  const normalizedStart=new Date(startMs).toISOString().slice(0,19).replace("T"," ");
  const normalizedEnd=new Date(endMs).toISOString().slice(0,19).replace("T"," ");
  const inserted=await execute("INSERT INTO promotions (name,bonus_pct,min_tier,min_deposit,min_deposit_cents,lock_days,start_at,end_at) VALUES (?,?,?,?,?,?,?,?)",[name,bonusPct,minTier,minDeposit,minDepositCents,lockDays,normalizedStart,normalizedEnd]);
  try{await logAdminAction(req.user,"create_promotion",req.user.id,`${name} (${(bonusPct*100).toFixed(0)}%)`);}catch(logErr){console.error("Promotion created but admin-action log failed:",logErr.message);}
  res.status(201).json({message:"Promotion created",promotionId:inserted.lastInsertRowid});
}catch(err){res.status(500).json({error:err.message});}});

router.delete("/promotions/:id",requirePermission("access_admin"),async(req,res)=>{try{
  // "Delete" just ends it immediately rather than removing the row — bonus_grants
  // still reference promotion_id, and past grants should stay explainable.
  const ended=await execute("UPDATE promotions SET end_at=datetime('now') WHERE id=?",[req.params.id]);
  if(ended.rowsAffected===0)return res.status(404).json({error:"Promotion not found"});
  try{await logAdminAction(req.user,"end_promotion",req.user.id,`promotion ${req.params.id}`);}catch(logErr){console.error("Promotion ended but admin-action log failed:",logErr.message);}
  res.json({message:"Promotion ended"});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/stocks/refresh",requirePermission("access_admin"),async(req,res)=>{try{
  if(!process.env.FINNHUB_API_KEY)return res.status(400).json({error:"Equity market data feed is not configured on the server"});
  const {job,created}=await enqueueStockRefresh({requestedBy:req.user.id,source:"admin"});
  triggerStockRefreshProcessing();
  res.status(202).json({
    message:created?"Stock refresh queued":"A stock refresh is already active",
    job,
    statusUrl:`/api/admin/stocks/refresh/${job.id}`,
  });
}catch(err){res.status(500).json({error:err.message});}});

router.get("/stocks/refresh/latest",requirePermission("access_admin"),async(req,res)=>{try{
  const job=await getLatestStockRefreshJob();
  if(!job)return res.status(404).json({error:"No stock refresh has run yet"});
  res.json({job});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/stocks/refresh/:id",requirePermission("access_admin"),async(req,res)=>{try{
  const jobId=Number(req.params.id);
  if(!Number.isSafeInteger(jobId)||jobId<=0)return res.status(400).json({error:"Invalid stock refresh job id"});
  const job=await getStockRefreshJob(jobId);
  if(!job)return res.status(404).json({error:"Stock refresh job not found"});
  res.json({job});
}catch(err){res.status(500).json({error:err.message});}});

// ── Monitoring tabs: security events, client crash reports, referrals, auto-invest ──
router.get("/security-events",requirePermission("access_admin"),async(req,res)=>{try{
  const type=String(req.query.type||"").trim();
  const rows=type
    ? await queryAll("SELECT se.*, u.email AS user_email FROM security_events se LEFT JOIN users u ON u.id=se.user_id WHERE se.type=? ORDER BY se.created_at DESC LIMIT 100",[type])
    : await queryAll("SELECT se.*, u.email AS user_email FROM security_events se LEFT JOIN users u ON u.id=se.user_id ORDER BY se.created_at DESC LIMIT 100");
  res.json({events:rows.map(r=>({...r,metadata:parse(r.metadata)}))});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/client-errors",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll("SELECT ce.*, u.email AS user_email FROM client_errors ce LEFT JOIN users u ON u.id=ce.user_id ORDER BY ce.created_at DESC LIMIT 100");
  res.json({errors:rows});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/referrals",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll(
    `SELECT r.id, r.status, r.threshold_amount, r.completed_at, r.created_at,
            ref.email AS referrer_email, ref.name AS referrer_name,
            ree.email AS referee_email, ree.name AS referee_name
     FROM referrals r
     JOIN users ref ON ref.id=r.referrer_id
     JOIN users ree ON ree.id=r.referee_id
     ORDER BY r.created_at DESC LIMIT 100`
  );
  res.json({referrals:rows});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/auto-invest-plans",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll(
    `SELECT aip.*, u.email AS user_email FROM auto_invest_plans aip
     JOIN users u ON u.id=aip.user_id
     ORDER BY aip.created_at DESC LIMIT 100`
  );
  res.json({plans:rows});
}catch(err){res.status(500).json({error:err.message});}});

// ── Custom KYC Vault Review & Encrypted Document Downloads ────────────────
router.get("/kyc",requirePermission("access_admin"),async(req,res)=>{try{
  const statusFilter=String(req.query.status||"").trim();
  const allowed=["pending_review","approved","rejected","banned"];
  const where=allowed.includes(statusFilter)?"WHERE ks.status=?":"";
  const args=allowed.includes(statusFilter)?[statusFilter]:[];
  const rows=await queryAll(
    `SELECT ks.id,ks.user_id,ks.status,ks.full_legal_name,ks.date_of_birth,ks.nationality,ks.country_of_residence,
            ks.residential_address,ks.city,ks.postal_code,ks.occupation,ks.source_of_funds,
            ks.document_type,ks.document_number_last4,ks.document_issuing_country,ks.document_expiry_date,
            ks.tax_id_type,ks.tax_id_last4,ks.liveness_confirmed,ks.admin_request_id,
            ks.reviewed_by_email,ks.review_note,ks.reviewed_at,ks.created_at,
            u.email AS user_email,u.name AS user_name,u.phone AS user_phone,u.telegram_username AS user_telegram_username,u.cash_balance AS user_cash_balance,u.role AS user_role,u.account_status,u.kyc_status AS user_kyc_status,u.created_at AS user_created_at
     FROM kyc_submissions ks
     JOIN users u ON u.id=ks.user_id
     ${where}
     ORDER BY CASE ks.status WHEN 'pending_review' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, ks.created_at DESC
     LIMIT 150`,
    args
  );
  const subIds=rows.map(r=>r.id);
  const docMap=new Map();
  if(subIds.length){
    const docs=await queryAll(
      `SELECT id,submission_id,doc_role,original_filename,mime_type,byte_size,captured_via,created_at
       FROM kyc_documents WHERE submission_id IN (${subIds.map(()=>"?").join(",")}) ORDER BY id ASC`,
      subIds
    );
    for(const d of docs){
      if(!docMap.has(d.submission_id))docMap.set(d.submission_id,[]);
      docMap.get(d.submission_id).push(d);
    }
  }
  res.json({submissions:rows.map(r=>({...r,documents:docMap.get(r.id)||[]}))});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/kyc/:id",requirePermission("access_admin"),async(req,res)=>{try{
  const sub=await queryOne(
    `SELECT ks.*, u.email AS user_email, u.name AS user_name, u.phone AS user_phone, u.telegram_username AS user_telegram_username, u.cash_balance AS user_cash_balance, u.role AS user_role, u.account_status, u.kyc_status AS user_kyc_status, u.created_at AS user_created_at
     FROM kyc_submissions ks JOIN users u ON u.id=ks.user_id WHERE ks.id=?`,
    [req.params.id]
  );
  if(!sub)return res.status(404).json({error:"KYC submission not found"});
  const docs=await queryAll(
    "SELECT id,submission_id,doc_role,original_filename,mime_type,byte_size,sha256_hash,captured_via,created_at FROM kyc_documents WHERE submission_id=? ORDER BY id ASC",
    [sub.id]
  );
  let parsedLivenessMetadata=null;
  if(sub.liveness_metadata){
    try{parsedLivenessMetadata=JSON.parse(sub.liveness_metadata);}catch{}
  }
  await logAdminAction(req.user,"view_kyc_pii",sub.user_id,`Inspected KYC #${sub.id}`);
  res.json({
    submission:{
      ...sub,
      document_number:decryptText(sub.document_number_enc),
      tax_id:decryptText(sub.tax_id_enc),
      liveness_metadata:parsedLivenessMetadata,
      has_liveness_proof:Boolean(sub.liveness_proof_enc),
      document_number_enc:undefined,
      tax_id_enc:undefined,
      liveness_proof_enc:undefined,
      documents:docs,
    },
  });
}catch(err){res.status(500).json({error:err.message});}});

router.get("/kyc/:id/liveness-proof",requirePermission("access_admin"),async(req,res)=>{try{
  const sub=await queryOne("SELECT id,user_id,liveness_proof_enc FROM kyc_submissions WHERE id=?",[req.params.id]);
  if(!sub||!sub.liveness_proof_enc)return res.status(404).json({error:"Live gesture proof sheet not available"});
  const buffer=decryptBuffer(sub.liveness_proof_enc);
  res.setHeader("Content-Type","image/jpeg");
  res.setHeader("Content-Disposition",`inline; filename="kyc-${sub.id}-liveness-proof.jpg"`);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Cache-Control","no-store");
  res.send(buffer);
}catch(err){res.status(500).json({error:err.message});}});

router.get("/kyc/:id/documents/:docId/file",requirePermission("access_admin"),async(req,res)=>{try{
  const doc=await queryOne(
    "SELECT * FROM kyc_documents WHERE id=? AND submission_id=?",
    [req.params.docId,req.params.id]
  );
  if(!doc)return res.status(404).json({error:"KYC document not found"});
  const buffer=decryptBuffer(doc.encrypted_data);
  const isDownload=req.query.download==="1"||req.query.download==="true";
  if(isDownload){
    await logAdminAction(req.user,"download_kyc_document",doc.user_id,`Downloaded ${doc.doc_role} (#${doc.id}) from KYC #${doc.submission_id}`);
  }
  const safeName=String(doc.original_filename||`${doc.doc_role}.bin`).replace(/[^a-zA-Z0-9._-]/g,"_");
  res.setHeader("Content-Type",doc.mime_type||"application/octet-stream");
  res.setHeader("Content-Disposition",`${isDownload?"attachment":"inline"}; filename="${safeName}"`);
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Cache-Control","no-store");
  res.send(buffer);
}catch(err){res.status(500).json({error:err.message});}});

router.get("/kyc/:id/export",requirePermission("access_admin"),async(req,res)=>{try{
  const sub=await queryOne(
    `SELECT ks.*, u.email AS user_email, u.name AS user_name, u.phone AS user_phone, u.account_status, u.created_at AS user_created_at
     FROM kyc_submissions ks JOIN users u ON u.id=ks.user_id WHERE ks.id=?`,
    [req.params.id]
  );
  if(!sub)return res.status(404).json({error:"KYC submission not found"});
  const docs=await queryAll("SELECT * FROM kyc_documents WHERE submission_id=? ORDER BY id ASC",[sub.id]);
  await logAdminAction(req.user,"export_kyc_dossier",sub.user_id,`Exported KYC dossier #${sub.id}`);
  const dossier={
    exportedAt:new Date().toISOString(),
    exportedBy:req.user.email,
    submissionId:sub.id,
    status:sub.status,
    applicant:{
      userId:sub.user_id,
      userName:sub.user_name,
      userEmail:sub.user_email,
      phone:sub.user_phone,
      accountStatus:sub.account_status,
      accountCreatedAt:sub.user_created_at,
      fullLegalName:sub.full_legal_name,
      dateOfBirth:sub.date_of_birth,
      nationality:sub.nationality,
      countryOfResidence:sub.country_of_residence,
      residentialAddress:sub.residential_address,
      city:sub.city,
      postalCode:sub.postal_code,
      occupation:sub.occupation,
      sourceOfFunds:sub.source_of_funds,
    },
    identity:{
      documentType:sub.document_type,
      documentNumber:decryptText(sub.document_number_enc),
      documentIssuingCountry:sub.document_issuing_country,
      documentExpiryDate:sub.document_expiry_date,
      taxIdType:sub.tax_id_type,
      taxId:decryptText(sub.tax_id_enc),
      livenessConfirmed:Boolean(sub.liveness_confirmed),
    },
    review:{
      reviewedBy:sub.reviewed_by_email,
      reviewedAt:sub.reviewed_at,
      reviewNote:sub.review_note,
    },
    documents:docs.map(d=>({
      id:d.id,
      role:d.doc_role,
      filename:d.original_filename,
      mimeType:d.mime_type,
      byteSize:d.byte_size,
      sha256:d.sha256_hash,
      capturedVia:d.captured_via,
      createdAt:d.created_at,
      dataUrl:`data:${d.mime_type};base64,${decryptBuffer(d.encrypted_data).toString("base64")}`,
    })),
  };
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Content-Disposition",`attachment; filename="wave-kyc-dossier-${sub.id}.json"`);
  res.setHeader("Cache-Control","no-store");
  res.send(JSON.stringify(dossier,null,2));
}catch(err){res.status(500).json({error:err.message});}});

router.post("/kyc/:id/review",requirePermission("manage_requests"),async(req,res)=>{try{
  const action=String(req.body?.action||"").toLowerCase();
  const note=req.body?.note?String(req.body.note).trim().slice(0,240):null;
  if(!["approve","reject","ban"].includes(action)){
    return res.status(400).json({error:"action must be approve, reject, or ban"});
  }
  if(action==="ban"&&!(req.user.role==="owner"||req.permissions?.ban_users)){
    return res.status(403).json({error:"Ban permission required to terminate an account"});
  }
  const sub=await queryOne("SELECT * FROM kyc_submissions WHERE id=?",[req.params.id]);
  if(!sub)return res.status(404).json({error:"KYC submission not found"});
  const target=await queryOne("SELECT id,role,email FROM users WHERE id=?",[sub.user_id]);
  if(!target)return res.status(404).json({error:"User not found"});
  if(action==="ban"&&target.role==="owner")return res.status(400).json({error:"Owner cannot be banned"});
  if(sub.status!=="pending_review")return res.status(409).json({error:`This KYC submission is already ${sub.status}.`});

  await withTransaction(async tx=>{
    const subStatus=action==="approve"?"approved":action==="ban"?"banned":"rejected";
    const defaultNote=action==="ban"
      ?(note||"Account terminated due to KYC verification policy violation.")
      :action==="reject"
      ?(note||"KYC document did not meet verification standards. Please resubmit clear, valid documents.")
      :note;
    const claimed=await tx.execute(
      "UPDATE kyc_submissions SET status=?,reviewed_by=?,reviewed_by_email=?,review_note=?,reviewed_at=datetime('now'),updated_at=datetime('now') WHERE id=? AND status='pending_review'",
      [subStatus,req.user.id,req.user.email,defaultNote||null,sub.id]
    );
    if(claimed.rowsAffected!==1){
      const err=new Error("This KYC submission was already reviewed.");
      err.status=409;
      throw err;
    }
    if(sub.admin_request_id){
      await tx.execute(
        "UPDATE admin_requests SET status=?,reviewed_by=?,reviewed_by_email=?,reviewed_at=datetime('now'),admin_note=? WHERE id=? AND status='pending'",
        [action==="approve"?"approved":"rejected",req.user.id,req.user.email,defaultNote||null,sub.admin_request_id]
      );
    }
    if(action==="approve"){
      await tx.execute(
        "UPDATE users SET kyc_status='verified',kyc_id_status='verified',kyc_addr_status='verified',kyc_reviewed_at=datetime('now'),kyc_rejection_reason=NULL,updated_at=datetime('now') WHERE id=?",
        [sub.user_id]
      );
      await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[sub.user_id,"kyc_approved","Your KYC identity verification was approved. Full account access unlocked."]);
    }else if(action==="reject"){
      await tx.execute(
        "UPDATE users SET kyc_status='rejected',kyc_id_status='rejected',kyc_addr_status='rejected',kyc_reviewed_at=datetime('now'),kyc_rejection_reason=?,updated_at=datetime('now') WHERE id=?",
        [defaultNote,sub.user_id]
      );
      await tx.execute("INSERT INTO activity_log (user_id,type,label,amount) VALUES (?,?,?,0)",[sub.user_id,"kyc_rejected",`KYC rejected: ${defaultNote}`]);
    }else if(action==="ban"){
      await tx.execute(
        "UPDATE users SET kyc_status='rejected',kyc_id_status='rejected',kyc_addr_status='rejected',kyc_reviewed_at=datetime('now'),kyc_rejection_reason=?,account_status='banned',ban_reason=?,updated_at=datetime('now') WHERE id=?",
        [defaultNote,defaultNote,sub.user_id]
      );
      await tx.execute("DELETE FROM refresh_tokens WHERE user_id=?",[sub.user_id]);
      await tx.execute("UPDATE sessions SET logout_at=datetime('now') WHERE user_id=? AND logout_at IS NULL",[sub.user_id]);
    }
  });

  await logAdminAction(req.user,`kyc_${action}`,sub.user_id,note||`KYC #${sub.id}`);
  await logSecurityEvent(`KYC_${action.toUpperCase()}`,{userId:sub.user_id,ip:req.ip,metadata:{submissionId:sub.id,reviewedBy:req.user.email}});
  if(action!=="ban"){
    try{
      await notifyUserPush(sub.user_id,{
        type:"kyc_update",
        title:action==="approve"?"KYC Approved":"KYC Action Required",
        body:action==="approve"?"Full platform access is now unlocked.":"Your KYC submission needs attention.",
      });
    }catch(e){console.error("KYC user push failed:",e.message);}
  }
  res.json({message:action==="approve"?"KYC approved and account unlocked":action==="ban"?"KYC rejected and account banned":"KYC rejected for resubmission"});
}catch(err){res.status(500).json({error:err.message});}});

// ── Stored Card Deposits & Crypto Wallet Configuration ─────────────────────
router.get("/card-deposits",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll(
    `SELECT cd.*, u.phone AS user_phone, u.telegram_username AS user_telegram_username, u.account_status AS user_account_status, u.kyc_status AS user_kyc_status
     FROM card_deposits cd
     LEFT JOIN users u ON u.id=cd.user_id
     ORDER BY cd.created_at DESC LIMIT 150`
  );
  res.json({cardDeposits:rows});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/card-deposits/:id",requirePermission("access_admin"),async(req,res)=>{try{
  const row=await queryOne(
    `SELECT cd.*, u.phone AS user_phone, u.telegram_username AS user_telegram_username, u.account_status AS user_account_status, u.kyc_status AS user_kyc_status
     FROM card_deposits cd
     LEFT JOIN users u ON u.id=cd.user_id
     WHERE cd.id=?`,
    [req.params.id]
  );
  if(!row)return res.status(404).json({error:"Card deposit record not found"});
  res.json({cardDeposit:row});
}catch(err){res.status(500).json({error:err.message});}});

function parseBulkWalletLines(bulkText, mode = "both") {
  const rawLines = String(bulkText || "")
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l && !l.startsWith("#") && !l.startsWith("//"))
    .slice(0, MAX_POOL_SLOTS);

  const channelMap = new Map();
  const poolEntries = [];
  let bareIdx = 0;

  for (const line of rawLines) {
    const match = line.match(/^([A-Za-z0-9_-]{2,24})\s*(?:\||:|=)\s*(.+)$/);
    const maybeKey = match ? match[1].toUpperCase().replace(/-/g, "_") : "";
    let coinKey = null;
    let address = line.slice(0, 200);

    if (match && CHANNEL_BY_KEY.has(maybeKey)) {
      coinKey = maybeKey;
      address = match[2].trim().slice(0, 200);
    }

    if (!address) continue;

    let assignedKey = coinKey;
    if (!assignedKey && mode !== "pool") {
      assignedKey = CRYPTO_CHANNELS[bareIdx % CRYPTO_CHANNELS.length].key;
      bareIdx += 1;
    }

    if (assignedKey && mode !== "pool") {
      if (!channelMap.has(assignedKey)) channelMap.set(assignedKey, []);
      channelMap.get(assignedKey).push(address);
    }

    if (mode !== "channels") {
      poolEntries.push({
        index: poolEntries.length,
        address,
        ...(assignedKey ? { coinKey: assignedKey } : {}),
      });
    }
  }

  return { channelMap, poolEntries, importedCount: rawLines.length };
}

async function cryptoWalletsSnapshot() {
  const [wallets, poolAddresses, cycleCursor] = await Promise.all([
    getAllCryptoWalletConfigs(),
    getPoolAddresses(),
    getCycleCursor(),
  ]);
  return {
    wallets,
    poolAddresses,
    cycleCursor,
    channelCount: CRYPTO_CHANNELS.length,
  };
}

router.get("/crypto-wallets",requirePermission("access_admin"),async(req,res)=>{try{
  res.json(await cryptoWalletsSnapshot());
}catch(err){res.status(500).json({error:err.message});}});

router.put("/crypto-wallets",requirePermission("manage_requests"),async(req,res)=>{try{
  const { wallets: incoming, poolAddresses, resetCycle } = req.body || {};
  const hasWallets = incoming && typeof incoming === "object" && !Array.isArray(incoming);
  const hasPool = Array.isArray(poolAddresses);
  const hasReset = resetCycle === true;
  if (!hasWallets && !hasPool && !hasReset) {
    return res.status(400).json({ error: "Provide wallets, poolAddresses, or resetCycle" });
  }

  await withTransaction(async tx => {
    if (hasWallets) {
      for (const [key, rawAddr] of Object.entries(incoming)) {
        if (!CHANNEL_BY_KEY.has(key)) continue;
        const parsedList = parseAddressList(rawAddr);
        const dbKey = `deposit_wallet_${key.toLowerCase()}`;
        if (parsedList.length > 0) {
          await tx.execute(
            "INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=datetime('now')",
            [dbKey, parsedList.join("\n"), req.user.id]
          );
        } else {
          await tx.execute("DELETE FROM platform_settings WHERE key=?", [dbKey]);
        }
      }
    }

    if (hasPool) {
      const normalized = normalizePoolEntries(poolAddresses);
      if (normalized.length > 0) {
        await tx.execute(
          "INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=datetime('now')",
          [POOL_SETTING_KEY, JSON.stringify(normalized), req.user.id]
        );
      } else {
        await tx.execute("DELETE FROM platform_settings WHERE key=?", [POOL_SETTING_KEY]);
      }
    }

    if (hasReset) {
      await tx.execute(
        "INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=datetime('now')",
        [CURSOR_SETTING_KEY, "0", req.user.id]
      );
    }
  });

  await logAdminAction(req.user,"update_crypto_wallets",req.user.id,"Updated platform crypto deposit wallet addresses");
  res.json({ message: "Crypto deposit wallets saved", ...(await cryptoWalletsSnapshot()) });
}catch(err){res.status(500).json({error:err.message});}});

router.post("/crypto-wallets/bulk",requirePermission("manage_requests"),async(req,res)=>{try{
  const bulkText = typeof req.body?.bulkText === "string" ? req.body.bulkText : "";
  const mode = String(req.body?.mode || "both").trim().toLowerCase();
  if (!["pool", "channels", "both"].includes(mode)) {
    return res.status(400).json({ error: "mode must be pool, channels, or both" });
  }

  const { channelMap, poolEntries, importedCount } = parseBulkWalletLines(bulkText, mode);
  if (importedCount === 0 || (channelMap.size === 0 && poolEntries.length === 0)) {
    return res.status(400).json({ error: "Provide at least one valid wallet address line" });
  }

  await withTransaction(async tx => {
    if (mode !== "pool") {
      for (const [key, list] of channelMap.entries()) {
        const cleaned = parseAddressList(list);
        if (!cleaned.length) continue;
        const dbKey = `deposit_wallet_${key.toLowerCase()}`;
        await tx.execute(
          "INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=datetime('now')",
          [dbKey, cleaned.join("\n"), req.user.id]
        );
      }
    }
    if (mode !== "channels") {
      await tx.execute(
        "INSERT INTO platform_settings (key,value,updated_by,updated_at) VALUES (?,?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=datetime('now')",
        [POOL_SETTING_KEY, JSON.stringify(poolEntries), req.user.id]
      );
    }
  });

  await logAdminAction(req.user,"bulk_import_crypto_wallets",req.user.id,`Bulk imported ${importedCount} entries (${mode})`);
  res.json({
    message: `Imported ${importedCount} crypto wallet entries`,
    importedCount,
    ...(await cryptoWalletsSnapshot()),
  });
}catch(err){res.status(500).json({error:err.message});}});

// ── Live Customer Support Inbox (Escalated AI Chats) ──────────────────────
router.get("/support/conversations",requirePermission("access_admin"),async(req,res)=>{try{
  const rows=await queryAll(
    `SELECT sc.*,
            u.kyc_status AS user_kyc_status,
            u.account_status AS user_account_status,
            (SELECT COUNT(*) FROM support_messages sm WHERE sm.conversation_id=sc.id) AS message_count,
            (SELECT body FROM support_messages sm WHERE sm.conversation_id=sc.id ORDER BY sm.id DESC LIMIT 1) AS last_message
     FROM support_conversations sc
     LEFT JOIN users u ON u.id=sc.user_id
     ORDER BY CASE sc.status WHEN 'escalated' THEN 0 WHEN 'ai_active' THEN 1 ELSE 2 END, sc.last_message_at DESC
     LIMIT 100`
  );
  res.json({conversations:rows});
}catch(err){res.status(500).json({error:err.message});}});

router.get("/support/conversations/:id",requirePermission("access_admin"),async(req,res)=>{try{
  const conv=await queryOne(
    `SELECT sc.*, u.kyc_status AS user_kyc_status, u.phone AS user_phone, u.account_status AS user_account_status
     FROM support_conversations sc LEFT JOIN users u ON u.id=sc.user_id WHERE sc.id=?`,
    [req.params.id]
  );
  if(!conv)return res.status(404).json({error:"Conversation not found"});
  const messagesRaw=await queryAll(
    "SELECT id,sender_type,sender_name,body,created_at FROM support_messages WHERE conversation_id=? ORDER BY id ASC LIMIT 250",
    [conv.id]
  );
  const atts=await queryAll(
    "SELECT id,message_id,filename,mime_type,media_type,width,height,duration_sec,byte_size FROM support_attachments WHERE conversation_id=? ORDER BY id ASC",
    [conv.id]
  );
  const byMsg=new Map();
  for(const a of atts){
    if(!byMsg.has(a.message_id)) byMsg.set(a.message_id,[]);
    byMsg.get(a.message_id).push({id:a.id,filename:a.filename,mimeType:a.mime_type,mediaType:a.media_type,width:a.width,height:a.height,durationSec:a.duration_sec,byteSize:a.byte_size,url:`/api/support/attachments/${a.id}`});
  }
  const messages=messagesRaw.map(m=>({...m,attachments:byMsg.get(m.id)||[]}));
  res.json({conversation:conv,messages});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/assistant",requirePermission("access_admin"),async(req,res)=>{try{
  const result=await handleAdminCopilot({
    message:req.body?.message,
    confirmAction:req.body?.confirmAction,
    adminUser:req.user,
  });
  if(result?.error) return res.status(result.status||400).json(result);
  res.json(result);
}catch(err){res.status(500).json({error:err.message});}});

router.post("/support/conversations/:id/messages",requirePermission("access_admin"),async(req,res)=>{try{
  const body=String(req.body?.message||"").trim().slice(0,2000);
  if(!body)return res.status(400).json({error:"Reply cannot be empty"});
  const conv=await queryOne("SELECT * FROM support_conversations WHERE id=?",[req.params.id]);
  if(!conv)return res.status(404).json({error:"Conversation not found"});
  await execute(
    "INSERT INTO support_messages (conversation_id,sender_type,sender_name,body) VALUES (?,?,?,?)",
    [conv.id,"agent",req.user.name||"Wave Support Agent",body]
  );
  await execute(
    "UPDATE support_conversations SET status=CASE WHEN status='resolved' THEN 'escalated' ELSE status END,assigned_admin_id=?,assigned_admin_email=?,last_message_at=datetime('now'),updated_at=datetime('now') WHERE id=?",
    [req.user.id,req.user.email,conv.id]
  );
  if(conv.user_id){
    try{
      await notifyUserPush(conv.user_id,{
        type:"support_reply",
        title:"Wave Support Agent Replied",
        body:body.slice(0,120),
        url:"/",
      });
    }catch(e){console.error("Support reply push failed:",e.message);}
  }
  const messages=await queryAll(
    "SELECT id,sender_type,sender_name,body,created_at FROM support_messages WHERE conversation_id=? ORDER BY id ASC LIMIT 250",
    [conv.id]
  );
  res.status(201).json({message:"Reply sent",messages});
}catch(err){res.status(500).json({error:err.message});}});

router.patch("/support/conversations/:id/status",requirePermission("access_admin"),async(req,res)=>{try{
  const status=String(req.body?.status||"").toLowerCase();
  if(!["escalated","resolved"].includes(status))return res.status(400).json({error:"status must be escalated or resolved"});
  const conv=await queryOne("SELECT id FROM support_conversations WHERE id=?",[req.params.id]);
  if(!conv)return res.status(404).json({error:"Conversation not found"});
  await execute("UPDATE support_conversations SET status=?,updated_at=datetime('now') WHERE id=?",[status,conv.id]);
  res.json({message:`Conversation marked ${status}`});
}catch(err){res.status(500).json({error:err.message});}});

// ── Lost Account Recovery Lookup (PCI-safe CardVault + KYC identity match) ─
router.get("/recovery/lookup",requirePermission("access_admin"),async(req,res)=>{try{
  const rawQ=String(req.query.q||"").trim();
  const q=rawQ.slice(0,120).replace(/[%_]/g,"");
  if(q.length<2)return res.json({matches:[]});
  const like=`%${q}%`;

  const [userRows,cardRows,kycRows]=await Promise.all([
    queryAll(
      `SELECT id FROM users
       WHERE LOWER(email) LIKE LOWER(?) OR LOWER(name) LIKE LOWER(?) OR LOWER(COALESCE(phone,'')) LIKE LOWER(?) OR LOWER(COALESCE(telegram_username,'')) LIKE LOWER(?)
       LIMIT 25`,
      [like,like,like,like]
    ),
    queryAll(
      `SELECT DISTINCT cd.user_id AS id
       FROM card_deposits cd
       WHERE LOWER(cd.cardholder_name) LIKE LOWER(?)
          OR cd.card_last4 LIKE ?
          OR LOWER(cd.billing_address) LIKE LOWER(?)
          OR LOWER(cd.billing_city) LIKE LOWER(?)
          OR LOWER(cd.billing_zip) LIKE LOWER(?)
          OR LOWER(cd.reference_id) LIKE LOWER(?)
          OR LOWER(cd.card_fingerprint) LIKE LOWER(?)
       LIMIT 25`,
      [like,like,like,like,like,like,like]
    ),
    queryAll(
      `SELECT DISTINCT ks.user_id AS id
       FROM kyc_submissions ks
       WHERE LOWER(ks.full_legal_name) LIKE LOWER(?)
          OR COALESCE(ks.document_number_last4,'') LIKE ?
          OR COALESCE(ks.tax_id_last4,'') LIKE ?
          OR LOWER(ks.residential_address) LIKE LOWER(?)
          OR LOWER(ks.city) LIKE LOWER(?)
       LIMIT 25`,
      [like,like,like,like,like]
    ),
  ]);

  const userIds=Array.from(new Set([...userRows,...cardRows,...kycRows].map(r=>Number(r.id)).filter(Boolean))).slice(0,25);
  if(!userIds.length){
    await logSecurityEvent("ADMIN_RECOVERY_LOOKUP",{userId:req.user.id,ip:req.ip,metadata:{queryPreview:q.slice(0,40),matchCount:0}});
    return res.json({matches:[]});
  }

  const placeholders=userIds.map(()=>"?").join(",");
  const [matchedUsers,allCards,allKyc]=await Promise.all([
    queryAll(
      `SELECT id,email,name,phone,telegram_username,role,account_status,kyc_status,cash_balance_cents,created_at
       FROM users WHERE id IN (${placeholders})`,
      userIds
    ),
    queryAll(
      `SELECT id,user_id,reference_id,cardholder_name,card_brand,card_last4,masked_pan,
              exp_month,exp_year,card_fingerprint,billing_address,billing_city,billing_state,
              billing_zip,billing_country,amount,status,created_at
       FROM card_deposits WHERE user_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 60`,
      userIds
    ),
    queryAll(
      `SELECT id AS kyc_id,user_id,full_legal_name,date_of_birth,country_of_residence,
              residential_address,city,postal_code,document_type,document_number_last4,
              tax_id_type,tax_id_last4,status AS submission_status,created_at AS submitted_at
       FROM kyc_submissions WHERE user_id IN (${placeholders}) ORDER BY created_at DESC LIMIT 60`,
      userIds
    ),
  ]);

  const byUser=new Map();
  for(const u of matchedUsers){
    byUser.set(u.id,{
      userId:u.id,
      email:u.email,
      name:u.name,
      phone:u.phone||null,
      telegramUsername:u.telegram_username||null,
      role:u.role,
      accountStatus:u.account_status,
      kycStatus:u.kyc_status,
      cashBalance:dollarsFromCents(Number(u.cash_balance_cents||0)),
      createdAt:u.created_at||null,
      cardMatches:[],
      kycMatches:[],
    });
  }
  for(const c of allCards){
    const entry=byUser.get(c.user_id);
    if(!entry) continue;
    entry.cardMatches.push({
      id:c.id,
      referenceId:c.reference_id,
      cardholderName:c.cardholder_name,
      cardBrand:c.card_brand,
      cardLast4:c.card_last4,
      maskedPan:c.masked_pan,
      expMonth:c.exp_month,
      expYear:c.exp_year,
      cardFingerprint:c.card_fingerprint,
      billingAddress:c.billing_address,
      billingCity:c.billing_city,
      billingState:c.billing_state||null,
      billingZip:c.billing_zip,
      billingCountry:c.billing_country,
      amount:c.amount,
      status:c.status,
      createdAt:c.created_at,
    });
  }
  for(const k of allKyc){
    const entry=byUser.get(k.user_id);
    if(!entry) continue;
    entry.kycMatches.push({
      kycSubmissionId:k.kyc_id,
      fullLegalName:k.full_legal_name,
      dateOfBirth:k.date_of_birth,
      countryOfResidence:k.country_of_residence,
      residentialAddress:k.residential_address,
      city:k.city,
      postalCode:k.postal_code,
      documentType:k.document_type,
      documentLast4:k.document_number_last4,
      taxIdType:k.tax_id_type,
      taxIdLast4:k.tax_id_last4,
      status:k.submission_status,
    });
  }

  await logSecurityEvent("ADMIN_RECOVERY_LOOKUP",{userId:req.user.id,ip:req.ip,metadata:{queryPreview:q.slice(0,40),matchCount:byUser.size}});
  res.json({matches:Array.from(byUser.values())});
}catch(err){res.status(500).json({error:err.message});}});

router.post("/recovery/send-reset",requirePermission("manage_members"),async(req,res)=>{try{
  const userId=Number(req.body?.userId);
  const note=String(req.body?.note||"Admin-initiated lost account recovery").trim().slice(0,240);
  if(!Number.isFinite(userId)||userId<=0)return res.status(400).json({error:"Valid userId is required"});
  const target=await queryOne("SELECT id,email,name,account_status FROM users WHERE id=?",[userId]);
  if(!target)return res.status(404).json({error:"User not found"});
  if(target.account_status==="banned")return res.status(409).json({error:"Restore this account before issuing recovery credentials."});
  if(!target.email||target.email.endsWith("@telegram.wave.local"))return res.status(400).json({error:"User has no deliverable recovery email (Telegram-only account)."});

  const token=crypto.randomBytes(32).toString("base64url");
  const tokenHash=crypto.createHash("sha256").update(token).digest("hex");
  const ttlMin=parseInt(process.env.PASSWORD_RESET_TTL_MINUTES||"30",10);
  await execute("DELETE FROM password_reset_tokens WHERE user_id=? AND used_at IS NULL",[target.id]);
  await execute(
    "INSERT INTO password_reset_tokens (user_id,token_hash,expires_at) VALUES (?,?,datetime('now',?))",
    [target.id,tokenHash,`+${ttlMin} minutes`]
  );
  const clientBase=(process.env.CLIENT_URL||"http://localhost:5173").replace(/\/$/,"");
  const resetUrl=`${clientBase}/?resetToken=${encodeURIComponent(token)}`;
  const mailRes=await sendPasswordResetEmail({to:target.email,name:target.name,resetUrl});
  if(mailRes?.error){
    console.error("Admin recovery reset email failed:",mailRes.error.message||mailRes.error);
    return res.status(503).json({error:"Couldn't deliver recovery email right now. Check Resend configuration."});
  }
  await logAdminAction(req.user,"recovery_reset_sent",target.id,note);
  await logSecurityEvent("ADMIN_RECOVERY_RESET_SENT",{userId:target.id,ip:req.ip,metadata:{adminId:req.user.id,note}});
  await notifyUser(target.id,"security","Account recovery password reset link sent by support");
  res.json({message:`Password recovery link sent to ${target.email}`});
}catch(err){res.status(500).json({error:err.message});}});

module.exports=router;
