import React, { Suspense, lazy, useState, useEffect, useCallback, useMemo, useRef } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/app.css";
const LandingPage = lazy(() => import("./components/LandingPage").then((module) => ({ default: module.LandingPage })));
const AuthViews = lazy(() => import("./components/AuthViews").then((module) => ({ default: module.AuthViews })));
import { LegalDocumentView } from "./components/LegalDocumentView";
import { AmbientLiveBackdrop } from "./components/AmbientLiveBackdrop";
import { ObservatoryIcons } from "./components/ObservatoryIcons";
import { api } from "./api/client";
import type { User, Price, Portfolio, Tx, Strategy, CopierPortfolio, ManagedPortfolio, TierInfo, BalancePoint, WalletAnalytics, InvestmentPlanRecord } from "./types";
import type { AppSettings, SiteUpdate, LoginEvent, Activity, ChartPt } from "./types/platform";
import { LANG, LANGUAGE_OPTIONS } from "./data/languages";
import { COINS, fetchLiveCoinMetrics, fetchLiveFxRates, type LiveCoinMetrics, type Range } from "./data/market";
import { buildHonestChart, type PriceHistoryRow } from "./utils/charts";
import { formatAdaptiveCurrency, getMetricScale } from "./utils/metrics";
import { useWindowWidth as useWW } from "./hooks/useWindowWidth";
import { AssetIcon, CoinIcon, WaveLogo, AppIcon, CT, Toggle, Modal } from "./components/PlatformPrimitives";
import { Turnstile, preloadTurnstileScript } from "./components/Turnstile";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { WalletBalanceHistoryChart, StrategyEquitySparkline } from "./components/PlatformCharts";
import { StrategyProfileView } from "./components/StrategyProfileView";
import { BusyText, EmptyState, PanelLoading } from "./components/PlatformFeedback";
import { ProductIcon } from "./components/ProductIcons";
import { PortfolioPage } from "./pages/PortfolioPage";
import { HistoryPage } from "./pages/HistoryPage";
import { ReferralsPage, type ReferralData } from "./pages/ReferralsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { StockLogo } from "./components/StockLogo";
import { LiveTickerStrip, type TickerItemConfig } from "./components/LiveTickerStrip";
import { useWorkspaceMotion } from "./components/MotionPrimitives";
import { KycVerificationModal, type KycStatusSummary } from "./components/KycVerificationModal";
import { SupportChatWidget } from "./components/SupportChatWidget";

const AdminPanel=lazy(()=>import("./admin/AdminPanel"));

const STOCK_TICKER_ASSETS:TickerItemConfig[]=["AAPL","MSFT","GOOGL","AMZN","TSLA","NVDA","META","NFLX","ADBE","CRM","ORCL","INTC"].map(symbol=>({symbol,label:symbol,assetType:"stock"}));

// Shared across every transaction status badge in this file. 'processing'
// and 'awaiting_review' are mid-flight states (SMS/email verification in
// progress, or sitting in front of an admin) - styled the same as
// 'pending' rather than defaulting to the green "success" style that a
// catch-all else would otherwise give them.
function txStatusBadge(status:string){
  if(status==="completed")return{cls:"status-pill status-pill-ok",icon:"Completed"};
  if(status==="failed"||status==="rejected")return{cls:"status-pill status-pill-err",icon:"Failed"};
  return{cls:"status-pill status-pill-warn",icon:"Pending"}; // pending | processing | awaiting_review
}

const PHONE_COUNTRIES=[
  {code:"US",name:"United States",dial:"+1"},{code:"CA",name:"Canada",dial:"+1"},{code:"GB",name:"United Kingdom",dial:"+44"},
  {code:"NG",name:"Nigeria",dial:"+234"},{code:"GH",name:"Ghana",dial:"+233"},{code:"KE",name:"Kenya",dial:"+254"},
  {code:"ZA",name:"South Africa",dial:"+27"},{code:"UG",name:"Uganda",dial:"+256"},{code:"TZ",name:"Tanzania",dial:"+255"},
  {code:"AE",name:"United Arab Emirates",dial:"+971"},{code:"SA",name:"Saudi Arabia",dial:"+966"},{code:"QA",name:"Qatar",dial:"+974"},
  {code:"IN",name:"India",dial:"+91"},{code:"PK",name:"Pakistan",dial:"+92"},{code:"BD",name:"Bangladesh",dial:"+880"},
  {code:"PH",name:"Philippines",dial:"+63"},{code:"SG",name:"Singapore",dial:"+65"},{code:"MY",name:"Malaysia",dial:"+60"},
  {code:"ID",name:"Indonesia",dial:"+62"},{code:"CN",name:"China",dial:"+86"},{code:"JP",name:"Japan",dial:"+81"},
  {code:"KR",name:"South Korea",dial:"+82"},{code:"AU",name:"Australia",dial:"+61"},{code:"NZ",name:"New Zealand",dial:"+64"},
  {code:"DE",name:"Germany",dial:"+49"},{code:"FR",name:"France",dial:"+33"},{code:"IT",name:"Italy",dial:"+39"},
  {code:"ES",name:"Spain",dial:"+34"},{code:"NL",name:"Netherlands",dial:"+31"},{code:"BE",name:"Belgium",dial:"+32"},
  {code:"CH",name:"Switzerland",dial:"+41"},{code:"SE",name:"Sweden",dial:"+46"},{code:"NO",name:"Norway",dial:"+47"},
  {code:"DK",name:"Denmark",dial:"+45"},{code:"IE",name:"Ireland",dial:"+353"},{code:"BR",name:"Brazil",dial:"+55"},
  {code:"MX",name:"Mexico",dial:"+52"},{code:"AR",name:"Argentina",dial:"+54"},{code:"CL",name:"Chile",dial:"+56"},
  {code:"CO",name:"Colombia",dial:"+57"},{code:"TR",name:"Turkey",dial:"+90"},{code:"EG",name:"Egypt",dial:"+20"},
] as const;
const keyToBytes=(key:string)=>{const pad="=".repeat((4-key.length%4)%4);const raw=atob((key+pad).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));};

const getSystemTheme=():"Light"|"Dark"=>{
  if(typeof window==="undefined"||!window.matchMedia) return "Light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches?"Dark":"Light";
};

const AvatarDisplay=React.memo(function AvatarDisplay({
  avatarUrl,
  initials,
  size=40,
  fontSize=15,
}:{
  avatarUrl?:string;
  initials?:string;
  size?:number;
  fontSize?:number;
}){
  return (
    <span className="avatar-frame" style={{width:size,height:size,minWidth:size,minHeight:size,fontSize}}>
      {avatarUrl
        ?<img className="avatar-img" src={avatarUrl} width={size} height={size} loading="lazy" decoding="async" alt=""/>
        :initials}
    </span>
  );
});

const ProfileMenu=React.memo(function ProfileMenu({
  user,
  theme,
  onCycleTheme,
  onNavigate,
  onLogout,
  size=34,
  fontSize=13,
}:{
  user:User;
  theme:string;
  onCycleTheme:(e?:React.MouseEvent<HTMLElement>)=>void;
  onNavigate:(page:string)=>void;
  onLogout:()=>void;
  size?:number;
  fontSize?:number;
}){
  const[profileOpen,setProfileOpen]=useState(false);
  const profileRef=useRef<HTMLDivElement>(null);
  const ThemeIcon=theme==="Light"?ObservatoryIcons.Sun:theme==="Dark"?ObservatoryIcons.Moon:ObservatoryIcons.Monitor;
  useEffect(()=>{
    if(!profileOpen) return;
    const onDown=(e:MouseEvent)=>{ if(profileRef.current&&!profileRef.current.contains(e.target as Node)) setProfileOpen(false); };
    const onKey=(e:KeyboardEvent)=>{ if(e.key==="Escape") setProfileOpen(false); };
    document.addEventListener("mousedown",onDown);
    document.addEventListener("keydown",onKey);
    return()=>{
      document.removeEventListener("mousedown",onDown);
      document.removeEventListener("keydown",onKey);
    };
  },[profileOpen]);
  return (
    <div ref={profileRef} className="product-profile">
      <button type="button" className="product-profile-trigger" style={{width:size+2,height:size+2}} onClick={()=>setProfileOpen(o=>!o)} title={user.name} aria-label="Profile menu" aria-haspopup="menu" aria-expanded={profileOpen}>
        <AvatarDisplay avatarUrl={user.avatarUrl} initials={user.initials} size={size} fontSize={fontSize}/>
      </button>
      {profileOpen&&(
        <div className="product-profile-popover" role="menu">
          <div style={{padding:"8px 10px 10px",marginBottom:4,borderBottom:"1px solid var(--border)"}}>
            <div style={{fontSize:13,fontWeight:600,color:"var(--ink)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{user.name}</div>
            <div style={{fontSize:11.5,color:"var(--ink-2)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{user.email}</div>
          </div>
          <button type="button" role="menuitem" className="sitem" style={{width:"100%"}} onClick={(e)=>{onCycleTheme(e);}}>
            <span className="sicon"><ThemeIcon size={16} aria-hidden="true"/></span><span>Theme: {theme}</span>
          </button>
          <button type="button" role="menuitem" className="sitem" style={{width:"100%"}} onClick={()=>{onNavigate("settings");setProfileOpen(false);}}>
            <span className="sicon"><AppIcon name="settings" size={16}/></span><span>Profile &amp; Settings</span>
          </button>
          <button type="button" role="menuitem" className="sitem" style={{width:"100%"}} onClick={()=>{onNavigate("notifications");setProfileOpen(false);}}>
            <span className="sicon"><AppIcon name="notifications" size={16}/></span><span>Notifications</span>
          </button>
          <button type="button" role="menuitem" className="sitem" style={{width:"100%",color:"var(--error-ink)"}} onClick={()=>{setProfileOpen(false);onLogout();}}>
            <span className="sicon"><ProductIcon name="logout" size={16}/></span><span>Log Out</span>
          </button>
        </div>
      )}
    </div>
  );
});

/* ════════════════ APP ════════════════ */
export default function App(){
  const[user,setUser]         =useState<User|null>(null);
  const[authChecking,setAuthChecking]=useState(true);
  const[accountLoading,setAccountLoading]=useState(false);
  const[showTour,setShowTour]=useState(false);
  const dismissTour=()=>{localStorage.setItem("wave_tour_seen","1");setShowTour(false);};
  // On first load, if a saved token exists, verify it and restore the session -
  // this is what fixes "refresh logs me out". Runs once when the app mounts.
  useEffect(()=>{
    let cancelled=false;
    if(!api.hasAccessToken()){
      setAuthChecking(false);
      return;
    }
    api.get("/auth/me").then(d=>{
      if(cancelled) return;
      const u=d.user;
      if(!u){
        // Backend returned 200 without a user object - treat it like an invalid
        // session instead of crashing on u.name below, so we fall through to
        // the .catch() and clear the bad token rather than silently breaking.
        const error:any=new Error("Malformed /auth/me response: missing user");
        error.code="INVALID_SESSION_RESPONSE";
        throw error;
      }
      const nm=u.name||"User";
      const initials=nm.trim().split(/\s+/).map((w:string)=>w[0]||"").join("").slice(0,2).toUpperCase()||"U";
      setAccountLoading(true);
      const restorePath=(window.location.pathname||"/").toLowerCase();
      if(restorePath.startsWith("/signin")||restorePath.startsWith("/login")||restorePath.startsWith("/signup")||restorePath.startsWith("/register")){
        window.history.replaceState(null,"","/");
      }
      setUser({
        id:u.id,
        name:nm,
        email:u.email,
        initials,
        phone:u.phone||undefined,
        avatarUrl:u.avatarUrl||undefined,
        role:u.role,
        permissions:u.permissions,
        totpEnabled:u.totpEnabled,
        phoneVerified:u.phoneVerified,
        kycStatus:u.kycStatus,
        kycIdStatus:u.kycIdStatus,
        kycAddrStatus:u.kycAddrStatus,
        kycSubmittedAt:u.kycSubmittedAt||null,
        kycReviewedAt:u.kycReviewedAt||null,
        kycRejectionReason:u.kycRejectionReason||null,
        telegramId:u.telegramId||null,
        telegramUsername:u.telegramUsername||null,
      });
      setKycStatus({
        phone:u.phoneVerified?"verified":"pending",
        id:u.kycStatus==="verified"||u.kycIdStatus==="approved"||u.kycIdStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycIdStatus||"pending",
        address:u.kycStatus==="verified"||u.kycAddrStatus==="approved"||u.kycAddrStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycAddrStatus||"pending",
      });
      // right default currency one time only, and never again once the user (or this logic)
      // has set a currency, so it can never silently overwrite a manual choice.
      if(u.country&&!localStorage.getItem("wave_currency_auto")){
        setAppSettings(p=>({...p,currency:currencyForCountry(u.country)}));
        localStorage.setItem("wave_currency_auto","1");
      }
    }).catch((error:any)=>{
      // Preserve credentials through a temporary offline/timeout/5xx failure.
      // Only a confirmed invalid session or malformed authenticated response
      // should force the user to sign in again.
      if(error?.status===401||error?.status===403||error?.code==="INVALID_SESSION_RESPONSE") api.clearTokens();
    }).finally(()=>{
      if(!cancelled) setAuthChecking(false);
    });
    return()=>{cancelled=true;};
  },[]);
  const PAGE_PATHS:Record<string,string>={
    dashboard:"/dashboard",trade:"/trade",stocks:"/stocks",transactions:"/transactions",
    portfolio:"/portfolio",history:"/history",invest:"/invest",copy:"/copy",
    strategy:"/copy",managed:"/managed",vip:"/vip",referrals:"/referrals",admin:"/admin",
    settings:"/settings",notifications:"/notifications",privacy:"/privacy",coin:"/coin",
  };
  const pathToWorkspacePage=(pathname:string):string=>{
    const clean=(pathname||"/").toLowerCase().replace(/\/+$/,"")||"/";
    if(clean.startsWith("/coin")) return "coin";
    if(/^\/copy\/\d+$/.test(clean)) return "strategy";
    const match=Object.entries(PAGE_PATHS).find(([k,p])=>k!=="strategy"&&clean===p);
    return match?match[0]:"dashboard";
  };
  const[selectedStrategyId,setSelectedStrategyId]=useState<number|null>(()=>{
    if(typeof window==="undefined") return null;
    const m=(window.location.pathname||"").match(/^\/copy\/(\d+)/i);
    return m?Number(m[1]):null;
  });
  const[selectedStrategyProfile,setSelectedStrategyProfile]=useState<Strategy|null>(null);
  const[strategyProfileLoading,setStrategyProfileLoading]=useState(false);
  const[vipState,setVipState]=useState<{
    membership:{tier:"monthly"|"lifetime";status:string;withdrawal_fee_pct?:number;approved_at?:string|null}|null;
    withdrawalFeePct:number;
    standardWithdrawalFeePct:number;
    digests:Array<{id:number;tier_scope:string;subject:string;summary:string;payload_json?:string;created_at:string}>;
  }|null>(null);
  const[page,setPage]         =useState<string>(()=>{
    if(typeof window==="undefined") return "dashboard";
    return pathToWorkspacePage(window.location.pathname);
  });
  const[autoTier,setAutoTier] =useState("Balanced");
  const[autoAmount,setAutoAmount]=useState("500");
  const[autoFrequency,setAutoFrequency]=useState("Monthly");
  const[authTab,setAuthTab]   =useState<"login"|"register">("login");
  const[unauthRoute,setUnauthRoute]=useState<"landing"|"signin"|"signup"|"terms"|"privacy">(()=>{
    const path=(window.location.pathname||"/").toLowerCase();
    const params=new URLSearchParams(window.location.search);
    if(params.get("resetToken")||params.get("error")) return "signin";
    if(path.startsWith("/signin")||path.startsWith("/login")) return "signin";
    if(path.startsWith("/signup")||path.startsWith("/register")||params.get("ref")) return "signup";
    if(path.startsWith("/terms")) return "terms";
    if(path.startsWith("/privacy")) return "privacy";
    return "landing";
  });
  const[prefillOrder,setPrefillOrder]=useState<{symbol?:string;amountUsd?:string;mode?:"crypto"|"stocks"}|null>(null);
  const navigateUnauth=(next:"landing"|"signin"|"signup"|"terms"|"privacy",prefill?:{symbol?:string;amountUsd?:string;mode?:"crypto"|"stocks"})=>{
    if(prefill) setPrefillOrder(prefill);
    if(next==="signin") setAuthTab("login");
    if(next==="signup") setAuthTab("register");
    setUnauthRoute(next);
    const targetPath=next==="landing"?"/":`/${next}`;
    if(window.location.pathname!==targetPath) window.history.pushState(null,"",targetPath);
    window.scrollTo({top:0});
  };
  useEffect(()=>{
    if(user && prefillOrder?.symbol){
      if(prefillOrder.mode==="stocks"){
        setSelStock(prefillOrder.symbol);
        if(prefillOrder.amountUsd) setStockAmt(prefillOrder.amountUsd);
        setPage("stocks");
      }else{
        setTcoin(prefillOrder.symbol);
        if(prefillOrder.amountUsd) setTamt(prefillOrder.amountUsd);
        setTtype("buy");
        setPage("trade");
      }
      setPrefillOrder(null);
    }
  },[user,prefillOrder]);
  useEffect(()=>{
    const onPop=()=>{
      const p=(window.location.pathname||"/").toLowerCase();
      if(p.startsWith("/signin")||p.startsWith("/login")){setAuthTab("login");setUnauthRoute("signin");}
      else if(p.startsWith("/signup")||p.startsWith("/register")){setAuthTab("register");setUnauthRoute("signup");}
      else if(p.startsWith("/terms")) setUnauthRoute("terms");
      else if(p.startsWith("/privacy")) setUnauthRoute("privacy");
      else setUnauthRoute("landing");
    };
    window.addEventListener("popstate",onPop);
    return()=>window.removeEventListener("popstate",onPop);
  },[]);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const access=params.get("access"),refresh=params.get("refresh");
    if(window.location.pathname.startsWith("/auth/callback")&&access&&refresh){
      api.setTokens(access,refresh);
      window.history.replaceState(null,"","/");
      window.location.reload();
    }
  },[]);
  // Registration form fields
  const[regFirstName,setRegFirstName]=useState("");
  const[regLastName,setRegLastName]=useState("");
  const[regEmail,setRegEmail] =useState("");
  const[regPw,setRegPw]       =useState("");
  const[regPw2,setRegPw2]     =useState("");
  const[regDob,setRegDob]     =useState("");
  const[regCountry,setRegCountry]=useState("");
  const[regPhoneCountry,setRegPhoneCountry]=useState("US");
  const[regPhone,setRegPhone]=useState("");
  const[regPhoneCode,setRegPhoneCode]=useState("");
  const[regPhoneChannel,setRegPhoneChannel]=useState<"sms"|"voice">("sms");
  const[regPhoneToken,setRegPhoneToken]=useState("");
  const[regVerifiedPhone,setRegVerifiedPhone]=useState("");
  const[regPhoneCodeSent,setRegPhoneCodeSent]=useState(false);
  const[phoneVerifyBusy,setPhoneVerifyBusy]=useState(false);
  const[regAgree,setRegAgree] =useState(false);
  const[regReferralCode,setRegReferralCode]=useState("");
  const[regTurnstileToken,setRegTurnstileToken]=useState("");
  const[regTurnstileKey]=useState(0);
  const[regTurnstileResetTrigger,setRegTurnstileResetTrigger]=useState(0);
  const[emailVerifyPending,setEmailVerifyPending]=useState(false);
  const[verifyEmailCodeStr,setVerifyEmailCodeStr]=useState("");
  const[verifyEmailLoading,setVerifyEmailLoading]=useState(false);
  // A referral link (?ref=CODE) pre-fills the signup field so a friend
  // doesn't have to type the code by hand.
  useEffect(()=>{
    try{
      const ref=new URLSearchParams(window.location.search).get("ref");
      if(ref)setRegReferralCode(ref.trim().toUpperCase());
    }catch{}
  },[]);
  useEffect(()=>{
    try{
      const params=new URLSearchParams(window.location.search);
      if(params.get("emailVerified")==="1"){
        setAuthTab("login");
        setUnauthRoute("signin");
        setEmailVerifyPending(false);
        setShowResendVerification(false);
        setAuthNotice("Email verified. You can sign in now.");
        params.delete("emailVerified");
        const next=`${window.location.pathname}${params.toString()?`?${params}`:""}${window.location.hash}`;
        window.history.replaceState(null,"",next);
      }
    }catch{}
  },[]);
  const[tradeAlerts,setTradeAlerts]=useState(true);
  const[investmentInterests,setInvestmentInterests]=useState<string[]>([]);
  const[vipInterests,setVipInterests]=useState<string[]>([]);
  const[consultationBusy,setConsultationBusy]=useState(false);
  const[vipBusyTier,setVipBusyTier]=useState<string|null>(null);
  const[holdTick,setHoldTick]=useState(0);
  const[prices,setPrices]     =useState<Record<string,Price>>({});
  const[priceDir,setPriceDir] =useState<Record<string,boolean>>({});
  const priceSnapshot=useRef<Record<string,Price>>({});
  const priceHistoryCacheRef=useRef<Record<string,PriceHistoryRow[]>>({});
  const[historyRev,setHistoryRev]=useState(0);
  const[coinMetrics,setCoinMetrics]=useState<Record<string,LiveCoinMetrics>>({});
  const[fxRates,setFxRates]=useState<Record<string,number>>(()=>{
    try{
      const cached=localStorage.getItem("wave_fx_rates");
      if(cached) return {USD:1,...JSON.parse(cached)};
    }catch{}
    return {USD:1};
  });
  const[watchlist,setWatchlist]=useState<string[]>(()=>{
    try{return JSON.parse(localStorage.getItem("wave_watchlist")||"[]").filter((s:string)=>COINS[s]);}catch{return [];}
  });
  const[showWatchlist,setShowWatchlist]=useState(false);
  // Never display sample account data for a signed-in user. The real portfolio
  // is loaded before the dashboard is shown.
  const[port,setPort]         =useState<Portfolio>({cashBalance:0,totalPortfolioValue:0,totalValue:0,holdings:[]});
  const[txs,setTxs]           =useState<Tx[]>([]);
  const[referralData,setReferralData]=useState<ReferralData|null>(null);
  const[referralLoading,setReferralLoading]=useState(false);
  const[charts]     =useState<Record<string,ChartPt[]>>({});
  const[selCoin,setSelCoin]   =useState("BTC");
  const[chartRange,setChartRange]=useState<Range>("1D");
  const[tradeRange,setTradeRange]=useState<Range>("1D");
  const[ttype,setTtype]       =useState("buy");
  const[tcoin,setTcoin]       =useState("BTC");
  const[tamt,setTamt]         =useState("");
  const[selStock,setSelStock] =useState("AAPL");
  const[stockSide,setStockSide]=useState<"buy"|"sell">("buy");
  const[autoInvestPlans,setAutoInvestPlans]=useState<{id:number;symbol:string;weekly_amount:number;status:string;next_run_at:string}[]>([]);
  const[autoInvestSymbol,setAutoInvestSymbol]=useState("AAPL");
  const[autoInvestAmt,setAutoInvestAmt]=useState("");
  const[autoInvestLoading,setAutoInvestLoading]=useState(false);
  const[priceAlerts,setPriceAlerts]=useState<{id:number;symbol:string;condition:string;target_price:number;status:string;created_at:string}[]>([]);
  const[priceAlertsOpen,setPriceAlertsOpen]=useState(false);
  const[paSymbol,setPaSymbol]=useState("BTC");
  const[paCondition,setPaCondition]=useState<"above"|"below">("above");
  const[paTarget,setPaTarget]=useState("");
  const[paLoading,setPaLoading]=useState(false);
  const[stockAmt,setStockAmt] =useState("");
  const[stockSearch,setStockSearch]=useState("");
  const[loading,setLoading]   =useState(false);
  const[signingOut,setSigningOut]=useState(false);
  const[toast,setToast]       =useState<{msg:string;icon:string;ok?:boolean}|null>(null);
  const toastTimerRef=useRef<number|null>(null);
  const marketPricesRequestRef=useRef<Promise<void>|null>(null);
  const accountDataRequestRef=useRef<Promise<void>|null>(null);
  const accountStateVersionRef=useRef(0);
  const accountRequestIdRef=useRef(0);
  const[email,setEmail]       =useState("");
  const[pw,setPw]             =useState("");
  const[sbOpen,setSbOpen]     =useState(false);      // mobile: sidebar slid in/out
  const[sbCollapsed,setSbCollapsed]=useState(false); // desktop: full navigation is the default; users can collapse it to a rail
  const sidebarRef=useRef<HTMLDivElement>(null);
  const sidebarTouchRef=useRef<{y:number;scrollTop:number}|null>(null);
  const onSidebarKeyDown=(e:any)=>{
    if(!sidebarRef.current) return;
    if(e.key==="ArrowDown"){
      e.preventDefault();
      sidebarRef.current.scrollTop += 48;
    }
    if(e.key==="ArrowUp"){
      e.preventDefault();
      sidebarRef.current.scrollTop -= 48;
    }
    if(e.key==="PageDown"){
      e.preventDefault();
      sidebarRef.current.scrollTop += sidebarRef.current.clientHeight;
    }
    if(e.key==="PageUp"){
      e.preventDefault();
      sidebarRef.current.scrollTop -= sidebarRef.current.clientHeight;
    }
    if(e.key==="Home"){
      e.preventDefault();
      sidebarRef.current.scrollTop = 0;
    }
    if(e.key==="End"){
      e.preventDefault();
      sidebarRef.current.scrollTop = sidebarRef.current.scrollHeight;
    }
  };
  const onSidebarTouchStart=(e:any)=>{
    if(!sidebarRef.current) return;
    sidebarTouchRef.current={y:e.touches[0].clientY,scrollTop:sidebarRef.current.scrollTop};
  };
  const onSidebarTouchMove=(e:any)=>{
    if(!sidebarRef.current || !sidebarTouchRef.current) return;
    const delta=e.touches[0].clientY - sidebarTouchRef.current.y;
    sidebarRef.current.scrollTop = sidebarTouchRef.current.scrollTop - delta;
  };
  const onSidebarTouchEnd=()=>{ sidebarTouchRef.current=null; };
  const[loginErr,setLoginErr] =useState("");
  const[authNotice,setAuthNotice]=useState("");
  const[showResendVerification,setShowResendVerification]=useState(false);
  const[resendBusy,setResendBusy]=useState(false);
  const[pending2FAToken,setPending2FAToken]=useState<string|null>(null);
  const[pendingRiskOtpToken,setPendingRiskOtpToken]=useState<string|null>(null);
  const[pendingMfaToken,setPendingMfaToken]=useState<string|null>(null);
  const[pendingMfaFactors,setPendingMfaFactors]=useState<string[]>([]);
  const[pendingMfaPhoneRecommended,setPendingMfaPhoneRecommended]=useState(false);
  const[mfaEmailCode,setMfaEmailCode]=useState("");
  const[twoFACode,setTwoFACode]=useState("");
  const[siteUpdates,setSiteUpdates]=useState<SiteUpdate[]>([]);
  const[loginHistory,setLoginHistory]=useState<LoginEvent[]>([]);
  const[activities,setActivities]=useState<Activity[]>([]);
  const[strategies,setStrategies]=useState<Strategy[]>([]);
  const[myCopiers,setMyCopiers]=useState<CopierPortfolio[]>([]);
  const[copierLoading,setCopierLoading]=useState(false);
  const[expandedStrategySignals,setExpandedStrategySignals]=useState<Record<number,boolean>>({});
  const[strategyFilter,setStrategyFilter]=useState<"all"|"following"|"Conservative"|"Balanced"|"Growth">("all");
  const[strategySearch,setStrategySearch]=useState("");
  const openStrategyProfile=(strategyId:number)=>{
    setSelectedStrategyId(strategyId);
    const localMatch=strategies.find(s=>s.id===strategyId)||null;
    setSelectedStrategyProfile(localMatch);
    setPage("strategy");
    setSbOpen(false);
    if(typeof window!=="undefined"){
      const nextPath=`/copy/${strategyId}`;
      if(window.location.pathname!==nextPath) window.history.pushState({page:"strategy",strategyId},"",nextPath);
      window.scrollTo({top:0});
    }
  };
  const toggleStrategyFollow=async(strategyId:number)=>{
    try{
      const res=await api.post(`/strategies/${strategyId}/follow`,{});
      setStrategies(prev=>prev.map(s=>s.id===strategyId?{...s,isFollowing:Boolean(res?.following),socialFollowerCount:Number(res?.socialFollowerCount??s.socialFollowerCount??0)}:s));
      setSelectedStrategyProfile(prev=>prev&&prev.id===strategyId?{...prev,isFollowing:Boolean(res?.following),socialFollowerCount:Number(res?.socialFollowerCount??prev.socialFollowerCount??0)}:prev);
      toast2(res?.following?"Following strategy":"Unfollowed strategy");
    }catch(e:any){
      toast2(e.message||"Could not update follow status","⚠",false);
    }
  };
  const toggleStrategyLike=async(strategyId:number)=>{
    try{
      const res=await api.post(`/strategies/${strategyId}/like`,{});
      setStrategies(prev=>prev.map(s=>s.id===strategyId?{...s,isLiked:Boolean(res?.liked),likeCount:Number(res?.likeCount??s.likeCount??0)}:s));
      setSelectedStrategyProfile(prev=>prev&&prev.id===strategyId?{...prev,isLiked:Boolean(res?.liked),likeCount:Number(res?.likeCount??prev.likeCount??0)}:prev);
    }catch(e:any){
      toast2(e.message||"Could not update like","⚠",false);
    }
  };
  const[copierBusyId,setCopierBusyId]=useState<number|null>(null);
  const[copierTransferOpen,setCopierTransferOpen]=useState<{portfolioId:number;strategyName:string;mode:"add"|"withdraw";maxWithdraw:number}|null>(null);
  const[copierTransferAmt,setCopierTransferAmt]=useState("");
  const[copierTransferBusy,setCopierTransferBusy]=useState(false);
  const[copierOtpPending,setCopierOtpPending]=useState<{transferId:number;portfolioId:number;amount:number;message?:string}|null>(null);
  const[copierOtpCode,setCopierOtpCode]=useState("");
  const[investmentPlans,setInvestmentPlans]=useState<InvestmentPlanRecord[]>([]);
  const[investmentPlansLoading,setInvestmentPlansLoading]=useState(false);
  const[investmentBusyId,setInvestmentBusyId]=useState<number|null>(null);
  const[myManaged,setMyManaged]=useState<ManagedPortfolio[]>([]);
  const[managedLoading,setManagedLoading]=useState(false);
  const[tierInfo,setTierInfo]=useState<TierInfo|null>(null);
  const[balanceHistory,setBalanceHistory]=useState<BalancePoint[]>([]);
  const[walletAnalytics,setWalletAnalytics]=useState<WalletAnalytics|null>(null);
  const[depositReceipt,setDepositReceipt]=useState<{requestId:number;amount:number;timestamp:string}|null>(null);
  const[txSearch,setTxSearch]=useState("");
  const[txTypeFilter,setTxTypeFilter]=useState<"all"|"deposit"|"withdraw">("all");
  const[txDateFrom,setTxDateFrom]=useState("");
  const[txDateTo,setTxDateTo]=useState("");
  const[txSort,setTxSort]=useState<"date_desc"|"date_asc"|"amount_desc"|"amount_asc">("date_desc");
  const[txPage,setTxPage]=useState(1);
  const[txDetail,setTxDetail]=useState<Tx|null>(null);
  const TX_PAGE_SIZE=10;
  const[notifLoading,setNotifLoading]=useState(false);
  const[pushSubscribed,setPushSubscribed]=useState<boolean|null>(null);
  const[pushBusy,setPushBusy]=useState(false);
  const[balancePushSubscribed,setBalancePushSubscribed]=useState<boolean|null>(null);
  const[balancePushBusy,setBalancePushBusy]=useState(false);
  const[systemTheme,setSystemTheme]=useState<"Light"|"Dark">(getSystemTheme);
  const[appSettings,setAppSettings]=useState<AppSettings>(()=>{
    try{
      const saved=localStorage.getItem("wave_prefs");
      if(saved) return {...{notifications:true,currency:"USD",theme:"Light",language:"English"},...JSON.parse(saved)};
    }catch{}
    return {notifications:true,currency:"USD",theme:"Light",language:"English"};
  });
  const resolvedTheme=appSettings.theme==="System"?systemTheme:appSettings.theme==="Light"?"Light":"Dark";
  const workspaceMainRef=useRef<HTMLElement>(null);
  useWorkspaceMotion(workspaceMainRef, page, !!user);
  useEffect(()=>{
    let t:number|undefined;
    const markScrolling=()=>{
      document.documentElement.classList.add("is-scrolling");
      if(t!==undefined) window.clearTimeout(t);
      t=window.setTimeout(()=>document.documentElement.classList.remove("is-scrolling"),900);
    };
    window.addEventListener("scroll",markScrolling,{passive:true});
    return()=>{
      window.removeEventListener("scroll",markScrolling);
      if(t!==undefined) window.clearTimeout(t);
      document.documentElement.classList.remove("is-scrolling");
    };
  },[]);
  useEffect(()=>{
    const ctrl=new AbortController();
    fetchLiveCoinMetrics(ctrl.signal).then(m=>{if(Object.keys(m).length)setCoinMetrics(m);});
    fetchLiveFxRates(ctrl.signal).then(r=>{
      if(Object.keys(r).length>1){
        setFxRates(r);
        try{localStorage.setItem("wave_fx_rates",JSON.stringify(r));}catch{}
      }
    });
    return()=>ctrl.abort();
  },[]);
  useEffect(()=>{
    if(!window.matchMedia) return;
    const query=window.matchMedia("(prefers-color-scheme: dark)");
    const sync=()=>setSystemTheme(query.matches?"Dark":"Light");
    sync();
    query.addEventListener?.("change",sync);
    return()=>query.removeEventListener?.("change",sync);
  },[]);
  // Persist preferences & synchronize root theme / RTL attributes whenever they change
  useEffect(()=>{try{localStorage.setItem("wave_prefs",JSON.stringify(appSettings));}catch{}},[appSettings]);
  useEffect(()=>{
    const root=document.documentElement;
    // CSS themes are explicit light/dark values. Resolve System before writing
    // the attribute so every authenticated route receives the same palette.
    root.dataset.theme=resolvedTheme.toLowerCase();
    const themeMeta=document.querySelector('meta[name="theme-color"]');
    if(themeMeta) themeMeta.setAttribute("content",resolvedTheme==="Light"?"#ffffff":"#000000");
    root.dir=appSettings.language==="Arabic"?"rtl":"ltr";
    const langMap:Record<string,string>={English:"en",French:"fr",Spanish:"es",German:"de",Portuguese:"pt",Italian:"it",Dutch:"nl",Russian:"ru",Ukrainian:"uk",Turkish:"tr",Arabic:"ar",Swahili:"sw",Hindi:"hi",Bengali:"bn",Japanese:"ja",Korean:"ko",Chinese:"zh"};
    root.lang=langMap[appSettings.language]||"en";
  },[resolvedTheme,appSettings.language]);
  useEffect(()=>{try{localStorage.setItem("wave_watchlist",JSON.stringify(watchlist));}catch{}},[watchlist]);

  // Modal state
  const[editOpen,setEditOpen]     =useState(false);
  const[phoneOpen,setPhoneOpen]   =useState(false);
  const[kycOpen,setKycOpen]       =useState(false);
  const[kycSummary,setKycSummary]=useState<KycStatusSummary|null>(null);
  const[stealthMode,setStealthMode]=useState<boolean>(()=>{
    try{return localStorage.getItem("wave_stealth_mode")==="1";}catch{return false;}
  });
  const toggleStealthMode=useCallback(()=>{
    setStealthMode(prev=>{
      const next=!prev;
      try{localStorage.setItem("wave_stealth_mode",next?"1":"0");}catch{}
      return next;
    });
  },[]);
  const[pwOpen,setPwOpen]         =useState(false);
  const[deleteOpen,setDeleteOpen] =useState(false);
  const[twoFASetupOpen,setTwoFASetupOpen]=useState(false);
  const[twoFADisableOpen,setTwoFADisableOpen]=useState(false);
  const[twoFAStage,setTwoFAStage]=useState<"qr"|"backupCodes">("qr");
  const[twoFASecret,setTwoFASecret]=useState("");
  const[twoFAQr,setTwoFAQr]=useState("");
  const[twoFASetupCode,setTwoFASetupCode]=useState("");
  const[twoFABackupCodes,setTwoFABackupCodes]=useState<string[]>([]);
  const[twoFADisablePw,setTwoFADisablePw]=useState("");
  const[twoFADisableCode,setTwoFADisableCode]=useState("");

  // Edit profile form state
  const[editName,setEditName]     =useState("");
  const[avatarPreview,setAvatarPreview]=useState<string|null>(null);
  const[phoneInput,setPhoneInput] =useState("");
  const[phoneStage,setPhoneStage] =useState<"enter"|"code">("enter");
  const[phoneCode,setPhoneCode]   =useState("");
  const[pwCurrent,setPwCurrent]   =useState("");
  const[pwNew,setPwNew]           =useState("");
  const[pwConfirm,setPwConfirm]   =useState("");
  const[kycStatus,setKycStatus]   =useState({phone:"pending",id:"pending",address:"pending"});
  const[deleteConfirm,setDeleteConfirm]=useState("");

  // Telegram Login & Mandatory Phone Gate state
  const[telegramConfig,setTelegramConfig]=useState<{enabled:boolean;botUsername:string}>({enabled:false,botUsername:""});
  const[pendingTelegramToken,setPendingTelegramToken]=useState<string|null>(null);
  const[pendingTelegramPreview,setPendingTelegramPreview]=useState<{name?:string;username?:string}|null>(null);
  const[tgPhoneCountry,setTgPhoneCountry]=useState("US");
  const[tgPhone,setTgPhone]=useState("");
  const[tgPhoneCode,setTgPhoneCode]=useState("");
  const[tgPhoneChannel,setTgPhoneChannel]=useState<"sms"|"voice">("sms");
  const[tgEmail,setTgEmail]=useState("");
  const[tgPhoneCodeSent,setTgPhoneCodeSent]=useState(false);
  const[tgPhoneBusy,setTgPhoneBusy]=useState(false);
  useEffect(()=>{
    api.get("/auth/telegram/config").then((cfg:any)=>{
      if(cfg) setTelegramConfig({enabled:Boolean(cfg.enabled),botUsername:String(cfg.botUsername||"")});
    }).catch(()=>{});
  },[]);

  const avatarInput=useRef<HTMLInputElement>(null);


  /* Translation helper */
  const t=(key:string)=>LANG[appSettings.language]?.[key]||LANG.English[key]||key;


  const W=useWW(), mob=W<=640, tab=W<=900;
  // Four financial summary cards share a constrained workspace beside the sidebar.
  // Preserve the precise amount in the accessible label/tooltip, but use familiar
  // financial notation before a value can spill out of its card.
  const useCompactStats=mob||W<1480;

  // Build honest charts per range from recorded backend snapshots + current spot price (memoized)
  useEffect(()=>{
    let cancelled=false;
    const targets=[...new Set([selCoin,tcoin].filter(s=>COINS[s]))];
    const missing=targets.filter(sym=>!priceHistoryCacheRef.current[sym]);
    if(!missing.length) return;
    Promise.allSettled(missing.map(async sym=>{
      const d=await api.get(`/prices/${sym}/history`);
      if(!cancelled && Array.isArray(d?.points)) priceHistoryCacheRef.current[sym]=d.points;
    })).then(()=>{if(!cancelled)setHistoryRev(r=>r+1);});
    return()=>{cancelled=true;};
  },[selCoin,tcoin]);

  const memoCharts=useMemo(()=>{
    const d:Record<string,ChartPt[]>={};
    Object.keys(COINS).forEach(s=>{
      const q=prices[s];
      d[s]=buildHonestChart(q?.price||0,q?.change24h||0,chartRange,priceHistoryCacheRef.current[s]||[]);
    });
    return d;
  },[chartRange,prices,historyRev]);

  const tradeCharts=useMemo(()=>{
    const d:Record<string,ChartPt[]>={};
    Object.keys(COINS).forEach(s=>{
      const q=prices[s];
      d[s]=buildHonestChart(q?.price||0,q?.change24h||0,tradeRange,priceHistoryCacheRef.current[s]||[]);
    });
    return d;
  },[tradeRange,tcoin,prices,historyRev]);
  void charts;

  useEffect(()=>{document.body.style.overflow=sbOpen?"hidden":"";return()=>{document.body.style.overflow="";};},[sbOpen]);

  const toast2=useCallback((msg:string,icon="✓",ok=true)=>{
    setToast({msg,icon,ok});
    if(toastTimerRef.current!==null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current=window.setTimeout(()=>{setToast(null);toastTimerRef.current=null;},3500);
  },[]);
  useEffect(()=>()=>{
    if(toastTimerRef.current!==null) window.clearTimeout(toastTimerRef.current);
  },[]);

  const clearSensitiveFormState=useCallback(()=>{
    setEmail("");
    setPw("");
    setRegEmail("");
    setRegPw("");
    setRegPw2("");
    setTwoFACode("");
    setMfaEmailCode("");
    setForgotPwEmail("");
    setResetPwNew("");
    setResetPwConfirm("");
    setPwCurrent("");
    setPwNew("");
    setPwConfirm("");
    setTwoFADisablePw("");
    setTwoFADisableCode("");
    setCardholderName("");
    setCardNumber("");
    setCardExpiry("");
    setCardCvv("");
    setBillingAddress("");
    setBillingCity("");
    setBillingState("");
    setBillingZip("");
  },[]);

  const clearUserScopedState=useCallback(()=>{
    accountStateVersionRef.current+=1;
    accountRequestIdRef.current+=1;
    accountDataRequestRef.current=null;
    setPort({cashBalance:0,totalPortfolioValue:0,totalValue:0,holdings:[]});
    setTxs([]);
    setReferralData(null);
    setReferralLoading(false);
    setSiteUpdates([]);
    setLoginHistory([]);
    setActivities([]);
    setStrategies([]);
    setMyCopiers([]);
    setMyManaged([]);
    setVipState(null);
    setTierInfo(null);
    setBalanceHistory([]);
    setWalletAnalytics(null);
    setAutoInvestPlans([]);
    setPriceAlerts([]);
    setDepositReceipt(null);
    setTxDetail(null);
    setKycSummary(null);
    setKycStatus({phone:"pending",id:"pending",address:"pending"});
    setTradeAlerts(true);
    setInvestmentInterests([]);
    setVipInterests([]);
    clearSensitiveFormState();
  },[clearSensitiveFormState]);

  useEffect(()=>{
    const endSession=(event:Event)=>{
      const message=(event as CustomEvent<{message?:string}>).detail?.message||"Your session has expired. Please sign in again.";
      api.clearTokens();
      clearUserScopedState();
      setUser(null);
      setAccountLoading(false);
      setPage("dashboard");
      setLoginErr(message);
      toast2(message,"⚠",false);
    };
    window.addEventListener("wave:session-expired",endSession);
    window.addEventListener("wave:account-terminated",endSession);
    return()=>{
      window.removeEventListener("wave:session-expired",endSession);
      window.removeEventListener("wave:account-terminated",endSession);
    };
  },[clearUserScopedState,toast2]);
  const toggleWatch=(symbol:string)=>setWatchlist(items=>items.includes(symbol)?items.filter(s=>s!==symbol):[...items,symbol]);

  const loadMarketPrices=useCallback(()=>{
    if(marketPricesRequestRef.current) return marketPricesRequestRef.current;
    marketPricesRequestRef.current=(async()=>{
      try{
        const p=await api.get("/prices");
        const mapped:Record<string,Price>={};
        Object.entries(p).forEach(([sym,v]:any)=>{
          mapped[sym]={price:v.price||0,change24h:v.change24h||0,assetType:v.assetType||"crypto"};
        });
        const nextPrices=mapped;
        const directions:Record<string,boolean>={};
        Object.entries(nextPrices).forEach(([sym,next])=>{
          directions[sym]=(next.price??0)>=(priceSnapshot.current[sym]?.price??next.price??0);
        });
        priceSnapshot.current=nextPrices;
        setPriceDir(directions);
        setPrices(nextPrices);
      }catch(e:any){console.warn("prices:",e.message);}
      finally{marketPricesRequestRef.current=null;}
    })();
    return marketPricesRequestRef.current;
  },[]);

  // Market prices are public: keep both the landing page and signed-in app live while tab is visible.
  useEffect(()=>{
    loadMarketPrices();
    const interval=window.setInterval(()=>{
      if(document.visibilityState==="visible") loadMarketPrices();
    },20000);
    const onVisible=()=>{if(document.visibilityState==="visible") loadMarketPrices();};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[loadMarketPrices]);

  const loadData=useCallback(()=>{
    if(accountDataRequestRef.current) return accountDataRequestRef.current;
    const stateVersion=accountStateVersionRef.current;
    const requestId=++accountRequestIdRef.current;
    accountDataRequestRef.current=(async()=>{
      // Each account call is independent - one failing won't block the other.
      // Market prices have their own public 20-second poll above.
      try{
        const pf=await api.get("/portfolio");
        if(stateVersion===accountStateVersionRef.current){
          setPort({
            cashBalance:         pf.cashBalance         ??pf.cash_balance??0,
            totalPortfolioValue: pf.totalPortfolioValue ??0,
            totalValue:          pf.totalValue          ??0,
            holdings:            pf.holdings            ??[],
          });
        }
      }catch(e:any){console.warn("portfolio:",e.message);}

      try{
        const tx=await api.get("/transactions");
        if(stateVersion===accountStateVersionRef.current) setTxs(tx.transactions??[]);
      }catch(e:any){console.warn("transactions:",e.message);}
      finally{
        if(requestId===accountRequestIdRef.current) accountDataRequestRef.current=null;
      }
    })();
    return accountDataRequestRef.current;
  },[]);
  const loadKycStatus=useCallback(async()=>{
    try{
      const k=await api.get("/kyc/status");
      setKycSummary(k);
      setKycStatus(prev=>{
        const nextId=k.kycStatus==="verified"?"verified":k.kycStatus==="pending_review"?"review":k.kycStatus==="rejected"?"rejected":"pending";
        const nextAddr=k.kycStatus==="verified"?"verified":k.kycStatus==="pending_review"?"review":k.kycStatus==="rejected"?"rejected":"pending";
        if(prev.id===nextId&&prev.address===nextAddr) return prev;
        return {...prev,id:nextId,address:nextAddr};
      });
      setUser(u=>{
        if(!u) return u;
        const nextReason=k.kycRejectionReason||null;
        if(u.kycStatus===k.kycStatus&&u.kycIdStatus===k.kycIdStatus&&u.kycAddrStatus===k.kycAddrStatus&&(u.kycRejectionReason||null)===nextReason){
          return u;
        }
        return {...u,kycStatus:k.kycStatus,kycIdStatus:k.kycIdStatus,kycAddrStatus:k.kycAddrStatus,kycRejectionReason:nextReason};
      });
    }catch(e:any){console.warn("kyc status:",e.message);}
  },[]);
  const userId=user?.id??null;
  useEffect(()=>{
    if(!userId) return;
    setAccountLoading(true);
    loadData().finally(()=>setAccountLoading(false));
    loadKycStatus();
    api.get("/account/tier").then(setTierInfo).catch(e=>console.warn("tier:",e.message));
    api.get("/account/vip").then((d:any)=>setVipState(d)).catch(()=>{});
    api.get("/account/preferences").then((prefs:any)=>{
      if(typeof prefs?.tradeAlerts==="boolean") setTradeAlerts(prefs.tradeAlerts);
      if(Array.isArray(prefs?.investmentInterests)) setInvestmentInterests(prefs.investmentInterests);
      if(Array.isArray(prefs?.vipInterests)) setVipInterests(prefs.vipInterests);
    }).catch(e=>console.warn("preferences:",e.message));
    if(!localStorage.getItem("wave_tour_seen")) setShowTour(true);
  },[userId,loadData,loadKycStatus]);
  // Refresh the 24h withdrawal hold countdown once a minute while any withdrawal is awaiting release.
  useEffect(()=>{
    if(!txs.some(tx=>tx.type==="withdraw"&&tx.status==="awaiting_review"&&tx.release_eligible_at)) return;
    const timer=window.setInterval(()=>setHoldTick(t=>t+1),60000);
    return()=>window.clearInterval(timer);
  },[txs]);
  // Keep account balances and transaction history current while the workspace tab is visible.
  useEffect(()=>{
    if(!userId) return;
    const interval=window.setInterval(()=>{
      if(document.visibilityState==="visible") loadData();
    },30000);
    const onVisible=()=>{if(document.visibilityState==="visible") loadData();};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[userId,loadData]);

  // Load notification counts on workspace mount so the topbar bell badge is accurate on every route.
  useEffect(()=>{
    if(!userId) return;
    Promise.allSettled([
      api.get("/notifications/updates").then(d=>setSiteUpdates(d.updates??[])).catch(e=>console.warn("site updates:",e.message)),
      api.get("/notifications/activity").then(d=>setActivities(d.activities??[])).catch(e=>console.warn("activity:",e.message)),
    ]);
  },[userId]);

  useEffect(()=>{
    if(!userId||page!=="notifications") return;
    setNotifLoading(true);
    Promise.allSettled([
      api.get("/notifications/updates").then(d=>setSiteUpdates(d.updates??[])).catch(e=>console.warn("site updates:",e.message)),
      api.get("/auth/sessions").then(d=>setLoginHistory(d.sessions??[])).catch(e=>console.warn("login history:",e.message)),
      api.get("/notifications/activity").then(d=>setActivities(d.activities??[])).catch(e=>console.warn("activity:",e.message)),
    ]).finally(()=>setNotifLoading(false));
  },[page,userId]);
  useEffect(()=>{
    if(!userId||page!=="strategy"||!selectedStrategyId) return;
    setStrategyProfileLoading(true);
    api.get(`/strategies/${selectedStrategyId}`)
      .then((d:any)=>setSelectedStrategyProfile(d?.strategy||d||null))
      .catch(()=>setSelectedStrategyProfile(null))
      .finally(()=>setStrategyProfileLoading(false));
  },[userId,page,selectedStrategyId]);
  useEffect(()=>{
    if(!userId||(page!=="managed"&&page!=="vip")) return;
    api.get("/account/vip").then((d:any)=>setVipState(d)).catch(()=>{});
  },[userId,page]);

  const loadCopiers=useCallback(async()=>{
    if(!userId) return;
    setCopierLoading(true);
    try{
      const[stratRes,myRes]=await Promise.all([
        api.get("/strategies"),
        api.get("/strategies/my"),
      ]);
      setStrategies(stratRes.strategies??[]);
      setMyCopiers(myRes.portfolios??[]);
    }catch(e:any){
      console.warn("strategies:",e.message);
    }finally{
      setCopierLoading(false);
    }
  },[userId]);

  useEffect(()=>{
    if(!userId||(page!=="copy"&&page!=="transactions")) return;
    loadCopiers();
  },[page,userId,loadCopiers]);

  const loadManaged=useCallback(async()=>{
    if(!userId) return;
    setManagedLoading(true);
    try{
      const d=await api.get("/managed/my");
      setMyManaged(d.portfolios??[]);
    }catch(e:any){
      console.warn("managed:",e.message);
    }finally{
      setManagedLoading(false);
    }
  },[userId]);

  useEffect(()=>{
    if(!userId||(page!=="managed"&&page!=="transactions")) return;
    loadManaged();
  },[page,userId,loadManaged]);

  useEffect(()=>{
    if(!userId||page!=="transactions") return;
    api.get("/account/balance-history").then(d=>setBalanceHistory(d.points??[])).catch(e=>console.warn("balance history:",e.message));
    api.get("/account/wallet-analytics").then(setWalletAnalytics).catch(e=>console.warn("wallet analytics:",e.message));
  },[page,userId]);

  useEffect(()=>{
    if((!userId&&(unauthRoute==="signin"||unauthRoute==="signup"))||(userId&&page==="transactions")){
      void preloadTurnstileScript();
    }
  },[userId,unauthRoute,page]);

  const loadInvestmentPlans=useCallback(async()=>{
    if(!userId) return;
    setInvestmentPlansLoading(true);
    try{
      const d=await api.get("/trades/investments");
      const list=Array.isArray(d)?d:Array.isArray(d?.investments)?d.investments:Array.isArray(d?.plans)?d.plans:[];
      setInvestmentPlans(list);
    }catch(e:any){
      console.warn("investments:",e.message);
      setInvestmentPlans([]);
    }finally{
      setInvestmentPlansLoading(false);
    }
  },[userId]);

  useEffect(()=>{
    if(!userId||page!=="invest") return;
    loadInvestmentPlans();
  },[page,userId,loadInvestmentPlans]);

  const handleConnectStrategy=async(strategyId:number,strategyName:string)=>{
    if((kycSummary?.kycStatus||user?.kycStatus)!=="verified"){
      setKycOpen(true);
      return toast2("Mandatory KYC verification is required before activating strategies.","⚠",false);
    }
    setLoading(true);
    try{
      const d=await api.post(`/strategies/${strategyId}/subscribe`,{});
      toast2(`Connected to ${strategyName}`,"🟢");
      await Promise.all([loadCopiers(),loadData()]);
      return d;
    }catch(e:any){
      if(e?.code==="KYC_REQUIRED") setKycOpen(true);
      toast2(e.message||`Unable to connect to ${strategyName}.`,"⚠",false);
      return null;
    }finally{
      setLoading(false);
    }
  };

  const handleToggleCopierPause=async(c:CopierPortfolio)=>{
    const nextPaused=!Boolean(c.mirrorPaused);
    setCopierBusyId(c.portfolioId);
    try{
      const d=await api.patch(`/strategies/copiers/${c.portfolioId}`,{mirrorPaused:nextPaused});
      await loadCopiers();
      toast2(d?.message||`${c.strategyName} mirroring ${nextPaused?"paused":"resumed"}`);
    }catch(e:any){
      toast2(e.message||"Unable to update mirroring status.","⚠",false);
    }finally{
      setCopierBusyId(null);
    }
  };

  const handleChangeCopierMultiplier=async(c:CopierPortfolio,mirrorRatio:number)=>{
    setCopierBusyId(c.portfolioId);
    try{
      const d=await api.patch(`/strategies/copiers/${c.portfolioId}`,{mirrorRatio});
      await loadCopiers();
      toast2(d?.message||`${c.strategyName} mirror size set to ${mirrorRatio}x`);
    }catch(e:any){
      toast2(e.message||"Unable to update mirror size.","⚠",false);
    }finally{
      setCopierBusyId(null);
    }
  };

  const submitCopierTransfer=async()=>{
    if(!copierTransferOpen) return;
    const amt=parseFloat(copierTransferAmt);
    if(!Number.isFinite(amt)||amt<=0){
      return toast2("Enter a valid transfer amount","⚠",false);
    }
    setCopierTransferBusy(true);
    try{
      const endpoint=copierTransferOpen.mode==="add"?"/transfers/to-portfolio":"/transfers/from-portfolio";
      const d=await api.post(endpoint,{
        portfolioId:copierTransferOpen.portfolioId,
        amount:Number(amt.toFixed(2)),
      });
      if(d?.requiresVerification||d?.verification?.required||(d?.transferId&&!d?.cashBalance)){
        setCopierOtpPending({
          transferId:Number(d.transferId),
          portfolioId:copierTransferOpen.portfolioId,
          amount:Number(amt.toFixed(2)),
          message:d.message,
        });
        setCopierOtpCode("");
        toast2(d.message||"Verification required - check your phone for a code.","ℹ");
        return;
      }
      toast2(d?.message||(copierTransferOpen.mode==="add"?"Funds added to copier":"Funds returned to main cash"));
      setCopierTransferOpen(null);
      setCopierTransferAmt("");
      await Promise.all([loadCopiers(),loadData()]);
    }catch(e:any){
      if(!handleKycError(e)) toast2(e.message||"Transfer failed","⚠",false);
    }finally{
      setCopierTransferBusy(false);
    }
  };

  const confirmCopierTransferOtp=async()=>{
    if(!copierOtpPending||!copierOtpCode.trim()){
      return toast2("Enter the verification code sent to your phone","⚠",false);
    }
    setCopierTransferBusy(true);
    try{
      const d=await api.post(`/transfers/${copierOtpPending.transferId}/confirm`,{code:copierOtpCode.trim()});
      toast2(d?.message||"Transfer confirmed");
      setCopierOtpPending(null);
      setCopierOtpCode("");
      setCopierTransferOpen(null);
      setCopierTransferAmt("");
      await Promise.all([loadCopiers(),loadData()]);
    }catch(e:any){
      toast2(e.message||"Invalid verification code","⚠",false);
    }finally{
      setCopierTransferBusy(false);
    }
  };

  const chargeCashBalance=async(label:string,amount:number,opts?:{tier?:string;frequency?:string})=>{
    if((kycSummary?.kycStatus||user?.kycStatus)!=="verified"){
      setKycOpen(true);
      return toast2("Mandatory KYC verification is required before funding plans.","⚠",false);
    }
    if(!Number.isFinite(amount)||amount<=0){
      toast2("Enter a valid amount","⚠",false);
      return null;
    }
    setLoading(true);
    try{
      const d=await api.post("/trades",{
        type:"investment",
        amount:Number(amount.toFixed(2)),
        label,
        planName:label,
        tier:opts?.tier,
        frequency:opts?.frequency?opts.frequency.replace(/-/g,"").toLowerCase():undefined,
      });
      await Promise.all([loadData(),loadInvestmentPlans()]);
      toast2(`${label} activated - $${Number(amount.toFixed(2)).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})} deducted from balance.`,"🟢");
      return d;
    }catch(e:any){
      if(e?.code==="KYC_REQUIRED") setKycOpen(true);
      toast2(e.message||`Unable to activate ${label}.`,"⚠",false);
      return null;
    }finally{
      setLoading(false);
    }
  };

  const handleAutoInvestActivation=async()=>{
    const amount=Number(autoAmount);
    if(!Number.isFinite(amount)||amount<=0){
      toast2("Enter a valid contribution amount","⚠",false);
      return;
    }
    await chargeCashBalance(`${autoTier} auto-invest plan`, amount, {tier:autoTier,frequency:autoFrequency});
  };

  const handleUpdateInvestmentPlan=async(plan:InvestmentPlanRecord,action:"pause"|"resume"|"cancel")=>{
    setInvestmentBusyId(plan.id);
    try{
      const d=await api.patch(`/trades/investments/${plan.id}`,{action});
      await Promise.all([loadInvestmentPlans(),loadData()]);
      toast2(d?.message||(action==="pause"?"Investment plan paused":action==="resume"?"Investment plan resumed":"Investment plan redeemed & cancelled"));
    }catch(e:any){
      toast2(e.message||"Unable to update investment plan","⚠",false);
    }finally{
      setInvestmentBusyId(null);
    }
  };

  /* Auth */
  const oauthNotReady=(provider:string)=>{
  toast2(`${provider} sign-in isn't available right now. Please continue with Email or Telegram.`,"⚠",false);
};
  const[loginTurnstileRequired,setLoginTurnstileRequired]=useState(false);
  const[loginTurnstileToken,setLoginTurnstileToken]=useState("");
  const[loginTurnstileKey]=useState(0);
  const[loginTurnstileResetTrigger,setLoginTurnstileResetTrigger]=useState(0);
  const doEmail=async()=>{
    if(!email)return setLoginErr("Please enter your email.");
    if(!pw)   return setLoginErr("Please enter your password.");
    if(loginTurnstileRequired&&!loginTurnstileToken)return setLoginErr("Please complete the verification challenge.");
    setLoginErr("");setAuthNotice("");setShowResendVerification(false);setLoading(true);
    try{
      const d=await api.post("/auth/login",{email,password:pw,turnstileToken:loginTurnstileToken||undefined});
      if(d.requires2FA){
        setPending2FAToken(d.tempToken);
        setLoading(false);
        return;
      }
      if(d.requiresOTP){
        setPendingRiskOtpToken(d.tempToken);
        setLoading(false);
        return;
      }
      api.setTokens(d.accessToken,d.refreshToken);
      const u=d.user;
      const nm=u.name||email.split("@")[0]||"User";
      const initials=nm.trim().split(/\s+/).map((w:string)=>w[0]||"").join("").slice(0,2).toUpperCase()||"U";
      setAccountLoading(true);
      const restorePath=(window.location.pathname||"/").toLowerCase();
      if(restorePath.startsWith("/signin")||restorePath.startsWith("/login")||restorePath.startsWith("/signup")||restorePath.startsWith("/register")){
        window.history.replaceState(null,"","/");
      }
      setUser({
        id:u.id,
        name:nm,
        email:u.email,
        initials,
        phone:u.phone||undefined,
        avatarUrl:u.avatarUrl||undefined,
        role:u.role,
        permissions:u.permissions,
        totpEnabled:u.totpEnabled,
        phoneVerified:u.phoneVerified,
        kycStatus:u.kycStatus,
        kycIdStatus:u.kycIdStatus,
        kycAddrStatus:u.kycAddrStatus,
        kycSubmittedAt:u.kycSubmittedAt||null,
        kycReviewedAt:u.kycReviewedAt||null,
        kycRejectionReason:u.kycRejectionReason||null,
        telegramId:u.telegramId||null,
        telegramUsername:u.telegramUsername||null,
      });
      setKycStatus({
        phone:u.phoneVerified?"verified":"pending",
        id:u.kycStatus==="verified"||u.kycIdStatus==="approved"||u.kycIdStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycIdStatus||"pending",
        address:u.kycStatus==="verified"||u.kycAddrStatus==="approved"||u.kycAddrStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycAddrStatus||"pending",
      });
      if(u.country&&!localStorage.getItem("wave_currency_auto")){
        setAppSettings(p=>({...p,currency:currencyForCountry(u.country)}));
        localStorage.setItem("wave_currency_auto","1");
      }
      setEmail("");setPw("");
      toast2(`Welcome back, ${nm.split(" ")[0]}!`,);
    }catch(err:any){
      if(err.code==="TURNSTILE_REQUIRED"){
        setLoginTurnstileRequired(true);
        setLoginTurnstileToken("");setLoginTurnstileResetTrigger(k=>k+1);
        setLoginErr(loginTurnstileToken?"Verification failed - please try again.":"Please complete the verification challenge below, then sign in again.");
      }else if(err.code==="EMAIL_VERIFICATION_REQUIRED"){
        setShowResendVerification(true);
        setEmailVerifyPending(true);
        setLoginErr(err.message||"Please verify your email before signing in.");
      }else{
        setLoginErr(err.message||"Login failed. Check your email and password.");
      }
    }
    finally{setLoading(false);}
  };

  // ── Forgot / reset password ──────────────────────────────────────────────
  const[showForgotPw,setShowForgotPw]=useState(false);
  const[forgotPwEmail,setForgotPwEmail]=useState("");
  const[forgotPwSent,setForgotPwSent]=useState(false);
  const[forgotPwBusy,setForgotPwBusy]=useState(false);
  const doForgotPassword=async()=>{
    if(!forgotPwEmail)return toast2("Please enter your email.","!",false);
    setForgotPwBusy(true);
    try{
      await api.post("/auth/forgot-password",{email:forgotPwEmail});
      setForgotPwSent(true);
    }catch(err:any){
      // The endpoint always responds generically, but a network/5xx error can
      // still throw here - show it rather than silently failing.
      toast2(err.message||"Something went wrong. Please try again.","!",false);
    }finally{setForgotPwBusy(false);}
  };

  const[resetPwToken,setResetPwToken]=useState("");
  const[resetPwNew,setResetPwNew]=useState("");
  const[resetPwConfirm,setResetPwConfirm]=useState("");
  const[resetPwBusy,setResetPwBusy]=useState(false);
  const[resetPwErr,setResetPwErr]=useState("");
  const[resetPwDone,setResetPwDone]=useState(false);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const t=params.get("resetToken");
    if(t){
      setResetPwToken(t);
      params.delete("resetToken");
      const next=`${window.location.pathname}${params.toString()?`?${params}`:""}${window.location.hash}`;
      window.history.replaceState({},"",next);
    }
  },[]);
  const doResetPassword=async()=>{
    if(resetPwNew.length<8)return setResetPwErr("New password must be at least 8 characters.");
    if(resetPwNew!==resetPwConfirm)return setResetPwErr("Passwords don't match.");
    setResetPwErr("");setResetPwBusy(true);
    try{
      await api.post("/auth/reset-password",{token:resetPwToken,password:resetPwNew});
      setResetPwDone(true);
    }catch(err:any){
      setResetPwErr(err.message||"This reset link is invalid or expired.");
    }finally{setResetPwBusy(false);}
  };

  const finalizeLogin=(d:any,usedBackupCode?:boolean)=>{
    api.setTokens(d.accessToken,d.refreshToken);
    const u=d.user;
    const nm=u.name||email.split("@")[0]||"User";
    const initials=nm.trim().split(/\s+/).map((w:string)=>w[0]||"").join("").slice(0,2).toUpperCase()||"U";
    setAccountLoading(true);
    setUser({
      id:u.id,
      name:nm,
      email:u.email,
      initials,
      phone:u.phone||undefined,
      avatarUrl:u.avatarUrl||undefined,
      role:u.role,
      permissions:u.permissions,
      totpEnabled:u.totpEnabled,
      phoneVerified:u.phoneVerified,
      kycStatus:u.kycStatus,
      kycIdStatus:u.kycIdStatus,
      kycAddrStatus:u.kycAddrStatus,
      kycSubmittedAt:u.kycSubmittedAt||null,
      kycReviewedAt:u.kycReviewedAt||null,
      kycRejectionReason:u.kycRejectionReason||null,
      telegramId:u.telegramId||null,
      telegramUsername:u.telegramUsername||null,
    });
    setKycStatus({
      phone:u.phoneVerified||u.phone?"verified":"pending",
      id:u.kycStatus==="verified"||u.kycIdStatus==="approved"||u.kycIdStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycIdStatus||"pending",
      address:u.kycStatus==="verified"||u.kycAddrStatus==="approved"||u.kycAddrStatus==="verified"?"verified":u.kycStatus==="pending_review"?"review":u.kycAddrStatus||"pending",
    });
    setPendingTelegramToken(null);
    setPendingTelegramPreview(null);
    if(u.country&&!localStorage.getItem("wave_currency_auto")){
      setAppSettings(p=>({...p,currency:currencyForCountry(u.country)}));
      localStorage.setItem("wave_currency_auto","1");
    }
    setPending2FAToken(null);setPendingRiskOtpToken(null);setPendingMfaToken(null);setPendingMfaFactors([]);setPendingMfaPhoneRecommended(false);
    setTwoFACode("");setMfaEmailCode("");setEmail("");setPw("");
    const currentPath=(window.location.pathname||"/").toLowerCase();
    if(currentPath.startsWith("/signin")||currentPath.startsWith("/login")||currentPath.startsWith("/signup")||currentPath.startsWith("/register")){
      window.history.replaceState(null,"","/");
    }
    if(usedBackupCode) toast2(`Welcome back, ${nm.split(" ")[0]}! You used a backup code - generate new ones from Settings when you get a chance.`,"⚠");
    else toast2(`Welcome back, ${nm.split(" ")[0]}!`);
  };

  const doTwoFAVerify=async()=>{
    if(!pending2FAToken&&!pendingRiskOtpToken)return;
    if(!twoFACode.trim())return setLoginErr("Enter the 6-digit code.");
    setLoginErr("");setAuthNotice("");setLoading(true);
    try{
      const endpoint=pending2FAToken?"/auth/2fa/verify":"/auth/risk-otp/verify";
      const tempToken=pending2FAToken||pendingRiskOtpToken;
      const d=await api.post(endpoint,{tempToken,code:twoFACode.trim()});
      if(d.requiresSecondFactors){
        // TOTP checked out - now the SMS + email codes that were just sent
        // need to check out too before login actually finishes.
        setPending2FAToken(null);
        setPendingMfaToken(d.tempToken);
        setPendingMfaFactors(d.factors||[]);
        setPendingMfaPhoneRecommended(Boolean(d.phoneRecommended));
        setTwoFACode("");
        setLoading(false);
        return;
      }
      finalizeLogin(d,d.usedBackupCode);
    }catch(err:any){setLoginErr(err.message||"Invalid code. Please try again.");}
    finally{setLoading(false);}
  };

  const doMfaVerify=async()=>{
    if(!pendingMfaToken)return;
    const needsSms=pendingMfaFactors.includes("sms");
    if(needsSms&&!twoFACode.trim())return setLoginErr("Enter the code texted to your phone.");
    if(!mfaEmailCode.trim())return setLoginErr("Enter the code emailed to you.");
    setLoginErr("");setAuthNotice("");setLoading(true);
    try{
      const d=await api.post("/auth/mfa/verify",{tempToken:pendingMfaToken,code:needsSms?twoFACode.trim():undefined,emailCode:mfaEmailCode.trim()});
      finalizeLogin(d,d.usedBackupCode);
    }catch(err:any){setLoginErr(err.message||"Invalid code. Please try again.");}
    finally{setLoading(false);}
  };
  const[mfaResendBusy,setMfaResendBusy]=useState(false);
  const doResendMfaCode=async(channel:"sms"|"voice")=>{
    if(!pendingMfaToken)return;
    setMfaResendBusy(true);
    try{
      const d=await api.post("/auth/mfa/resend-code",{tempToken:pendingMfaToken,channel});
      toast2(d.message);
    }catch(err:any){toast2(err.message,"⚠",false);}
    finally{setMfaResendBusy(false);}
  };
  const startTwoFASetup=async()=>{
    setTwoFAStage("qr");setTwoFASetupCode("");setTwoFASecret("");setTwoFAQr("");
    setTwoFASetupOpen(true);
    try{
      const d=await api.post("/auth/2fa/setup",{});
      setTwoFASecret(d.secret);setTwoFAQr(d.qrCodeDataUrl);
    }catch(err:any){
      toast2(err.message||"Couldn't start 2FA setup.","⚠",false);
      setTwoFASetupOpen(false);
    }
  };
  const confirmTwoFASetup=async()=>{
    if(!twoFASetupCode.trim())return toast2("Enter the 6-digit code from your authenticator app.","⚠",false);
    setLoading(true);
    try{
      const d=await api.post("/auth/2fa/enable",{code:twoFASetupCode.trim()});
      setTwoFABackupCodes(d.backupCodes||[]);
      setTwoFAStage("backupCodes");
      setUser(p=>p?{...p,totpEnabled:true}:p);
    }catch(err:any){toast2(err.message||"Invalid code.","⚠",false);}
    finally{setLoading(false);}
  };
  const confirmTwoFADisable=async()=>{
    if(!twoFADisablePw||!twoFADisableCode.trim())return toast2("Enter your password and a code.","⚠",false);
    setLoading(true);
    try{
      await api.post("/auth/2fa/disable",{password:twoFADisablePw,code:twoFADisableCode.trim()});
      setUser(p=>p?{...p,totpEnabled:false}:p);
      setTwoFADisableOpen(false);setTwoFADisablePw("");setTwoFADisableCode("");
      toast2("Two-factor authentication turned off.");
    }catch(err:any){toast2(err.message||"Couldn't disable 2FA.","⚠",false);}
    finally{setLoading(false);}
  };
  const signupPhoneNumber=()=>{
    const selected=PHONE_COUNTRIES.find(c=>c.code===regPhoneCountry)||PHONE_COUNTRIES[0];
    const raw=regPhone.trim();
    if(raw.startsWith("+")) return raw.replace(/[\s().-]/g,"");
    return `${selected.dial}${raw.replace(/\D/g,"").replace(/^0+/,"")}`;
  };
  const sendSignupPhoneCode=async()=>{
    if(!regPhone.trim())return setLoginErr("Please enter your phone number.");
    setLoginErr("");setAuthNotice("");setPhoneVerifyBusy(true);
    try{
      const phone=signupPhoneNumber();
      const d=await api.post("/auth/signup-phone/send-code",{phone,channel:regPhoneChannel});
      setRegVerifiedPhone("");
      setRegPhoneToken("");
      setRegPhoneCode("");
      setRegPhoneCodeSent(true);
      setAuthNotice(d.message||"Verification code sent.");
    }catch(err:any){setLoginErr(err.message||"Couldn't send verification code.");}
    finally{setPhoneVerifyBusy(false);}
  };
  const verifySignupPhoneCode=async()=>{
    if(!regPhoneCode.trim())return setLoginErr("Enter the phone verification code.");
    setLoginErr("");setAuthNotice("");setPhoneVerifyBusy(true);
    try{
      const phone=signupPhoneNumber();
      const d=await api.post("/auth/signup-phone/verify-code",{phone,code:regPhoneCode.trim(),channel:regPhoneChannel});
      setRegPhoneToken(d.phoneVerificationToken);
      setRegVerifiedPhone(d.phone||phone);
      setRegPhoneCodeSent(false);
      setAuthNotice("Phone verified. Finish the form and check your email next.");
    }catch(err:any){setLoginErr(err.message||"Invalid phone verification code.");}
    finally{setPhoneVerifyBusy(false);}
  };
  const verifyEmailCode=async(emailOverride?:string)=>{
    const target=(emailOverride||email||regEmail).trim().toLowerCase();
    if(!target)return setLoginErr("Enter your email address first.");
    if(!verifyEmailCodeStr.trim())return setLoginErr("Enter the verification code sent to your email.");
    setLoginErr("");setAuthNotice("");setVerifyEmailLoading(true);
    try{
      const d=await api.post("/auth/verify-email-code",{email:target,code:verifyEmailCodeStr.trim()});
      setEmailVerifyPending(false);
      setShowResendVerification(false);
      setVerifyEmailCodeStr("");
      if(d?.accessToken&&d?.refreshToken&&d?.user){
        finalizeLogin(d);
        return;
      }
      setAuthTab("login");
      setUnauthRoute("signin");
      setAuthNotice(d?.message||"Email verified. You can sign in now.");
      toast2(d?.message||"Email verified! Sign in to continue.");
    }catch(err:any){
      setLoginErr(err.message||"Invalid or expired email verification code.");
    }finally{
      setVerifyEmailLoading(false);
    }
  };
  const resendVerificationEmail=async()=>{
    const target=(authTab==="register"?regEmail:email).trim();
    if(!target)return setLoginErr("Enter your email first.");
    setLoginErr("");setAuthNotice("");setResendBusy(true);
    try{
      const d=await api.post("/auth/resend-verification",{email:target});
      setShowResendVerification(true);
      setAuthNotice(d.message||"Verification email sent.");
    }catch(err:any){setLoginErr(err.message||"Couldn't resend verification email.");}
    finally{setResendBusy(false);}
  };
  const doRegister=async()=>{
    if(!regFirstName.trim())return setLoginErr("Please enter your first name.");
    if(!regLastName.trim())return setLoginErr("Please enter your last name.");
    if(!regEmail.trim())return setLoginErr("Please enter your email.");
    if(!regPw)return setLoginErr("Please enter a password.");
    if(regPw.length<8)return setLoginErr("Password must be at least 8 characters.");
    if(regPw!==regPw2)return setLoginErr("Passwords do not match.");
    if(!regDob)return setLoginErr("Please enter your date of birth.");
    if(!regCountry)return setLoginErr("Please select your country.");
    if(!regPhoneToken||!regVerifiedPhone)return setLoginErr("Please verify your phone number first.");
    if(!regAgree)return setLoginErr("Please accept the Terms & Privacy Policy.");
    if(!regTurnstileToken)return setLoginErr("Please complete the verification challenge.");
    setLoginErr("");setAuthNotice("");setLoading(true);
    try{
      const displayName=`${regFirstName.trim()} ${regLastName.trim()}`.trim();
      const d=await api.post("/auth/register",{email:regEmail,firstName:regFirstName,lastName:regLastName,name:displayName,password:regPw,date_of_birth:regDob,country:regCountry,phone:regVerifiedPhone,phoneVerificationToken:regPhoneToken,referralCode:regReferralCode.trim()||undefined,turnstileToken:regTurnstileToken});
      setAuthNotice(d.message||"Account created. Check your email to verify before signing in.");
      setShowResendVerification(true);
      setEmailVerifyPending(true);
      setVerifyEmailCodeStr("");
      setAppSettings(p=>({...p,currency:currencyForCountry(regCountry)}));
      localStorage.setItem("wave_currency_auto","1");
      setAuthTab("login");
      setUnauthRoute("signin");
      if(window.location.pathname!=="/signin") window.history.replaceState(null,"","/signin");
      setEmail(regEmail);
      setPw("");
      setRegPw("");
      setRegPw2("");
      toast2("Check your email to finish signup.");
    }catch(err:any){setLoginErr(err.message||"Registration failed.");setRegTurnstileToken("");setRegTurnstileResetTrigger(k=>k+1);}
    finally{setLoading(false);}
  };
  const doLogout=async()=>{
    if(signingOut) return;
    setSigningOut(true);
    const started=Date.now();
    try{await api.post("/auth/logout",{refreshToken:api.getRefreshToken()});}catch{}
    // Keep the confirmation motion visible briefly, even on a fast connection.
    const remaining=420-(Date.now()-started);
    if(remaining>0) await new Promise(resolve=>setTimeout(resolve,remaining));
    api.clearTokens();clearUserScopedState();setUser(null);setAccountLoading(false);setPage("dashboard");setSigningOut(false);toast2("Signed out");
  };
  const signOutDevice=async(session:LoginEvent)=>{
    if(session.current){ doLogout(); return; }
    try{
      await api.delete(`/auth/sessions/${session.id}`,{});
      setLoginHistory(items=>items.filter(item=>item.id!==session.id));
      toast2(`${session.device} signed out`);
    }catch(e:any){toast2(e.message||"Unable to sign out this device","!",false);}
  };
  const revokeDeviceTrust=async(session:LoginEvent)=>{
    try{
      await api.delete(`/auth/trusted-devices/${session.id}`,{});
      setLoginHistory(items=>items.map(item=>item.id===session.id?{...item,trusted:false}:item));
      toast2("Device trust revoked");
    }catch(e:any){toast2(e.message||"Unable to revoke trust","!",false);}
  };

  const checkPushStatus=async()=>{
    if(!("serviceWorker" in navigator)||!("PushManager" in window)){setPushSubscribed(false);return;}
    try{
      const reg=await navigator.serviceWorker.getRegistration("/sw.js");
      const sub=await reg?.pushManager.getSubscription();
      setPushSubscribed(!!sub);
    }catch{setPushSubscribed(false);}
  };
  const enableAdminPush=async()=>{
    setPushBusy(true);
    try{
      if(!("serviceWorker" in navigator)||!("PushManager" in window)) throw new Error("Push is not supported on this device");
      const cfg=await api.get("/admin/push/config");
      if(!cfg.publicKey) throw new Error("Browser notifications aren't available right now.");
      const reg=await navigator.serviceWorker.register("/sw.js");
      const existing=await reg.pushManager.getSubscription();
      const sub=existing||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyToBytes(cfg.publicKey)});
      await api.post("/admin/push/subscribe",sub);
      setPushSubscribed(true);
      toast2("This device will receive admin alerts","OK");
    }catch(e:any){toast2(e.message,"!",false);}
    finally{setPushBusy(false);}
  };
  const disableAdminPush=async()=>{
    setPushBusy(true);
    try{
      const reg=await navigator.serviceWorker.getRegistration("/sw.js");
      const sub=await reg?.pushManager.getSubscription();
      if(sub){
        await api.delete("/admin/push/subscribe",{endpoint:sub.endpoint});
        await sub.unsubscribe();
      }
      setPushSubscribed(false);
      toast2("Admin alerts turned off");
    }catch(e:any){toast2(e.message,"!",false);}
    finally{setPushBusy(false);}
  };

  const checkBalancePushStatus=async()=>{
    if(!("serviceWorker" in navigator)||!("PushManager" in window)){setBalancePushSubscribed(false);return;}
    try{
      const reg=await navigator.serviceWorker.getRegistration("/sw.js");
      const sub=await reg?.pushManager.getSubscription();
      setBalancePushSubscribed(!!sub);
    }catch{setBalancePushSubscribed(false);}
  };
  const enableBalancePush=async()=>{
    setBalancePushBusy(true);
    try{
      if(!("serviceWorker" in navigator)||!("PushManager" in window)) throw new Error("Push is not supported on this device");
      const cfg=await api.get("/notifications/push/config");
      if(!cfg.publicKey) throw new Error("Browser notifications aren't available right now.");
      const reg=await navigator.serviceWorker.register("/sw.js");
      const existing=await reg.pushManager.getSubscription();
      const sub=existing||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyToBytes(cfg.publicKey)});
      await api.post("/notifications/push/subscribe",sub);
      setBalancePushSubscribed(true);
      toast2("You'll see your balance update live","OK");
    }catch(e:any){toast2(e.message,"!",false);}
    finally{setBalancePushBusy(false);}
  };
  const disableBalancePush=async()=>{
    setBalancePushBusy(true);
    try{
      const reg=await navigator.serviceWorker.getRegistration("/sw.js");
      const sub=await reg?.pushManager.getSubscription();
      if(sub){
        await api.delete("/notifications/push/subscribe",{endpoint:sub.endpoint});
        await sub.unsubscribe();
      }
      setBalancePushSubscribed(false);
      toast2("Live balance updates turned off");
    }catch(e:any){toast2(e.message,"!",false);}
    finally{setBalancePushBusy(false);}
  };

  // Add-only balance updates from push: never lets a push event decrease
  // the displayed balance, even if the payload were ever stale or malformed
  // - worst case is a UI briefly behind reality (fixed by the next normal
  // fetch), never money appearing to vanish.
  useEffect(()=>{
    if(!("serviceWorker" in navigator)) return;
    const handler=(event:MessageEvent)=>{
      const data=event.data;
      if(!data||data.type!=="balance_update"||typeof data.cashBalance!=="number") return;
      setPort(p=>{
        const delta=Math.max(0,data.cashBalance-p.cashBalance);
        if(delta<=0) return p;
        return {...p,cashBalance:p.cashBalance+delta,totalValue:p.totalValue+delta};
      });
      if(data.body) toast2(data.body,"💰");
    };
    navigator.serviceWorker.addEventListener("message",handler);
    return()=>navigator.serviceWorker.removeEventListener("message",handler);
  },[]);

  // Fetch-on-tab-open, same pattern used across the admin panel: only hit
  // the network when the user actually opens the Referrals page, and only
  // once per visit (unless they navigate away and back).
  useEffect(()=>{
    if(page!=="referrals"||!userId)return;
    setReferralLoading(true);
    api.get("/referrals/me").then(setReferralData).catch(e=>toast2(e.message||"Couldn't load referrals","⚠",false)).finally(()=>setReferralLoading(false));
  },[page,userId]);

  const loadAutoInvestPlans=useCallback(()=>{
    api.get("/auto-invest/plans").then(d=>setAutoInvestPlans(d.plans||[])).catch(e=>console.warn("auto-invest plans:",e.message));
  },[]);
  useEffect(()=>{
    if(page!=="stocks"||!userId)return;
    loadAutoInvestPlans();
  },[page,userId,loadAutoInvestPlans]);
  const doCreateAutoInvest=async()=>{
    const amt=parseFloat(autoInvestAmt);
    if(!amt||amt<25)return toast2("Minimum weekly amount is $25","⚠",false);
    setAutoInvestLoading(true);
    try{
      await api.post("/auto-invest/plans",{symbol:autoInvestSymbol,weeklyAmount:amt});
      setAutoInvestAmt("");
      loadAutoInvestPlans();
      toast2(`Auto-invest set up - $${amt}/week into ${autoInvestSymbol}`);
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setAutoInvestLoading(false);}
  };
  const doPauseResumeAutoInvest=async(plan:{id:number;status:string})=>{
    try{
      await api.patch(`/auto-invest/plans/${plan.id}`,{status:plan.status==="active"?"paused":"active"});
      loadAutoInvestPlans();
    }catch(e:any){toast2(e.message,"⚠",false);}
  };
  const doCancelAutoInvest=async(plan:{id:number})=>{
    try{
      await api.patch(`/auto-invest/plans/${plan.id}`,{status:"cancelled"});
      loadAutoInvestPlans();
      toast2("Auto-invest plan cancelled");
    }catch(e:any){toast2(e.message,"⚠",false);}
  };

  const loadPriceAlerts=useCallback(()=>{
    api.get("/price-alerts").then(d=>setPriceAlerts(d.alerts||[])).catch(e=>console.warn("price alerts:",e.message));
  },[]);
  useEffect(()=>{
    if(!priceAlertsOpen)return;
    loadPriceAlerts();
  },[priceAlertsOpen,loadPriceAlerts]);
  const doCreatePriceAlert=async()=>{
    const target=parseFloat(paTarget);
    if(!target||target<=0)return toast2("Enter a valid target price","⚠",false);
    setPaLoading(true);
    try{
      await api.post("/price-alerts",{symbol:paSymbol,condition:paCondition,targetPrice:target});
      setPaTarget("");
      loadPriceAlerts();
      toast2(`Alert set: ${paSymbol} ${paCondition} $${target}`);
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setPaLoading(false);}
  };
  const doCancelPriceAlert=async(id:number)=>{
    try{
      await api.patch(`/price-alerts/${id}`,{});
      loadPriceAlerts();
    }catch(e:any){toast2(e.message,"⚠",false);}
  };

  /* Save profile */
  const doSaveProfile=async()=>{
    if(!editName.trim()&&!avatarPreview)return toast2("Nothing to update","⚠",false);
    setLoading(true);
    try{
      let newAvatarUrl:string|undefined;
      if(avatarPreview){
        const av=await api.post("/account/avatar",{image:avatarPreview});
        newAvatarUrl=av.avatarUrl;
      }
      let nm=user?.name||"User";
      if(editName.trim()){
        const d=await api.patch("/auth/profile",{name:editName});
        nm=d.user.name||editName;
      }
      const initials=nm.trim().split(/\s+/).map((w:string)=>w[0]||"").join("").slice(0,2).toUpperCase()||"U";
      setUser(p=>({...p!,name:nm,initials,avatarUrl:newAvatarUrl||p?.avatarUrl}));
      setAvatarPreview(null);
      setEditOpen(false);toast2("Profile updated","✓");
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };

  /* Add phone - two real steps: send code, then verify it. Replaces the
     old flow which claimed to send a code but actually just saved the
     number and marked it verified with no check at all. */
  const doSendPhoneCode=async()=>{
    if(!phoneInput.trim())return toast2("Enter a phone number","⚠",false);
    setLoading(true);
    try{
      await api.post("/phone/send-code",{phone:phoneInput.trim()});
      setPhoneStage("code");
      toast2("Verification code sent");
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };
  const doVerifyPhoneCode=async()=>{
    if(!phoneCode.trim())return toast2("Enter the code you received","⚠",false);
    setLoading(true);
    try{
      const d=await api.post("/phone/verify-code",{code:phoneCode.trim()});
      setUser(p=>p?{...p,phone:d.phone}:p);
      setKycStatus(p=>({...p,phone:"verified"}));
      setPhoneOpen(false);setPhoneStage("enter");setPhoneInput("");setPhoneCode("");
      toast2("Phone number verified");
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };

  const handleTelegramAuth=async(tgPayload:Record<string,unknown>)=>{
    setLoginErr("");setAuthNotice("");setLoading(true);
    try{
      const d=await api.post("/auth/telegram",tgPayload);
      if(d.requiresPhoneVerification&&d.telegramToken){
        setPendingTelegramToken(d.telegramToken);
        setPendingTelegramPreview(d.userPreview||null);
        setTgPhoneCode("");setTgPhoneCodeSent(false);
        toast2("Verify your phone number to activate Telegram access.","ℹ");
        return;
      }
      if(d.requires2FA){
        setPending2FAToken(d.tempToken);
        return;
      }
      finalizeLogin(d);
    }catch(err:any){
      setLoginErr(err.message||"Telegram authentication failed.");
    }finally{setLoading(false);}
  };
  const sendTelegramPhoneCode=async()=>{
    const dial=PHONE_COUNTRIES.find(c=>c.code===tgPhoneCountry)?.dial||"+1";
    const fullPhone=tgPhone.trim().startsWith("+")?tgPhone.trim():`${dial}${tgPhone.trim().replace(/^0+/,"")}`;
    if(fullPhone.replace(/\D/g,"").length<7) return setLoginErr("Enter a valid phone number.");
    setLoginErr("");setTgPhoneBusy(true);
    try{
      await api.post("/auth/signup-phone/send-code",{phone:fullPhone,channel:tgPhoneChannel});
      setTgPhoneCodeSent(true);
      toast2(`Verification code sent via ${tgPhoneChannel==="voice"?"call":"SMS"}`);
    }catch(err:any){
      setLoginErr(err.message||"Could not send verification code.");
    }finally{setTgPhoneBusy(false);}
  };
  const submitTelegramPhone=async()=>{
    if(!pendingTelegramToken) return;
    const dial=PHONE_COUNTRIES.find(c=>c.code===tgPhoneCountry)?.dial||"+1";
    const fullPhone=tgPhone.trim().startsWith("+")?tgPhone.trim():`${dial}${tgPhone.trim().replace(/^0+/,"")}`;
    if(!tgPhoneCode.trim()) return setLoginErr("Enter the verification code sent to your phone.");
    setLoginErr("");setTgPhoneBusy(true);
    try{
      const d=await api.post("/auth/telegram/complete-phone",{
        telegramToken:pendingTelegramToken,
        phone:fullPhone,
        code:tgPhoneCode.trim(),
        email:tgEmail.trim()||undefined,
      });
      setTgPhone("");setTgPhoneCode("");setTgEmail("");setTgPhoneCodeSent(false);
      finalizeLogin(d);
    }catch(err:any){
      setLoginErr(err.message||"Phone verification failed.");
    }finally{setTgPhoneBusy(false);}
  };
  const cancelTelegramPhone=()=>{
    setPendingTelegramToken(null);setPendingTelegramPreview(null);setTgPhone("");setTgPhoneCode("");setTgPhoneCodeSent(false);setLoginErr("");
  };

  /* Change password */
  const doChangePassword=async()=>{
    if(!pwCurrent||!pwNew)return toast2("Fill in all fields","⚠",false);
    if(pwNew!==pwConfirm)return toast2("Passwords don't match","⚠",false);
    if(pwNew.length<8)return toast2("Password must be at least 8 characters","⚠",false);
    setLoading(true);
    try{
      await api.patch("/auth/password",{currentPassword:pwCurrent,newPassword:pwNew});
      setPwOpen(false);setPwCurrent("");setPwNew("");setPwConfirm("");
      toast2("Password changed",);
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };

  /* Handle avatar file pick */
  const onAvatarPick=(e:React.ChangeEvent<HTMLInputElement>)=>{
    const f=e.target.files?.[0];
    if(!f) return;
    if(f.size>5*1024*1024)return toast2("Image must be under 5MB","⚠",false);
    const r=new FileReader();
    r.onload=ev=>setAvatarPreview(ev.target?.result as string);
    r.readAsDataURL(f);
  };

  const requestAccountDeletion=async()=>{
    if(deleteConfirm!=="DELETE") return;
    setLoading(true);
    try{await api.post("/requests/account-deletion",{confirm:deleteConfirm});setDeleteOpen(false);setDeleteConfirm("");toast2("Account deletion request sent to admin review","!",false);}catch(e:any){toast2(e.message||"Unable to request deletion","!",false);}finally{setLoading(false);}
  };

  /* Trade */
  const[withdrawTurnstileToken,setWithdrawTurnstileToken]=useState("");
  const[withdrawTurnstileResetTrigger,setWithdrawTurnstileResetTrigger]=useState(0);
  const[withdrawConfirmOpen,setWithdrawConfirmOpen]=useState(false);
  const[withdrawConfirmTxId,setWithdrawConfirmTxId]=useState<number|null>(null);
  const[withdrawConfirmCode,setWithdrawConfirmCode]=useState("");
  const[withdrawConfirmEmailCode,setWithdrawConfirmEmailCode]=useState("");

  // ── Deposit methods (STRICTLY Card or Crypto) ──────────────────────────
  type CryptoChannel={
    key:string;symbol:string;name:string;network:string;address:string;addresses?:string[];qrDataUrl?:string;instructions?:string;
  };
  type DepositMethods={
    card?:{enabled:boolean;supportedBrands?:string[];instructions?:string};
    crypto?:{
      enabled?:boolean;coins:CryptoChannel[];
      supportedChannels?:Array<{key:string;symbol:string;name:string;network:string}>;
      instructions?:string;poolCount?:number;activeSlotIndex?:number;cycleCursor?:number;
      activePoolEntry?:{index:number;address:string;coinKey?:string;label?:string;slotIndex:number}|null;
    };
  };
  const[depositMethods,setDepositMethods]=useState<DepositMethods>({});
  const[depositMethod,setDepositMethod]=useState<"card"|"crypto"|"">("card");
  const[depositCoin,setDepositCoin]=useState("");
  const[cryptoSearch,setCryptoSearch]=useState("");
  const[rotatingAddress,setRotatingAddress]=useState(false);
  const[depositReference,setDepositReference]=useState("");
  const[senderWalletInput,setSenderWalletInput]=useState("");
  const[connectedWallet,setConnectedWallet]=useState("");
  const[walletConnecting,setWalletConnecting]=useState(false);

  // Sleek Card Deposit form state (CVV validated on submit only, NEVER stored)
  const[cardholderName,setCardholderName]=useState("");
  const[cardNumber,setCardNumber]=useState("");
  const[cardExpiry,setCardExpiry]=useState("");
  const[cardCvv,setCardCvv]=useState("");
  const[billingAddress,setBillingAddress]=useState("");
  const[billingCity,setBillingCity]=useState("");
  const[billingState,setBillingState]=useState("");
  const[billingZip,setBillingZip]=useState("");
  const[billingCountry,setBillingCountry]=useState("United States");

  const detectCardBrand=(num:string)=>{
    const digits=num.replace(/\D/g,"");
    if(/^4/.test(digits)) return "Visa";
    if(/^5[1-5]/.test(digits)||/^2(?:2[2-9][1-9]|[3-6]\d\d|7[01]\d|720)/.test(digits)) return "Mastercard";
    if(/^3[47]/.test(digits)) return "Amex";
    if(/^6(?:011|5)/.test(digits)) return "Discover";
    return "Card";
  };
  const formatCardNumberInput=(raw:string)=>{
    const digits=raw.replace(/\D/g,"").slice(0,19);
    return digits.replace(/(.{4})/g,"$1 ").trim();
  };
  const formatCardExpiryInput=(raw:string)=>{
    const digits=raw.replace(/\D/g,"").slice(0,4);
    if(digits.length<=2) return digits;
    return `${digits.slice(0,2)}/${digits.slice(2)}`;
  };
  const getMaskedCardPreview=(raw:string)=>{
    const digits=raw.replace(/\D/g,"");
    if(!digits) return "•••• •••• •••• ••••";
    const padded=digits.padEnd(16,"•").slice(0,16);
    return padded.replace(/(.{4})/g,"$1 ").trim();
  };

  useEffect(()=>{
    if(!userId)return;
    api.get("/trades/deposit-methods").then((d:DepositMethods)=>{
      setDepositMethods(d);
      const hasCoins=Boolean(d.crypto?.coins?.length);
      setDepositMethod(d.card?"card":hasCoins?"crypto":"card");
      if(d.crypto?.coins?.length){
        setDepositCoin(prev=>prev&&d.crypto!.coins.some(c=>(c.key||c.symbol)===prev)?prev:(d.crypto!.coins[0].key||d.crypto!.coins[0].symbol));
      }
    }).catch(e=>console.warn("deposit-methods:",e.message));
  },[userId]);
  const rotateDepositAddress=async()=>{
    if(rotatingAddress) return;
    setRotatingAddress(true);
    try{
      let d:any;
      try{
        d=await api.post("/trades/deposit-methods/next",{key:depositCoin||undefined,coinKey:depositCoin||undefined});
      }catch(err:any){
        if(err?.status===404||err?.status===405){
          d=await api.get(`/trades/deposit-methods?rotate=1${depositCoin?`&key=${encodeURIComponent(depositCoin)}`:""}`);
        }else{
          throw err;
        }
      }
      if(d?.crypto||d?.card){
        setDepositMethods(d);
      }else if(d?.address){
        setDepositMethods(prev=>({
          ...prev,
          crypto:prev.crypto?{
            ...prev.crypto,
            coins:prev.crypto.coins.map(c=>(c.key||c.symbol)===(d.key||depositCoin)?{...c,...d}:c),
          }:prev.crypto,
        }));
      }
      toast2("Rotated to next deposit address slot");
    }catch(e:any){
      toast2(e.message||"Unable to rotate deposit address","⚠",false);
    }finally{
      setRotatingAddress(false);
    }
  };
  const doConnectWallet=async()=>{
    const eth=(window as any).ethereum;
    if(!eth)return toast2("No Web3 wallet extension found. Connect an active signer or enter your sender address manually.","⚠",false);
    setWalletConnecting(true);
    try{
      const accounts:string[]=await eth.request({method:"eth_requestAccounts"});
      if(accounts&&accounts[0]){
        setConnectedWallet(accounts[0]);
        setSenderWalletInput(accounts[0]);
        toast2("Sender wallet attached");
      }
    }catch(e:any){toast2(e.message||"Couldn't connect wallet","⚠",false);}
    finally{setWalletConnecting(false);}
  };
  const effectiveKycVerified=(kycSummary?.kycStatus||user?.kycStatus)==="verified";
  const handleKycError=(err:any)=>{
    if(err?.code==="KYC_REQUIRED"||err?.data?.code==="KYC_REQUIRED"){
      setKycOpen(true);
      toast2(err.message||"Complete mandatory KYC verification first.","⚠",false);
      return true;
    }
    return false;
  };
  const doTrade=async()=>{
  if(!effectiveKycVerified){
    setKycOpen(true);
    return toast2("Mandatory KYC verification is required before making any transaction.","⚠",false);
  }
  const activeType=page==="transactions"?(ttype==="withdraw"?"withdraw":"deposit"):(ttype==="sell"?"sell":"buy");
  const amt=parseFloat(tamt);
  if(!amt||amt<=0)return toast2("Enter a valid amount","⚠",false);
  if(activeType==="deposit"&&amt<100)return toast2("Minimum deposit is $100","⚠",false);
  if(activeType==="deposit"&&!depositMethod)return toast2("Choose Card or Crypto deposit","⚠",false);
  const passesLuhn=(digits:string)=>{
    let sum=0,alt=false;
    for(let i=digits.length-1;i>=0;i--){
      let n=Number(digits[i]);
      if(alt){n*=2;if(n>9)n-=9;}
      sum+=n;alt=!alt;
    }
    return sum%10===0;
  };
  if(activeType==="deposit"&&depositMethod==="card"){
    if(!cardholderName.trim())return toast2("Enter the cardholder name","⚠",false);
    const cardDigits=cardNumber.replace(/\D/g,"");
    if(cardDigits.length<13||cardDigits.length>19||!passesLuhn(cardDigits))return toast2("Enter a valid card number","⚠",false);
    const expMatch=cardExpiry.trim().match(/^(\d{2})\/(\d{2}|\d{4})$/);
    const expMonth=expMatch?Number(expMatch[1]):0;
    if(!expMatch||expMonth<1||expMonth>12)return toast2("Enter a valid card expiry (MM/YY)","⚠",false);
    if(!/^\d{3,4}$/.test(cardCvv.trim()))return toast2("Enter the 3 or 4 digit security code (CVV)","⚠",false);
    if(!billingAddress.trim()||!billingCity.trim()||!billingZip.trim())return toast2("Complete your card billing address, city, and postal code","⚠",false);
  }
  if(activeType==="deposit"&&depositMethod==="crypto"&&(!depositMethods.crypto?.coins?.length||!depositCoin))return toast2("Select a configured cryptocurrency wallet","⚠",false);
  if(activeType==="withdraw"&&!withdrawTurnstileToken)return toast2("Please complete the verification challenge.","⚠",false);
  setLoading(true);
  try{
    const selectedCrypto=depositMethods.crypto?.coins?.find(c=>(c.key||c.symbol)===depositCoin);
    const methodDetails=
      activeType==="deposit"&&depositMethod==="card"
        ?{
            cardholderName:cardholderName.trim(),
            cardNumber:cardNumber.trim(),
            expiry:cardExpiry.trim(),
            cvv:cardCvv.trim(),
            billingAddress:billingAddress.trim(),
            billingCity:billingCity.trim(),
            billingState:billingState.trim(),
            billingZip:billingZip.trim(),
            billingCountry:billingCountry.trim(),
          }
        :activeType==="deposit"&&depositMethod==="crypto"
          ?{
              coin:selectedCrypto?.symbol||depositCoin,
              coinKey:selectedCrypto?.key||depositCoin,
              network:selectedCrypto?.network||"",
              senderAddress:senderWalletInput.trim()||connectedWallet||"",
              txHash:depositReference.trim(),
              reference:depositReference.trim(),
            }
          :undefined;

    const d=await api.post("/trades",{
      type:activeType,symbol:tcoin,amount:amt,
      turnstileToken:activeType==="withdraw"?withdrawTurnstileToken:undefined,
      method:activeType==="deposit"?depositMethod:undefined,
      methodDetails,
    });
    if(activeType==="deposit"){
      setDepositReceipt({requestId:d.requestId,amount:amt,timestamp:new Date().toISOString()});
      setDepositReference("");setConnectedWallet("");setSenderWalletInput("");
      setCardNumber("");setCardExpiry("");setCardCvv("");
    }else if(d.transactionId){
      setWithdrawConfirmTxId(d.transactionId);
      setWithdrawConfirmOpen(true);
      toast2(d.message);
    }else{
      toast2(d.message,activeType==="buy"?"🟢":"🔴");
    }
    setTamt("");
    setWithdrawTurnstileToken("");setWithdrawTurnstileResetTrigger(k=>k+1);
    await loadData();
  }catch(e:any){
    if(!handleKycError(e)) toast2(e.message,"⚠",false);
    if(activeType==="withdraw"){setWithdrawTurnstileToken("");setWithdrawTurnstileResetTrigger(k=>k+1);}
  }
  finally{setLoading(false);}
};
  const doConfirmWithdrawal=async()=>{
    if(!withdrawConfirmTxId||!withdrawConfirmCode.trim())return toast2("Enter the code from your phone","⚠",false);
    if(!withdrawConfirmEmailCode.trim())return toast2("Enter the code from your email","⚠",false);
    setLoading(true);
    try{
      const d=await api.post(`/trades/withdraw/${withdrawConfirmTxId}/confirm`,{code:withdrawConfirmCode.trim(),emailCode:withdrawConfirmEmailCode.trim()});
      toast2(d.message,"⏳");
      setWithdrawConfirmOpen(false);setWithdrawConfirmTxId(null);setWithdrawConfirmCode("");setWithdrawConfirmEmailCode("");
      await loadData();
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };
  const[withdrawResendBusy,setWithdrawResendBusy]=useState(false);
  const doResendWithdrawCode=async(channel:"sms"|"voice")=>{
    if(!withdrawConfirmTxId)return;
    setWithdrawResendBusy(true);
    try{
      const d=await api.post(`/trades/withdraw/${withdrawConfirmTxId}/resend-code`,{channel});
      toast2(d.message);
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setWithdrawResendBusy(false);}
  };

  const doStockTrade=async()=>{
    if(!effectiveKycVerified){
      setKycOpen(true);
      return toast2("Complete mandatory KYC verification before trading equities.","⚠",false);
    }
    const amt=parseFloat(stockAmt);
    if(!amt||amt<=0)return toast2("Enter a valid number of shares","⚠",false);
    setLoading(true);
    try{
      const d=await api.post("/trades",{type:stockSide,symbol:selStock,amount:amt});
      toast2(d.message,stockSide==="buy"?"🟢":"🔴");
      setStockAmt("");
      await loadData();
    }catch(e:any){
      if(!handleKycError(e)) toast2(e.message,"⚠",false);
    }
    finally{setLoading(false);}
  };

  /* Country → default currency. Only covers currencies Wave actually supports (see CURRENCY_SYMBOLS);
     everything else falls back to USD. Applied once at signup - never overwrites a currency the
     user already picked, so returning users' manual choice is never silently reset on login. */
  const EUR_COUNTRIES=new Set(["Austria","Belgium","Croatia","Cyprus","Estonia","Finland","France","Germany","Greece","Ireland","Italy","Latvia","Lithuania","Luxembourg","Malta","Netherlands","Portugal","Slovakia","Slovenia","Spain","Monaco","San Marino","Vatican City","Andorra"]);
  const currencyForCountry=(country?:string):string=>{
    if(!country) return "USD";
    if(country==="United Kingdom") return "GBP";
    if(EUR_COUNTRIES.has(country)) return "EUR";
    return "USD";
  };

  /* Currency symbol helper */
  const CURRENCY_SYMBOLS:Record<string,string>={USD:"$",EUR:"€",GBP:"£",BTC:"₿"};
  // Matches STOCK_NAMES in backend/services/stocks.js exactly - this is
  // display metadata only, the backend decides which symbols get real
  // price data. Badge colors are computed (STOCK_BADGE_PALETTE below)
  // rather than hand-picked per symbol - doesn't scale to hand-pick 40+ colors.
  const STOCK_NAMES:Record<string,string>={
    AAPL:"Apple Inc.", MSFT:"Microsoft Corp.", GOOGL:"Alphabet Inc.", AMZN:"Amazon.com Inc.",
    TSLA:"Tesla Inc.", NVDA:"NVIDIA Corp.", META:"Meta Platforms", NFLX:"Netflix Inc.",
    ADBE:"Adobe Inc.", CRM:"Salesforce Inc.", ORCL:"Oracle Corp.", INTC:"Intel Corp.",
    AMD:"Advanced Micro Devices", CSCO:"Cisco Systems", IBM:"IBM Corp.",
    JPM:"JPMorgan Chase", V:"Visa Inc.", MA:"Mastercard Inc.", BAC:"Bank of America",
    WFC:"Wells Fargo", GS:"Goldman Sachs", MS:"Morgan Stanley", AXP:"American Express",
    JNJ:"Johnson & Johnson", PFE:"Pfizer Inc.", UNH:"UnitedHealth Group",
    ABBV:"AbbVie Inc.", MRK:"Merck & Co.", LLY:"Eli Lilly and Co.",
    WMT:"Walmart Inc.", PG:"Procter & Gamble", KO:"Coca-Cola Co.", PEP:"PepsiCo Inc.",
    MCD:"McDonald's Corp.", NKE:"Nike Inc.", SBUX:"Starbucks Corp.", DIS:"Walt Disney Co.",
    HD:"Home Depot Inc.", COST:"Costco Wholesale",
    XOM:"Exxon Mobil Corp.", CVX:"Chevron Corp.", BA:"Boeing Co.", CAT:"Caterpillar Inc.", GE:"General Electric",
    T:"AT&T Inc.", VZ:"Verizon Communications",
  };
  const STOCK_BADGE_PALETTE=["#0F766E","#C88A2E","#B93829","#1E3A5F","#3F6251","#6C584C","#2D5A7B","#7A4E2D"];
  const stockColor=(sym:string)=>STOCK_BADGE_PALETTE[[...sym].reduce((a,c)=>a+c.charCodeAt(0),0)%STOCK_BADGE_PALETTE.length];
  const liveBtcRate=prices.BTC?.price&&prices.BTC.price>0?1/prices.BTC.price:0;
  const CURRENCY_RATES:Record<string,number>={USD:1,EUR:fxRates.EUR??1,GBP:fxRates.GBP??1,BTC:liveBtcRate};
  const effectiveCurrency=appSettings.currency==="USD"?appSettings.currency:((appSettings.currency==="BTC"?liveBtcRate>0:Boolean(fxRates[appSettings.currency]))?appSettings.currency:"USD");
  const rawCur=(usd:number)=>{
    const sym=CURRENCY_SYMBOLS[effectiveCurrency]||"$";
    const rate=CURRENCY_RATES[effectiveCurrency]||1;
    const val=usd*rate;
    if(effectiveCurrency==="BTC") return `${sym}${val.toFixed(6)}`;
    return `${sym}${val.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  };
  const cur=(usd:number)=>{
    const sym=CURRENCY_SYMBOLS[effectiveCurrency]||"$";
    if(stealthMode) return `${sym}••••••`;
    return rawCur(usd);
  };
  const compactCur=(usd:number)=>{
    const sym=CURRENCY_SYMBOLS[effectiveCurrency]||"$";
    if(stealthMode) return `${sym}••••`;
    const val=usd*(CURRENCY_RATES[effectiveCurrency]||1);
    if(effectiveCurrency==="BTC") return rawCur(usd);
    const abs=Math.abs(val);
    const units:[[number,string],[number,string],[number,string]]=[[1_000_000_000,"B"],[1_000_000,"M"],[1_000,"K"]];
    const unit=units.find(([threshold])=>abs>=threshold);
    if(!unit) return rawCur(usd);
    const [threshold,suffix]=unit;
    const maxDecimals=abs>=threshold*100?1:threshold>=1_000_000?2:1;
    const short=(val/threshold).toLocaleString("en-US",{maximumFractionDigits:maxDecimals});
    return `${sym}${short}${suffix}`;
  };

  // Real 24h P&L, derived from each holding's price-feed change24h - reverses the
  // percentage to get the dollar move: value * r / (100 + r). Reflects unrealized
  // price movement on *currently held* amounts only; it can't distinguish gains from
  // price movement vs. amount changes from trades made earlier today (would need a
  // balance_history snapshot table for that). Cash is excluded - it doesn't move.
  const dayPnl=port.holdings.reduce((sum,h)=>{
    const r=h.change24h||0;
    if(r===-100) return sum; // avoid divide-by-zero on a 100% drop
    return sum+(h.value*r)/(100+r);
  },0);
  const dayPnlBase=port.totalPortfolioValue-dayPnl; // portfolio value ~24h ago, for a % figure
  const dayPnlPct=dayPnlBase>0?(dayPnl/dayPnlBase)*100:0;

  /* Derived */
  const lcd=memoCharts[selCoin]||[];const lp=prices[selCoin]?.price||lcd[lcd.length-1]?.v||0;
  const selectedHolding=port.holdings.find(h=>h.symbol===selCoin);const selectedMetrics=coinMetrics[selCoin];
  const tcd=tradeCharts[tcoin]||[];const tlp=prices[tcoin]?.price||tcd[tcd.length-1]?.v||0;
  const tci=prices[tcoin];
  const tsub=tamt&&tci?(parseFloat(tamt)*tci.price).toFixed(2):"0.00";
  const tfee=tamt&&tci?(parseFloat(tamt)*tci.price*.001).toFixed(2):"0.00";
  const ttot=ttype==="sell"
    ?Math.max(0,parseFloat(tsub)-parseFloat(tfee)).toFixed(2)
    :(parseFloat(tsub)+parseFloat(tfee)).toFixed(2);
  const NAV=[
    {id:"dashboard",icon:"dashboard" as const,label:t("dashboard"),short:"Home"},
    {id:"trade",icon:"trade" as const,label:t("trade"),short:"Trade"},
    {id:"stocks",icon:"stocks" as const,label:"Stocks",short:"Stocks"},
    {id:"transactions",icon:"transactions" as const,label:t("transactions"),short:"Wallet"},
    {id:"portfolio",icon:"portfolio" as const,label:t("portfolio"),short:"Portfolio"},
    {id:"history",icon:"history" as const,label:t("history"),short:"History"},
  ];
  const hasVipMembership=Boolean(vipState?.membership&&(vipState.membership.status==="active"||vipState.membership.status==="pending"));
  const LABELS:Record<string,string>={dashboard:t("dashboard"),trade:t("trade"),transactions:t("transactions"),portfolio:t("portfolio"),history:t("history"),settings:t("settings"),privacy:t("privacy"),notifications:"Notifications",admin:"Admin Center",vip:"VIP Group"};
  const SERVICE_NAV=[
    {id:"invest",icon:"invest" as const,label:"Investment Plans"},
    {id:"copy",icon:"signal" as const,label:"Signal Copier"},
    {id:"managed",icon:"managed" as const,label:"Account Management"},
    ...(hasVipMembership?[{id:"vip",icon:"vip" as const,label:"VIP Group"}]:[]),
    {id:"referrals",icon:"gift" as const,label:"Referrals"},
  ];
  const FEATURED_PLAN_PRICES:Record<string,number>={Foundation:250,Momentum:1000,Legacy:10000};
  const pageTitle:Record<string,string>={invest:"Investment Plans",copy:"Signal Copier",strategy:"Strategy Profile",managed:"Account Management",vip:"VIP Group",referrals:"Referrals"};
  const nav=(id:string)=>{
    if(id==="transactions") setTtype(prev=>prev==="withdraw"?"withdraw":"deposit");
    else if(id==="trade") setTtype(prev=>prev==="sell"?"sell":"buy");
    setPage(id);
    setSbOpen(false);
    if(typeof window!=="undefined"){
      const nextPath=PAGE_PATHS[id]||`/${id}`;
      if(window.location.pathname!==nextPath){
        window.history.pushState({page:id},"",nextPath);
      }
      window.scrollTo({top:0});
    }
  };
  useEffect(()=>{
    if(!userId) return;
    const onWorkspacePop=()=>{
      const nextPage=pathToWorkspacePage(window.location.pathname);
      setPage(nextPage);
    };
    window.addEventListener("popstate",onWorkspacePop);
    return()=>window.removeEventListener("popstate",onWorkspacePop);
  },[userId]);
  const onActivate=(event:React.KeyboardEvent<HTMLElement>,action:()=>void)=>{
    if(event.key==="Enter"||event.key===" "){event.preventDefault();action();}
  };
  const openCoin=(symbol:string)=>{setSelCoin(symbol);setTcoin(symbol);nav("coin");};
  const goToDeposit=()=>{setTtype("deposit");setTamt("");nav("transactions");};
  const isAdmin=user?.role==="owner"||user?.role==="admin"||Boolean(user?.permissions?.access_admin);
  useEffect(()=>{
    if(!isAdmin) return;
    checkPushStatus();
  },[isAdmin]);
  useEffect(()=>{
    if(!userId) return;
    checkBalancePushStatus();
  },[userId]);

  /* ═══════════ LOGIN & RENDER TREE ═══════════ */
  const cycleTheme = useCallback((e?: React.MouseEvent<HTMLElement>) => {
    const order: ("Light" | "Dark" | "System")[] = ["Light", "Dark", "System"];
    const next = order[(order.indexOf(appSettings.theme as any) + 1) % order.length];
    const apply = () => {
      setAppSettings((p) => ({ ...p, theme: next }));
      toast2(`Theme switched to ${next}`);
    };
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const docAny = document as any;
    if (reduced || typeof docAny.startViewTransition !== "function") {
      apply();
      return;
    }
    const target = e?.currentTarget;
    const rect = target?.getBoundingClientRect?.();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : 36;
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    try {
      const vt = docAny.startViewTransition(() => { apply(); });
      vt.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", pseudoElement: "::view-transition-new(root)" }
        );
      }).catch(() => {});
    } catch {
      apply();
    }
  },[appSettings.theme,toast2]);

  if(authChecking||(accountLoading&&!user)) return(
    <div className="app app-loading" role="status" aria-live="polite">
      <div className="loading-shell">
        <div className="loading-wordmark"><WaveLogo size={30}/><span>Wave</span></div>
        <div style={{width:"100%"}}>
          <PanelLoading rows={3} label="Initializing session"/>
        </div>
        <p className="loading-copy">
          <span className="btn-spinner" aria-hidden="true"/>
          <span>{authChecking?"Restoring your secure session…":"Loading your workspace…"}</span>
        </p>
      </div>
    </div>
  );

  if(!user) return(
    <>
      {unauthRoute==="landing"?(
        <Suspense fallback={<div className="route-loading" role="status" aria-label="Loading Wave"/>}>
        <LandingPage
          prices={prices}
          priceDir={priceDir}
          currencyCode={appSettings.currency}
          currencyRates={CURRENCY_RATES}
          currencySymbols={CURRENCY_SYMBOLS}
          formatCurrency={cur}
          language={appSettings.language}
          theme={appSettings.theme as "Light"|"Dark"|"System"}
          onChangeCurrency={(c)=>{setAppSettings(p=>({...p,currency:c}));localStorage.setItem("wave_currency_auto","1");}}
          onChangeLanguage={(l)=>setAppSettings(p=>({...p,language:l}))}
          onCycleTheme={cycleTheme}
          onNavigateAuth={(route,prefill)=>navigateUnauth(route,prefill)}
        />
        </Suspense>
      ):(
        <Suspense fallback={<div className="route-loading" role="status" aria-label="Loading secure account"/>}>
        <AuthViews
          routeView={unauthRoute}
          onChangeRoute={(next)=>navigateUnauth(next)}
          theme={appSettings.theme as "Light"|"Dark"|"System"}
          onCycleTheme={cycleTheme}
          prefillOrder={prefillOrder}
          email={email}
          setEmail={setEmail}
          pw={pw}
          setPw={setPw}
          loginErr={loginErr}
          setLoginErr={setLoginErr}
          authNotice={authNotice}
          loading={loading}
          loginTurnstileRequired={loginTurnstileRequired}
          setLoginTurnstileToken={setLoginTurnstileToken}
          loginTurnstileKey={loginTurnstileKey+loginTurnstileResetTrigger}
          showResendVerification={showResendVerification}
          resendBusy={resendBusy}
          onResendVerificationEmail={resendVerificationEmail}
          onSubmitLogin={doEmail}
          onOAuthClick={oauthNotReady}
          pending2FAToken={pending2FAToken}
          pendingRiskOtpToken={pendingRiskOtpToken}
          pendingMfaToken={pendingMfaToken}
          pendingMfaFactors={pendingMfaFactors}
          pendingMfaPhoneRecommended={pendingMfaPhoneRecommended}
          twoFACode={twoFACode}
          setTwoFACode={setTwoFACode}
          mfaEmailCode={mfaEmailCode}
          setMfaEmailCode={setMfaEmailCode}
          mfaResendBusy={mfaResendBusy}
          onResendMfaCode={doResendMfaCode}
          onSubmitTwoFA={doTwoFAVerify}
          onSubmitMfa={doMfaVerify}
          onCancelChallenge={()=>{setPending2FAToken(null);setPendingRiskOtpToken(null);setPendingMfaToken(null);setPendingMfaFactors([]);setPendingMfaPhoneRecommended(false);setTwoFACode("");setMfaEmailCode("");setLoginErr("");}}
          showForgotPw={showForgotPw}
          setShowForgotPw={setShowForgotPw}
          forgotPwEmail={forgotPwEmail}
          setForgotPwEmail={setForgotPwEmail}
          forgotPwSent={forgotPwSent}
          forgotPwBusy={forgotPwBusy}
          onSubmitForgotPw={doForgotPassword}
          resetPwToken={resetPwToken}
          resetPwNew={resetPwNew}
          setResetPwNew={setResetPwNew}
          resetPwConfirm={resetPwConfirm}
          setResetPwConfirm={setResetPwConfirm}
          resetPwBusy={resetPwBusy}
          resetPwErr={resetPwErr}
          resetPwDone={resetPwDone}
          onSubmitResetPw={doResetPassword}
          onClearResetPw={()=>{setResetPwToken("");setResetPwNew("");setResetPwConfirm("");setResetPwErr("");setResetPwDone(false);}}
          phoneCountries={PHONE_COUNTRIES}
          regFirstName={regFirstName}
          setRegFirstName={setRegFirstName}
          regLastName={regLastName}
          setRegLastName={setRegLastName}
          regEmail={regEmail}
          setRegEmail={setRegEmail}
          regPw={regPw}
          setRegPw={setRegPw}
          regPw2={regPw2}
          setRegPw2={setRegPw2}
          regDob={regDob}
          setRegDob={setRegDob}
          regCountry={regCountry}
          setRegCountry={setRegCountry}
          regPhoneCountry={regPhoneCountry}
          setRegPhoneCountry={setRegPhoneCountry}
          regPhone={regPhone}
          setRegPhone={setRegPhone}
          regPhoneCode={regPhoneCode}
          setRegPhoneCode={setRegPhoneCode}
          regPhoneChannel={regPhoneChannel}
          setRegPhoneChannel={setRegPhoneChannel}
          regPhoneCodeSent={regPhoneCodeSent}
          regPhoneToken={regPhoneToken}
          regVerifiedPhone={regVerifiedPhone}
          phoneVerifyBusy={phoneVerifyBusy}
          onSendSignupPhoneCode={sendSignupPhoneCode}
          onVerifySignupPhoneCode={verifySignupPhoneCode}
          emailVerifyPending={emailVerifyPending}
          verifyEmailCodeStr={verifyEmailCodeStr}
          setVerifyEmailCodeStr={setVerifyEmailCodeStr}
          verifyEmailLoading={verifyEmailLoading}
          onVerifyEmailCode={verifyEmailCode}
          regAgree={regAgree}
          setRegAgree={setRegAgree}
          regReferralCode={regReferralCode}
          setRegReferralCode={setRegReferralCode}
          setRegTurnstileToken={setRegTurnstileToken}
          regTurnstileKey={regTurnstileKey+regTurnstileResetTrigger}
          onSubmitRegister={doRegister}
          telegramEnabled={telegramConfig.enabled}
          telegramBotUsername={telegramConfig.botUsername}
          onTelegramAuth={handleTelegramAuth}
          pendingTelegramToken={pendingTelegramToken}
          pendingTelegramPreview={pendingTelegramPreview}
          tgPhoneCountry={tgPhoneCountry}
          setTgPhoneCountry={setTgPhoneCountry}
          tgPhone={tgPhone}
          setTgPhone={setTgPhone}
          tgPhoneCode={tgPhoneCode}
          setTgPhoneCode={setTgPhoneCode}
          tgPhoneChannel={tgPhoneChannel}
          setTgPhoneChannel={setTgPhoneChannel}
          tgEmail={tgEmail}
          setTgEmail={setTgEmail}
          tgPhoneCodeSent={tgPhoneCodeSent}
          tgPhoneBusy={tgPhoneBusy}
          onSendTelegramPhoneCode={sendTelegramPhoneCode}
          onSubmitTelegramPhone={submitTelegramPhone}
          onCancelTelegramPhone={cancelTelegramPhone}
        />
        </Suspense>
      )}
      <SupportChatWidget user={null}/>
      {toast&&(
        <div role="status" aria-live="polite" className="wave-toast">
          {toast.ok===false
            ?<ObservatoryIcons.AlertTriangle size={16} className="negative" aria-hidden="true"/>
            :<ObservatoryIcons.CheckCircle2 size={16} className="positive" aria-hidden="true"/>}
          <span>{toast.msg}</span>
        </div>
      )}
    </>
  );

  /* ═══════════ APP ═══════════ */
  return(
    <div className="app dashboard-shell">
      <AmbientLiveBackdrop variant="workspace"/>
      <a href="#main-workspace" className="skip-link">Skip to workspace content</a>
      {signingOut&&<div className="signout-overlay" role="status" aria-live="polite"><div className="signout-spinner"/><div className="signout-label">Signing you out…</div></div>}
      {/* Modals */}
      <Modal open={editOpen} onClose={()=>setEditOpen(false)} title="Edit Profile">
        <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:20}}>
          <button type="button" onClick={()=>avatarInput.current?.click()} aria-label="Change profile avatar" className="avatar-frame" style={{width:76,height:76,minWidth:76,minHeight:76,border:"2px solid var(--border-strong)",fontSize:22}}>
            {avatarPreview||user?.avatarUrl
              ?<img className="avatar-img" src={avatarPreview||user?.avatarUrl} width={76} height={76} alt="Profile avatar"/>
              :user?.initials}
          </button>
          <div style={{display:"flex",flexDirection:"column",gap:6,alignItems:"flex-start"}}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={()=>avatarInput.current?.click()}>
              <ObservatoryIcons.Upload size={14} aria-hidden="true"/>
              <span>Change photo</span>
            </button>
            <div className="field-hint">JPG, PNG or GIF · Max 5MB</div>
          </div>
          <input ref={avatarInput} type="file" accept="image/*" style={{display:"none"}} onChange={onAvatarPick}/>
        </div>
        <div className="field-group">
          <label htmlFor="profile-edit-name" className="field-label">Display Name</label>
          <input id="profile-edit-name" className="input" placeholder={user?.name} defaultValue={user?.name} onChange={e=>setEditName(e.target.value)}/>
        </div>
        <div className="field-group" style={{marginBottom:20}}>
          <label htmlFor="profile-edit-email" className="field-label">Email</label>
          <input id="profile-edit-email" className="input" value={user?.email} disabled/>
          <div className="field-hint">Email cannot be changed here</div>
        </div>
        <button type="button" className="btn btn-primary btn-full" onClick={doSaveProfile} disabled={loading}>
          {loading?<BusyText>Saving…</BusyText>:"Save Changes"}
        </button>
      </Modal>

      <Modal open={phoneOpen} onClose={()=>{setPhoneOpen(false);setPhoneStage("enter");setPhoneCode("");}} title="Add Phone Number">
        {phoneStage==="enter"?<>
          <p className="text-secondary" style={{fontSize:13.5,marginBottom:16}}>We'll send a verification code to this number.</p>
          <div className="field-group">
            <label htmlFor="kyc-phone-input" className="field-label">Phone Number</label>
            <input id="kyc-phone-input" className="input" placeholder="+1 (555) 000-0000" type="tel" value={phoneInput} onChange={e=>setPhoneInput(e.target.value)}/>
          </div>
          <button type="button" className="btn btn-primary btn-full" onClick={doSendPhoneCode} disabled={loading}>
            {loading?<BusyText>Sending…</BusyText>:"Send Verification Code"}
          </button>
        </>:<>
          <p className="text-secondary" style={{fontSize:13.5,marginBottom:16}}>Enter the code we texted to {phoneInput}.</p>
          <div className="field-group">
            <label htmlFor="kyc-phone-code" className="field-label">Verification Code</label>
            <input id="kyc-phone-code" className="input mono" placeholder="123456" inputMode="numeric" style={{letterSpacing:2,textAlign:"center",fontSize:18}} value={phoneCode} onChange={e=>setPhoneCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doVerifyPhoneCode()}/>
          </div>
          <button type="button" className="btn btn-primary btn-full" style={{marginBottom:10}} onClick={doVerifyPhoneCode} disabled={loading}>
            {loading?<BusyText>Verifying…</BusyText>:"Verify"}
          </button>
          <button type="button" className="btn btn-ghost btn-full" onClick={()=>setPhoneStage("enter")}>Use a different number</button>
        </>}
      </Modal>

      {user&&(
        <KycVerificationModal
          open={kycOpen}
          onClose={()=>setKycOpen(false)}
          user={user}
          kycSummary={kycSummary}
          onSubmitted={loadKycStatus}
          notify={(msg,tone)=>toast2(msg,tone==="err"?"⚠":tone==="info"?"ℹ":"✓",tone!=="err")}
        />
      )}

      <Modal open={pwOpen} onClose={()=>setPwOpen(false)} title="Change Password">
        <div className="field-group">
          <label htmlFor="pw-current" className="field-label">Current Password</label>
          <input id="pw-current" className="input" type="password" placeholder="Enter current password" value={pwCurrent} onChange={e=>setPwCurrent(e.target.value)}/>
        </div>
        <div className="field-group">
          <label htmlFor="pw-new" className="field-label">New Password</label>
          <input id="pw-new" className="input" type="password" placeholder="Min. 8 characters" value={pwNew} onChange={e=>setPwNew(e.target.value)}/>
        </div>
        <div className="field-group" style={{marginBottom:20}}>
          <label htmlFor="pw-confirm" className="field-label">Confirm New Password</label>
          <input id="pw-confirm" className="input" type="password" placeholder="Repeat new password" value={pwConfirm} onChange={e=>setPwConfirm(e.target.value)}/>
        </div>
        <button type="button" className="btn btn-primary btn-full" onClick={doChangePassword} disabled={loading}>
          {loading?<BusyText>Updating…</BusyText>:"Update Password"}
        </button>
      </Modal>

      <Modal open={deleteOpen} onClose={()=>setDeleteOpen(false)} title="Close Account">
        <div className="wave-alert wave-alert-err" style={{marginBottom:16}}>
          <ObservatoryIcons.AlertTriangle size={16} aria-hidden="true" style={{flexShrink:0,marginTop:2}}/>
          <span>This is permanent and cannot be undone. All your data, holdings and history will be erased.</span>
        </div>
        <div className="field-group" style={{marginBottom:20}}>
          <label htmlFor="delete-confirm-input" className="field-label">Type DELETE to confirm</label>
          <input id="delete-confirm-input" className="input" placeholder="DELETE" value={deleteConfirm} onChange={e=>setDeleteConfirm(e.target.value)}/>
        </div>
        <button type="button" className="btn btn-danger btn-full" disabled={deleteConfirm!=="DELETE"||loading} onClick={requestAccountDeletion}>
          {loading?<BusyText>Submitting…</BusyText>:"Delete My Account"}
        </button>
      </Modal>

      <Modal open={twoFASetupOpen} onClose={()=>{setTwoFASetupOpen(false);if(twoFAStage==="backupCodes")setTwoFAStage("qr");}} title={twoFAStage==="qr"?"Set Up Two-Factor Auth":"Save Your Backup Codes"}>
        {twoFAStage==="qr"?<>
          <p className="text-secondary" style={{fontSize:13.5,marginBottom:16,lineHeight:1.6}}>Scan this QR code with your authenticator app, then enter the 6-digit code it shows.</p>
          {twoFAQr?<div style={{display:"flex",justifyContent:"center",marginBottom:16}}><img src={twoFAQr} width={180} height={180} alt="2FA QR code" style={{width:180,height:180,borderRadius:"var(--radius-md)",border:"1px solid var(--border)",background:"#fff",padding:8}}/></div>
            :<div className="text-secondary" style={{textAlign:"center",padding:20,fontSize:13}}>Generating QR code…</div>}
          {twoFASecret&&<div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:12,color:"var(--ink-2)",textAlign:"center",marginBottom:16,flexWrap:"wrap"}}>
            <span>Can't scan? Enter manually: <b className="mono" style={{color:"var(--ink)",wordBreak:"break-all"}}>{twoFASecret}</b></span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{navigator.clipboard?.writeText(twoFASecret);toast2("Secret copied");}}>Copy</button>
          </div>}
          <div className="field-group">
            <label htmlFor="twofa-setup-code" className="field-label">6-digit code</label>
            <input id="twofa-setup-code" className="input mono" placeholder="123456" inputMode="numeric" style={{letterSpacing:2,textAlign:"center",fontSize:18}} value={twoFASetupCode} onChange={e=>setTwoFASetupCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&confirmTwoFASetup()}/>
          </div>
          <button type="button" className="btn btn-primary btn-lg btn-full" disabled={loading||!twoFASecret} onClick={confirmTwoFASetup}>{loading?<BusyText>Verifying…</BusyText>:"Enable 2FA"}</button>
        </>:<>
          <div className="wave-alert wave-alert-warn" style={{marginBottom:16}}>
            <ObservatoryIcons.ShieldAlert size={16} aria-hidden="true" style={{flexShrink:0,marginTop:2}}/>
            <span>Save these backup codes somewhere safe. Each one can be used once to sign in if you lose access to your authenticator app - they won't be shown again.</span>
          </div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:20,fontFamily:"var(--font-mono)",fontSize:14}}>
            {twoFABackupCodes.map(c=><div key={c} style={{background:"var(--bg-subtle)",border:"1px solid var(--border)",borderRadius:"var(--radius-xs)",padding:"8px 10px",textAlign:"center",color:"var(--ink)"}}>{c}</div>)}
          </div>
          <button type="button" className="btn btn-primary btn-lg btn-full" onClick={()=>{setTwoFASetupOpen(false);setTwoFAStage("qr");toast2("Two-factor authentication enabled.");}}>I've saved these codes</button>
        </>}
      </Modal>

      <Modal open={twoFADisableOpen} onClose={()=>{setTwoFADisableOpen(false);setTwoFADisablePw("");setTwoFADisableCode("");}} title="Turn Off Two-Factor Auth">
        <p className="text-secondary" style={{fontSize:13.5,marginBottom:16,lineHeight:1.6}}>Confirm your password and a current authenticator code to disable 2FA.</p>
        <div className="field-group">
          <label htmlFor="twofa-disable-pw" className="field-label">Password</label>
          <input id="twofa-disable-pw" className="input" type="password" value={twoFADisablePw} onChange={e=>setTwoFADisablePw(e.target.value)}/>
        </div>
        <div className="field-group" style={{marginBottom:20}}>
          <label htmlFor="twofa-disable-code" className="field-label">Authenticator code</label>
          <input id="twofa-disable-code" className="input mono" placeholder="123456" inputMode="numeric" style={{letterSpacing:2,textAlign:"center",fontSize:18}} value={twoFADisableCode} onChange={e=>setTwoFADisableCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&confirmTwoFADisable()}/>
        </div>
        <button type="button" className="btn btn-danger btn-full" disabled={loading||!twoFADisablePw||!twoFADisableCode.trim()} onClick={confirmTwoFADisable}>{loading?<BusyText>Disabling…</BusyText>:"Turn Off 2FA"}</button>
      </Modal>

      <Modal open={withdrawConfirmOpen} onClose={()=>{setWithdrawConfirmOpen(false);setWithdrawConfirmCode("");setWithdrawConfirmEmailCode("");}} title="Confirm Withdrawal">
        <p className="text-secondary" style={{fontSize:13.5,marginBottom:16,lineHeight:1.6}}>For your security, this withdrawal needs both a code texted to your verified phone and a code emailed to you. Once verified, it's sent to our team for review.</p>
        <div className="field-group">
          <label htmlFor="withdraw-sms-code" className="field-label">Code from your phone</label>
          <input id="withdraw-sms-code" className="input mono" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" style={{letterSpacing:2,textAlign:"center",fontSize:18}} value={withdrawConfirmCode} onChange={e=>setWithdrawConfirmCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doConfirmWithdrawal()}/>
          <div style={{textAlign:"center",marginTop:6}}>
            <button type="button" className="btn btn-ghost btn-sm" disabled={withdrawResendBusy} onClick={()=>doResendWithdrawCode("sms")}>Resend text</button>
            <span className="text-secondary" style={{margin:"0 6px"}}>·</span>
            <button type="button" className="btn btn-ghost btn-sm" disabled={withdrawResendBusy} onClick={()=>doResendWithdrawCode("voice")}>Call me instead</button>
          </div>
        </div>
        <div className="field-group" style={{marginBottom:20}}>
          <label htmlFor="withdraw-email-code" className="field-label">Code from your email</label>
          <input id="withdraw-email-code" className="input mono" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" style={{letterSpacing:2,textAlign:"center",fontSize:18}} value={withdrawConfirmEmailCode} onChange={e=>setWithdrawConfirmEmailCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doConfirmWithdrawal()}/>
        </div>
        <button type="button" className="btn btn-danger btn-full" disabled={loading||!withdrawConfirmCode.trim()||!withdrawConfirmEmailCode.trim()} onClick={doConfirmWithdrawal}>{loading?<BusyText>Verifying…</BusyText>:"Verify & Send for Review"}</button>
      </Modal>

      <Modal open={priceAlertsOpen} onClose={()=>setPriceAlertsOpen(false)} title="Price Alerts">
        <p className="text-secondary" style={{fontSize:13,marginBottom:16}}>Get a push notification when a coin or stock crosses a price you set.</p>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
          <select className="select" aria-label="Asset symbol" value={paSymbol} onChange={e=>setPaSymbol(e.target.value)}>
            <optgroup label="Crypto">{Object.keys(COINS).map(sym=><option key={sym} value={sym}>{sym}</option>)}</optgroup>
            <optgroup label="Stocks">{Object.keys(STOCK_NAMES).map(sym=><option key={sym} value={sym}>{sym}</option>)}</optgroup>
          </select>
          <select className="select" aria-label="Alert condition" value={paCondition} onChange={e=>setPaCondition(e.target.value as "above"|"below")}>
            <option value="above">Goes above</option>
            <option value="below">Drops below</option>
          </select>
        </div>
        <div style={{display:"flex",gap:8,marginBottom:20,flexWrap:"wrap"}}>
          <input className="input" style={{flex:"1 1 160px",minInlineSize:0}} type="number" placeholder="Target price" inputMode="decimal" value={paTarget} onChange={e=>setPaTarget(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCreatePriceAlert()}/>
          <button type="button" className="btn btn-primary" onClick={doCreatePriceAlert} disabled={paLoading}>{paLoading?<BusyText>Adding…</BusyText>:"Add"}</button>
        </div>
        {priceAlerts.filter(a=>a.status==="active").length===0
          ?<div className="text-secondary" style={{fontSize:13,textAlign:"center",padding:"12px 0"}}>No active alerts yet.</div>
          :priceAlerts.filter(a=>a.status==="active").map(a=>(
            <div key={a.id} className="setting-row">
              <div style={{fontSize:13.5,color:"var(--ink)"}}><b>{a.symbol}</b> {a.condition==="above"?"above":"below"} <span className="mono">${a.target_price.toLocaleString()}</span></div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>doCancelPriceAlert(a.id)}>Remove</button>
            </div>
          ))}
      </Modal>

      {/* Sidebar */}
      <nav ref={sidebarRef} tabIndex={0} aria-label="Sidebar navigation" className={`product-sidebar ${sbOpen?"open":""} ${sbCollapsed?"collapsed":""}`} onKeyDown={onSidebarKeyDown} onTouchStart={onSidebarTouchStart} onTouchMove={onSidebarTouchMove} onTouchEnd={onSidebarTouchEnd}>
        <div className="shead">
          <button type="button" className="shead-logo-btn" onClick={()=>setSbCollapsed(c=>!c)} aria-label={sbCollapsed?"Expand navigation":"Wave"} title={sbCollapsed?"Expand navigation":"Toggle sidebar"}>
            <WaveLogo size={24}/>
            <span className="slogo slogo-text">Wave</span>
          </button>
          {(!sbCollapsed || mob) && (
            <button type="button" className="sb-close" onClick={()=>{if(mob) setSbOpen(false); else setSbCollapsed(true);}} title={mob?"Close menu":"Collapse navigation"} aria-label={mob?"Close menu":"Collapse navigation"}>
              <ObservatoryIcons.ChevronLeft size={16} aria-hidden="true"/>
            </button>
          )}
        </div>
        <div className="sidebar-nav-scroll">
          <div className="ssec">Main</div>
          {NAV.map(n=>{
            const isActive=page===n.id||(n.id==="dashboard"&&page==="coin");
            return (
              <button type="button" key={n.id} className={`sitem ${isActive?"active":""}`} onClick={()=>nav(n.id)} aria-current={isActive?"page":undefined} aria-label={n.label} title={sbCollapsed?n.label:undefined}>
                <span className="sicon"><AppIcon name={n.icon} size={17}/></span><span className="slabel">{n.label}</span>
              </button>
            );
          })}
          <div className="ssec">Wealth Services</div>
          {SERVICE_NAV.map(n=>{
            const isActive=page===n.id||(n.id==="copy"&&page==="strategy");
            return (
              <button type="button" key={n.id} className={`sitem ${isActive?"active":""}`} onClick={()=>nav(n.id)} aria-current={isActive?"page":undefined} aria-label={n.label} title={sbCollapsed?n.label:undefined}>
                <span className="sicon"><AppIcon name={n.icon} size={17}/></span>
                <span className="slabel">{n.label}</span>
                {n.id==="vip"&&vipState?.membership?.status==="active"&&<span className="sitem-vip-dot" aria-label="VIP Active"/>}
                {n.id==="vip"&&vipState?.membership?.status==="pending"&&<span className="sitem-vip-pending">Pending</span>}
              </button>
            );
          })}
          {isAdmin&&<>
            <div className="ssec">Admin</div>
            <button type="button" className={`sitem ${page==="admin"?"active":""}`} onClick={()=>nav("admin")} aria-current={page==="admin"?"page":undefined} aria-label="Admin Center" title={sbCollapsed?"Admin Center":undefined}>
              <span className="sicon"><AppIcon name="shield" size={17}/></span><span className="slabel">Admin Center</span>
            </button>
          </>}
          <div className="ssec">Account</div>
          <button type="button" className={`sitem ${page==="settings"||page==="privacy"?"active":""}`} onClick={()=>nav("settings")} aria-current={page==="settings"||page==="privacy"?"page":undefined} aria-label="Settings" title={sbCollapsed?"Settings":undefined}>
            <span className="sicon"><AppIcon name="settings" size={17}/></span><span className="slabel">Settings</span>
          </button>
          <button type="button" className={`sitem ${page==="notifications"?"active":""}`} onClick={()=>nav("notifications")} aria-current={page==="notifications"?"page":undefined} style={{position:"relative"}} aria-label="Notifications" title={sbCollapsed?"Notifications":undefined}>
            <span className="sicon">
              <ObservatoryIcons.Bell size={17} aria-hidden="true"/>
            </span>
            <span className="slabel">Notifications</span>
            {(siteUpdates.length>0||activities.length>0)&&<span className="unread-dot" aria-label="Recent updates available"/>}
          </button>
        </div>
        <div className="sbot">
          <div className="suser">
            <button type="button" className="suser-trigger" onClick={()=>nav("settings")} aria-label="Open profile settings" title={sbCollapsed?user.name:undefined}>
              <AvatarDisplay avatarUrl={user.avatarUrl} initials={user.initials} size={32} fontSize={12}/>
              <div className="slabel" style={{flex:1,minWidth:0}}><div className="suname">{user.name}</div><div className="suemail">{user.email}</div></div>
            </button>
            {(!sbCollapsed || mob) && (
              <button type="button" className="logbtn" onClick={doLogout} title="Sign out" aria-label="Sign out">
                <ObservatoryIcons.LogOut size={16} aria-hidden="true"/>
              </button>
            )}
          </div>
        </div>
      </nav>

      {/* Overlay - closes the sidebar on mobile when tapped outside it */}
      <div className={`overlay ${sbOpen?"open":""}`} onClick={()=>setSbOpen(false)} aria-hidden="true"/>

      {/* Main */}
      <main ref={workspaceMainRef} id="main-workspace" className={`product-main ${sbCollapsed?"sb-collapsed":""}`}>
        {/* Mobile solid topbar matching landing navbar */}
        <header className="product-mobile-topbar">
          <button type="button" className="mmenu-brand" onClick={()=>setSbOpen(true)} aria-label="Open navigation menu">
            <WaveLogo size={20}/>
            <span className="mlogo">Wave</span>
          </button>
          <div className="mobile-topbar-actions">
            <button type="button" className="topbar-icon-btn" onClick={toggleStealthMode} aria-pressed={stealthMode} aria-label={stealthMode?"Show balances":"Hide balances"} title={stealthMode?"Show balances":"Hide balances"}>
              {stealthMode?<ObservatoryIcons.EyeOff size={15} aria-hidden="true"/>:<ObservatoryIcons.Eye size={15} aria-hidden="true"/>}
            </button>
            <button type="button" className="topbar-icon-btn topbar-notif-btn" onClick={()=>nav("notifications")} aria-label={siteUpdates.length>0?`Notifications (${siteUpdates.length} unread)`:`Notifications`} title="Notifications">
              <ObservatoryIcons.Bell size={15} aria-hidden="true"/>
              {siteUpdates.length>0&&<span className="topbar-notif-badge">{siteUpdates.length>9?"9+":siteUpdates.length}</span>}
            </button>
            <button type="button" className="mchip balance-chip mobile-balance-chip" onClick={goToDeposit} title={stealthMode?"Balances hidden":`Total balance: ${rawCur(port.totalValue)}. Add funds.`} aria-label={`Total balance: ${rawCur(port.totalValue)}. Add funds.`}>
              <strong>{compactCur(port.totalValue)}</strong>
            </button>
            <ProfileMenu user={user} theme={appSettings.theme} onCycleTheme={cycleTheme} onNavigate={nav} onLogout={doLogout} size={30} fontSize={12}/>
          </div>
        </header>

        {/* Mobile: clean title row without eyebrow kickers */}
        {mob&&(
          page==="dashboard"?(
            <div className="product-mobile-greeting">
              <div className="app-topbar-title">
                Welcome back, <span>{user.name.split(" ")[0]}</span>
              </div>
              <div className="text-secondary mono" style={{fontSize:12,marginTop:2}}>
                {new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}
              </div>
            </div>
          ):(
            <h1 className="product-mobile-page-intro">
              {page==="coin"
                ? `${COINS[selCoin]?.name||selCoin} (${selCoin})`
                : (LANG[appSettings.language]?.[page]||LABELS[page]||pageTitle[page]||page)
              }
            </h1>
          )
        )}

        {/* Desktop solid navbar matching landing navbar */}
        <header className="product-topbar">
          <div className="product-topbar-intro" style={{display:"flex",alignItems:"center",gap:12}}>
            <div className="product-greeting-block">
              <h1 className="app-topbar-title">
                {page==="dashboard"
                  ? <>Welcome back, <span>{user.name.split(" ")[0]}</span></>
                  : page==="coin"
                    ? `${COINS[selCoin]?.name||selCoin} (${selCoin})`
                    : (LANG[appSettings.language]?.[page]||LABELS[page]||pageTitle[page])
                }
              </h1>
              <div className="text-secondary mono" style={{fontSize:12}}>{new Date().toLocaleDateString("en-US",{weekday:"long",year:"numeric",month:"long",day:"numeric"})}</div>
            </div>
          </div>
          <div className="product-topbar-actions">
            <button type="button" className="topbar-icon-btn" onClick={toggleStealthMode} aria-pressed={stealthMode} aria-label={stealthMode?"Show balances":"Hide balances"} title={stealthMode?"Show balances":"Hide balances"}>
              {stealthMode?<ObservatoryIcons.EyeOff size={16} aria-hidden="true"/>:<ObservatoryIcons.Eye size={16} aria-hidden="true"/>}
            </button>
            <button type="button" className="topbar-icon-btn topbar-notif-btn" onClick={()=>nav("notifications")} aria-label={siteUpdates.length>0?`Notifications (${siteUpdates.length} unread)`:`Notifications`} title="Notifications">
              <ObservatoryIcons.Bell size={16} aria-hidden="true"/>
              {siteUpdates.length>0&&<span className="topbar-notif-badge">{siteUpdates.length>9?"9+":siteUpdates.length}</span>}
            </button>
            <button type="button" className="tchip balance-chip dashboard-total-balance" onClick={goToDeposit} title="Add funds or view your cash balance">
              <span className="text-secondary">Total balance</span><strong>{cur(port.totalValue)}</strong>
            </button>
            <ProfileMenu user={user} theme={appSettings.theme} onCycleTheme={cycleTheme} onNavigate={nav} onLogout={doLogout}/>
          </div>
        </header>

        {!effectiveKycVerified&&page!=="admin"&&(
          <div className="kyc-gate-banner" role="region" aria-label="Mandatory KYC Verification">
            <div className="kyc-gate-copy">
              <ObservatoryIcons.ShieldAlert size={18} aria-hidden="true"/>
              <div>
                <strong>
                  {(kycSummary?.kycStatus||user?.kycStatus)==="pending_review"
                    ?"Identity Verification Under Review"
                    :(kycSummary?.kycStatus||user?.kycStatus)==="rejected"
                      ?"Identity Verification Needs Another Look"
                      :"Identity Verification Required"}
                </strong>
                <div className="text-secondary" style={{fontSize:12.5}}>
                  {(kycSummary?.kycStatus||user?.kycStatus)==="pending_review"
                    ?"Your documents and selfie are being reviewed. Deposits, trading, and withdrawals unlock automatically once approved."
                    :(kycSummary?.kycStatus||user?.kycStatus)==="rejected"
                      ?(kycSummary?.kycRejectionReason||"Your previous submission did not pass review. Upload clear documents to unlock your account.")
                      :"Verify your ID and take a quick selfie to unlock deposits, trading, and withdrawals."}
                </div>
              </div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={()=>setKycOpen(true)}>
              <ObservatoryIcons.FileCheck2 size={14} aria-hidden="true"/>
              <span>{(kycSummary?.kycStatus||user?.kycStatus)==="pending_review"?"View Status":"Verify Identity"}</span>
            </button>
          </div>
        )}

        {/* ══ ADMIN ══ */}
        {page==="admin"&&<ErrorBoundary boundaryName="admin-panel" userId={user?.id} fallback={
          <div className="workspace-content-frame">
            <div className="surface-panel" style={{padding:32,textAlign:"center"}}>
              <div style={{marginBottom:10,display:"flex",justifyContent:"center"}}><ObservatoryIcons.AlertTriangle size={28} className="negative" aria-hidden="true"/></div>
              <div style={{fontSize:15,fontWeight:700,marginBottom:6}}>Admin panel hit an error</div>
              <div className="text-secondary" style={{fontSize:13,marginBottom:16}}>The rest of the app is unaffected. Try switching pages and back, or reload.</div>
              <button type="button" className="btn btn-primary" onClick={()=>setPage("dashboard")}>Back to Dashboard</button>
            </div>
          </div>
        }><Suspense fallback={<div className="workspace-content-frame"><div className="surface-panel"><PanelLoading rows={6} label="Loading admin center"/></div></div>}><AdminPanel currentUser={user} notify={toast2}/></Suspense></ErrorBoundary>}

        <Modal open={showTour} onClose={dismissTour} title="Welcome to Wave">
          <div style={{fontSize:13,color:"var(--ink-2)",lineHeight:1.7}}>
            <p><b>Dashboard</b> - your balances, live markets, and holdings at a glance.</p>
            <p><b>Trade</b> - buy, sell, deposit, or withdraw.</p>
            <p><b>Portfolio</b> - a full breakdown of everything you hold.</p>
            <p><b>Settings</b> - manage your profile, security, and preferences.</p>
          </div>
          <button className="btn btn-primary" style={{width:"100%",marginTop:18}} onClick={dismissTour}>Got it</button>
        </Modal>

        {page==="dashboard"&&<DashboardPage
          mobile={mob}
          theme={resolvedTheme}
          accountLoading={accountLoading}
          portfolio={port}
          dayPnl={dayPnl}
          dayPnlPercent={dayPnlPct}
          compactStats={useCompactStats}
          currency={cur}
          compactCurrency={compactCur}
          selectedCoin={selCoin}
          selectedPrice={lp}
          prices={prices}
          priceDirection={priceDir}
          chartRange={chartRange}
          charts={memoCharts}
          selectedChart={lcd}
          watchlist={watchlist}
          showWatchlist={showWatchlist}
          notificationLoading={notifLoading}
          activities={activities}
          siteUpdates={siteUpdates}
          onDeposit={goToDeposit}
          onTrade={type=>{setTtype(type);nav(type==="withdraw"?"transactions":"trade");}}
          onNavigate={nav}
          onSelectCoin={setSelCoin}
          onRangeChange={setChartRange}
          setShowWatchlist={setShowWatchlist}
          onToggleWatch={toggleWatch}
          onOpenCoin={openCoin}
        />}



        {/* ══ COIN DETAIL ══ */}
        {page==="coin"&&(
          <div className="workspace-content-frame product-asset-page">
            <div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={()=>nav("dashboard")}>
                <ObservatoryIcons.ArrowLeft size={14} aria-hidden="true"/>
                <span>Back to dashboard</span>
              </button>
            </div>
            <div className="surface-panel coin-detail-head">
              <div style={{display:"flex",alignItems:"center",gap:14,minWidth:0}}>
                <CoinIcon symbol={selCoin} size={48}/>
                <div>
                  <div style={{display:"flex",alignItems:"center",gap:9,flexWrap:"wrap"}}>
                    <h2 className="panel-title" style={{fontSize:20}}>{COINS[selCoin]?.name}</h2>
                    <span className="meta-tag">{selCoin}</span>
                  </div>
                  <div className="text-secondary" style={{fontSize:13,marginTop:3}}>Live market overview</div>
                </div>
              </div>
              <div className="coin-detail-actions">
                <button type="button" className="btn btn-secondary btn-sm" onClick={()=>toggleWatch(selCoin)} aria-pressed={watchlist.includes(selCoin)}>
                  <ObservatoryIcons.Star size={14} aria-hidden="true" fill={watchlist.includes(selCoin)?"currentColor":"none"}/>
                  <span>{watchlist.includes(selCoin)?"Watching":"Watch"}</span>
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={()=>{setTtype("buy");nav("trade");}}>
                  Buy {selCoin}
                </button>
              </div>
            </div>

            <div className="coin-detail-grid">
              <div className="surface-panel">
                <div style={{display:"flex",justifyContent:"space-between",gap:14,alignItems:"flex-start",flexWrap:"wrap",marginBottom:18}}>
                  <div>
                    <div className="kpi-label" style={{marginBottom:6}}>{selCoin} price</div>
                    <div className="kpi-value" style={{fontSize:28}}>${lp.toLocaleString()}</div>
                    <div className={`mono ${(prices[selCoin]?.change24h||0)>=0?"positive":"negative"}`} style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:13,fontWeight:600,marginTop:6}}>
                      {(prices[selCoin]?.change24h||0)>=0
                        ?<ObservatoryIcons.TrendingUp size={14} aria-hidden="true"/>
                        :<ObservatoryIcons.TrendingDown size={14} aria-hidden="true"/>}
                      <span>{Math.abs(prices[selCoin]?.change24h||0).toFixed(2)}%</span>
                      <span className="text-secondary" style={{fontSize:12,fontWeight:400}}>today</span>
                    </div>
                  </div>
                  <div className="seg-tabs" role="group" aria-label="Chart range">
                    {(["1H","1D","1W","1M"] as Range[]).map(r=>(
                      <button type="button" key={r} className="seg-tab" aria-pressed={chartRange===r} onClick={()=>setChartRange(r)}>{r}</button>
                    ))}
                  </div>
                </div>
                <div className="chart-responsive-box" style={{blockSize:mob?210:280}}>
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <AreaChart data={lcd} margin={{top:8,right:8,left:0,bottom:0}}>
                      <defs>
                        <linearGradient id={`coin-detail-${selCoin}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={COINS[selCoin]?.color||"var(--chart-primary)"} stopOpacity={0.28}/>
                          <stop offset="100%" stopColor={COINS[selCoin]?.color||"var(--chart-primary)"} stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="t" hide/><YAxis hide domain={["auto","auto"]}/><Tooltip content={CT}/>
                      <Area type="monotone" dataKey="v" stroke={COINS[selCoin]?.color||"var(--chart-primary)"} strokeWidth={2.4} fill={`url(#coin-detail-${selCoin})`} dot={false} isAnimationActive={false}/>
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="surface-panel">
                <div className="panel-header"><h2 className="panel-title">Your Position</h2></div>
                <div className="coin-position-value">{selectedHolding?.amount||0} <span className="text-secondary" style={{fontSize:16}}>{selCoin}</span></div>
                <div className="text-secondary" style={{fontSize:13.5,marginTop:4}}>{cur(selectedHolding?.value||0)} current value</div>
                <div style={{marginTop:16}}>
                  <div className="coin-mini-row"><span className="text-secondary">Average market price</span><b className="mono">${lp.toLocaleString()}</b></div>
                  <div className="coin-mini-row">
                    <span className="text-secondary">24h movement</span>
                    <b className={`mono ${(prices[selCoin]?.change24h||0)>=0?"positive":"negative"}`}>
                      {(prices[selCoin]?.change24h||0)>=0?"+":""}{(prices[selCoin]?.change24h||0).toFixed(2)}%
                    </b>
                  </div>
                </div>
                <button type="button" className="btn btn-primary btn-full" style={{marginTop:18}} onClick={()=>{setTtype("buy");nav("trade");}}>Trade {selCoin}</button>
              </div>
            </div>

            <div className="coin-stat-grid">
              {[
                {label:"Market cap",value:selectedMetrics?.cap||"--"},
                {label:"24h volume",value:selectedMetrics?.vol||"--"},
                {label:"Circulating supply",value:selectedMetrics?.supply||"--"},
                {label:"All-time high",value:selectedMetrics?.ath||"--"},
                {label:"Market rank",value:selectedMetrics?.rank||"--"},
              ].map(item=>(
                <div className="surface-panel" style={{padding:"14px 16px"}} key={item.label}>
                  <div className="kpi-label">{item.label}</div>
                  <div className="mono" style={{fontSize:16,fontWeight:700,color:"var(--ink)",marginTop:6}}>{item.value}</div>
                </div>
              ))}
            </div>

            <div className="surface-panel">
              <div className="panel-header"><h2 className="panel-title">About {COINS[selCoin]?.name}</h2></div>
              <p className="text-secondary" style={{maxWidth:740,fontSize:14,lineHeight:1.7}}>{COINS[selCoin]?.about}</p>
            </div>
          </div>
        )}

        {/* ══ TRADE ══ */}
        {page==="trade"&&(()=>{
          const activeTradeSide=ttype==="sell"?"sell":"buy";
          return (
          <div className="workspace-content-frame product-trade-page">
            <div className="tgrid">
              <div className="surface-panel order-ticket stocks-order-sticky">
                <div className="order-tabs" role="tablist" aria-label="Order side">
                  {(["buy","sell"] as const).map(t=>(
                    <button type="button" role="tab" aria-selected={activeTradeSide===t} key={t} className={`order-tab ${activeTradeSide===t?"active":""}`} onClick={()=>{setTtype(t);setTamt("");}}>
                      {t.charAt(0).toUpperCase()+t.slice(1)}
                    </button>
                  ))}
                </div>

                <>
                  <div className="field-group" style={{marginBottom:0}}>
                    <label htmlFor="trade-asset-select" className="field-label">Asset</label>
                    <select id="trade-asset-select" className="select" value={tcoin} onChange={e=>setTcoin(e.target.value)}>
                      {Object.entries(COINS).map(([s,m])=><option key={s} value={s}>{s} - {m.name}</option>)}
                    </select>
                  </div>
                  <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:"var(--bg-subtle)",borderRadius:"var(--radius-sm)",border:"1px solid var(--border)"}}>
                    <CoinIcon symbol={tcoin} size={28}/>
                    <div>
                      <div style={{fontSize:13.5,fontWeight:600,color:"var(--ink)"}}>{COINS[tcoin]?.name}</div>
                      <div className="text-secondary mono" style={{fontSize:12}}>${(tci?.price||0).toLocaleString()} per {tcoin}</div>
                    </div>
                    <div style={{marginInlineStart:"auto"}}>
                      <span className={`status-pill ${(tci?.change24h||0)>=0?"status-pill-ok":"status-pill-err"}`}>
                        {(tci?.change24h||0)>=0
                          ?<ObservatoryIcons.TrendingUp size={12} aria-hidden="true"/>
                          :<ObservatoryIcons.TrendingDown size={12} aria-hidden="true"/>}
                        <span className="mono">{Math.abs(tci?.change24h||0).toFixed(2)}%</span>
                      </span>
                    </div>
                  </div>
                  <div className="field-group" style={{marginBottom:0}}>
                    <label htmlFor="trade-amount-input" className="field-label">Amount ({tcoin})</label>
                    <div className="input-affix-wrap">
                      <input id="trade-amount-input" className="input-affix-control" type="number" placeholder="0.00" inputMode="decimal" autoComplete="off" value={tamt} onChange={e=>setTamt(e.target.value)}/>
                      <span className="input-affix-tag">{tcoin}</span>
                    </div>
                  </div>
                  <div className="quick-pills">
                    {["0.001","0.01","0.1","1"].map(v=>(
                      <button type="button" key={v} className={`qpill ${tamt===v?"act":""}`} onClick={()=>setTamt(v)}>{v}</button>
                    ))}
                  </div>
                  <div className="order-summary-box">
                    <div className="order-summary-row"><span className="label">Market Price</span><span className="val">${(tci?.price||0).toLocaleString()}</span></div>
                    <div className="order-summary-row"><span className="label">Fee (0.1%)</span><span className="val">${tfee}</span></div>
                    <div className="order-summary-row"><span className="label">{activeTradeSide==="buy"?"Total Cost":"You Receive"}</span><span className="val">${ttot}</span></div>
                  </div>
                  <button type="button" className={`btn btn-lg btn-full ${activeTradeSide==="buy"?"btn-positive":"btn-negative"}`} onClick={doTrade} disabled={loading}>
                    {loading?<BusyText>Processing…</BusyText>:`${activeTradeSide==="buy"?"Buy":"Sell"} ${tcoin}`}
                  </button>
                  <div className="text-secondary" style={{fontSize:12.5,textAlign:"center"}}>
                    Available cash: <span className="mono" style={{fontWeight:600,color:"var(--ink)"}}>{cur(port.cashBalance)}</span>
                  </div>
                </>
              </div>

              {/* Trade chart */}
              <div className="surface-panel">
                <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12}}>
                  <div style={{display:"flex",alignItems:"center",gap:10}}>
                    <CoinIcon symbol={tcoin} size={36}/>
                    <div>
                      <div className="text-secondary" style={{fontSize:13,fontWeight:500}}>{COINS[tcoin]?.name} / USD</div>
                      <div className="kpi-value" style={{fontSize:26}}>${tlp.toLocaleString()}</div>
                      <div className={`mono ${(tci?.change24h||0)>=0?"positive":"negative"}`} style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:12.5,fontWeight:600,marginTop:2}}>
                        {(tci?.change24h||0)>=0
                          ?<ObservatoryIcons.TrendingUp size={13} aria-hidden="true"/>
                          :<ObservatoryIcons.TrendingDown size={13} aria-hidden="true"/>}
                        <span>{Math.abs(tci?.change24h||0).toFixed(2)}%</span>
                      </div>
                    </div>
                  </div>
                  <div className="seg-tabs" role="group" aria-label="Trade chart timeframe">
                    {(["1H","1D","1W","1M"] as Range[]).map(r=>(
                      <button type="button" key={r} className="seg-tab" aria-pressed={tradeRange===r} onClick={()=>setTradeRange(r)}>{r}</button>
                    ))}
                  </div>
                </div>
                <div className="chart-responsive-box" style={{blockSize:mob?170:240}}>
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <AreaChart data={tcd} margin={{top:8,right:8,left:0,bottom:0}}>
                      <defs>
                        <linearGradient id={`tg-${tcoin}-${priceDir[tcoin]?1:0}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%"  stopColor={priceDir[tcoin]?"var(--success)":"var(--error)"} stopOpacity={0.28}/>
                          <stop offset="95%" stopColor={priceDir[tcoin]?"var(--success)":"var(--error)"} stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="t" hide/><YAxis hide domain={["auto","auto"]}/><Tooltip content={CT}/>
                      <Area type="monotone" dataKey="v" stroke={priceDir[tcoin]?"var(--success)":"var(--error)"} strokeWidth={2.4} fill={`url(#tg-${tcoin}-${priceDir[tcoin]?1:0})`} dot={false} isAnimationActive={false}/>
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:12,marginTop:20,paddingTop:16,borderTop:"1px solid var(--border)"}}>
                  {([
                    ["Market Cap",coinMetrics[tcoin]?.cap||"--"],
                    ["24h Volume",coinMetrics[tcoin]?.vol||"--"],
                    ["Circulating",coinMetrics[tcoin]?.supply||"--"],
                  ] as const).map(([label,val])=>(
                    <div key={label} style={{background:"var(--bg-subtle)",border:"1px solid var(--border)",borderRadius:"var(--radius-sm)",padding:"10px 12px"}}>
                      <div className="kpi-label" style={{marginBottom:4}}>{label}</div>
                      <div className="mono" style={{fontSize:14,fontWeight:700,color:"var(--ink)"}}>{val}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          );
        })()}

        {/* ══ STOCKS ══ */}
        {page==="stocks"&&(
          <div className="workspace-content-frame product-stocks-page">
            <div className="stocks-page-heading">
              <div>
                <h2 className="section-heading">Stocks</h2>
                <p className="text-secondary" style={{fontSize:13.5}}>Live quotes for paper trading only - no brokerage execution.</p>
              </div>
              <span className="stocks-market-status"><i aria-hidden="true"/> Live market data</span>
            </div>
            <div className="surface-panel" style={{padding:"8px 14px",overflow:"hidden"}}>
              <ErrorBoundary boundaryName="stocks-live-ticker" fallback={null}>
                <LiveTickerStrip prices={prices} assets={STOCK_TICKER_ASSETS} formatPrice={cur} onSelectAsset={(sym)=>setSelStock(sym)}/>
              </ErrorBoundary>
            </div>
            <div className="stock-search-wrap">
              <ObservatoryIcons.Search size={17} aria-hidden="true" style={{color:"var(--ink-2)",flexShrink:0}}/>
              <input className="input" type="search" aria-label="Search stocks" placeholder="Search ticker or company name" value={stockSearch} onChange={e=>setStockSearch(e.target.value)}/>
            </div>

            <div className="tgrid">
              <div className="stock-card-grid">
                {Object.entries(STOCK_NAMES).filter(([sym,name])=>{
                  const q=stockSearch.trim().toLowerCase();
                  return !q||sym.toLowerCase().includes(q)||name.toLowerCase().includes(q);
                }).map(([sym,name])=>{
                  const p=prices[sym];
                  const chg=p?.change24h||0;
                  return (
                    <button type="button" key={sym} className={`stock-card ${selStock===sym?"selected":""}`} onClick={()=>setSelStock(sym)}>
                      <div className="stock-card-head">
                        <StockLogo symbol={sym} size={40} color={stockColor(sym)}/>
                        <div className="stock-card-name">
                          <div>{sym}</div>
                          <span>{name}</span>
                        </div>
                      </div>
                      {p?<>
                        <div className="stock-card-price">{cur(p.price)}</div>
                        <div className={`mono ${chg>=0?"positive":"negative"}`} style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:12,fontWeight:600}}>
                          {chg>=0
                            ?<ObservatoryIcons.TrendingUp size={12} aria-hidden="true"/>
                            :<ObservatoryIcons.TrendingDown size={12} aria-hidden="true"/>}
                          <span>{Math.abs(chg).toFixed(2)}%</span>
                        </div>
                      </>:<div className="text-secondary" style={{fontSize:12.5}}>Price not loaded yet</div>}
                    </button>
                  );
                })}
              </div>

              <div className="surface-panel order-ticket stocks-order-sticky">
                <div style={{display:"flex",alignItems:"center",gap:10}}>
                  <StockLogo symbol={selStock} size={36} color={stockColor(selStock)}/>
                  <div>
                    <div style={{fontWeight:700,color:"var(--ink)"}}>{selStock}</div>
                    <div className="text-secondary" style={{fontSize:12}}>{STOCK_NAMES[selStock]}</div>
                  </div>
                </div>
                <div className="order-tabs" role="tablist" aria-label="Stock order side">
                  {(["buy","sell"] as const).map(t=>(
                    <button type="button" role="tab" aria-selected={stockSide===t} key={t} className={`order-tab ${stockSide===t?"active":""}`} onClick={()=>{setStockSide(t);setStockAmt("");}}>
                      {t.charAt(0).toUpperCase()+t.slice(1)}
                    </button>
                  ))}
                </div>
                <div className="field-group" style={{marginBottom:0}}>
                  <label htmlFor="stock-shares-input" className="field-label">Shares</label>
                  <div className="input-affix-wrap">
                    <input id="stock-shares-input" className="input-affix-control" type="number" placeholder="0" inputMode="decimal" autoComplete="off" value={stockAmt} onChange={e=>setStockAmt(e.target.value)}/>
                    <span className="input-affix-tag">{selStock}</span>
                  </div>
                </div>
                <div className="order-summary-box">
                  <div className="order-summary-row"><span className="label">Price</span><span className="val">{prices[selStock]?.price>0?cur(prices[selStock].price):"--"}</span></div>
                  <div className="order-summary-row"><span className="label">{stockSide==="buy"?"Total Cost":"You Receive"}</span><span className="val">{prices[selStock]?.price>0?cur((parseFloat(stockAmt)||0)*prices[selStock].price):"--"}</span></div>
                </div>
                <button type="button" className={`btn btn-lg btn-full ${stockSide==="buy"?"btn-positive":"btn-negative"}`} onClick={doStockTrade} disabled={loading||!prices[selStock]}>
                  {loading?<BusyText>Processing…</BusyText>:`${stockSide==="buy"?"Buy":"Sell"} ${selStock}`}
                </button>
                <div className="text-secondary" style={{fontSize:12.5,textAlign:"center"}}>
                  Available cash: <span className="mono" style={{fontWeight:600,color:"var(--ink)"}}>{cur(port.cashBalance)}</span>
                </div>
              </div>
            </div>

            {(()=>{const stockHoldings=port.holdings.filter(h=>STOCK_NAMES[h.symbol]&&h.amount>0);
              return stockHoldings.length>0&&<div className="surface-panel">
                <div className="panel-header"><h2 className="panel-title">My Stock Holdings</h2></div>
                <div>
                  {stockHoldings.map(h=>(
                    <div key={h.symbol} className="setting-row">
                      <div style={{display:"flex",alignItems:"center",gap:10}}>
                        <StockLogo symbol={h.symbol} size={34} color={stockColor(h.symbol)}/>
                        <div>
                          <div style={{fontWeight:600,fontSize:14,color:"var(--ink)"}}>{h.symbol}</div>
                          <div className="text-secondary mono" style={{fontSize:12}}>{h.amount} shares</div>
                        </div>
                      </div>
                      <div className="mono" style={{fontWeight:700,color:"var(--ink)"}}>{cur(h.value)}</div>
                    </div>
                  ))}
                </div>
              </div>;
            })()}

            <div className="surface-panel">
              <div className="panel-header">
                <div>
                  <h2 className="panel-title">Auto-Invest</h2>
                  <p className="text-secondary" style={{fontSize:13,marginTop:2}}>
                    Automatically buy a fixed dollar amount of a stock every week. If your balance can't cover it that week, we skip it and let you know - never a partial buy.
                  </p>
                </div>
              </div>

              <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr auto",gap:12,marginBottom:20,alignItems:"end"}}>
                <div>
                  <label htmlFor="autoinvest-symbol" className="field-label" style={{marginBottom:6}}>Stock</label>
                  <select id="autoinvest-symbol" className="select" value={autoInvestSymbol} onChange={e=>setAutoInvestSymbol(e.target.value)}>
                    {Object.entries(STOCK_NAMES).map(([sym,name])=><option key={sym} value={sym}>{sym} - {name}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor="autoinvest-amount" className="field-label" style={{marginBottom:6}}>Weekly amount (min $25)</label>
                  <input id="autoinvest-amount" className="input" type="number" placeholder="25" inputMode="decimal" value={autoInvestAmt} onChange={e=>setAutoInvestAmt(e.target.value)}/>
                </div>
                <button type="button" className="btn btn-primary" style={{minBlockSize:40}} onClick={doCreateAutoInvest} disabled={autoInvestLoading}>
                  {autoInvestLoading?<BusyText>Setting up…</BusyText>:"Start Plan"}
                </button>
              </div>

              {autoInvestPlans.filter(p=>p.status!=="cancelled").length>0&&<div>
                {autoInvestPlans.filter(p=>p.status!=="cancelled").map(p=>(
                  <div key={p.id} className="setting-row">
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <StockLogo symbol={p.symbol} size={34} color={stockColor(p.symbol)}/>
                      <div>
                        <div style={{fontWeight:600,fontSize:13.5,color:"var(--ink)",display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                          <span>${p.weekly_amount}/week into {p.symbol}</span>
                          {p.status==="paused"&&<span className="status-pill status-pill-info">Paused</span>}
                        </div>
                        <div className="text-secondary mono" style={{fontSize:12}}>Next: {new Date(p.next_run_at).toLocaleDateString()}</div>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:8}}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={()=>doPauseResumeAutoInvest(p)}>{p.status==="active"?"Pause":"Resume"}</button>
                      <button type="button" className="btn btn-danger-ghost btn-sm" onClick={()=>doCancelAutoInvest(p)}>Cancel</button>
                    </div>
                  </div>
                ))}
              </div>}
            </div>
          </div>
        )}

        {/* ══ TRANSACTIONS ══ */}
        {page==="transactions"&&(()=>{
          const activeTxMode=ttype==="withdraw"?"withdraw":"deposit";
          return (
          <div className="workspace-content-frame product-transactions-page">
            <div>
              <h2 className="section-heading">Account Ledgers</h2>
              <p className="text-secondary" style={{fontSize:13.5}}>Main cash balance, connected strategy accounts, and deposits or withdrawals.</p>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
              <div className="surface-panel" style={{display:"flex",flexDirection:"column",gap:6}}>
                <span className="meta-tag" style={{alignSelf:"flex-start"}}>Main Cash Wallet</span>
                <div className="kpi-value" style={{margin:"6px 0 2px"}}>{cur(port.cashBalance)}</div>
                <div className="text-secondary" style={{fontSize:12.5}}>Used for trading, deposits &amp; withdrawals</div>
                <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:6}}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setTtype("deposit");document.getElementById("transfer-amount-input")?.focus();}}>
                    Add Funds
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={()=>nav("copy")}>
                    Signal Copier
                  </button>
                </div>
              </div>
              {myCopiers.map(c=>(
                <div key={`w-copier-${c.portfolioId}`} className="surface-panel" style={{display:"flex",flexDirection:"column",gap:6}}>
                  <span className="meta-tag" style={{alignSelf:"flex-start"}}>Signal Copier</span>
                  <div style={{fontWeight:600,marginTop:4,color:"var(--ink)"}}>{c.strategyName}</div>
                  <div className="kpi-value" style={{margin:"2px 0 2px"}}>{cur(c.totalValue)}</div>
                  <div className="text-secondary" style={{fontSize:12.5}}>Mirrored custody sub-ledger</div>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:6}}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={()=>{
                        setCopierOtpPending(null);
                        setCopierTransferAmt("");
                        setCopierTransferOpen({portfolioId:c.portfolioId,strategyName:c.strategyName,mode:"add",maxWithdraw:c.cashBalance});
                        nav("copy");
                      }}
                    >
                      Add Funds
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={()=>nav("copy")}>
                      Signal Copier
                    </button>
                  </div>
                </div>
              ))}
              {myManaged.map(m=>(
                <div key={`w-managed-${m.portfolioId}`} className="surface-panel">
                  <span className="meta-tag">Managed Account</span>
                  <div className="kpi-value" style={{margin:"10px 0 4px"}}>{cur(m.totalValue)}</div>
                  <div className="text-secondary" style={{fontSize:12.5}}>{m.allocation.length} asset{m.allocation.length===1?"":"s"}</div>
                </div>
              ))}
            </div>

            {balanceHistory.length>1&&<WalletBalanceHistoryChart points={balanceHistory} mobile={mob}/>}

            {walletAnalytics&&<div className="surface-panel">
              <div className="panel-header"><h2 className="panel-title">Wallet Analytics</h2></div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:16}}>
                {[
                  ["Total deposited",cur(walletAnalytics.totalDeposited)],
                  ["Total withdrawn",cur(walletAnalytics.totalWithdrawn)],
                  ["Net flow",cur(walletAnalytics.netFlow)],
                  ["Deposits made",String(walletAnalytics.depositCount)],
                  ["Largest deposit",cur(walletAnalytics.largestDeposit)],
                  ["Bonus earned",cur(walletAnalytics.totalBonusEarned)],
                ].map(([k,v])=>(
                  <div key={k}>
                    <div className="kpi-label">{k}</div>
                    <div className="mono" style={{fontSize:17,fontWeight:700,color:"var(--ink)",marginTop:4}}>{v}</div>
                  </div>
                ))}
              </div>
              {walletAnalytics.failedWithdrawalAttempts>0&&(
                <div className="text-secondary" style={{fontSize:12.5,marginTop:14,paddingTop:12,borderTop:"1px solid var(--border)"}}>
                  {walletAnalytics.failedWithdrawalAttempts} failed withdrawal attempt{walletAnalytics.failedWithdrawalAttempts===1?"":"s"} on record.
                </div>
              )}
            </div>}

            <div className="tgrid">
              <div className="surface-panel order-ticket stocks-order-sticky">
                <div className="order-tabs" role="tablist" aria-label="Transfer direction">
                  {(["deposit","withdraw"] as const).map(t=>(
                    <button type="button" role="tab" aria-selected={activeTxMode===t} key={t} className={`order-tab ${activeTxMode===t?"active":""}`} onClick={()=>{setTtype(t);setTamt("");}}>
                      {t.charAt(0).toUpperCase()+t.slice(1)}
                    </button>
                  ))}
                </div>
                <>
                  <div className="field-group" style={{marginBottom:0}}>
                    <label htmlFor="transfer-amount-input" className="field-label">
                      Amount (USD){activeTxMode==="deposit"&&<span className="text-secondary" style={{fontWeight:400}}> - $100 minimum</span>}
                    </label>
                    <div className="input-affix-wrap">
                      <input id="transfer-amount-input" className="input-affix-control" type="number" placeholder="0.00" inputMode="decimal" autoComplete="off" value={tamt} onChange={e=>setTamt(e.target.value)}/>
                      <span className="input-affix-tag">USD</span>
                    </div>
                  </div>
                  <div className="quick-pills">
                    {(activeTxMode==="deposit"?["100","250","500","1000"]:["50","100","500","1000"]).map(v=>(
                      <button type="button" key={v} className={`qpill ${tamt===v?"act":""}`} onClick={()=>setTamt(v)}>${v}</button>
                    ))}
                  </div>

                  {activeTxMode==="deposit"&&<>
                    <div className="field-group" style={{marginBottom:0}}>
                      <span className="field-label">Deposit method</span>
                      <div className="deposit-method-grid" role="tablist" aria-label="Deposit options">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={depositMethod==="card"}
                          className={`deposit-method-pill ${depositMethod==="card"?"act":""}`}
                          onClick={()=>{setDepositMethod("card");setDepositReference("");setConnectedWallet("");}}
                        >
                          <ObservatoryIcons.CreditCard size={15} aria-hidden="true"/>
                          <span>Deposit with Card</span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={depositMethod==="crypto"}
                          className={`deposit-method-pill ${depositMethod==="crypto"?"act":""}`}
                          onClick={()=>{setDepositMethod("crypto");setDepositReference("");}}
                        >
                          <ObservatoryIcons.Wallet size={15} aria-hidden="true"/>
                          <span>Deposit with Crypto</span>
                        </button>
                      </div>
                    </div>

                    {depositMethod==="card"&&(
                      <div className="card-deposit-shell">
                        <div className="virtual-card-preview" aria-hidden="true">
                          <div className="virtual-card-top">
                            <span className="virtual-card-brand">{detectCardBrand(cardNumber)}</span>
                            <ObservatoryIcons.Lock size={14}/>
                          </div>
                          <div className="virtual-card-num mono">{getMaskedCardPreview(cardNumber)}</div>
                          <div className="virtual-card-bottom">
                            <div>
                              <div className="virtual-card-lbl">Cardholder</div>
                              <div className="virtual-card-val">{cardholderName||user?.name||"FULL NAME"}</div>
                            </div>
                            <div>
                              <div className="virtual-card-lbl">Expires</div>
                              <div className="virtual-card-val mono">{cardExpiry||"MM/YY"}</div>
                            </div>
                          </div>
                        </div>

                        <div className="card-form-fields">
                          <div className="field-group">
                            <label htmlFor="cc-name" className="field-label">Cardholder Name</label>
                            <input
                              id="cc-name"
                              name="cc-name"
                              type="text"
                              autoComplete="cc-name"
                              className="input"
                              placeholder="Name printed on card"
                              value={cardholderName}
                              onChange={e=>setCardholderName(e.target.value)}
                            />
                          </div>

                          <div className="field-group">
                            <label htmlFor="cc-number" className="field-label">Card Number</label>
                            <input
                              id="cc-number"
                              name="cc-number"
                              type="text"
                              inputMode="numeric"
                              autoComplete="cc-number"
                              className="input mono"
                              placeholder="4242 4242 4242 4242"
                              value={cardNumber}
                              onChange={e=>setCardNumber(formatCardNumberInput(e.target.value))}
                            />
                          </div>

                          <div className="card-row-2">
                            <div className="field-group">
                              <label htmlFor="cc-exp" className="field-label">Expiration Date</label>
                              <div className="field-hint" style={{marginBottom:4}}>Format: MM/YY</div>
                              <input
                                id="cc-exp"
                                name="cc-exp"
                                type="text"
                                inputMode="numeric"
                                autoComplete="cc-exp"
                                className="input mono"
                                placeholder="MM/YY"
                                value={cardExpiry}
                                onChange={e=>setCardExpiry(formatCardExpiryInput(e.target.value))}
                              />
                            </div>
                            <div className="field-group">
                              <label htmlFor="cc-csc" className="field-label">Security Code (CVV)</label>
                              <div className="field-hint" style={{marginBottom:4}}>Validated once, never stored</div>
                              <input
                                id="cc-csc"
                                name="cc-csc"
                                type="text"
                                inputMode="numeric"
                                autoComplete="cc-csc"
                                maxLength={4}
                                className="input mono"
                                placeholder="123"
                                value={cardCvv}
                                onChange={e=>setCardCvv(e.target.value.replace(/\D/g,"").slice(0,4))}
                              />
                            </div>
                          </div>

                          <div className="field-group">
                            <label htmlFor="cc-bill-addr" className="field-label">Billing Street Address</label>
                            <input
                              id="cc-bill-addr"
                              name="street-address"
                              type="text"
                              autoComplete="street-address"
                              className="input"
                              placeholder="Street and apartment / suite"
                              value={billingAddress}
                              onChange={e=>setBillingAddress(e.target.value)}
                            />
                          </div>

                          <div className="card-row-3">
                            <div className="field-group">
                              <label htmlFor="cc-bill-city" className="field-label">City</label>
                              <input
                                id="cc-bill-city"
                                name="address-level2"
                                type="text"
                                autoComplete="address-level2"
                                className="input"
                                value={billingCity}
                                onChange={e=>setBillingCity(e.target.value)}
                              />
                            </div>
                            <div className="field-group">
                              <label htmlFor="cc-bill-state" className="field-label">State / Region</label>
                              <input
                                id="cc-bill-state"
                                name="address-level1"
                                type="text"
                                autoComplete="address-level1"
                                className="input"
                                value={billingState}
                                onChange={e=>setBillingState(e.target.value)}
                              />
                            </div>
                            <div className="field-group">
                              <label htmlFor="cc-bill-zip" className="field-label">Postal / ZIP</label>
                              <input
                                id="cc-bill-zip"
                                name="postal-code"
                                type="text"
                                autoComplete="postal-code"
                                className="input mono"
                                value={billingZip}
                                onChange={e=>setBillingZip(e.target.value)}
                              />
                            </div>
                          </div>

                          <div className="field-group">
                            <label htmlFor="cc-bill-country" className="field-label">Billing Country</label>
                            <input
                              id="cc-bill-country"
                              name="country-name"
                              type="text"
                              autoComplete="country-name"
                              className="input"
                              value={billingCountry}
                              onChange={e=>setBillingCountry(e.target.value)}
                            />
                          </div>

                          <div className="card-pci-note">
                            <ObservatoryIcons.ShieldCheck size={14} aria-hidden="true"/>
                            <span>Your card details are sent securely for deposit review, and your CVV is never saved.</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {depositMethod==="crypto"&&(
                      <div className="crypto-deposit-shell">
                        {(!depositMethods.crypto?.coins||depositMethods.crypto.coins.length===0)?(
                          <div className="wave-alert">
                            <ObservatoryIcons.AlertTriangle size={15} aria-hidden="true"/>
                            <span>Crypto deposit wallets aren't available yet. Use <b>Deposit with Card</b> or reach out to Support.</span>
                          </div>
                        ):(()=>{
                          const allCoins=depositMethods.crypto!.coins;
                          const q=cryptoSearch.trim().toLowerCase();
                          const filteredCoins=q
                            ?allCoins.filter(c=>
                              c.symbol.toLowerCase().includes(q)||
                              c.name.toLowerCase().includes(q)||
                              c.network.toLowerCase().includes(q)||
                              (c.key||"").toLowerCase().includes(q)
                            )
                            :allCoins;
                          const activeChannels=allCoins.filter(c=>(c.key||c.symbol)===depositCoin);
                          const shownChannels=activeChannels.length?activeChannels:filteredCoins.slice(0,1);
                          return (<>
                          <div className="field-group" style={{marginBottom:8}}>
                            <label htmlFor="crypto-deposit-search" className="field-label">
                              Select Asset &amp; Network ({allCoins.length} supported)
                            </label>
                            <input
                              id="crypto-deposit-search"
                              type="search"
                              className="input"
                              placeholder="Search across coins & chains (BTC, ETH, USDT, SOL, TRC-20…)"
                              value={cryptoSearch}
                              onChange={e=>setCryptoSearch(e.target.value)}
                            />
                          </div>
                          <div
                            className="quick-pills"
                            style={{
                              maxBlockSize:168,
                              overflowY:"auto",
                              overflowX:"clip",
                              padding:6,
                              marginBottom:12,
                              borderRadius:"var(--radius-sm)",
                              border:"1px solid var(--border)",
                              backgroundColor:"var(--surface)",
                            }}
                          >
                            {filteredCoins.length===0?(
                              <span className="text-secondary" style={{fontSize:12,padding:"4px 6px"}}>
                                No coins or chains match &ldquo;{cryptoSearch}&rdquo;.
                              </span>
                            ):filteredCoins.map(c=>{
                              const key=c.key||c.symbol;
                              return (
                                <button type="button" key={key} className={`qpill ${depositCoin===key?"act":""}`} style={{display:"inline-flex",alignItems:"center",gap:6,maxInlineSize:"100%"}} onClick={()=>setDepositCoin(key)}>
                                  <AssetIcon symbol={c.symbol} size={15} assetType="crypto"/>
                                  <span>{c.symbol} · {c.network}</span>
                                </button>
                              );
                            })}
                          </div>
                          {shownChannels.map(c=>{
                            const estUsd=parseFloat(tamt)||0;
                            const spot=c.symbol==="USDT"||c.symbol==="USDC"?1:(prices[c.symbol]?.price||0);
                            const estQty=estUsd>0&&spot>0?(estUsd/spot):0;
                            const poolCount=Number(depositMethods.crypto?.poolCount||0);
                            const totalSlots=Math.max(1,poolCount||Number(c.addresses?.length||1));
                            const rawIdx=poolCount>0
                              ?Number(depositMethods.crypto?.activeSlotIndex??0)
                              :Number(depositMethods.crypto?.cycleCursor??0)%totalSlots;
                            const slotNum=rawIdx+1;
                            return (
                              <div key={c.key||c.symbol} className="crypto-channel-card">
                                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap",marginBottom:10}}>
                                  <span className="status-pill status-pill-info" style={{whiteSpace:"normal"}}>
                                    Address {slotNum} of {totalSlots} · Credits directly to your USD balance
                                  </span>
                                  <button type="button" className="btn btn-secondary btn-sm" disabled={rotatingAddress} onClick={rotateDepositAddress}>
                                    <ObservatoryIcons.RefreshCw size={12} aria-hidden="true"/>
                                    <span>{rotatingAddress?"Rotating…":"Rotate Next Address"}</span>
                                  </button>
                                </div>
                                <div className="crypto-qr-wrap">
                                  {c.qrDataUrl&&<img src={c.qrDataUrl} width={112} height={112} loading="lazy" decoding="async" alt={`${c.symbol} deposit QR`} className="crypto-qr-img"/>}
                                  <div className="crypto-qr-meta">
                                    <div className="kpi-label">{c.name} ({c.network})</div>
                                    <div className="crypto-address-row">
                                      <span className="mono" style={{fontWeight:700,overflowWrap:"anywhere",fontSize:12,color:"var(--ink)"}}>{c.address}</span>
                                      <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{navigator.clipboard?.writeText(c.address);toast2("Deposit address copied");}}>
                                        <ObservatoryIcons.Copy size={12} aria-hidden="true"/>
                                        <span>Copy</span>
                                      </button>
                                    </div>
                                    {estQty>0&&(
                                      <div className="text-secondary mono" style={{fontSize:11.5}}>
                                        Estimated send: ~{estQty.toFixed(c.symbol==="USDT"||c.symbol==="USDC"?2:6)} {c.symbol}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          <button type="button" className="btn btn-secondary btn-full" style={{marginBottom:10}} onClick={doConnectWallet} disabled={walletConnecting}>
                            {walletConnecting?"Connecting…":connectedWallet?`Connected: ${connectedWallet.slice(0,6)}…${connectedWallet.slice(-4)}`:"Attach Web3 Wallet (Optional)"}
                          </button>
                          <div className="field-group" style={{marginBottom:10}}>
                            <label htmlFor="crypto-sender-addr" className="field-label">Sender Wallet Address (Optional)</label>
                            <input id="crypto-sender-addr" className="input mono" placeholder="Your sending wallet address" value={senderWalletInput} onChange={e=>setSenderWalletInput(e.target.value)}/>
                          </div>
                          <div className="field-group" style={{marginBottom:4}}>
                            <label htmlFor="crypto-tx-hash" className="field-label">Transaction Hash / TXID</label>
                            <input id="crypto-tx-hash" className="input mono" placeholder="Paste blockchain TXID after sending" value={depositReference} onChange={e=>setDepositReference(e.target.value)}/>
                          </div>
                          </>);
                        })()}
                      </div>
                    )}
                  </>}

                  {activeTxMode==="withdraw"&&<>
                    <div className="order-summary-box">
                      <div className="order-summary-row"><span className="label">Fee (0.5%)</span><span className="val">${tamt?(parseFloat(tamt)*0.005).toFixed(2):"0.00"}</span></div>
                      <div className="order-summary-row"><span className="label">You'll be charged</span><span className="val">${tamt?(parseFloat(tamt)*1.005).toFixed(2):"0.00"}</span></div>
                    </div>
                    <div className="withdraw-hold-notice">
                      <ObservatoryIcons.Clock size={14} aria-hidden="true"/>
                      <span><strong>24-Hour Safety Hold:</strong> Every confirmed withdrawal is held for 24 hours before release to keep your funds safe.</span>
                    </div>
                  </>}
                  {activeTxMode==="withdraw"&&<Turnstile resetTrigger={withdrawTurnstileResetTrigger} onVerify={setWithdrawTurnstileToken} onError={()=>setWithdrawTurnstileToken("")}/>}
                  <button type="button" className={`btn btn-lg btn-full ${activeTxMode==="deposit"?"btn-positive":"btn-negative"}`} onClick={doTrade} disabled={loading}>
                    {loading?<BusyText>Processing…</BusyText>:`${activeTxMode==="deposit"?"Deposit":"Withdraw"}`}
                  </button>
                  <div className="text-secondary" style={{fontSize:12.5,textAlign:"center"}}>
                    Available cash: <span className="mono" style={{fontWeight:600,color:"var(--ink)"}}>{cur(port.cashBalance)}</span>
                  </div>
                  {activeTxMode==="withdraw"&&tierInfo&&tierInfo.lockedBonus>0&&(
                    <div className="text-secondary" style={{fontSize:12,display:"flex",alignItems:"center",gap:6}}>
                      <ObservatoryIcons.Lock size={13} aria-hidden="true"/>
                      <span>{cur(tierInfo.lockedBonus)} of this is locked bonus funds, not yet withdrawable.</span>
                    </div>
                  )}
                </>
              </div>

              <div className="surface-panel-flush">
                <div className="panel-header">
                  <h2 className="panel-title">Deposits &amp; Withdrawals</h2>
                </div>
                <div className="responsive-filter-bar" style={{padding:mob?"12px 14px":"12px 20px"}}>
                  <div className="responsive-filter-search">
                    <label htmlFor="tx-search-input" className="visually-hidden">Search deposits and withdrawals</label>
                    <input id="tx-search-input" type="search" className="input" placeholder="Search reference or amount…" value={txSearch} onChange={e=>{setTxSearch(e.target.value);setTxPage(1);}}/>
                  </div>
                  <div className="responsive-filter-field">
                    <select className="select" aria-label="Filter transfer type" value={txTypeFilter} onChange={e=>{setTxTypeFilter(e.target.value as any);setTxPage(1);}}>
                      <option value="all">All types</option>
                      <option value="deposit">Deposits</option>
                      <option value="withdraw">Withdrawals</option>
                    </select>
                  </div>
                  <div className="responsive-filter-field">
                    <input type="date" className="input" aria-label="From date" value={txDateFrom} onChange={e=>{setTxDateFrom(e.target.value);setTxPage(1);}}/>
                  </div>
                  <div className="responsive-filter-field">
                    <input type="date" className="input" aria-label="To date" value={txDateTo} onChange={e=>{setTxDateTo(e.target.value);setTxPage(1);}}/>
                  </div>
                  <div className="responsive-filter-field">
                    <select className="select" aria-label="Sort transactions" value={txSort} onChange={e=>setTxSort(e.target.value as any)}>
                      <option value="date_desc">Newest first</option>
                      <option value="date_asc">Oldest first</option>
                      <option value="amount_desc">Amount: high to low</option>
                      <option value="amount_asc">Amount: low to high</option>
                    </select>
                  </div>
                  {(txSearch||txTypeFilter!=="all"||txDateFrom||txDateTo)&&(
                    <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{setTxSearch("");setTxTypeFilter("all");setTxDateFrom("");setTxDateTo("");setTxPage(1);}}>
                      Clear
                    </button>
                  )}
                </div>

                {(()=>{
                  let dw=txs.filter(tx=>tx.type==="deposit"||tx.type==="withdraw");
                  if(txTypeFilter!=="all") dw=dw.filter(tx=>tx.type===txTypeFilter);
                  if(txDateFrom) dw=dw.filter(tx=>new Date(tx.created_at).toISOString().slice(0,10)>=txDateFrom);
                  if(txDateTo) dw=dw.filter(tx=>new Date(tx.created_at).toISOString().slice(0,10)<=txDateTo);
                  const q=txSearch.trim().toLowerCase();
                  if(q) dw=dw.filter(tx=>(tx.reference_id||"").toLowerCase().includes(q)||String(tx.total||"").includes(q));
                  dw=[...dw].sort((a,b)=>{
                    if(txSort==="date_desc") return (b.created_at||"").localeCompare(a.created_at||"");
                    if(txSort==="date_asc")  return (a.created_at||"").localeCompare(b.created_at||"");
                    if(txSort==="amount_desc") return (b.total||0)-(a.total||0);
                    return (a.total||0)-(b.total||0);
                  });
                  const totalPages=Math.max(1,Math.ceil(dw.length/TX_PAGE_SIZE));
                  const pageSafe=Math.min(txPage,totalPages);
                  const pageRows=dw.slice((pageSafe-1)*TX_PAGE_SIZE,pageSafe*TX_PAGE_SIZE);
                  const exportCsv=()=>{
                    const header="Type,Amount,Fee,Reference,Date,Status\n";
                    const rows=dw.map(tx=>[tx.type,(tx.total||0).toFixed(2),"",tx.reference_id||"",tx.created_at||"",tx.status].map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
                    const blob=new Blob([header+rows],{type:"text/csv"});
                    const url=URL.createObjectURL(blob);
                    const a=document.createElement("a");a.href=url;a.download="wave-transactions.csv";a.click();URL.revokeObjectURL(url);
                  };
                  return dw.length===0?(
                    <div style={{padding:20}}>
                      <EmptyState compact title="No transfers match your filters" description="Submit a deposit or withdrawal request, or reset your active filters."/>
                    </div>
                  ):<>
                    <div style={{padding:"10px 16px",display:"flex",justifyContent:"flex-end",borderBottom:"1px solid var(--border)"}}>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
                        <ObservatoryIcons.Download size={13} aria-hidden="true"/>
                        <span>Export CSV ({dw.length})</span>
                      </button>
                    </div>
                    <div className="table-wrapper" tabIndex={0} role="region" aria-label="Deposits and withdrawals ledger">
                      <table className="wave-table wave-table-responsive">
                        <caption>Deposits and withdrawals history</caption>
                        <thead><tr><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Reference</th><th scope="col">Date</th><th scope="col">Status</th></tr></thead>
                        <tbody>{pageRows.map(tx=>(
                          <tr key={tx.id} data-clickable="true" onClick={()=>setTxDetail(tx)}>
                            <th scope="row" data-label="Type">
                              <span className={`status-pill ${tx.type==="deposit"?"status-pill-info":""}`} style={{textTransform:"capitalize"}}>{tx.type}</span>
                            </th>
                            <td data-label="Amount" className={`mono ${tx.type==="withdraw"?"negative":"positive"}`} style={{fontWeight:700}}>
                              {tx.type==="withdraw"?"-":"+"}{cur(tx.total||0)}
                            </td>
                            <td data-label="Reference" className="mono text-secondary" style={{fontSize:12}}>{tx.reference_id||"--"}</td>
                            <td data-label="Date" className="mono text-secondary" style={{fontSize:12}}>{(tx.created_at||"").slice(0,10)}</td>
                            <td data-label="Status">
                              <span className={txStatusBadge(tx.status).cls}>{txStatusBadge(tx.status).icon} · {tx.status}</span>
                              {tx.type==="withdraw"&&tx.status==="awaiting_review"&&tx.release_eligible_at&&(()=>{
                                const rawHold=String(tx.release_eligible_at).trim().replace(" ","T");
                                const isoHold=/(?:Z|[+-]\d{2}:\d{2})$/i.test(rawHold)?rawHold:`${rawHold}Z`;
                                const msLeft=new Date(isoHold).getTime()-(Date.now()+holdTick*0);
                                if(!Number.isFinite(msLeft)||msLeft<=0) return <div className="positive" style={{fontSize:11,marginTop:3}}>24h hold cleared</div>;
                                const hrs=Math.floor(msLeft/3600000), mins=Math.floor((msLeft%3600000)/60000);
                                return <div className="text-secondary tabular-nums" style={{fontSize:11,marginTop:3}}>24h Hold: {hrs}h {mins}m left</div>;
                              })()}
                            </td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <div className="pagination-bar">
                      <span className="text-secondary mono" style={{fontSize:12}}>Page {pageSafe} of {totalPages} · {dw.length} total</span>
                      <div style={{display:"flex",gap:6}}>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={pageSafe<=1} onClick={()=>setTxPage(p=>Math.max(1,p-1))}>Prev</button>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={pageSafe>=totalPages} onClick={()=>setTxPage(p=>Math.min(totalPages,p+1))}>Next</button>
                      </div>
                    </div>
                  </>;
                })()}
              </div>
            </div>

            <Modal open={!!txDetail} onClose={()=>setTxDetail(null)} title="Transaction receipt">
              {txDetail&&<div style={{fontSize:13.5}}>
                <div style={{textAlign:"center",padding:"8px 0 18px",borderBottom:"1px dashed var(--border)",marginBottom:16}}>
                  <div className="kpi-label">{txDetail.type}</div>
                  <div className={`mono ${txDetail.type==="withdraw"?"negative":"positive"}`} style={{fontSize:28,fontWeight:700,margin:"6px 0"}}>
                    {txDetail.type==="withdraw"?"-":"+"}{cur(txDetail.total||0)}
                  </div>
                  <span className={txStatusBadge(txDetail.status).cls}>{txStatusBadge(txDetail.status).icon} · {txDetail.status}</span>
                </div>
                {[["Reference",txDetail.reference_id||"--"],["Date",new Date(txDetail.created_at).toLocaleString()],["Type",txDetail.type],["Amount",cur(txDetail.amount||0)],...(txDetail.fee?[["Fee",cur(txDetail.fee)]]:[]),["Total",cur(txDetail.total||0)]].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--border)"}}>
                    <span className="text-secondary">{k}</span><span className="mono" style={{fontWeight:600,color:"var(--ink)"}}>{v}</span>
                  </div>
                ))}
              </div>}
            </Modal>

            <Modal open={!!depositReceipt} onClose={()=>setDepositReceipt(null)} title="Deposit submitted">
              {depositReceipt&&<div style={{fontSize:13.5}}>
                <div style={{textAlign:"center",padding:"8px 0 18px",borderBottom:"1px dashed var(--border)",marginBottom:16}}>
                  <div style={{display:"flex",justifyContent:"center",marginBottom:8,color:"var(--warning)"}}><ObservatoryIcons.Clock size={28} aria-hidden="true"/></div>
                  <div className="kpi-label">Sent for admin review</div>
                  <div className="mono" style={{fontSize:28,fontWeight:700,margin:"6px 0",color:"var(--ink)"}}>{cur(depositReceipt.amount)}</div>
                  <span className="status-pill status-pill-warn">Pending review</span>
                </div>
                <div className="kpi-label" style={{marginBottom:6}}>Account</div>
                <div style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0 14px"}}>
                  <AvatarDisplay avatarUrl={user.avatarUrl} initials={user.initials} size={36} fontSize={13}/>
                  <div><div style={{fontWeight:600,color:"var(--ink)"}}>{user?.name}</div><div className="text-secondary" style={{fontSize:12}}>{user?.email}</div></div>
                </div>
                {[["Request ID",`#${depositReceipt.requestId}`],["Submitted",new Date(depositReceipt.timestamp).toLocaleString()],["Amount",cur(depositReceipt.amount)]].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--border)"}}>
                    <span className="text-secondary">{k}</span><span className={k==="Request ID"?"mono":undefined} style={{fontWeight:600,color:"var(--ink)"}}>{v}</span>
                  </div>
                ))}
                <div className="text-secondary" style={{fontSize:12,textAlign:"center",marginTop:16}}>Your balance updates once an admin approves this deposit.</div>
              </div>}
            </Modal>
          </div>
          );
        })()}

        {(page==="invest"||page==="copy"||page==="managed")&&(
          <div className="workspace-content-frame product-services-page">
            {page==="invest"&&<>
              <div className="service-intro-band">
                <span className="meta-tag">Wave Wealth</span>
                <h2 style={{fontFamily:"var(--font-display)",fontSize:"clamp(1.5rem, 1.2rem + 1vw, 2.15rem)",fontWeight:700,letterSpacing:"-0.02em",lineHeight:1.15,color:"var(--ink)"}}>
                  Invest automatically. Grow consistently.
                </h2>
                <p className="text-secondary" style={{fontSize:14,lineHeight:1.6,maxWidth:600}}>
                  Pick a tier, choose how much and how often, then let Wave build your investment habit.
                </p>
                <button type="button" className="btn btn-primary" onClick={()=>document.getElementById("auto-invest")?.scrollIntoView({behavior:"smooth"})}>
                  Set up auto-invest
                </button>
              </div>

              <div id="auto-invest" className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Your auto-invest plan</h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>You can pause or change this anytime.</div>
                  </div>
                  <span className="status-pill status-pill-ok">No setup fee</span>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginBottom:18}}>
                  {[
                    ["Starter","$250 / month","A simple mix of global ETFs and bonds."],
                    ["Balanced","$500 / month","A diversified core with equities, ETFs and crypto."],
                    ["Growth","$1,500 / month","Higher-growth allocation for long-term builders."],
                  ].map(x=>(
                    <button
                      type="button"
                      key={x[0]}
                      onClick={()=>{setAutoTier(x[0]);setAutoAmount(x[1].split(" ")[0].slice(1).replace(/[^0-9.]/g,""));}}
                      style={{
                        textAlign:"start",
                        padding:16,
                        borderRadius:"var(--radius-md)",
                        border:`1px solid ${autoTier===x[0]?"var(--accent)":"var(--border)"}`,
                        background:autoTier===x[0]?"var(--accent-soft)":"var(--bg-subtle)",
                        color:"var(--ink)",
                      }}
                    >
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}>
                        <b>{x[0]}</b>
                        {autoTier===x[0]&&<span className="status-pill status-pill-info">Selected</span>}
                      </div>
                      <div className="mono" style={{fontSize:13.5,fontWeight:700,marginBottom:6}}>{x[1]}</div>
                      <div className="text-secondary" style={{fontSize:12.5,lineHeight:1.45}}>{x[2]}</div>
                    </button>
                  ))}
                </div>
                <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr 1.2fr",gap:12,alignItems:"end"}}>
                  <div>
                    <label htmlFor="invest-contrib-amt" className="field-label" style={{marginBottom:6}}>Contribution</label>
                    <div className="input-affix-wrap">
                      <input id="invest-contrib-amt" className="input-affix-control" type="number" min="25" value={autoAmount} onChange={e=>setAutoAmount(e.target.value)}/>
                      <span className="input-affix-tag">USD</span>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="invest-contrib-freq" className="field-label" style={{marginBottom:6}}>Frequency</label>
                    <select id="invest-contrib-freq" className="select" value={autoFrequency} onChange={e=>setAutoFrequency(e.target.value)}>
                      <option>Weekly</option>
                      <option>Bi-weekly</option>
                      <option>Monthly</option>
                    </select>
                  </div>
                  <button type="button" className="btn btn-primary btn-lg" onClick={handleAutoInvestActivation}>Activate plan</button>
                </div>
              </div>

              <div className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Your Investment Plans</h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>Manage active or paused investment plans, or redeem back to main cash.</div>
                  </div>
                  <span className="meta-tag">{investmentPlans.filter(p=>p.status!=="cancelled"&&p.status!=="redeemed").length} Active / Paused</span>
                </div>
                {investmentPlansLoading?(
                  <PanelLoading rows={2} label="Loading investment plans"/>
                ):investmentPlans.length===0?(
                  <EmptyState compact title="No investment plans yet" description="Choose Starter ($250), Balanced ($500), or Growth ($1,500) above and activate a plan."/>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    {investmentPlans.map(plan=>{
                      const amt=Number(plan.amount??0);
                      const st=String(plan.status||"active").toLowerCase();
                      const isDone=st==="cancelled"||st==="redeemed";
                      const isPaused=st==="paused";
                      const busy=investmentBusyId===plan.id;
                      return (
                        <div key={plan.id} className="setting-row" style={{flexWrap:"wrap",gap:10}}>
                          <div style={{minInlineSize:0}}>
                            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                              <b style={{color:"var(--ink)",fontSize:14}}>{plan.planName||`${plan.tier||"Investment"} plan`}</b>
                              <span className={`status-pill ${isDone?"badge-gray":isPaused?"status-pill-warn":"status-pill-ok"}`}>
                                {isDone?"Redeemed":isPaused?"Paused":"Active"}
                              </span>
                            </div>
                            <div className="text-secondary mono" style={{fontSize:12,marginTop:3}}>
                              {cur(amt)} · {plan.frequency||"Monthly"}
                              {plan.nextRunAt?` · Next: ${new Date(plan.nextRunAt).toLocaleDateString()}`:""}
                            </div>
                          </div>
                          {!isDone&&(
                            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={busy}
                                onClick={()=>handleUpdateInvestmentPlan(plan,isPaused?"resume":"pause")}
                              >
                                {isPaused?"Resume":"Pause"}
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-ghost btn-sm"
                                disabled={busy}
                                onClick={()=>handleUpdateInvestmentPlan(plan,"cancel")}
                              >
                                Redeem &amp; Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="surface-panel-flush">
                <div className="panel-header">
                  <span className="panel-title">Live market pulse</span>
                  <span className="status-pill status-pill-ok">Live pricing</span>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))"}}>
                  {Object.keys(COINS).map(s=>{const p=prices[s],up=(p?.change24h||0)>=0;return (
                    <button type="button" key={s} onClick={()=>openCoin(s)} style={{textAlign:"start",padding:"16px 18px",borderInlineEnd:"1px solid var(--border)",borderBlockEnd:"1px solid var(--border)",color:"inherit",transition:"background-color var(--duration-fast) var(--ease-standard)"}}>
                      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}>
                        <AssetIcon symbol={s} size={24} assetType="crypto"/>
                        <b className="mono" style={{fontSize:12,color:"var(--ink-2)"}}>{s}/USD</b>
                      </div>
                      <div className="mono" style={{fontSize:16,fontWeight:700,color:"var(--ink)",margin:"4px 0"}}>{cur(p?.price||0)}</div>
                      <span className={`mono ${up?"positive":"negative"}`} style={{fontSize:11.5,fontWeight:600}}>{up?"+":""}{(p?.change24h||0).toFixed(2)}% · Live spot</span>
                    </button>
                  );})}
                </div>
              </div>

              <div>
                <h2 className="section-heading" style={{marginBottom:12}}>Featured investment plans</h2>
                <div className="grid-3-col">
                  {[
                    ["Foundation","$250","Conservative","Diversified income, bonds & global ETFs."],
                    ["Momentum","$1,000","Balanced","Growth-focused stocks, crypto & alternatives."],
                    ["Legacy","$10,000","Growth","Bespoke multi-asset strategy with advisor access."],
                  ].map((x,idx)=>(
                    <div key={x[0]} className="surface-panel" style={{display:"flex",flexDirection:"column",gap:10}}>
                      <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center"}}>
                        <span className="meta-tag">Plan 0{idx+1}</span>
                        <span className="meta-tag">{x[2]}</span>
                      </div>
                      <b style={{fontSize:17,color:"var(--ink)"}}>{x[0]}</b>
                      <p className="text-secondary" style={{fontSize:13.5,lineHeight:1.5,flex:1}}>{x[3]}</p>
                      <div className="mono" style={{fontSize:13.5,fontWeight:700,color:"var(--ink)"}}>Minimum {x[1]}</div>
                      <button type="button" className="btn btn-primary btn-full" onClick={()=>chargeCashBalance(`${x[0]} plan`, FEATURED_PLAN_PRICES[x[0]] || 0)}>Choose plan</button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h2 className="section-heading" style={{marginBottom:12}}>Investment categories</h2>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(165px,1fr))",gap:10}}>
                  {["Stocks","ETFs","Mutual Funds","Bonds & Commodities","Options International","Precious Metals","Crypto","DeFi","NFTs","Real Estate","Oil & Gas","Renewable Energy","Web3","Medical Cannabis","Loans & Grants","Financial Planning","Retirement Planning"].map(x=>{
                    const selected=investmentInterests.includes(x);
                    return (
                    <button
                      type="button"
                      key={x}
                      aria-pressed={selected}
                      className="holding-plate"
                      onClick={async()=>{
                        try{
                          const d=await api.patch("/account/preferences",{toggleInterest:x});
                          if(Array.isArray(d?.investmentInterests)) setInvestmentInterests(d.investmentInterests);
                          toast2(selected?`Removed ${x} from your interests.`:`${x} saved to your interests.`);
                        }catch(e:any){toast2(e.message||"Could not save interest.","⚠",false);}
                      }}
                      style={{
                        fontSize:13.5,
                        fontWeight:600,
                        color:selected?"var(--accent-text)":"var(--ink)",
                        borderColor:selected?"var(--accent-border)":"var(--border)",
                        backgroundColor:selected?"var(--accent-soft)":undefined,
                      }}
                    >
                      <span>{x}</span>
                      {selected
                        ?<ObservatoryIcons.Check size={14} aria-hidden="true" style={{color:"var(--accent-text)"}}/>
                        :<ObservatoryIcons.Plus size={14} aria-hidden="true" style={{color:"var(--ink-2)"}}/>}
                    </button>
                  );})}
                </div>
              </div>
            </>}

            {page==="copy"&&<>
              <div className="service-intro-band">
                <span className="meta-tag">Signal Copier</span>
                <h2 style={{fontFamily:"var(--font-display)",fontSize:"clamp(1.45rem, 1.15rem + 0.9vw, 1.95rem)",fontWeight:700,color:"var(--ink)"}}>
                  Copy strategies. Stay in control.
                </h2>
                <p className="text-secondary" style={{fontSize:14,lineHeight:1.55}}>
                  Mirror admin-managed strategies proportionally into your own account - every trade recorded here settles live.
                </p>
              </div>

              {copierLoading?<div className="surface-panel"><PanelLoading rows={3} label="Loading copier portfolio"/></div>:<>
                {strategies.filter(s=>!myCopiers.some(c=>c.strategyId===s.id)).length>0&&(
                  <div className="surface-panel">
                    <div className="panel-header" style={{flexWrap:"wrap",gap:10}}>
                      <h2 className="panel-title">Available strategies</h2>
                      <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
                        <input
                          type="search"
                          className="input"
                          style={{maxInlineSize:210,paddingBlock:6}}
                          placeholder="Search strategies…"
                          aria-label="Search strategies"
                          value={strategySearch}
                          onChange={e=>setStrategySearch(e.target.value)}
                        />
                        <div className="seg-tabs" role="group" aria-label="Filter strategies">
                          {(["all","following","Conservative","Balanced","Growth"] as const).map(f=>(
                            <button
                              key={f}
                              type="button"
                              className={`seg-tab ${strategyFilter===f?"active":""}`}
                              aria-pressed={strategyFilter===f}
                              onClick={()=>setStrategyFilter(f)}
                            >
                              {f==="all"?"All":f==="following"?"Following":f}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(275px,1fr))",gap:14}}>
                      {strategies
                        .filter(s=>!myCopiers.some(c=>c.strategyId===s.id))
                        .filter(s=>strategyFilter==="all"?true:strategyFilter==="following"?Boolean(s.isFollowing):(s.riskLevel||"Balanced")===strategyFilter)
                        .filter(s=>{
                          const q=strategySearch.trim().toLowerCase();
                          if(!q) return true;
                          return s.name.toLowerCase().includes(q)||(s.description||"").toLowerCase().includes(q)||(s.assetFocus||"").toLowerCase().includes(q)||(s.traderHandle||"").toLowerCase().includes(q);
                        })
                        .map(s=>{
                        const showSignals=Boolean(expandedStrategySignals[s.id]);
                        const initials=s.name.trim().split(/\s+/).map(w=>w[0]||"").slice(0,2).join("").toUpperCase()||"ST";
                        const hasTrades=Number(s.tradeCount||0)>0;
                        return (
                        <div key={s.id} className="strategy-card-liquid">
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10}}>
                            <button
                              type="button"
                              onClick={()=>openStrategyProfile(s.id)}
                              style={{display:"flex",alignItems:"center",gap:10,minInlineSize:0,background:"transparent",border:0,padding:0,textAlign:"start",cursor:"pointer"}}
                            >
                              <div className="strategy-avatar-chip" aria-hidden="true">
                                {s.avatarUrl?<img src={s.avatarUrl} width={40} height={40} loading="lazy" decoding="async" alt=""/>:initials}
                              </div>
                              <div style={{minInlineSize:0}}>
                                <b style={{color:"var(--ink)",fontSize:15,display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</b>
                                <div className="text-secondary mono" style={{fontSize:11.5}}>
                                  {s.traderHandle?`@${s.traderHandle.replace(/^@/,"")}`:`${Number(s.tradeCount||0)} trade${Number(s.tradeCount||0)===1?"":"s"} logged`}
                                </div>
                              </div>
                            </button>
                            <div style={{display:"flex",gap:6,flexWrap:"wrap",justifyContent:"flex-end"}}>
                              {s.riskLevel&&<span className="status-pill status-pill-info">{s.riskLevel}</span>}
                            </div>
                          </div>
                          <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                            {s.autoTradeEnabled&&<span className="status-pill status-pill-ok">Auto-Trade ({s.autoIntervalMinutes||15}m)</span>}
                            {s.assetFocus&&<span className="meta-tag">{s.assetFocus}</span>}
                            <button
                              type="button"
                              className={`btn btn-sm ${s.isFollowing?"btn-dark":"btn-secondary"}`}
                              aria-pressed={Boolean(s.isFollowing)}
                              onClick={()=>void toggleStrategyFollow(s.id)}
                            >
                              <ObservatoryIcons.UserPlus size={12} aria-hidden="true"/>
                              <span>{s.isFollowing?"Following":"Follow"} · {Number(s.socialFollowerCount||0)}</span>
                            </button>
                            <button
                              type="button"
                              className={`btn btn-sm ${s.isLiked?"btn-dark":"btn-secondary"}`}
                              aria-pressed={Boolean(s.isLiked)}
                              aria-label={s.isLiked?`Unlike ${s.name}`:`Like ${s.name}`}
                              onClick={()=>void toggleStrategyLike(s.id)}
                            >
                              <ObservatoryIcons.Star size={12} aria-hidden="true" fill={s.isLiked?"currentColor":"none"}/>
                              <span>{Number(s.likeCount||0)}</span>
                            </button>
                          </div>
                          <StrategyEquitySparkline data={s.equityCurve||[]} positive={(s.roi30d??0)>=0}/>
                          <p className="text-secondary" style={{fontSize:13,lineHeight:1.5,flex:1}}>{s.description}</p>
                          <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:8,padding:"10px 12px",borderRadius:"var(--radius-sm)",border:"1px solid var(--border)",backgroundColor:"var(--surface)"}}>
                            <div>
                              <div className="kpi-label">30d ROI</div>
                              <div className={`mono ${hasTrades&&typeof s.roi30d==="number"?(s.roi30d>=0?"positive":"negative"):""}`} style={{fontSize:13.5,fontWeight:700}}>
                                {hasTrades&&typeof s.roi30d==="number"?`${s.roi30d>=0?"+":""}${s.roi30d.toFixed(1)}%`:"New"}
                              </div>
                            </div>
                            <div>
                              <div className="kpi-label">Win Rate</div>
                              <div className="mono" style={{fontSize:13.5,fontWeight:700,color:"var(--ink)"}}>
                                {hasTrades&&typeof s.winRate==="number"?`${s.winRate.toFixed(0)}%`:"--"}
                              </div>
                            </div>
                            <div>
                              <div className="kpi-label">Copiers</div>
                              <div className="mono" style={{fontSize:13.5,fontWeight:700,color:"var(--ink)"}}>
                                {typeof s.followerCount==="number"?s.followerCount.toLocaleString():"0"}
                              </div>
                            </div>
                            <div>
                              <div className="kpi-label">Total AUM</div>
                              <div className="mono" style={{fontSize:13.5,fontWeight:700,color:"var(--ink)"}}>
                                {typeof s.totalAumUsd==="number"?compactCur(s.totalAumUsd):"$0"}
                              </div>
                            </div>
                            <div>
                              <div className="kpi-label">Max Drawdown</div>
                              <div className="mono" style={{fontSize:13,fontWeight:600,color:"var(--ink-2)"}}>
                                {hasTrades&&typeof s.maxDrawdownPct==="number"?`-${s.maxDrawdownPct.toFixed(1)}%`:"--"}
                              </div>
                            </div>
                            <div>
                              <div className="kpi-label">Logged Trades</div>
                              <div className="mono" style={{fontSize:13,fontWeight:600,color:"var(--ink-2)"}}>
                                {Number(s.tradeCount||0).toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <div style={{borderTop:"1px solid var(--border)",paddingTop:8}}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{width:"100%",justifyContent:"space-between",paddingInline:4}}
                              aria-expanded={showSignals}
                              onClick={()=>setExpandedStrategySignals(prev=>({...prev,[s.id]:!prev[s.id]}))}
                            >
                              <span>Recent Strategy Signals ({s.recentTrades?.length??0})</span>
                              <ObservatoryIcons.ChevronDown size={14} aria-hidden="true" style={{transform:showSignals?"rotate(180deg)":"rotate(0deg)"}}/>
                            </button>
                            {showSignals&&(
                              <div style={{marginTop:8,display:"flex",flexDirection:"column",gap:6}}>
                                {!s.recentTrades?.length?(
                                  <div className="text-secondary" style={{fontSize:12}}>No recent strategy signals yet.</div>
                                ):s.recentTrades.slice(0,5).map((rt,idx)=>(
                                  <div key={rt.id??idx} style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,fontSize:12,padding:"6px 8px",borderRadius:"var(--radius-xs)",backgroundColor:"var(--surface)",border:"1px solid var(--border)"}}>
                                    <span style={{display:"inline-flex",alignItems:"center",gap:6}}>
                                      <AssetIcon symbol={rt.symbol} size={16} assetType={COINS[rt.symbol]?"crypto":"stock"}/>
                                      <b className="mono">{rt.symbol}</b>
                                      <span className={rt.side==="buy"?"positive":"negative"} style={{fontWeight:700,textTransform:"uppercase"}}>{rt.side}</span>
                                    </span>
                                    <span className="mono text-secondary">
                                      {rt.price?cur(rt.price):"Executed"}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                            <button type="button" className="btn btn-secondary btn-sm" style={{flex:"1 1 110px"}} onClick={()=>openStrategyProfile(s.id)}>View Profile</button>
                            <button type="button" className="btn btn-primary btn-sm" style={{flex:"1 1 120px"}} onClick={()=>handleConnectStrategy(s.id,s.name)}>Connect - ${s.fee.toLocaleString()}</button>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {strategies.length===0&&myCopiers.length===0&&(
                  <EmptyState title="No strategies available yet" description="New curated strategies will appear here once opened for allocation."/>
                )}

                {myCopiers.map(c=>{
                  const isPaused=Boolean(c.mirrorPaused);
                  const multiplier=Number(c.mirrorRatio??1);
                  const busy=copierBusyId===c.portfolioId;
                  return (
                  <div key={c.portfolioId} className="surface-panel" style={{display:"flex",flexDirection:"column",gap:16}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
                      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
                        <h3 className="panel-title" style={{fontSize:17}}>{c.strategyName}</h3>
                        <span className={`status-pill ${isPaused?"status-pill-warn":"status-pill-ok"}`}>
                          {isPaused?"Mirroring Paused":"Mirroring Active"}
                        </span>
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={()=>handleToggleCopierPause(c)}
                        >
                          {isPaused?"Resume Mirroring":"Pause Mirroring"}
                        </button>
                        <label style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12.5,color:"var(--ink-2)"}}>
                          <span>Mirror Size</span>
                          <select
                            className="select"
                            style={{width:"auto",minBlockSize:32,paddingBlock:4,paddingInline:10,fontSize:12.5}}
                            aria-label={`Mirror size for ${c.strategyName}`}
                            value={String(multiplier)}
                            disabled={busy}
                            onChange={e=>handleChangeCopierMultiplier(c,Number(e.target.value))}
                          >
                            {[0.5,1,1.5,2].map(v=><option key={v} value={String(v)}>{v}x</option>)}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={()=>{
                            setCopierOtpPending(null);
                            setCopierTransferAmt("");
                            setCopierTransferOpen({portfolioId:c.portfolioId,strategyName:c.strategyName,mode:"add",maxWithdraw:c.cashBalance});
                          }}
                        >
                          Add Funds
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={()=>{
                            setCopierOtpPending(null);
                            setCopierTransferAmt("");
                            setCopierTransferOpen({portfolioId:c.portfolioId,strategyName:c.strategyName,mode:"withdraw",maxWithdraw:c.cashBalance});
                          }}
                        >
                          Withdraw to Cash
                        </button>
                      </div>
                    </div>

                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",border:"1px solid var(--border-strong)",borderRadius:"var(--radius-lg)",overflow:"hidden",backgroundColor:"var(--bg-subtle)"}}>
                      {[
                        {
                          label: "Portfolio Total",
                          val: formatAdaptiveCurrency(c.totalValue, { full: cur, compact: compactCur, mobile: mob, compactStats: useCompactStats }),
                          full: cur(c.totalValue),
                          color: "var(--ink)",
                        },
                        {
                          label: "Cash Balance",
                          val: formatAdaptiveCurrency(c.cashBalance, { full: cur, compact: compactCur, mobile: mob, compactStats: useCompactStats }),
                          full: cur(c.cashBalance),
                          color: "var(--ink)",
                        },
                        {
                          label: "Contributed",
                          val: formatAdaptiveCurrency(c.contributed, { full: cur, compact: compactCur, mobile: mob, compactStats: useCompactStats }),
                          full: cur(c.contributed),
                          color: "var(--ink)",
                        },
                        {
                          label: "Unrealized P&L",
                          val: `${c.unrealizedPnl>=0?"+":""}${formatAdaptiveCurrency(c.unrealizedPnl, { full: cur, compact: compactCur, mobile: mob, compactStats: useCompactStats })}`,
                          full: `${c.unrealizedPnl>=0?"+":""}${cur(c.unrealizedPnl)}`,
                          color: c.unrealizedPnl>=0?"var(--success-ink)":"var(--error-ink)",
                        },
                        {
                          label: "Open Holdings",
                          val: String(c.holdings.length),
                          full: undefined,
                          color: "var(--ink)",
                        },
                      ].map((x,i)=>(
                        <div key={i} style={{padding:"12px 14px",borderInlineEnd:"1px solid var(--border)",borderBlockEnd:"1px solid var(--border)"}}>
                          <div className="kpi-label">{x.label}</div>
                          <div className="kpi-value" data-scale={getMetricScale(x.val)} title={x.full} style={{color:x.color,marginTop:4}}>{x.val}</div>
                        </div>
                      ))}
                    </div>

                    <div className="surface-panel-flush">
                      <div className="panel-header">
                        <h4 className="panel-title">{c.strategyName} - copied holdings</h4>
                        <span className="meta-tag">{c.holdings.length} Position{c.holdings.length===1?"":"s"}</span>
                      </div>
                      <div className="table-wrapper" tabIndex={0} role="region" aria-label={`${c.strategyName} copied holdings`}>
                        <table className="wave-table wave-table-responsive">
                          <thead><tr><th scope="col">Asset</th><th scope="col">Shares / Units</th><th scope="col">Spot Price</th><th scope="col">Live Value</th></tr></thead>
                          <tbody>
                            {c.holdings.length===0?(
                              <tr><td colSpan={4} className="text-secondary" style={{textAlign:"center",padding:20}}>No open holdings yet - holdings populate automatically as strategy trades fill.</td></tr>
                            ):c.holdings.map(h=>(
                              <tr key={h.symbol}>
                                <th scope="row" data-label="Asset">
                                  <div style={{display:"inline-flex",alignItems:"center",gap:8}}>
                                    <AssetIcon symbol={h.symbol} size={24} assetType={COINS[h.symbol]?"crypto":"stock"}/>
                                    <span className="mono" style={{fontWeight:700}}>{h.symbol}</span>
                                  </div>
                                </th>
                                <td data-label="Shares / Units" className="mono">{Number(h.amount).toLocaleString("en-US",{maximumFractionDigits:6})}</td>
                                <td data-label="Spot Price" className="mono">{cur(h.price||0)}</td>
                                <td data-label="Live Value" className="mono" style={{fontWeight:700}}>{cur(h.value||0)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div className="surface-panel-flush">
                      <div className="panel-header"><h4 className="panel-title">{c.strategyName} - mirrored trades</h4></div>
                      <div className="table-wrapper" tabIndex={0} role="region" aria-label={`${c.strategyName} mirrored trades`}>
                        <table className="wave-table wave-table-responsive">
                          <thead><tr><th scope="col">Instrument</th><th scope="col">Direction</th><th scope="col">Amount</th><th scope="col">Value</th><th scope="col">Opened</th></tr></thead>
                          <tbody>
                            {c.trades.length===0
                              ?<tr><td colSpan={5} className="text-secondary" style={{textAlign:"center",padding:24}}>No trades mirrored yet - trades appear here once the strategy makes a move.</td></tr>
                              :c.trades.map((t,i)=>(
                                <tr key={i}>
                                  <th scope="row" data-label="Instrument">
                                    <div style={{display:"inline-flex",alignItems:"center",gap:8}}>
                                      <AssetIcon symbol={t.symbol} size={24} assetType={COINS[t.symbol]?"crypto":"stock"}/>
                                      <span>{t.symbol}</span>
                                    </div>
                                  </th>
                                  <td data-label="Direction" className={t.side==="buy"?"positive":"negative"} style={{fontWeight:700,textTransform:"capitalize"}}>{t.side}</td>
                                  <td data-label="Amount" className="mono">{t.amount}</td>
                                  <td data-label="Value" className="mono">{cur(t.value)}</td>
                                  <td data-label="Opened" className="text-secondary mono" style={{fontSize:12}}>{new Date(t.createdAt).toLocaleString()}</td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                  );
                })}
              </>}

                <Modal
                  open={!!copierTransferOpen}
                  onClose={()=>{setCopierTransferOpen(null);setCopierOtpPending(null);setCopierOtpCode("");setCopierTransferAmt("");}}
                  title={copierTransferOpen?.mode==="add"?`Add Funds - ${copierTransferOpen.strategyName}`:`Withdraw to Cash - ${copierTransferOpen?.strategyName||""}`}
                >
                  {copierOtpPending?(
                    <div>
                      <p className="text-secondary" style={{fontSize:13.5,marginBottom:14,lineHeight:1.55}}>
                        {copierOtpPending.message||`Transfers of $500+ require phone OTP confirmation. Enter the code sent to your verified phone to confirm $${copierOtpPending.amount.toLocaleString()}.`}
                      </p>
                      <div className="field-group">
                        <label htmlFor="copier-otp-code" className="field-label">Phone Verification Code</label>
                        <input
                          id="copier-otp-code"
                          className="input mono"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          placeholder="000000"
                          value={copierOtpCode}
                          onChange={e=>setCopierOtpCode(e.target.value)}
                          onKeyDown={e=>e.key==="Enter"&&confirmCopierTransferOtp()}
                        />
                      </div>
                      <button type="button" className="btn btn-primary btn-full" disabled={copierTransferBusy} onClick={confirmCopierTransferOtp}>
                        {copierTransferBusy?<BusyText>Confirming…</BusyText>:"Confirm Transfer"}
                      </button>
                    </div>
                  ):(
                    <div>
                      <p className="text-secondary" style={{fontSize:13.5,marginBottom:14,lineHeight:1.55}}>
                        {copierTransferOpen?.mode==="add"
                          ?`Move settled USD from your main cash wallet (${cur(port.cashBalance)}) into ${copierTransferOpen.strategyName}. Transfers of $500+ trigger phone OTP confirmation.`
                          :`Return available copier cash (${cur(copierTransferOpen?.maxWithdraw||0)}) from ${copierTransferOpen?.strategyName||"this copier"} back into your main cash wallet.`}
                      </p>
                      <div className="field-group">
                        <label htmlFor="copier-transfer-amt" className="field-label">Amount (USD)</label>
                        <div className="input-affix-wrap">
                          <input
                            id="copier-transfer-amt"
                            className="input-affix-control"
                            type="number"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={copierTransferAmt}
                            onChange={e=>setCopierTransferAmt(e.target.value)}
                            onKeyDown={e=>e.key==="Enter"&&submitCopierTransfer()}
                          />
                          <span className="input-affix-tag">USD</span>
                        </div>
                      </div>
                      <div className="quick-pills" style={{marginBottom:16}}>
                        {["100","250","500","1000"].map(v=>(
                          <button type="button" key={v} className={`qpill ${copierTransferAmt===v?"act":""}`} onClick={()=>setCopierTransferAmt(v)}>${v}</button>
                        ))}
                      </div>
                      <button type="button" className="btn btn-primary btn-full" disabled={copierTransferBusy} onClick={submitCopierTransfer}>
                        {copierTransferBusy?<BusyText>Transferring…</BusyText>:(copierTransferOpen?.mode==="add"?"Add Funds to Copier":"Withdraw to Cash")}
                      </button>
                    </div>
                  )}
                </Modal>
            </>}

            {page==="managed"&&<>
              <div className="grid-main-aside">
                <div className="service-intro-band">
                  <span className="meta-tag">Private Account Management</span>
                  <h2 style={{fontFamily:"var(--font-display)",fontSize:"clamp(1.45rem, 1.15rem + 0.9vw, 2rem)",fontWeight:700,lineHeight:1.18,color:"var(--ink)"}}>
                    Your ambitions, professionally managed.
                  </h2>
                  <p className="text-secondary" style={{fontSize:14,lineHeight:1.6}}>
                    A tailored allocation across traditional, alternative and digital assets.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={consultationBusy}
                    onClick={async()=>{
                      setConsultationBusy(true);
                      try{
                        const d=await api.post("/requests/consultation",{note:"Managed account consultation request"});
                        toast2(d?.message||"Consultation request sent. Our team will reach out shortly.");
                      }catch(e:any){toast2(e.message||"Could not send consultation request.","⚠",false);}
                      finally{setConsultationBusy(false);}
                    }}
                  >
                    {consultationBusy?<BusyText>Sending…</BusyText>:"Request a consultation"}
                  </button>
                </div>
                <div className="surface-panel">
                  <div className="panel-header"><h2 className="panel-title">Account Snapshot</h2></div>
                  {managedLoading?<PanelLoading rows={3} label="Loading managed accounts"/>
                  :myManaged.length===0?<p className="text-secondary" style={{fontSize:13.5}}>No managed account yet - request a consultation to get started.</p>
                  :myManaged.map(m=>[
                    ["Managed value",cur(m.totalValue)],
                    ["Cash",cur(m.cashBalance)],
                    ["Allocation",`${m.allocation.length} asset${m.allocation.length===1?"":"s"}`],
                  ].map(x=>(
                    <div key={x[0]} className="coin-mini-row">
                      <span className="text-secondary">{x[0]}</span>
                      <b className="mono" style={{color:"var(--ink)"}}>{x[1]}</b>
                    </div>
                  )))}
                </div>
              </div>

              {myManaged.length>0&&myManaged.map(m=>(
                <React.Fragment key={m.portfolioId}>
                  <h2 className="section-heading">Managed portfolio allocation</h2>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
                    {m.allocation.map((a,i)=>(
                      <div className="surface-panel" key={a.symbol}>
                        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginBottom:8}}>
                          <div style={{display:"inline-flex",alignItems:"center",gap:8}}>
                            <AssetIcon symbol={a.symbol==="Cash"?"USD":a.symbol} size={24} assetType={COINS[a.symbol]||a.symbol==="Cash"?"crypto":"stock"}/>
                            <span className="meta-tag">{a.symbol}</span>
                          </div>
                          <span className="meta-tag">Allocation</span>
                        </div>
                        <div className="kpi-value" style={{marginBottom:4}}>{a.pct.toFixed(1)}%</div>
                        <div className="text-secondary mono" style={{fontSize:12.5,marginBottom:10}}>{cur(a.value)}</div>
                        <div className="admin-progress-track">
                          <div className="admin-progress-fill" style={{width:`${a.pct}%`,background:["var(--accent)","var(--success)","var(--ink-2)"][i%3]}}/>
                        </div>
                      </div>
                    ))}
                  </div>
                </React.Fragment>
              ))}

              <div className="surface-panel">
                <div className="panel-header" style={{flexWrap:"wrap",gap:8}}>
                  <h2 className="panel-title">VIP &amp; Inner Circle</h2>
                  {hasVipMembership&&(
                    <button type="button" className="btn btn-primary btn-sm" onClick={()=>nav("vip")}>
                      <ObservatoryIcons.Sparkles size={13} aria-hidden="true"/>
                      <span>Open VIP Group</span>
                    </button>
                  )}
                  {vipState?.membership?.status==="active"&&(
                    <span className="status-pill status-pill-ok">
                      Active: VIP {vipState.membership.tier==="lifetime"?"Lifetime":"Monthly"} ({vipState.withdrawalFeePct}% withdrawal fee)
                    </span>
                  )}
                </div>
                <div className="grid-3-col">
                  {[
                    {name:"VIP Monthly",tierKey:"monthly" as const,price:"$149 / month",desc:"Weekly AI & admin market briefings on trending crypto and active signal copiers, sent to your inbox and email."},
                    {name:"VIP Lifetime",tierKey:"lifetime" as const,price:"$1,499 once",desc:"Everything in Monthly plus lowered 0% withdrawal fee perk and weekly U.S. stock & crypto capital-allocation briefings."},
                    {name:"Inner Circle",tierKey:null,price:"By invitation",desc:"Direct portfolio consultations, private briefings, and priority desk support."},
                  ].map((x,idx)=>{
                    const isActiveTier=vipState?.membership?.status==="active"&&x.tierKey&&vipState.membership.tier===x.tierKey;
                    const isPendingTier=vipState?.membership?.status==="pending"&&x.tierKey&&vipState.membership.tier===x.tierKey;
                    const registered=Boolean(isActiveTier||isPendingTier||vipInterests.includes(x.name));
                    const busy=vipBusyTier===x.name;
                    return (
                    <div key={x.name} className="vip-tier-card" style={{padding:16,border:"1px solid var(--border)",borderRadius:"var(--radius-md)",background:"var(--bg-subtle)",display:"flex",flexDirection:"column",gap:8}}>
                      <span className="meta-tag" style={{alignSelf:"flex-start"}}>Tier 0{idx+1}</span>
                      <b style={{color:"var(--ink)"}}>{x.name}</b>
                      <div className="mono" style={{fontSize:18,fontWeight:700,color:"var(--ink)"}}>{x.price}</div>
                      <p className="text-secondary" style={{fontSize:13,lineHeight:1.45,flex:1}}>{x.desc}</p>
                      <button
                        type="button"
                        className={`btn ${isActiveTier?"btn-dark":registered?"btn-primary":"btn-secondary"} btn-sm`}
                        disabled={registered||busy}
                        style={{alignSelf:"flex-start",marginTop:4}}
                        onClick={async()=>{
                          setVipBusyTier(x.name);
                          try{
                            if(x.tierKey){
                              await api.post("/requests/vip-membership",{tier:x.tierKey});
                              const fresh=await api.get("/account/vip").catch(()=>null);
                              if(fresh) setVipState(fresh);
                              toast2(`${x.name} request sent to admin for approval.`);
                            }else{
                              const [prefRes,reqRes]=await Promise.all([
                                api.patch("/account/preferences",{vipInterest:x.name}),
                                api.post("/requests/vip-interest",{tier:x.name}),
                              ]);
                              if(Array.isArray(prefRes?.vipInterests)) setVipInterests(prefRes.vipInterests);
                              else setVipInterests(prev=>prev.includes(x.name)?prev:[...prev,x.name]);
                              toast2(reqRes?.message||`${x.name} interest saved.`);
                            }
                          }catch(e:any){toast2(e.message||"Could not submit VIP request.","⚠",false);}
                          finally{setVipBusyTier(null);}
                        }}
                      >
                        {isActiveTier?"Active":isPendingTier?"Pending Approval":registered?"Registered":busy?"Submitting…":x.tierKey?`Request ${x.name}`:"Register interest"}
                      </button>
                    </div>
                  );})}
                </div>
              </div>

              {vipState?.membership?.status==="active"&&(
                <div className="surface-panel">
                  <div className="panel-header">
                    <h2 className="panel-title">VIP Weekly Market Briefings</h2>
                    <span className="meta-tag">{vipState.digests?.length||0} Briefings</span>
                  </div>
                  {!vipState.digests?.length?(
                    <EmptyState compact title="No briefings yet" description="Weekly crypto, equity, and signal copier briefings posted by Wave admins appear here and in your email." />
                  ):(
                    <div style={{display:"flex",flexDirection:"column",gap:10}}>
                      {vipState.digests.map(d=>(
                        <article key={d.id} className="vip-digest-item">
                          <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",gap:8,alignItems:"center"}}>
                            <b style={{color:"var(--ink)"}}>{d.subject}</b>
                            <div style={{display:"flex",gap:6,alignItems:"center"}}>
                              <span className="status-pill status-pill-ok">{d.tier_scope==="lifetime"?"Lifetime":"All VIP"}</span>
                              <span className="text-secondary mono" style={{fontSize:11.5}}>{new Date(d.created_at).toLocaleDateString()}</span>
                            </div>
                          </div>
                          <p className="text-secondary" style={{fontSize:13,lineHeight:1.55,whiteSpace:"pre-line",margin:0}}>{d.summary}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>}
          </div>
        )}

        {page==="vip"&&(
          <div className="workspace-content-frame product-services-page">
            <div className="surface-panel vip-hero-card">
              <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:16}}>
                <div style={{display:"flex",flexDirection:"column",gap:6,minInlineSize:0}}>
                  <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8}}>
                    <span className="meta-tag">
                      <ObservatoryIcons.Sparkles size={12} aria-hidden="true"/>
                      <span>VIP Group</span>
                    </span>
                    {vipState?.membership?.status==="active"?(
                      <span className="status-pill status-pill-ok">
                        VIP {vipState.membership.tier==="lifetime"?"Lifetime":"Monthly"} Active
                      </span>
                    ):vipState?.membership?.status==="pending"?(
                      <span className="status-pill status-pill-warn">Pending Approval</span>
                    ):(
                      <span className="status-pill status-pill-info">Not Enrolled</span>
                    )}
                  </div>
                  <h2 style={{fontFamily:"var(--font-display)",fontSize:"clamp(1.35rem, 1.1rem + 0.8vw, 1.85rem)",fontWeight:700,color:"var(--ink)",margin:0}}>
                    {vipState?.membership?.status==="active"
                      ?"Private Weekly Briefings & Member Perks"
                      :vipState?.membership?.status==="pending"
                        ?"Your VIP Application Is Under Review"
                        :"Join Wave VIP Group"}
                  </h2>
                  <p className="text-secondary" style={{fontSize:13.5,lineHeight:1.55,maxInlineSize:"64ch",margin:0}}>
                    {vipState?.membership?.status==="active"
                      ?`Your ${vipState.membership.tier==="lifetime"?"Lifetime":"Monthly"} membership gives you weekly briefings on active crypto coins, U.S. equities, and top signal copiers, delivered here and to your email.`
                      :vipState?.membership?.status==="pending"
                        ?"Once an admin approves your payment, your weekly briefings feed and reduced withdrawal fee unlock automatically right here."
                        :"Request VIP Monthly or VIP Lifetime from Account Management to unlock weekly briefings and reduced withdrawal fees."}
                  </p>
                </div>
                <div style={{display:"flex",flexWrap:"wrap",gap:8}}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={()=>{
                      api.get("/account/vip").then((d:any)=>{setVipState(d);toast2("VIP briefings refreshed");}).catch(()=>toast2("Could not refresh VIP status","⚠",false));
                    }}
                  >
                    <ObservatoryIcons.RefreshCw size={13} aria-hidden="true"/>
                    <span>Refresh</span>
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={()=>nav("copy")}>
                    <span>Signal Copier</span>
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={()=>nav("managed")}>
                    <span>Account Management</span>
                  </button>
                </div>
              </div>

              {vipState?.membership?.status==="active"&&(
                <div className="vip-perk-strip">
                  <div className="kpi-cell">
                    <span className="kpi-label">Membership Tier</span>
                    <span className="kpi-value" style={{fontSize:"1.2rem"}}>
                      {vipState.membership.tier==="lifetime"?"Lifetime":"Monthly"}
                    </span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Your Withdrawal Fee</span>
                    <span className="kpi-value mono positive" style={{fontSize:"1.2rem"}}>
                      {vipState.withdrawalFeePct}%
                    </span>
                    <span className="kpi-sub">Standard rate: {vipState.standardWithdrawalFeePct}%</span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Briefings Received</span>
                    <span className="kpi-value mono" style={{fontSize:"1.2rem"}}>
                      {vipState.digests?.length||0}
                    </span>
                  </div>
                  <div className="kpi-cell">
                    <span className="kpi-label">Member Since</span>
                    <span className="kpi-value mono" style={{fontSize:"1.05rem"}}>
                      {vipState.membership.approved_at?new Date(vipState.membership.approved_at).toLocaleDateString():"Active"}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {vipState?.membership?.status==="active"&&(
              <div className="surface-panel">
                <div className="panel-header">
                  <h2 className="panel-title">VIP Weekly Market Briefings</h2>
                  <span className="meta-tag">{vipState.digests?.length||0} Briefings</span>
                </div>
                {!vipState.digests?.length?(
                  <EmptyState compact title="No briefings posted yet" description="Weekly briefings covering trending crypto coins, U.S. stocks, and active signal copiers appear here and in your email."/>
                ):(
                  <div style={{display:"flex",flexDirection:"column",gap:10}}>
                    {vipState.digests.map(d=>(
                      <article key={d.id} className="vip-digest-item">
                        <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",gap:8,alignItems:"center"}}>
                          <b style={{color:"var(--ink)"}}>{d.subject}</b>
                          <div style={{display:"flex",gap:6,alignItems:"center"}}>
                            <span className="status-pill status-pill-ok">{d.tier_scope==="lifetime"?"Lifetime":"All VIP"}</span>
                            <span className="text-secondary mono" style={{fontSize:11.5}}>{new Date(d.created_at).toLocaleDateString()}</span>
                          </div>
                        </div>
                        <p className="text-secondary" style={{fontSize:13,lineHeight:1.55,whiteSpace:"pre-line",margin:0}}>{d.summary}</p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {page==="strategy"&&(
          <StrategyProfileView
            strategy={selectedStrategyProfile}
            loading={strategyProfileLoading}
            connected={Boolean(selectedStrategyProfile&&myCopiers.some(c=>c.strategyId===selectedStrategyProfile.id))}
            formatCurrency={cur}
            compactCurrency={compactCur}
            onBack={()=>nav("copy")}
            onToggleFollow={(id)=>void toggleStrategyFollow(id)}
            onToggleLike={(id)=>void toggleStrategyLike(id)}
            onConnect={(id,name)=>handleConnectStrategy(id,name)}
            onOpenCopier={()=>nav("copy")}
          />
        )}

        {page==="portfolio"&&<PortfolioPage portfolio={port} mobile={mob} tablet={tab} compactStats={useCompactStats} currency={cur} compactCurrency={compactCur} onOpenCoin={openCoin}/>}

        {/* ══ REFERRALS ══ */}
        {page==="referrals"&&<ReferralsPage data={referralData} loading={referralLoading} mobile={mob} notify={message=>toast2(message)}/>}

        {/* ══ HISTORY ══ */}
        {page==="history"&&<HistoryPage transactions={txs} mobile={mob}/>}

        {/* ══ SETTINGS ══ */}
        {page==="settings"&&(
          <div className="workspace-content-frame settings-layout product-settings-page">
            {/* Profile banner */}
            <div className="surface-panel">
              <div className="settings-profile-head">
                <button type="button" onClick={()=>{setEditName(user.name);setAvatarPreview(null);setEditOpen(true);}} aria-label="Edit profile avatar" style={{padding:0,borderRadius:"50%",border:"2px solid var(--border-strong)",lineHeight:0,flexShrink:0}}>
                  <AvatarDisplay avatarUrl={user.avatarUrl} initials={user.initials} size={68} fontSize={24}/>
                </button>
                <div style={{flex:1}}>
                  <div style={{fontFamily:"var(--font-display)",fontWeight:700,fontSize:21,color:"var(--ink)"}}>{user.name}</div>
                  <div className="text-secondary" style={{fontSize:13.5,marginTop:2}}>{user.email}</div>
                  {user.phone&&<div className="text-secondary mono" style={{fontSize:12.5,marginTop:2}}>{user.phone}</div>}
                  <div style={{display:"flex",alignItems:"center",gap:8,marginTop:10,flexWrap:"wrap"}}>
                    {effectiveKycVerified
                      ?<span className="status-pill status-pill-ok"><ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true"/><span>Account Verified</span></span>
                      :<span className="status-pill status-pill-warn"><ObservatoryIcons.Clock size={12} aria-hidden="true"/><span>Verification Pending</span></span>}
                    {kycStatus.phone==="verified"&&<span className="status-pill status-pill-ok"><ObservatoryIcons.Smartphone size={12} aria-hidden="true"/><span>Phone Verified</span></span>}
                    {kycStatus.id==="verified"&&<span className="status-pill status-pill-ok"><ObservatoryIcons.ShieldCheck size={12} aria-hidden="true"/><span>ID Verified</span></span>}
                    {tierInfo&&tierInfo.tier&&<span className="meta-tag">{tierInfo.tierName}{tierInfo.tier==="platinum"?" · VIP":""}</span>}
                  </div>
                </div>
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <button type="button" className="btn btn-secondary" onClick={()=>{setEditName(user.name);setAvatarPreview(null);setEditOpen(true);}}>Edit Profile</button>
                  <button type="button" className="btn btn-secondary" onClick={()=>setPwOpen(true)}>Change Password</button>
                </div>
              </div>
            </div>

            {tierInfo&&<div className="surface-panel">
              <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
                <ObservatoryIcons.Shield size={22} className="positive" aria-hidden="true"/>
                <div>
                  <div style={{fontSize:16,fontWeight:700,color:"var(--ink)"}}>{tierInfo.tier?`${tierInfo.tierName} member`:"Standard tier"}</div>
                  <div className="text-secondary mono" style={{fontSize:12.5}}>Based on ${tierInfo.lifetimeDeposits.toLocaleString()} in lifetime deposits</div>
                </div>
              </div>
              {tierInfo.next?<>
                <div className="admin-progress-track" style={{marginBottom:8}}>
                  <div className="admin-progress-fill" style={{width:`${Math.min(100,(tierInfo.lifetimeDeposits/tierInfo.next.min)*100)}%`}}/>
                </div>
                <div className="text-secondary" style={{fontSize:12.5}}>${tierInfo.next.remaining.toLocaleString()} more in deposits to reach <b style={{color:"var(--ink)"}}>{tierInfo.next.tierName}</b></div>
              </>:<div className="text-secondary" style={{fontSize:12.5}}>You have reached the highest tier.</div>}
              {tierInfo.tier==="platinum"&&<div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--border)",fontSize:12.5,lineHeight:1.6,color:"var(--ink)"}}>
                <b>VIP benefits active:</b> zero deposit/withdrawal fees, plus a 12% deposit bonus.
              </div>}
              {tierInfo.lockedBonus>0&&<div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--border)"}}>
                <div style={{fontSize:12.5,display:"flex",alignItems:"center",gap:6,color:"var(--ink)"}}>
                  <ObservatoryIcons.Lock size={13} aria-hidden="true"/>
                  <span>
                    <b>{cur(tierInfo.lockedBonus)}</b> in bonus funds - usable for trading now
                    {tierInfo.bonusGrants?.length ? `, available to withdraw on ${new Date(tierInfo.bonusGrants[tierInfo.bonusGrants.length-1].unlock_at).toLocaleDateString()}` : "."}
                  </span>
                </div>
              </div>}
            </div>}

            <div className="settings-grid">
              {/* Security */}
              <div className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title" style={{display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.Lock size={15} aria-hidden="true"/><span>Security</span></h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>Manage your account security</div>
                  </div>
                </div>
                <div className="setting-row">
                  <div><div className="setting-label">Two-Factor Auth</div><div className="setting-desc">{user?.totpEnabled?"Enabled - an authenticator app is required at login":"Require an authenticator app code at login"}</div></div>
                  <Toggle label="Two-factor authentication" on={!!user?.totpEnabled} onToggle={()=>{user?.totpEnabled?setTwoFADisableOpen(true):startTwoFASetup();}}/>
                </div>
                {([
                  {key:"notifications",label:"Login Notifications", desc:"Email alert on new sign-in"},
                ] as const).map(s=>(
                  <div key={s.key} className="setting-row">
                    <div><div className="setting-label">{s.label}</div><div className="setting-desc">{s.desc}</div></div>
                    <Toggle label={s.label} on={appSettings[s.key as keyof AppSettings] as boolean} onToggle={()=>{
                      const newVal=!appSettings[s.key as keyof AppSettings];
                      setAppSettings(p=>({...p,[s.key]:newVal}));
                      toast2(`${s.label} ${newVal?"enabled":"disabled"}`);
                    }}/>
                  </div>
                ))}
              </div>

              {/* Preferences */}
              <div className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title" style={{display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.SlidersHorizontal size={15} aria-hidden="true"/><span>{t("preferences")}</span></h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>Customise your Wave experience</div>
                  </div>
                </div>
                {[
                  {label:"Currency",   desc:"Displayed prices",    key:"currency", opts:["USD","EUR","GBP","BTC"]},
                  {label:"Theme",      desc:"App appearance",      key:"theme",    opts:["Dark","Light","System"]},
                  {label:"Language",   desc:"Interface language",  key:"language", opts:LANGUAGE_OPTIONS},
                ].map((s,i)=>(
                  <div key={i} className="setting-row">
                    <div><div className="setting-label">{s.label}</div><div className="setting-desc">{s.desc}</div></div>
                    <select className="select" style={{width:140}} aria-label={s.label}
                      value={appSettings[s.key as keyof AppSettings] as string}
                      onChange={e=>{
                        setAppSettings(p=>({...p,[s.key]:e.target.value}));
                        if(s.key==="currency") localStorage.setItem("wave_currency_auto","1");
                        toast2(`${s.label} updated to ${e.target.value}`);
                      }}>
                      {s.opts.map(o=><option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                ))}
              </div>

              {/* KYC */}
              <div className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title" style={{display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.FileCheck2 size={15} aria-hidden="true"/><span>Identity Verification</span></h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>Quick, private ID and selfie check to unlock deposits and trading</div>
                  </div>
                </div>
                {[
                  {label:"Phone Verification", status:kycStatus.phone, action:()=>setPhoneOpen(true), btn:"Verify Phone"},
                  {
                    label:"ID & Selfie Check",
                    status:effectiveKycVerified?"verified":(kycSummary?.kycStatus||user?.kycStatus)==="pending_review"?"review":(kycSummary?.kycStatus||user?.kycStatus)==="rejected"?"rejected":"pending",
                    action:()=>setKycOpen(true),
                    btn:(kycSummary?.kycStatus||user?.kycStatus)==="rejected"?"Resubmit ID":"Verify Identity",
                  },
                ].map((v,i)=>(
                  <div key={i} className="setting-row">
                    <div>
                      <div className="setting-label">{v.label}</div>
                      {v.label==="ID & Selfie Check"&&kycSummary?.submission&&(
                        <div className="text-secondary" style={{fontSize:11.5}}>
                          {kycSummary.submission.documentType.replace(/_/g," ")} (••••{kycSummary.submission.documentNumberLast4}) · {kycSummary.submission.documents.length} file(s)
                        </div>
                      )}
                    </div>
                    {v.status==="done"||v.status==="verified" ?<span className="status-pill status-pill-ok"><ObservatoryIcons.Check size={12} aria-hidden="true"/><span>Verified</span></span>
                    :v.status==="review"   ?<span className="status-pill status-pill-warn"><ObservatoryIcons.Clock size={12} aria-hidden="true"/><span>Under Review</span></span>
                    :<button type="button" className="btn btn-primary btn-sm" onClick={v.action}>
                      {v.btn}
                    </button>}
                  </div>
                ))}
              </div>

              {/* Account */}
              <div className="surface-panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title" style={{display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.User size={15} aria-hidden="true"/><span>{t("account")}</span></h2>
                    <div className="text-secondary" style={{fontSize:12.5,marginTop:2}}>Manage your account and data</div>
                  </div>
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  <button type="button" className="btn btn-secondary" style={{justifyContent:"flex-start"}} onClick={()=>nav("history")}><ObservatoryIcons.Download size={14} aria-hidden="true"/><span>View Statements &amp; History</span></button>
                  <button type="button" className="btn btn-secondary" style={{justifyContent:"flex-start"}} onClick={()=>nav("privacy")}><ObservatoryIcons.Shield size={14} aria-hidden="true"/><span>{t("privacy")}</span></button>
                  <button type="button" className="btn btn-secondary" style={{justifyContent:"flex-start"}} onClick={doLogout}><ObservatoryIcons.LogOut size={14} aria-hidden="true"/><span>{t("signOut")}</span></button>
                  <button type="button" className="btn btn-danger-ghost" style={{justifyContent:"flex-start"}} onClick={()=>setDeleteOpen(true)}><ObservatoryIcons.Trash2 size={14} aria-hidden="true"/><span>Close Account</span></button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Privacy Policy */}
        {page==="privacy"&&(
          <LegalDocumentView kind="privacy" onBack={()=>setPage("settings")}/>
        )}

        {/* Notifications */}
        {page==="notifications"&&<NotificationsPage
          settings={appSettings}
          isAdmin={isAdmin}
          balancePushSubscribed={!!balancePushSubscribed}
          balancePushBusy={balancePushBusy}
          pushSubscribed={!!pushSubscribed}
          pushBusy={pushBusy}
          loading={notifLoading}
          siteUpdates={siteUpdates}
          loginHistory={loginHistory}
          activities={activities}
          onToggleLoginNotifications={()=>{
            setAppSettings(previous=>({...previous,notifications:!previous.notifications}));
            toast2(`Login notifications ${!appSettings.notifications?"enabled":"disabled"}`);
          }}
          tradeAlerts={tradeAlerts}
          onTradeAlerts={async()=>{
            const next=!tradeAlerts;
            setTradeAlerts(next);
            try{
              const d=await api.patch("/account/preferences",{tradeAlerts:next});
              if(typeof d?.tradeAlerts==="boolean") setTradeAlerts(d.tradeAlerts);
              toast2(`Trade alerts ${next?"enabled":"disabled"}`);
            }catch(e:any){
              setTradeAlerts(!next);
              toast2(e.message||"Could not update trade alerts","⚠",false);
            }
          }}
          onManagePriceAlerts={()=>setPriceAlertsOpen(true)}
          onToggleBalancePush={()=>balancePushSubscribed?disableBalancePush():enableBalancePush()}
          onToggleAdminPush={()=>pushSubscribed?disableAdminPush():enableAdminPush()}
          onSignOutDevice={signOutDevice}
          onRevokeDeviceTrust={revokeDeviceTrust}
          onRefreshSessions={()=>{
            api.get("/auth/sessions").then(d=>{setLoginHistory(d.sessions??[]);toast2("Sessions refreshed");}).catch(e=>toast2(e.message||"Could not refresh sessions","!",false));
          }}
          onLogout={doLogout}
          onDeleteUpdate={async(id)=>{
            try{
              await api.delete(`/notifications/updates/${id}`,{});
              setSiteUpdates(prev=>prev.filter(u=>u.id!==id));
              toast2("Notification deleted");
            }catch(e:any){
              toast2(e.message||"Could not delete notification","⚠",false);
            }
          }}
          onClearAllUpdates={async()=>{
            try{
              await api.delete("/notifications/updates",{});
              setSiteUpdates([]);
              toast2("Notifications cleared");
            }catch(e:any){
              toast2(e.message||"Could not clear notifications","⚠",false);
            }
          }}
          onDeleteActivity={async(id)=>{
            try{
              await api.delete(`/notifications/activity/${id}`,{});
              setActivities(prev=>prev.filter(a=>!(a.source==="activity"&&a.id===id)));
              toast2("Activity notification deleted");
            }catch(e:any){
              toast2(e.message||"Could not delete activity notification","⚠",false);
            }
          }}
        />}
      </main>

      {/* Mobile floating bottom navigation (Home, Stocks, Trade, Wallet, Portfolio) */}
      <nav className="bnav" aria-label="Mobile quick navigation">
        <div className="bnavr">
          {NAV.filter(n=>n.id==="dashboard"||n.id==="stocks").map(n=>(
            <button type="button" key={n.id} className={`bni ${page===n.id?"active":""}`} onClick={()=>nav(n.id)} aria-current={page===n.id?"page":undefined}>
              <span className="bni-icon"><AppIcon name={n.icon} size={19}/></span><span>{n.short}</span>
            </button>
          ))}
          <button type="button" className={`bnav-fab ${page==="trade"?"active":""}`} onClick={()=>nav("trade")} aria-label="Quick trade" aria-current={page==="trade"?"page":undefined}>
            <ObservatoryIcons.Plus size={20} aria-hidden="true"/>
          </button>
          <button type="button" className={`bni ${page==="transactions"?"active":""}`} onClick={()=>nav("transactions")} aria-current={page==="transactions"?"page":undefined}>
            <span className="bni-icon"><AppIcon name="transactions" size={19}/></span><span>Wallet</span>
          </button>
          <button type="button" className={`bni ${page==="portfolio"?"active":""}`} onClick={()=>nav("portfolio")} aria-current={page==="portfolio"?"page":undefined}>
            <span className="bni-icon"><AppIcon name="portfolio" size={19}/></span><span>Portfolio</span>
          </button>
        </div>
      </nav>

      <SupportChatWidget user={user} isAuthedWorkspace/>

      {/* Toast */}
      {toast&&(
        <div role="status" aria-live="polite" className="wave-toast">
          {toast.ok===false
            ?<ObservatoryIcons.AlertTriangle size={16} className="negative" aria-hidden="true"/>
            :<ObservatoryIcons.CheckCircle2 size={16} className="positive" aria-hidden="true"/>}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
