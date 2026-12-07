import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from "react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/observatory.css";
import "./styles/editorial-system.css";
import "./styles/workspace.css";
const LandingPage = lazy(() => import("./components/LandingPage").then((module) => ({ default: module.LandingPage })));
const AuthViews = lazy(() => import("./components/AuthViews").then((module) => ({ default: module.AuthViews })));
import { LegalDocumentView } from "./components/LegalDocumentView";
import { ObservatoryIcons } from "./components/ObservatoryIcons";
import { api } from "./api/client";
import type { User, Price, Portfolio, Tx, Strategy, CopierPortfolio, ManagedPortfolio, TierInfo, BalancePoint, WalletAnalytics } from "./types";
import type { AppSettings, SiteUpdate, LoginEvent, Activity, ChartPt } from "./types/platform";
import { LANG, LANGUAGE_OPTIONS } from "./data/languages";
import { COINS, RANGE_POINTS, RANGE_VOL, FB_PRICES, COIN_STATS, COIN_DETAILS } from "./data/market";
import type { Range } from "./data/market";
import { generateChart as genChart } from "./utils/charts";
import { useWindowWidth as useWW } from "./hooks/useWindowWidth";
import { CoinIcon, WaveLogo, AppIcon, CT, Toggle, Modal } from "./components/PlatformPrimitives";
import { Turnstile } from "./components/Turnstile";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { WalletBalanceHistoryChart } from "./components/PlatformCharts";
import { BusyText, PanelLoading } from "./components/PlatformFeedback";
import { ProductIcon } from "./components/ProductIcons";
import { PortfolioPage } from "./pages/PortfolioPage";
import { HistoryPage } from "./pages/HistoryPage";
import { ReferralsPage, type ReferralData } from "./pages/ReferralsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { StockLogo } from "./components/StockLogo";
import { TradingViewTicker, type TickerSymbol } from "./components/TradingViewTicker";

const AdminPanel=lazy(()=>import("./admin/AdminPanel"));

const STOCK_TICKER_SYMBOLS:TickerSymbol[]=["AAPL","MSFT","GOOGL","AMZN","TSLA","NVDA","META","NFLX","ADBE","CRM","ORCL","INTC"].map(symbol=>({proName:`NASDAQ:${symbol}`,title:symbol}));

// Shared across every transaction status badge in this file. 'processing'
// and 'awaiting_review' are mid-flight states (SMS/email verification in
// progress, or sitting in front of an admin) — styled the same as
// 'pending' rather than defaulting to the green "success" style that a
// catch-all else would otherwise give them.
function txStatusBadge(status:string){
  if(status==="completed")return{cls:"badge-green",icon:"Completed"};
  if(status==="failed"||status==="rejected")return{cls:"badge-red",icon:"Failed"};
  return{cls:"badge-gray",icon:"Pending"}; // pending | processing | awaiting_review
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

/* Count-up animation for stat values. Ramps from its previous value to `value`
   over ~600ms using requestAnimationFrame — no animation library needed. */


const getSystemTheme=():"Light"|"Dark"=>{
  if(typeof window==="undefined"||!window.matchMedia) return "Light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches?"Dark":"Light";
};
/* ════════════════ APP ════════════════ */
export default function App(){
  const[user,setUser]         =useState<User|null>(null);
  const[authChecking,setAuthChecking]=useState(true);
  const[accountLoading,setAccountLoading]=useState(false);
  const[showTour,setShowTour]=useState(false);
  const dismissTour=()=>{localStorage.setItem("wave_tour_seen","1");setShowTour(false);};
  // On first load, if a saved token exists, verify it and restore the session —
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
        // Backend returned 200 without a user object — treat it like an invalid
        // session instead of crashing on u.name below, so we fall through to
        // the .catch() and clear the bad token rather than silently breaking.
        const error:any=new Error("Malformed /auth/me response: missing user");
        error.code="INVALID_SESSION_RESPONSE";
        throw error;
      }
      const nm=u.name||"User";
      const initials=nm.trim().split(/\s+/).map((w:string)=>w[0]||"").join("").slice(0,2).toUpperCase()||"U";
      setAccountLoading(true);
      setUser({id:u.id,name:nm,email:u.email,initials,phone:u.phone||undefined,avatarUrl:u.avatarUrl||undefined,role:u.role,permissions:u.permissions,totpEnabled:u.totpEnabled,phoneVerified:u.phoneVerified,kycIdStatus:u.kycIdStatus,kycAddrStatus:u.kycAddrStatus});
      setKycStatus({
        phone:u.phoneVerified||u.phone?"verified":"pending",
        id:u.kycIdStatus==="approved"||u.kycIdStatus==="verified"?"verified":u.kycIdStatus||"pending",
        address:u.kycAddrStatus==="approved"||u.kycAddrStatus==="verified"?"verified":u.kycAddrStatus||"pending",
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
  const[page,setPage]         =useState("dashboard");
  const[autoTier,setAutoTier] =useState("Balanced");
  const[autoAmount,setAutoAmount]=useState("250");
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
  const[phoneVerifyBusy,setPhoneVerifyBusy]=useState(false);
  const[regAgree,setRegAgree] =useState(false);
  const[regReferralCode,setRegReferralCode]=useState("");
  const[regTurnstileToken,setRegTurnstileToken]=useState("");
  const[regTurnstileKey,setRegTurnstileKey]=useState(0); // bumped to force a fresh widget after a failed/used token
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
        setAuthNotice("Email verified. You can sign in now.");
        params.delete("emailVerified");
        const next=`${window.location.pathname}${params.toString()?`?${params}`:""}${window.location.hash}`;
        window.history.replaceState(null,"",next);
      }
    }catch{}
  },[]);
  const[showTerms,setShowTerms]=useState<string>(""); // "terms"|"privacy"|"" — inline on login page
  const[prices,setPrices]     =useState<Record<string,Price>>(FB_PRICES);
  const[priceDir,setPriceDir] =useState<Record<string,boolean>>(Object.fromEntries(Object.keys(FB_PRICES).map(s=>[s,(FB_PRICES[s].change24h||0)>=0])));
  const priceSnapshot=useRef<Record<string,Price>>(FB_PRICES);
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
  const[charts,setCharts]     =useState<Record<string,ChartPt[]>>({});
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
  const[myManaged,setMyManaged]=useState<ManagedPortfolio[]>([]);
  const[managedLoading,setManagedLoading]=useState(false);
  const[tierInfo,setTierInfo]=useState<TierInfo|null>(null);
  const[balanceHistory,setBalanceHistory]=useState<BalancePoint[]>([]);
  const[walletAnalytics,setWalletAnalytics]=useState<WalletAnalytics|null>(null);
  const[depositReceipt,setDepositReceipt]=useState<{requestId:number;amount:number;timestamp:string}|null>(null);
  const[txSearch,setTxSearch]=useState("");
  const[txTypeFilter,setTxTypeFilter]=useState<"all"|"deposit"|"withdraw">("all");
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
      if(saved) return {...{notifications:true,currency:"USD",theme:"System",language:"English"},...JSON.parse(saved)};
    }catch{}
    return {notifications:true,currency:"USD",theme:"System",language:"English"};
  });
  const resolvedTheme=appSettings.theme==="System"?systemTheme:appSettings.theme==="Light"?"Light":"Dark";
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
    root.dir=appSettings.language==="Arabic"?"rtl":"ltr";
    const langMap:Record<string,string>={English:"en",French:"fr",Spanish:"es",German:"de",Portuguese:"pt",Italian:"it",Dutch:"nl",Russian:"ru",Ukrainian:"uk",Turkish:"tr",Arabic:"ar",Swahili:"sw",Yoruba:"yo",Hausa:"ha",Igbo:"ig",Hindi:"hi",Bengali:"bn",Japanese:"ja",Korean:"ko",Chinese:"zh"};
    root.lang=langMap[appSettings.language]||"en";
  },[resolvedTheme,appSettings.language]);
  useEffect(()=>{try{localStorage.setItem("wave_watchlist",JSON.stringify(watchlist));}catch{}},[watchlist]);

  // Modal state
  const[editOpen,setEditOpen]     =useState(false);
  const[phoneOpen,setPhoneOpen]   =useState(false);
  const[idOpen,setIdOpen]         =useState(false);
  const[addrOpen,setAddrOpen]     =useState(false);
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
  const[idFile,setIdFile]         =useState<File|null>(null);
  const[addrFile,setAddrFile]     =useState<File|null>(null);
  const[pwCurrent,setPwCurrent]   =useState("");
  const[pwNew,setPwNew]           =useState("");
  const[pwConfirm,setPwConfirm]   =useState("");
  const[kycStatus,setKycStatus]   =useState({phone:"pending",id:"pending",address:"pending"});
  const[deleteConfirm,setDeleteConfirm]=useState("");

  const avatarInput=useRef<HTMLInputElement>(null);
  const idInput    =useRef<HTMLInputElement>(null);
  const addrInput  =useRef<HTMLInputElement>(null);


  /* Translation helper */
  const t=(key:string)=>LANG[appSettings.language]?.[key]||LANG.English[key]||key;


  const W=useWW(), mob=W<=640, tab=W<=900;
  // Four financial summary cards share a constrained workspace beside the sidebar.
  // Preserve the precise amount in the accessible label/tooltip, but use familiar
  // financial notation before a value can spill out of its card.
  const useCompactStats=mob||W<1480;

  // Build charts per range
  const buildCharts=(range:Range)=>{
    const d:Record<string,ChartPt[]>={};
    Object.keys(COINS).forEach(s=>{d[s]=genChart(prices[s]?.price||100,RANGE_POINTS[range],RANGE_VOL[range]);});
    return d;
  };

  useEffect(()=>{
    setCharts(buildCharts(chartRange));
    const iv=setInterval(()=>{
      setCharts(p=>{
        const n={...p};
        const dirs:Record<string,boolean>={};
        Object.keys(COINS).forEach(s=>{
          const l=p[s]?.[p[s].length-1]?.v||100;
          const v=parseFloat((l*(1+(Math.random()-.49)*.008)).toFixed(2));
          dirs[s]=v>=l; // true = went up (green), false = went down (red)
          n[s]=[...(p[s]||[]).slice(1),{t:Date.now(),v}];
        });
        setPriceDir(dirs);
        return n;
      });
    },3000);
    return()=>clearInterval(iv);
  },[chartRange,prices]);

  // Trade chart is separate — regens on tradeRange change
  const[tradeCharts,setTradeCharts]=useState<Record<string,ChartPt[]>>({});
  useEffect(()=>{
    const d:Record<string,ChartPt[]>={};
    Object.keys(COINS).forEach(s=>{d[s]=genChart(prices[s]?.price||100,RANGE_POINTS[tradeRange],RANGE_VOL[tradeRange]);});
    setTradeCharts(d);
  },[tradeRange,tcoin,prices]);

  useEffect(()=>{document.body.style.overflow=sbOpen?"hidden":"";return()=>{document.body.style.overflow="";};},[sbOpen]);

  const toast2=useCallback((msg:string,icon="✓",ok=true)=>{
    setToast({msg,icon,ok});
    if(toastTimerRef.current!==null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current=window.setTimeout(()=>{setToast(null);toastTimerRef.current=null;},3500);
  },[]);
  useEffect(()=>()=>{
    if(toastTimerRef.current!==null) window.clearTimeout(toastTimerRef.current);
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
    setTierInfo(null);
    setBalanceHistory([]);
    setWalletAnalytics(null);
    setAutoInvestPlans([]);
    setPriceAlerts([]);
    setDepositReceipt(null);
    setTxDetail(null);
    setKycStatus({phone:"pending",id:"pending",address:"pending"});
  },[]);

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
        const nextPrices={...FB_PRICES,...mapped};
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

  // Market prices are public: keep both the landing page and signed-in app live.
  useEffect(()=>{
    loadMarketPrices();
    const interval=window.setInterval(loadMarketPrices,20000);
    return()=>window.clearInterval(interval);
  },[loadMarketPrices]);

  const loadData=useCallback(()=>{
    if(accountDataRequestRef.current) return accountDataRequestRef.current;
    const stateVersion=accountStateVersionRef.current;
    const requestId=++accountRequestIdRef.current;
    accountDataRequestRef.current=(async()=>{
      // Each account call is independent — one failing won't block the other.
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
  useEffect(()=>{
    if(!user) return;
    setAccountLoading(true);
    loadData().finally(()=>setAccountLoading(false));
    api.get("/account/tier").then(setTierInfo).catch(e=>console.warn("tier:",e.message));
    if(!localStorage.getItem("wave_tour_seen")) setShowTour(true);
  },[user,loadData]);
  // Keep account balances and transaction history current while the dashboard is open.
  useEffect(()=>{
    if(!user) return;
    const interval=window.setInterval(()=>{loadData();},30000);
    return()=>window.clearInterval(interval);
  },[user,loadData]);

  useEffect(()=>{
    if(!user||(page!=="notifications"&&page!=="dashboard")) return;
    setNotifLoading(true);
    Promise.allSettled([
      api.get("/notifications/updates").then(d=>setSiteUpdates(d.updates??[])).catch(e=>console.warn("site updates:",e.message)),
      api.get("/auth/sessions").then(d=>setLoginHistory(d.sessions??[])).catch(e=>console.warn("login history:",e.message)),
      api.get("/notifications/activity").then(d=>setActivities(d.activities??[])).catch(e=>console.warn("activity:",e.message)),
    ]).finally(()=>setNotifLoading(false));
  },[page,user]);

  const loadCopiers=useCallback(async()=>{
    if(!user) return;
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
  },[user]);

  useEffect(()=>{
    if(!user||(page!=="copy"&&page!=="transactions")) return;
    loadCopiers();
  },[page,user,loadCopiers]);

  const loadManaged=useCallback(async()=>{
    if(!user) return;
    setManagedLoading(true);
    try{
      const d=await api.get("/managed/my");
      setMyManaged(d.portfolios??[]);
    }catch(e:any){
      console.warn("managed:",e.message);
    }finally{
      setManagedLoading(false);
    }
  },[user]);

  useEffect(()=>{
    if(!user||(page!=="managed"&&page!=="transactions")) return;
    loadManaged();
  },[page,user,loadManaged]);

  useEffect(()=>{
    if(!user||page!=="transactions") return;
    api.get("/account/balance-history").then(d=>setBalanceHistory(d.points??[])).catch(e=>console.warn("balance history:",e.message));
    api.get("/account/wallet-analytics").then(setWalletAnalytics).catch(e=>console.warn("wallet analytics:",e.message));
  },[page,user]);

  const handleConnectStrategy=async(strategyId:number,strategyName:string)=>{
    setLoading(true);
    try{
      const d=await api.post(`/strategies/${strategyId}/subscribe`,{});
      toast2(`Connected to ${strategyName}`,"🟢");
      await Promise.all([loadCopiers(),loadData()]);
      return d;
    }catch(e:any){
      toast2(e.message||`Unable to connect to ${strategyName}.`,"⚠",false);
      return null;
    }finally{
      setLoading(false);
    }
  };

  const chargeCashBalance=async(label:string,amount:number)=>{
    if(!Number.isFinite(amount)||amount<=0){
      toast2("Enter a valid amount","⚠",false);
      return null;
    }
    setLoading(true);
    try{
      const d=await api.post("/trades",{type:"investment",amount:Number(amount.toFixed(2)),label});
      await loadData();
      toast2(`${label} activated — $${Number(amount.toFixed(2)).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})} deducted from balance.`,"🟢");
      return d;
    }catch(e:any){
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
    await chargeCashBalance(`${autoTier} auto-invest plan`, amount);
  };

  /* Auth */
  const oauthNotReady=(provider:string)=>{
  toast2(`${provider} sign-in isn't connected yet — this will work automatically once ${provider} OAuth is configured on the backend.`,"⚠",false);
};
  const[loginTurnstileRequired,setLoginTurnstileRequired]=useState(false);
  const[loginTurnstileToken,setLoginTurnstileToken]=useState("");
  const[loginTurnstileKey,setLoginTurnstileKey]=useState(0);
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
      setUser({id:u.id,name:nm,email:u.email,initials,phone:u.phone||undefined,avatarUrl:u.avatarUrl||undefined,role:u.role,permissions:u.permissions,totpEnabled:u.totpEnabled,phoneVerified:u.phoneVerified,kycIdStatus:u.kycIdStatus,kycAddrStatus:u.kycAddrStatus});
      setKycStatus({
        phone:u.phoneVerified||u.phone?"verified":"pending",
        id:u.kycIdStatus==="approved"||u.kycIdStatus==="verified"?"verified":u.kycIdStatus||"pending",
        address:u.kycAddrStatus==="approved"||u.kycAddrStatus==="verified"?"verified":u.kycAddrStatus||"pending",
      });
      if(u.country&&!localStorage.getItem("wave_currency_auto")){
        setAppSettings(p=>({...p,currency:currencyForCountry(u.country)}));
        localStorage.setItem("wave_currency_auto","1");
      }
      toast2(`Welcome back, ${nm.split(" ")[0]}!`,);
    }catch(err:any){
      if(err.code==="TURNSTILE_REQUIRED"){
        setLoginTurnstileRequired(true);
        setLoginTurnstileToken("");setLoginTurnstileKey(k=>k+1);
        setLoginErr(loginTurnstileToken?"Verification failed — please try again.":"Please complete the verification challenge below, then sign in again.");
      }else if(err.code==="EMAIL_VERIFICATION_REQUIRED"){
        setShowResendVerification(true);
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
      // still throw here — show it rather than silently failing.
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
    setUser({id:u.id,name:nm,email:u.email,initials,phone:u.phone||undefined,avatarUrl:u.avatarUrl||undefined,role:u.role,permissions:u.permissions,totpEnabled:u.totpEnabled});
    if(u.country&&!localStorage.getItem("wave_currency_auto")){
      setAppSettings(p=>({...p,currency:currencyForCountry(u.country)}));
      localStorage.setItem("wave_currency_auto","1");
    }
    setPending2FAToken(null);setPendingRiskOtpToken(null);setPendingMfaToken(null);setPendingMfaFactors([]);setPendingMfaPhoneRecommended(false);
    setTwoFACode("");setMfaEmailCode("");
    if(usedBackupCode) toast2(`Welcome back, ${nm.split(" ")[0]}! You used a backup code — generate new ones from Settings when you get a chance.`,"⚠");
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
        // TOTP checked out — now the SMS + email codes that were just sent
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
      setAuthNotice("Phone verified. Finish the form and check your email next.");
    }catch(err:any){setLoginErr(err.message||"Invalid phone verification code.");}
    finally{setPhoneVerifyBusy(false);}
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
      setAppSettings(p=>({...p,currency:currencyForCountry(regCountry)}));
      localStorage.setItem("wave_currency_auto","1");
      setAuthTab("login");
      setEmail(regEmail);
      setPw("");
      toast2("Check your email to finish signup.");
    }catch(err:any){setLoginErr(err.message||"Registration failed.");setRegTurnstileToken("");setRegTurnstileKey(k=>k+1);}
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
      await api.post(`/auth/sessions/${session.id}/logout`,{});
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
      if(!cfg.publicKey) throw new Error("Push isn't configured on the backend yet");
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
      if(!cfg.publicKey) throw new Error("Push isn't configured on the backend yet");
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
  // — worst case is a UI briefly behind reality (fixed by the next normal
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
    if(page!=="referrals"||!user)return;
    setReferralLoading(true);
    api.get("/referrals/me").then(setReferralData).catch(e=>toast2(e.message||"Couldn't load referrals","⚠",false)).finally(()=>setReferralLoading(false));
  },[page,user]);

  const loadAutoInvestPlans=useCallback(()=>{
    api.get("/auto-invest/plans").then(d=>setAutoInvestPlans(d.plans||[])).catch(e=>console.warn("auto-invest plans:",e.message));
  },[]);
  useEffect(()=>{
    if(page!=="stocks"||!user)return;
    loadAutoInvestPlans();
  },[page,user,loadAutoInvestPlans]);
  const doCreateAutoInvest=async()=>{
    const amt=parseFloat(autoInvestAmt);
    if(!amt||amt<25)return toast2("Minimum weekly amount is $25","⚠",false);
    setAutoInvestLoading(true);
    try{
      await api.post("/auto-invest/plans",{symbol:autoInvestSymbol,weeklyAmount:amt});
      setAutoInvestAmt("");
      loadAutoInvestPlans();
      toast2(`Auto-invest set up — $${amt}/week into ${autoInvestSymbol}`);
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

  /* Add phone — two real steps: send code, then verify it. Replaces the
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

  /* Submit ID */
  const doSubmitID=async()=>{
    if(!idFile)return toast2("Please select a file","⚠",false);
    setLoading(true);
    // Simulate upload — in prod you'd upload to S3 and send URL to backend
    await new Promise(r=>setTimeout(r,1200));
    setKycStatus(p=>({...p,id:"review"}));
    setIdOpen(false);toast2("ID submitted for review",);
    setLoading(false);
  };

  /* Submit address */
  const doSubmitAddr=async()=>{
    if(!addrFile)return toast2("Please select a file","⚠",false);
    setLoading(true);
    await new Promise(r=>setTimeout(r,1200));
    setKycStatus(p=>({...p,address:"review"}));
    setAddrOpen(false);toast2("Address proof submitted",);
    setLoading(false);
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
  const[withdrawTurnstileKey,setWithdrawTurnstileKey]=useState(0);
  const[withdrawConfirmOpen,setWithdrawConfirmOpen]=useState(false);
  const[withdrawConfirmTxId,setWithdrawConfirmTxId]=useState<number|null>(null);
  const[withdrawConfirmCode,setWithdrawConfirmCode]=useState("");
  const[withdrawConfirmEmailCode,setWithdrawConfirmEmailCode]=useState("");

  // ── Deposit methods ────────────────────────────────────────────────────
  type DepositMethods={paypal?:{email:string;instructions:string};crypto?:{coins:{symbol:string;name:string;network:string;address:string}[]};bank_transfer?:{bankName:string;accountName:string;accountNumber:string;routingNumber:string;iban:string;swift:string;instructions:string}};
  const[depositMethods,setDepositMethods]=useState<DepositMethods>({});
  const[depositMethod,setDepositMethod]=useState<"paypal"|"crypto"|"bank_transfer"|"">("");
  const[depositCoin,setDepositCoin]=useState("");
  const[depositReference,setDepositReference]=useState("");
  const[connectedWallet,setConnectedWallet]=useState("");
  const[walletConnecting,setWalletConnecting]=useState(false);
  useEffect(()=>{
    if(!user)return;
    api.get("/trades/deposit-methods").then((d:DepositMethods)=>{
      setDepositMethods(d);
      const first=(Object.keys(d)[0]as typeof depositMethod)||"";
      setDepositMethod(first);
      if(d.crypto?.coins?.length)setDepositCoin(d.crypto.coins[0].symbol);
    }).catch(e=>console.warn("deposit-methods:",e.message));
  },[user]);
  const doConnectWallet=async()=>{
    const eth=(window as any).ethereum;
    if(!eth)return toast2("No crypto wallet extension found. Install MetaMask or a similar wallet to connect.","⚠",false);
    setWalletConnecting(true);
    try{
      const accounts:string[]=await eth.request({method:"eth_requestAccounts"});
      if(accounts&&accounts[0]){
        setConnectedWallet(accounts[0]);
        setDepositReference(`Sending from wallet: ${accounts[0]}`);
        toast2("Wallet connected");
      }
    }catch(e:any){toast2(e.message||"Couldn't connect wallet","⚠",false);}
    finally{setWalletConnecting(false);}
  };
  const doTrade=async()=>{
  const amt=parseFloat(tamt);
  if(!amt||amt<=0)return toast2("Enter a valid amount","⚠",false);
  if(ttype==="deposit"&&amt<100)return toast2("Minimum deposit is $100","⚠",false);
  if(ttype==="deposit"&&!depositMethod)return toast2("Choose a deposit method","⚠",false);
  if(ttype==="deposit"&&depositMethod==="crypto"&&!depositCoin)return toast2("Choose a coin","⚠",false);
  if(ttype==="withdraw"&&!withdrawTurnstileToken)return toast2("Please complete the verification challenge.","⚠",false);
  setLoading(true);
  try{
    const d=await api.post("/trades",{
      type:ttype,symbol:tcoin,amount:amt,
      turnstileToken:ttype==="withdraw"?withdrawTurnstileToken:undefined,
      method:ttype==="deposit"?depositMethod:undefined,
      methodDetails:ttype==="deposit"?{coin:depositCoin,reference:depositReference}:undefined,
    });
    if(ttype==="deposit"){
      setDepositReceipt({requestId:d.requestId,amount:amt,timestamp:new Date().toISOString()});
      setDepositReference("");setConnectedWallet("");
    }else if(d.transactionId){
      // Every withdrawal now needs both a phone code and an email code
      // before it's sent to an admin for review — no money moves yet.
      setWithdrawConfirmTxId(d.transactionId);
      setWithdrawConfirmOpen(true);
      toast2(d.message);
    }else{
      toast2(d.message,ttype==="buy"?"🟢":"🔴");
    }
    setTamt("");
    setWithdrawTurnstileToken("");setWithdrawTurnstileKey(k=>k+1);
    await loadData();
  }catch(e:any){
    toast2(e.message,"⚠",false);
    if(ttype==="withdraw"){setWithdrawTurnstileToken("");setWithdrawTurnstileKey(k=>k+1);}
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
    const amt=parseFloat(stockAmt);
    if(!amt||amt<=0)return toast2("Enter a valid number of shares","⚠",false);
    setLoading(true);
    try{
      const d=await api.post("/trades",{type:stockSide,symbol:selStock,amount:amt});
      toast2(d.message,stockSide==="buy"?"🟢":"🔴");
      setStockAmt("");
      await loadData();
    }catch(e:any){toast2(e.message,"⚠",false);}
    finally{setLoading(false);}
  };

  /* Country → default currency. Only covers currencies Wave actually supports (see CURRENCY_SYMBOLS);
     everything else falls back to USD. Applied once at signup — never overwrites a currency the
     user already picked, so returning users' manual choice is never silently reset on login. */
  const EUR_COUNTRIES=new Set(["Austria","Belgium","Croatia","Cyprus","Estonia","Finland","France","Germany","Greece","Ireland","Italy","Latvia","Lithuania","Luxembourg","Malta","Netherlands","Portugal","Slovakia","Slovenia","Spain","Monaco","San Marino","Vatican City","Andorra"]);
  const currencyForCountry=(country?:string):string=>{
    if(!country) return "USD";
    if(country==="Nigeria") return "NGN";
    if(country==="United Kingdom") return "GBP";
    if(EUR_COUNTRIES.has(country)) return "EUR";
    return "USD";
  };

  /* Currency symbol helper */
  const CURRENCY_SYMBOLS:Record<string,string>={USD:"$",EUR:"€",GBP:"£",NGN:"₦",BTC:"₿"};
  const TIER_COLORS:Record<string,{icon:string;fg:string;bg:string}>={
    bronze:{icon:"🥉",fg:"#CD7F32",bg:"rgba(205,127,50,.12)"},
    silver:{icon:"🥈",fg:"#9CA3AF",bg:"rgba(156,163,175,.12)"},
    gold:{icon:"🥇",fg:"#F59E0B",bg:"rgba(245,158,11,.12)"},
    platinum:{icon:"💎",fg:"#67e8f9",bg:"rgba(103,232,249,.12)"},
  };
  // Matches STOCK_NAMES in backend/services/stocks.js exactly — this is
  // display metadata only, the backend decides which symbols get real
  // price data. Badge colors are computed (STOCK_BADGE_PALETTE below)
  // rather than hand-picked per symbol — doesn't scale to hand-pick 40+ colors.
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
  const CURRENCY_RATES:Record<string,number>={USD:1,EUR:0.92,GBP:0.79,NGN:1580,BTC:0.0000148};
  const cur=(usd:number)=>{
    const sym=CURRENCY_SYMBOLS[appSettings.currency]||"$";
    const rate=CURRENCY_RATES[appSettings.currency]||1;
    const val=usd*rate;
    if(appSettings.currency==="BTC") return `${sym}${val.toFixed(6)}`;
    return `${sym}${val.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
  };
  // Full precision belongs in detail views, but a phone header or compact stat
  // card cannot safely fit a long currency string. Use familiar financial
  // notation there while retaining the exact value in the accessible label.
  const compactCur=(usd:number)=>{
    const sym=CURRENCY_SYMBOLS[appSettings.currency]||"$";
    const val=usd*(CURRENCY_RATES[appSettings.currency]||1);
    if(appSettings.currency==="BTC") return cur(usd);
    const abs=Math.abs(val);
    const units:[[number,string],[number,string],[number,string]]=[[1_000_000_000,"B"],[1_000_000,"M"],[1_000,"K"]];
    const unit=units.find(([threshold])=>abs>=threshold);
    if(!unit) return cur(usd);
    const [threshold,suffix]=unit;
    const short=(val/threshold).toLocaleString("en-US",{maximumFractionDigits:abs>=threshold*100?0:1});
    return `${sym}${short}${suffix}`;
  };

  // Real 24h P&L, derived from each holding's price-feed change24h — reverses the
  // percentage to get the dollar move: value * r / (100 + r). Reflects unrealized
  // price movement on *currently held* amounts only; it can't distinguish gains from
  // price movement vs. amount changes from trades made earlier today (would need a
  // balance_history snapshot table for that). Cash is excluded — it doesn't move.
  const dayPnl=port.holdings.reduce((sum,h)=>{
    const r=h.change24h||0;
    if(r===-100) return sum; // avoid divide-by-zero on a 100% drop
    return sum+(h.value*r)/(100+r);
  },0);
  const dayPnlBase=port.totalPortfolioValue-dayPnl; // portfolio value ~24h ago, for a % figure
  const dayPnlPct=dayPnlBase>0?(dayPnl/dayPnlBase)*100:0;

  /* Derived */
  const lcd=charts[selCoin]||[];const lp=lcd[lcd.length-1]?.v||prices[selCoin]?.price||0;
  const selectedHolding=port.holdings.find(h=>h.symbol===selCoin);const selectedStats=COIN_STATS[selCoin];const selectedDetails=COIN_DETAILS[selCoin];
  const tcd=tradeCharts[tcoin]||[];const tlp=tcd[tcd.length-1]?.v||prices[tcoin]?.price||0;
  const tci=prices[tcoin];
  const tsub=tamt&&tci?(parseFloat(tamt)*tci.price).toFixed(2):"0.00";
  const tfee=tamt&&tci?(parseFloat(tamt)*tci.price*.001).toFixed(2):"0.00";
  const ttot=(parseFloat(tsub)+parseFloat(tfee)).toFixed(2);
  const NAV=[
    {id:"dashboard",icon:"dashboard" as const,label:"Dashboard",short:"Home"},
    {id:"trade",icon:"trade" as const,label:"Trade",short:"Trade"},
    {id:"stocks",icon:"stocks" as const,label:"Stocks",short:"Stocks"},
    {id:"transactions",icon:"transactions" as const,label:"Transactions",short:"Transactions"},
    {id:"portfolio",icon:"portfolio" as const,label:"Portfolio",short:"Portfolio"},
    {id:"history",icon:"history" as const,label:"History",short:"History"},
  ];
  const LABELS:Record<string,string>={dashboard:t("dashboard"),trade:t("trade"),transactions:t("transactions"),portfolio:t("portfolio"),history:t("history"),settings:t("settings"),privacy:t("privacy"),notifications:"Notifications",admin:"Admin Center"};
  const SERVICE_NAV=[
    {id:"invest",icon:"invest" as const,label:"Investment Plans"},
    {id:"copy",icon:"signal" as const,label:"Signal Copier"},
    {id:"managed",icon:"managed" as const,label:"Account Management"},
    {id:"referrals",icon:"gift" as const,label:"Referrals"},
  ];
  const FEATURED_PLAN_PRICES:Record<string,number>={Foundation:250,Momentum:1000,Legacy:10000};
  const pageTitle:Record<string,string>={invest:"Investment Plans",copy:"Signal Copier",managed:"Account Management",referrals:"Referrals"};
  const nav=(id:string)=>{setPage(id);setSbOpen(false);};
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
    if(!user) return;
    checkBalancePushStatus();
  },[user]);

  const AvatarDisplay=({size=40,fontSize=15}:{size?:number;fontSize?:number})=>(
    user?.avatarUrl
      ?<img src={user.avatarUrl} style={{width:size,height:size,borderRadius:"50%",objectFit:"cover"}}/>
      :<div className="av" style={{width:size,height:size,fontSize}}>{user?.initials}</div>
  );

  /* Profile circle + dropdown — sits beside the balance chip in both topbars */
  const ProfileMenu=({size=34,fontSize=13}:{size?:number;fontSize?:number})=>{
    const[profileOpen,setProfileOpen]=useState(false);
    const profileRef=useRef<HTMLDivElement>(null);
    useEffect(()=>{
      const h=(e:MouseEvent)=>{ if(profileRef.current&&!profileRef.current.contains(e.target as Node)) setProfileOpen(false); };
      document.addEventListener("mousedown",h);
      return()=>document.removeEventListener("mousedown",h);
    },[]);
    return <div ref={profileRef} className="product-profile" style={{position:"relative"}}>
      <div className="product-profile-trigger" onClick={()=>setProfileOpen(o=>!o)} onKeyDown={e=>onActivate(e,()=>setProfileOpen(o=>!o))} style={{cursor:"pointer",borderRadius:"50%",border:"2px solid var(--border-strong)",lineHeight:0,transition:"border-color .15s"}} title={user?.name} role="button" tabIndex={0} aria-label="Profile menu" aria-expanded={profileOpen}>
        <AvatarDisplay size={size} fontSize={fontSize}/>
      </div>
      {profileOpen&&(
        <div className="product-profile-popover">
          <div style={{padding:"8px 10px",marginBottom:2}}>
            <div style={{fontSize:12,fontWeight:700,color:"var(--text)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{user?.name}</div>
            <div style={{fontSize:10,color:"var(--text3)",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{user?.email}</div>
          </div>
          <div className="sitem" style={{margin:"1px 0",borderRadius:10}} onClick={()=>{nav("settings");setProfileOpen(false);}}>
            <span className="sicon"><AppIcon name="settings" size={16}/></span>Profile &amp; Settings
          </div>
          <div className="sitem" style={{margin:"1px 0",borderRadius:10}} onClick={()=>{nav("notifications");setProfileOpen(false);}}>
            <span className="sicon"><AppIcon name="notifications" size={16}/></span>Notifications
          </div>
          <div className="sitem" style={{margin:"1px 0",borderRadius:10,color:"var(--red)"}} onClick={()=>{setProfileOpen(false);doLogout();}}>
            <span className="sicon"><ProductIcon name="logout" size={16}/></span>
            Log Out
          </div>
        </div>
      )}
    </div>;
  };

  /* ═══════════ LOGIN ═══════════ */
  if(authChecking||(accountLoading&&!user)) return(
    <div className={`app app-loading ${resolvedTheme==="Light"?"theme-light":""}`} role="status" aria-live="polite">
      <div className="loading-shell">
        <div className="loading-wordmark"><WaveLogo size={42}/><span>ave</span></div>
        <div className="loading-preview" aria-hidden="true">
          <span className="loading-preview-eyebrow"/>
          <span className="loading-preview-value"/>
          <span className="loading-preview-chart"><i/><i/><i/><i/><i/><i/><i/></span>
        </div>
        <p className="loading-copy"><span className="loading-status-dot"/>{authChecking?"Restoring your secure session…":"Loading your workspace…"}</p>
      </div>
    </div>
  );
  const cycleTheme = () => {
    const order: ("Light" | "Dark" | "System")[] = ["Light", "Dark", "System"];
    const next = order[(order.indexOf(appSettings.theme as any) + 1) % order.length];
    setAppSettings((p) => ({ ...p, theme: next }));
    toast2(`Theme switched to ${next}`);
  };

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
          loginTurnstileKey={loginTurnstileKey}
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
          regPhoneToken={regPhoneToken}
          regVerifiedPhone={regVerifiedPhone}
          phoneVerifyBusy={phoneVerifyBusy}
          onSendSignupPhoneCode={sendSignupPhoneCode}
          onVerifySignupPhoneCode={verifySignupPhoneCode}
          regAgree={regAgree}
          setRegAgree={setRegAgree}
          regReferralCode={regReferralCode}
          setRegReferralCode={setRegReferralCode}
          setRegTurnstileToken={setRegTurnstileToken}
          regTurnstileKey={regTurnstileKey}
          onSubmitRegister={doRegister}
        />
        </Suspense>
      )}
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
    <div className={`app dashboard-shell ${resolvedTheme==="Light"?"theme-light":""}`}>
      {signingOut&&<div className="signout-overlay" role="status" aria-live="polite"><div className="signout-spinner"/><div className="signout-label">Signing you out…</div></div>}
      {/* Modals */}
      <Modal open={editOpen} onClose={()=>setEditOpen(false)} title="Edit Profile">
        <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:20}}>
          <div onClick={()=>avatarInput.current?.click()} style={{width:80,height:80,borderRadius:"50%",border:"2px solid var(--brass-rule)",overflow:"hidden",cursor:"pointer",flexShrink:0,display:"flex",alignItems:"center",justifyContent:"center",background:"var(--ledger-bg)",position:"relative"}}>
            {avatarPreview||user?.avatarUrl
              ?<img src={avatarPreview||user?.avatarUrl} style={{width:"100%",height:"100%",objectFit:"cover"}} alt="Profile avatar"/>
              :<span className="mono" style={{fontWeight:700,fontSize:22,color:"var(--ledger-ink)"}}>{user?.initials}</span>
            }
            <div style={{position:"absolute",inset:0,background:"rgba(10,17,21,.55)",display:"flex",alignItems:"center",justifyContent:"center",opacity:0,transition:"opacity .15s",color:"var(--ledger-ink)"}} onMouseEnter={e=>(e.currentTarget.style.opacity="1")} onMouseLeave={e=>(e.currentTarget.style.opacity="0")}>
              <ObservatoryIcons.Upload size={18} aria-hidden="true"/>
            </div>
          </div>
          <div>
            <div style={{fontSize:13,color:"var(--text2)",fontWeight:500,marginBottom:4}}>Click avatar to change photo</div>
            <div style={{fontSize:11,color:"var(--text3)"}}>JPG, PNG or GIF · Max 5MB</div>
          </div>
          <input ref={avatarInput} type="file" accept="image/*" style={{display:"none"}} onChange={onAvatarPick}/>
        </div>
        <div style={{marginBottom:12}}>
          <div className="tlab">Display Name</div>
          <input className="inp" placeholder={user?.name} defaultValue={user?.name} onChange={e=>setEditName(e.target.value)}/>
        </div>
        <div style={{marginBottom:20}}>
          <div className="tlab">Email</div>
          <input className="inp" value={user?.email} disabled style={{opacity:.5,cursor:"not-allowed"}}/>
          <div style={{fontSize:11,color:"var(--text3)",marginTop:5}}>Email cannot be changed here</div>
        </div>
        <button className="btn btn-primary" style={{width:"100%",justifyContent:"center"}} onClick={doSaveProfile} disabled={loading}>
          {loading?<BusyText>Saving…</BusyText>:"Save Changes"}
        </button>
      </Modal>

      <Modal open={phoneOpen} onClose={()=>{setPhoneOpen(false);setPhoneStage("enter");setPhoneCode("");}} title="Add Phone Number">
        {phoneStage==="enter"?<>
          <div style={{fontSize:13,color:"var(--text3)",marginBottom:16}}>We'll send a verification code to this number.</div>
          <div className="tlab">Phone Number</div>
          <input className="inp" placeholder="+1 (555) 000-0000" type="tel" style={{marginBottom:20}} value={phoneInput} onChange={e=>setPhoneInput(e.target.value)}/>
          <button className="btn btn-primary" style={{width:"100%",justifyContent:"center"}} onClick={doSendPhoneCode} disabled={loading}>
            {loading?<BusyText>Sending…</BusyText>:"Send Verification Code"}
          </button>
        </>:<>
          <div style={{fontSize:13,color:"var(--text3)",marginBottom:16}}>Enter the code we texted to {phoneInput}.</div>
          <input className="inp" placeholder="123456" inputMode="numeric" style={{marginBottom:12,letterSpacing:2,textAlign:"center",fontSize:18}} value={phoneCode} onChange={e=>setPhoneCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doVerifyPhoneCode()}/>
          <button className="btn btn-primary" style={{width:"100%",justifyContent:"center",marginBottom:10}} onClick={doVerifyPhoneCode} disabled={loading}>
            {loading?<BusyText>Verifying…</BusyText>:"Verify"}
          </button>
          <button className="btn btn-ghost" style={{width:"100%"}} onClick={()=>setPhoneStage("enter")}>Use a different number</button>
        </>}
      </Modal>

      <Modal open={idOpen} onClose={()=>setIdOpen(false)} title="Upload Government ID">
        <div style={{fontSize:13,color:"var(--text3)",marginBottom:16}}>Upload a clear photo of your passport, national ID or driver's license.</div>
        <div onClick={()=>idInput.current?.click()} style={{border:"2px dashed var(--border-strong)",borderRadius:16,padding:"32px 20px",textAlign:"center",cursor:"pointer",marginBottom:20,transition:"border-color .15s"}}>
          <div style={{display:"flex",justifyContent:"center",marginBottom:10,color:"var(--accent-brass)"}}>
            <ObservatoryIcons.UserCheck size={28} aria-hidden="true"/>
          </div>
          {idFile?<div style={{color:"var(--signal-teal)",fontWeight:600,fontSize:13,display:"inline-flex",alignItems:"center",gap:6}}><ObservatoryIcons.Check size={14} aria-hidden="true"/> {idFile.name}</div>:<div style={{color:"var(--ink-3)",fontSize:13}}>Click to upload · JPG, PNG or PDF · Max 10MB</div>}
        </div>
        <input ref={idInput} type="file" accept="image/*,.pdf" style={{display:"none"}} onChange={e=>{const f=e.target.files?.[0];if(f)setIdFile(f);}}/>
        <button className="btn btn-primary" style={{width:"100%",justifyContent:"center"}} onClick={doSubmitID} disabled={loading}>
          {loading?<BusyText>Uploading…</BusyText>:"Submit for Review"}
        </button>
      </Modal>

      <Modal open={addrOpen} onClose={()=>setAddrOpen(false)} title="Upload Address Proof">
        <div style={{fontSize:13,color:"var(--text3)",marginBottom:16}}>Upload a utility bill, bank statement or council tax letter dated within the last 3 months.</div>
        <div onClick={()=>addrInput.current?.click()} style={{border:"2px dashed var(--border-strong)",borderRadius:"var(--radius-md)",padding:"32px 20px",textAlign:"center",cursor:"pointer",marginBottom:20,transition:"border-color .15s"}}>
          <div style={{display:"flex",justifyContent:"center",marginBottom:10,color:"var(--accent-brass)"}}>
            <ObservatoryIcons.FileCheck2 size={28} aria-hidden="true"/>
          </div>
          {addrFile?<div style={{color:"var(--signal-teal)",fontWeight:600,fontSize:13,display:"inline-flex",alignItems:"center",gap:6}}><ObservatoryIcons.Check size={14} aria-hidden="true"/> {addrFile.name}</div>:<div style={{color:"var(--ink-3)",fontSize:13}}>Click to upload · JPG, PNG or PDF · Max 10MB</div>}
        </div>
        <input ref={addrInput} type="file" accept="image/*,.pdf" style={{display:"none"}} onChange={e=>{const f=e.target.files?.[0];if(f)setAddrFile(f);}}/>
        <button className="btn btn-primary" style={{width:"100%",justifyContent:"center"}} onClick={doSubmitAddr} disabled={loading}>
          {loading?<BusyText>Uploading…</BusyText>:"Submit for Review"}
        </button>
      </Modal>

      <Modal open={pwOpen} onClose={()=>setPwOpen(false)} title="Change Password">
        <div className="tlab">Current Password</div>
        <input className="inp" type="password" placeholder="Enter current password" style={{marginBottom:12}} value={pwCurrent} onChange={e=>setPwCurrent(e.target.value)}/>
        <div className="tlab">New Password</div>
        <input className="inp" type="password" placeholder="Min. 8 characters" style={{marginBottom:12}} value={pwNew} onChange={e=>setPwNew(e.target.value)}/>
        <div className="tlab">Confirm New Password</div>
        <input className="inp" type="password" placeholder="Repeat new password" style={{marginBottom:20}} value={pwConfirm} onChange={e=>setPwConfirm(e.target.value)}/>
        <button className="btn btn-primary" style={{width:"100%",justifyContent:"center"}} onClick={doChangePassword} disabled={loading}>
          {loading?<BusyText>Updating…</BusyText>:"Update Password"}
        </button>
      </Modal>

      <Modal open={deleteOpen} onClose={()=>setDeleteOpen(false)} title="Close Account">
        <div style={{color:"var(--red)",fontSize:13,marginBottom:16,lineHeight:1.6}}>This is permanent and cannot be undone. All your data, holdings and history will be erased.</div>
        <div className="tlab">Type DELETE to confirm</div>
        <input className="inp" placeholder="DELETE" style={{marginBottom:20}} value={deleteConfirm} onChange={e=>setDeleteConfirm(e.target.value)}/>
        <button className="btn btn-danger" style={{width:"100%",justifyContent:"center"}} disabled={deleteConfirm!=="DELETE"||loading} onClick={requestAccountDeletion}>
          {loading?<BusyText>Submitting…</BusyText>:"Delete My Account"}
        </button>
      </Modal>

      <Modal open={twoFASetupOpen} onClose={()=>{setTwoFASetupOpen(false);if(twoFAStage==="backupCodes")setTwoFAStage("qr");}} title={twoFAStage==="qr"?"Set Up Two-Factor Auth":"Save Your Backup Codes"}>
        {twoFAStage==="qr"?<>
          <div style={{fontSize:13,color:"var(--text3)",marginBottom:16,lineHeight:1.6}}>Scan this QR code with an authenticator app (Google Authenticator, Authy, 1Password, etc.), then enter the 6-digit code it shows.</div>
          {twoFAQr?<div style={{display:"flex",justifyContent:"center",marginBottom:16}}><img src={twoFAQr} alt="2FA QR code" style={{width:180,height:180,borderRadius:8,background:"#fff",padding:8}}/></div>
            :<div style={{textAlign:"center",padding:20,color:"var(--text3)",fontSize:13}}>Generating QR code…</div>}
          {twoFASecret&&<div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,fontSize:11,color:"var(--text3)",textAlign:"center",marginBottom:16,flexWrap:"wrap"}}>
            <span>Can't scan? Enter manually: <b style={{color:"var(--text2)",wordBreak:"break-all"}}>{twoFASecret}</b></span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={()=>{navigator.clipboard?.writeText(twoFASecret);toast2("Secret copied");}}>Copy</button>
          </div>}
          <input className="inp" placeholder="123456" inputMode="numeric" style={{marginBottom:16,letterSpacing:2,textAlign:"center",fontSize:18}} value={twoFASetupCode} onChange={e=>setTwoFASetupCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&confirmTwoFASetup()}/>
          <button className="btn btn-primary btn-lg" style={{width:"100%",justifyContent:"center"}} disabled={loading||!twoFASecret} onClick={confirmTwoFASetup}>{loading?<BusyText>Verifying…</BusyText>:"Enable 2FA"}</button>
        </>:<>
          <div style={{fontSize:13,color:"var(--red)",marginBottom:16,lineHeight:1.6}}>Save these backup codes somewhere safe. Each one can be used once to sign in if you lose access to your authenticator app — they won't be shown again.</div>
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:20,fontFamily:"monospace",fontSize:14}}>
            {twoFABackupCodes.map(c=><div key={c} style={{background:"var(--bg2)",borderRadius:"var(--radius-xs)",padding:"8px 10px",textAlign:"center"}}>{c}</div>)}
          </div>
          <button className="btn btn-primary btn-lg" style={{width:"100%",justifyContent:"center"}} onClick={()=>{setTwoFASetupOpen(false);setTwoFAStage("qr");toast2("Two-factor authentication enabled.");}}>I've saved these codes</button>
        </>}
      </Modal>

      <Modal open={twoFADisableOpen} onClose={()=>{setTwoFADisableOpen(false);setTwoFADisablePw("");setTwoFADisableCode("");}} title="Turn Off Two-Factor Auth">
        <div style={{fontSize:13,color:"var(--text3)",marginBottom:16,lineHeight:1.6}}>Confirm your password and a current authenticator code to disable 2FA.</div>
        <div className="tlab">Password</div>
        <input className="inp" type="password" style={{marginBottom:12}} value={twoFADisablePw} onChange={e=>setTwoFADisablePw(e.target.value)}/>
        <div className="tlab">Authenticator code</div>
        <input className="inp" placeholder="123456" inputMode="numeric" style={{marginBottom:20,letterSpacing:2,textAlign:"center",fontSize:18}} value={twoFADisableCode} onChange={e=>setTwoFADisableCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&confirmTwoFADisable()}/>
        <button className="btn btn-danger" style={{width:"100%",justifyContent:"center"}} disabled={loading||!twoFADisablePw||!twoFADisableCode.trim()} onClick={confirmTwoFADisable}>{loading?<BusyText>Disabling…</BusyText>:"Turn Off 2FA"}</button>
      </Modal>

      <Modal open={withdrawConfirmOpen} onClose={()=>{setWithdrawConfirmOpen(false);setWithdrawConfirmCode("");setWithdrawConfirmEmailCode("");}} title="Confirm Withdrawal">
        <div style={{fontSize:13,color:"var(--text3)",marginBottom:16,lineHeight:1.6}}>For your security, this withdrawal needs both a code texted to your verified phone and a code emailed to you. Once verified, it's sent to our team for review.</div>
        <div style={{fontSize:10,fontWeight:600,color:"var(--text3)",letterSpacing:".5px",textTransform:"uppercase",marginBottom:4}}>Code from your phone</div>
        <input className="inp" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" style={{marginBottom:6,letterSpacing:2,textAlign:"center",fontSize:18}} value={withdrawConfirmCode} onChange={e=>setWithdrawConfirmCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doConfirmWithdrawal()}/>
        <div style={{textAlign:"center",marginBottom:14}}>
          <button type="button" style={{background:"none",border:"none",padding:0,fontSize:12,color:"var(--text3)",cursor:"pointer",textDecoration:"underline"}} disabled={withdrawResendBusy} onClick={()=>doResendWithdrawCode("sms")}>Resend text</button>
          <span style={{color:"var(--text3)",margin:"0 8px"}}>·</span>
          <button type="button" style={{background:"none",border:"none",padding:0,fontSize:12,color:"var(--text3)",cursor:"pointer",textDecoration:"underline"}} disabled={withdrawResendBusy} onClick={()=>doResendWithdrawCode("voice")}>Call me instead</button>
        </div>
        <div style={{fontSize:10,fontWeight:600,color:"var(--text3)",letterSpacing:".5px",textTransform:"uppercase",marginBottom:4}}>Code from your email</div>
        <input className="inp" placeholder="123456" inputMode="numeric" autoComplete="one-time-code" style={{marginBottom:20,letterSpacing:2,textAlign:"center",fontSize:18}} value={withdrawConfirmEmailCode} onChange={e=>setWithdrawConfirmEmailCode(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doConfirmWithdrawal()}/>
        <button className="btn btn-danger" style={{width:"100%",justifyContent:"center"}} disabled={loading||!withdrawConfirmCode.trim()||!withdrawConfirmEmailCode.trim()} onClick={doConfirmWithdrawal}>{loading?<BusyText>Verifying…</BusyText>:"Verify & Send for Review"}</button>
      </Modal>

      <Modal open={priceAlertsOpen} onClose={()=>setPriceAlertsOpen(false)} title="Price Alerts">
        <div style={{fontSize:12,color:"var(--text3)",marginBottom:16}}>Get a push notification when a coin or stock crosses a price you set.</div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
          <select className="inp" value={paSymbol} onChange={e=>setPaSymbol(e.target.value)}>
            <optgroup label="Crypto">{Object.keys(COINS).map(sym=><option key={sym} value={sym}>{sym}</option>)}</optgroup>
            <optgroup label="Stocks">{Object.keys(STOCK_NAMES).map(sym=><option key={sym} value={sym}>{sym}</option>)}</optgroup>
          </select>
          <select className="inp" value={paCondition} onChange={e=>setPaCondition(e.target.value as "above"|"below")}>
            <option value="above">Goes above</option>
            <option value="below">Drops below</option>
          </select>
        </div>
        <div style={{display:"flex",gap:8,marginBottom:20}}>
          <input className="inp" type="number" placeholder="Target price" inputMode="decimal" value={paTarget} onChange={e=>setPaTarget(e.target.value)} onKeyDown={e=>e.key==="Enter"&&doCreatePriceAlert()}/>
          <button className="btn btn-primary" onClick={doCreatePriceAlert} disabled={paLoading}>{paLoading?<BusyText>Adding…</BusyText>:"Add"}</button>
        </div>
        {priceAlerts.filter(a=>a.status==="active").length===0
          ?<div style={{fontSize:12,color:"var(--text3)",textAlign:"center",padding:"12px 0"}}>No active alerts yet.</div>
          :priceAlerts.filter(a=>a.status==="active").map(a=>(
            <div key={a.id} className="setting-row" style={{padding:"10px 0"}}>
              <div style={{fontSize:13}}><b>{a.symbol}</b> {a.condition==="above"?"above":"below"} ${a.target_price.toLocaleString()}</div>
              <button className="btn btn-ghost btn-sm" onClick={()=>doCancelPriceAlert(a.id)}>Remove</button>
            </div>
          ))}
      </Modal>

      {/* Sidebar */}
      <div ref={sidebarRef} tabIndex={0} role="navigation" aria-label="Sidebar navigation" className={`sidebar product-sidebar ${sbOpen?"open":""} ${sbCollapsed?"collapsed":""}`} onKeyDown={onSidebarKeyDown} onTouchStart={onSidebarTouchStart} onTouchMove={onSidebarTouchMove} onTouchEnd={onSidebarTouchEnd}>
        <div className="shead">
          <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
            <WaveLogo size={24}/>
            <span className="slogo slogo-text">WAVE</span>
          </div>
          <div className="sb-close" onClick={()=>{setSbOpen(false);setSbCollapsed(true);}} onKeyDown={e=>onActivate(e,()=>{setSbOpen(false);setSbCollapsed(true);})} title="Collapse navigation" role="button" tabIndex={0} aria-label="Collapse navigation">
            <ObservatoryIcons.ChevronLeft size={16} aria-hidden="true"/>
          </div>
        </div>
        <div className="ssec">Main</div>
        {NAV.map(n=>(
          <div key={n.id} className={`sitem ${page===n.id?"active":""}`} onClick={()=>nav(n.id)} onKeyDown={e=>onActivate(e,()=>nav(n.id))} role="button" tabIndex={0} aria-current={page===n.id?"page":undefined} aria-label={n.label} title={sbCollapsed?n.label:undefined}>
            <span className="sicon"><AppIcon name={n.icon} size={17}/></span><span className="slabel">{n.label}</span>
          </div>
        ))}
        <div className="ssec" style={{marginTop:18}}>Wealth Services</div>
        {SERVICE_NAV.map(n=>(
          <div key={n.id} className={`sitem ${page===n.id?"active":""}`} onClick={()=>nav(n.id)} onKeyDown={e=>onActivate(e,()=>nav(n.id))} role="button" tabIndex={0} aria-current={page===n.id?"page":undefined} aria-label={n.label} title={sbCollapsed?n.label:undefined}>
            <span className="sicon"><AppIcon name={n.icon} size={17}/></span><span className="slabel">{n.label}</span>
          </div>
        ))}
        {isAdmin&&<>
          <div className="ssec" style={{marginTop:18}}>Admin</div>
          <div className={`sitem ${page==="admin"?"active":""}`} onClick={()=>nav("admin")} onKeyDown={e=>onActivate(e,()=>nav("admin"))} role="button" tabIndex={0} aria-current={page==="admin"?"page":undefined} aria-label="Admin Center" title={sbCollapsed?"Admin Center":undefined}>
            <span className="sicon"><AppIcon name="plus" size={17}/></span><span className="slabel">Admin Center</span>
          </div>
        </>}
        <div className="ssec" style={{marginTop:8}}>Account</div>
        <div className={`sitem ${page==="settings"?"active":""}`} onClick={()=>nav("settings")} onKeyDown={e=>onActivate(e,()=>nav("settings"))} role="button" tabIndex={0} aria-current={page==="settings"?"page":undefined} aria-label="Settings" title={sbCollapsed?"Settings":undefined}>
          <span className="sicon"><AppIcon name="settings" size={17}/></span><span className="slabel">Settings</span>
        </div>
        <div className={`sitem ${page==="notifications"?"active":""}`} onClick={()=>nav("notifications")} onKeyDown={e=>onActivate(e,()=>nav("notifications"))} role="button" tabIndex={0} aria-current={page==="notifications"?"page":undefined} style={{position:"relative"}} aria-label="Notifications" title={sbCollapsed?"Notifications":undefined}>
          <span className="sicon">
            <ObservatoryIcons.Bell size={17} aria-hidden="true"/>
          </span>
          <span className="slabel">Notifications</span>
          {(siteUpdates.length>0||activities.length>0)&&<span className="unread-dot" aria-label="Recent updates available"/>}
        </div>
        <div className="sbot">
          <div className="suser" onClick={()=>nav("settings")} onKeyDown={e=>onActivate(e,()=>nav("settings"))} role="button" tabIndex={0} aria-label="Open profile settings">
            <AvatarDisplay size={34} fontSize={13}/>
            <div style={{flex:1,minWidth:0}}><div className="suname">{user.name}</div><div className="suemail">{user.email}</div></div>
            {/* SVG logout icon */}
            <div className="logbtn" onClick={e=>{e.stopPropagation();doLogout();}} onKeyDown={e=>onActivate(e,()=>doLogout())} title="Sign out" role="button" tabIndex={0} aria-label="Sign out">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
            </div>
          </div>
        </div>
      </div>

      {/* Overlay — closes the sidebar on mobile when tapped outside it */}
      <div className={`overlay ${sbOpen?"open":""}`} onClick={()=>setSbOpen(false)}/>

     
      {/* Main */}
      <div className={`main product-main ${page!=="dashboard"?"workspace-page-active":""} ${sbCollapsed?"sb-collapsed":""}`}>
        {/* Mobile topbar */}
        <div className="mtop product-mobile-topbar">
          <div className="mlogo-row">
            <div className="mmenu" onClick={()=>setSbOpen(true)} onKeyDown={e=>onActivate(e,()=>setSbOpen(true))} role="button" tabIndex={0} aria-label="Open navigation menu">
              <svg width="22" height="16" viewBox="0 0 22 16" fill="none"><rect y="0" width="22" height="2.5" rx="1.25" fill="currentColor"/><rect y="6.75" width="16" height="2.5" rx="1.25" fill="currentColor"/><rect y="13.5" width="22" height="2.5" rx="1.25" fill="currentColor"/></svg>
            </div>
            <WaveLogo size={24}/><div className="mlogo">Wave</div>
          </div>
          <div className="mobile-topbar-actions">
            <button type="button" className="mchip balance-chip mobile-balance-chip" onClick={goToDeposit} title={`Total balance: ${cur(port.totalValue)}. Add funds.`} aria-label={`Total balance: ${cur(port.totalValue)}. Add funds.`}><span>Balance</span><strong>{compactCur(port.totalValue)}</strong></button>
            <ProfileMenu size={30} fontSize={12}/>
          </div>
        </div>

        {/* Mobile: clean title row without eyebrow kickers */}
        {mob&&(
          page==="dashboard"?(
            <div className="product-mobile-greeting" style={{marginBottom:12}}>
              <div className="app-topbar-title">
                Welcome back, <span>{user.name.split(" ")[0]}</span>
              </div>
              <div className="muted mono" style={{fontSize:12}}>
                {new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}
              </div>
            </div>
          ):(
            <div className="product-mobile-page-intro">
              {page==="coin"
                ? `${COINS[selCoin]?.name||selCoin} (${selCoin})`
                : (LANG[appSettings.language]?.[page]||LABELS[page]||pageTitle[page]||page)
              }
            </div>
          )
        )}

        {/* Desktop topbar */}
        <div className="topbar product-topbar">
          <div className="product-topbar-intro" style={{display:"flex",alignItems:"center",gap:12}}>
            {sbCollapsed&&<button type="button" className="sb-open" style={{display:"inline-flex"}} onClick={()=>setSbCollapsed(false)} title="Expand navigation" aria-label="Expand navigation">
              <ObservatoryIcons.Menu size={17} aria-hidden="true"/>
            </button>}
            <div className="product-greeting-block">
              <h1 className="app-topbar-title">
                {page==="dashboard"
                  ? <>Welcome back, <span>{user.name.split(" ")[0]}</span></>
                  : page==="coin"
                    ? `${COINS[selCoin]?.name||selCoin} (${selCoin})`
                    : (LANG[appSettings.language]?.[page]||LABELS[page]||pageTitle[page])
                }
              </h1>
              <div className="muted mono" style={{fontSize:12}}>{new Date().toLocaleDateString("en-US",{weekday:"long",year:"numeric",month:"long",day:"numeric"})}</div>
            </div>
          </div>
          <div className="product-topbar-actions">
            <button type="button" className="tchip balance-chip dashboard-total-balance" onClick={goToDeposit} title="Add funds or view your cash balance">
              <span className="muted">Total balance</span><strong>{cur(port.totalValue)}</strong>
            </button>
            <ProfileMenu/>
          </div>
        </div>        {/* ══ DASHBOARD ══ */}
        {page==="admin"&&<ErrorBoundary boundaryName="admin-panel" userId={user?.id} fallback={
          <div className="gcard" style={{padding:32,textAlign:"center"}}>
            <div style={{marginBottom:10,display:"flex",justifyContent:"center"}}><ObservatoryIcons.AlertTriangle size={28} className="negative" aria-hidden="true"/></div>
            <div style={{fontSize:15,fontWeight:700,marginBottom:6}}>Admin panel hit an error</div>
            <div style={{fontSize:13,color:"var(--text3)",marginBottom:16}}>The rest of the app is unaffected. Try switching pages and back, or reload.</div>
            <button className="btn btn-primary" onClick={()=>setPage("dashboard")}>Back to Dashboard</button>
          </div>
        }><Suspense fallback={<div className="gcard skeleton" style={{minHeight:360}} aria-label="Loading admin center"/>}><AdminPanel currentUser={user} notify={toast2}/></Suspense></ErrorBoundary>}

        <Modal open={showTour} onClose={dismissTour} title="Welcome to Wave">
          <div style={{fontSize:13,color:"var(--ink-2)",lineHeight:1.7}}>
            <p><b>Dashboard</b> — your balances, live markets, and holdings at a glance.</p>
            <p><b>Trade</b> — buy, sell, deposit, or withdraw.</p>
            <p><b>Portfolio</b> — a full breakdown of everything you hold.</p>
            <p><b>Settings</b> — manage your profile, security, and preferences.</p>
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
          charts={charts}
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



        {/* ══ TRADE ══ */}
        {page==="coin"&&(
          <div className="page-wrap product-page product-asset-page">
            <button className="btn btn-ghost btn-sm" onClick={()=>nav("dashboard")} style={{marginBottom:22}}>← Back to dashboard</button>
            <div className="coin-detail-head gcard">
              <div style={{display:"flex",alignItems:"center",gap:15,minWidth:0}}>
                <CoinIcon symbol={selCoin} size={52}/>
                <div><div style={{display:"flex",alignItems:"center",gap:9,flexWrap:"wrap"}}><h1 className="coin-detail-title">{COINS[selCoin]?.name}</h1><span className="badge badge-gray">{selCoin}</span></div><div style={{fontSize:12,color:"var(--text3)",marginTop:5}}>Live market overview</div></div>
              </div>
              <div className="coin-detail-actions"><button className="btn btn-ghost" onClick={()=>toggleWatch(selCoin)}>{watchlist.includes(selCoin)?"★ Watching":"☆ Watch"}</button><button className="btn btn-primary" onClick={()=>{setTtype("buy");nav("trade");}}>Buy {selCoin}</button></div>
            </div>
            <div className="coin-detail-grid" style={{marginTop:18}}>
              <div className="gcard coin-chart-card">
                <div style={{display:"flex",justifyContent:"space-between",gap:14,alignItems:"flex-start",flexWrap:"wrap",marginBottom:18}}>
                  <div><div style={{fontSize:11,color:"var(--text3)",fontWeight:700,letterSpacing:".9px",textTransform:"uppercase",marginBottom:7}}>{selCoin} price</div><div className="coin-detail-price">${lp.toLocaleString()}</div><div className="pchg" style={{color:(prices[selCoin]?.change24h||0)>=0?"var(--green)":"var(--red)"}}>{(prices[selCoin]?.change24h||0)>=0?"▲":"▼"} {Math.abs(prices[selCoin]?.change24h||0).toFixed(2)}% <span style={{color:"var(--text3)",fontSize:11}}>today</span></div></div>
                  <div className="range-pills">{(["1H","1D","1W","1M"] as Range[]).map(r=><button key={r} className={`chip ${chartRange===r?"active":""}`} onClick={()=>setChartRange(r)}>{r}</button>)}</div>
                </div>
                <ResponsiveContainer width="100%" height={mob?210:280}><AreaChart data={lcd}><defs><linearGradient id={`coin-detail-${selCoin}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={COINS[selCoin]?.color} stopOpacity={.35}/><stop offset="100%" stopColor={COINS[selCoin]?.color} stopOpacity={0}/></linearGradient></defs><XAxis dataKey="t" hide/><YAxis hide domain={["auto","auto"]}/><Tooltip content={CT}/><Area type="monotone" dataKey="v" stroke={COINS[selCoin]?.color} strokeWidth={2.6} fill={`url(#coin-detail-${selCoin})`} dot={false}/></AreaChart></ResponsiveContainer>
              </div>
              <div className="gcard">
                <div className="stitle">Your position</div>
                <div className="coin-position-value">{selectedHolding?.amount||0} <span>{selCoin}</span></div>
                <div style={{fontSize:13,color:"var(--text2)",marginTop:5}}>{cur(selectedHolding?.value||0)} current value</div>
                <div style={{height:1,background:"var(--border)",margin:"22px 0"}}/>
                <div className="coin-mini-row"><span>Average market price</span><b>${lp.toLocaleString()}</b></div>
                <div className="coin-mini-row"><span>24h movement</span><b style={{color:(prices[selCoin]?.change24h||0)>=0?"var(--green)":"var(--red)"}}>{(prices[selCoin]?.change24h||0)>=0?"+":""}{(prices[selCoin]?.change24h||0).toFixed(2)}%</b></div>
                <button className="btn btn-primary" style={{width:"100%",marginTop:22}} onClick={()=>{setTtype("buy");nav("trade");}}>Trade {selCoin}</button>
              </div>
            </div>
            <div className="coin-stat-grid" style={{marginTop:18}}>
              {[{label:"Market cap",value:selectedStats?.cap||"—"},{label:"24h volume",value:selectedStats?.vol||"—"},{label:"Circulating supply",value:selectedStats?.supply||"—"},{label:"All-time high",value:selectedDetails?.ath||"—"},{label:"Market rank",value:selectedDetails?.rank||"—"}].map(item=><div className="gcard coin-stat" key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}
            </div>
            <div className="gcard" style={{marginTop:18}}><div className="stitle">About {COINS[selCoin]?.name}</div><p style={{maxWidth:720,fontSize:14,lineHeight:1.75,color:"var(--text2)"}}>{selectedDetails?.about}</p></div>
          </div>
        )}

        {page==="trade"&&(
          <div className="page-wrap product-page product-trade-page">
          <div className="tgrid">
            <div className="gcard tcrd">
              <div className="ttabs">
                {(["buy","sell"] as const).map(t=>(
                  <button key={t} className={`ttab ${ttype===t?`active ${t}`:""}`} onClick={()=>{setTtype(t);setTamt("");}}>
                    {t.charAt(0).toUpperCase()+t.slice(1)}
                  </button>
                ))}
              </div>

              {(ttype==="buy"||ttype==="sell")&&<>
                <div className="tlab">Asset</div>
                <select className="sel" value={tcoin} onChange={e=>setTcoin(e.target.value)} style={{marginBottom:12}}>
                  {Object.entries(COINS).map(([s,m])=><option key={s} value={s}>{s} — {m.name}</option>)}
                </select>
                <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",background:"var(--surface)",borderRadius:10,marginBottom:14,border:"1px solid var(--border)"}}>
                  <CoinIcon symbol={tcoin} size={28}/>
                  <div><div style={{fontSize:13,fontWeight:700,color:"var(--text)"}}>{COINS[tcoin]?.name}</div><div style={{fontSize:11,color:"var(--text3)"}}>${(tci?.price||0).toLocaleString()} per {tcoin}</div></div>
                  <div style={{marginLeft:"auto"}}><span className={(tci?.change24h||0)>=0?"badge badge-green":"badge badge-red"}>{(tci?.change24h||0)>=0?"▲":"▼"} {Math.abs(tci?.change24h||0).toFixed(2)}%</span></div>
                </div>
                <div className="tlab">Amount ({tcoin})</div>
                <div className="tiwrap"><input className="tinp" type="number" placeholder="0.00" inputMode="decimal" autoComplete="off" value={tamt} onChange={e=>setTamt(e.target.value)}/><span className="tsfx">{tcoin}</span></div>
                <div style={{display:"flex",gap:6,marginBottom:14,flexWrap:"wrap"}}>
                  {["0.001","0.01","0.1","1"].map(v=><button key={v} className={`qpill ${tamt===v?"act":""}`} onClick={()=>setTamt(v)}>{v}</button>)}
                </div>
                <div className="tsum">
                  <div className="trow"><span className="trl">Market Price</span><span className="trv">${(tci?.price||0).toLocaleString()}</span></div>
                  <div className="trow"><span className="trl">Fee (0.1%)</span><span className="trv">${tfee}</span></div>
                  <div className="trow"><span className="trl">{ttype==="buy"?"Total Cost":"You Receive"}</span><span className="trt">${ttot}</span></div>
                </div>
                <button className={`btn btn-primary btn-lg ${ttype==="buy"?"btn-positive":"btn-negative"}`} style={{width:"100%"}} onClick={doTrade} disabled={loading}>
                  {loading?<BusyText>Processing…</BusyText>:`${ttype==="buy"?"Buy":"Sell"} ${tcoin}`}
                </button>
                <div className="tbal">Available cash: <span>{cur(port.cashBalance)}</span></div>
              </>}
            </div>

            {/* Trade chart */}
            <div className="gcard" style={{padding:26}}>
              <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap",gap:12}}>
                <div style={{display:"flex",alignItems:"center",gap:10}}>
                  <CoinIcon symbol={tcoin} size={36}/>
                  <div>
                    <div style={{fontSize:13,color:"var(--text3)",fontWeight:500}}>{COINS[tcoin]?.name} / USD</div>
                    <div className="pbig" style={{fontSize:26}}>${tlp.toLocaleString()}</div>
                    <div className="pchg" style={{color:(tci?.change24h||0)>=0?"var(--green)":"var(--red)"}}>{(tci?.change24h||0)>=0?"▲":"▼"} {Math.abs(tci?.change24h||0).toFixed(2)}%</div>
                  </div>
                </div>
                {/* Functional time range buttons */}
                <div style={{display:"flex",gap:4}}>
                  {(["1H","1D","1W","1M"] as Range[]).map(r=>(
                    <button key={r} className={`chip ${tradeRange===r?"active":""}`} onClick={()=>setTradeRange(r)}>{r}</button>
                  ))}
                </div>
              </div>
              <ResponsiveContainer width="100%" height={mob?160:240}>
                <AreaChart data={tcd}>
                  <defs>
                    <linearGradient id={`tg-${tcoin}-${priceDir[tcoin]?1:0}`} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor={priceDir[tcoin]?"#10B981":"#EF4444"} stopOpacity={.3}/>
                      <stop offset="95%" stopColor={priceDir[tcoin]?"#10B981":"#EF4444"} stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="t" hide/><YAxis hide domain={["auto","auto"]}/><Tooltip content={CT}/>
                  <Area type="monotone" dataKey="v" stroke={priceDir[tcoin]?"#10B981":"#EF4444"} strokeWidth={2.5} fill={`url(#tg-${tcoin}-${priceDir[tcoin]?1:0})`} dot={false}/>
                </AreaChart>
              </ResponsiveContainer>
              <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:12,marginTop:20,paddingTop:16,borderTop:"1px solid var(--border)"}}>
                {Object.entries(COIN_STATS[tcoin]||{cap:"—",vol:"—",supply:"—"}).map(([k,v])=>(
                  <div key={k} style={{background:"var(--surface)",borderRadius:10,padding:"10px 12px"}}>
                    <div style={{fontSize:10,color:"var(--text3)",fontWeight:600,textTransform:"uppercase",letterSpacing:".5px",marginBottom:4}}>{k==="cap"?"Market Cap":k==="vol"?"24h Volume":"Circulating"}</div>
                    <div className="mono" style={{fontSize:14,fontWeight:700,color:"var(--ink)"}}>{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          </div>
        )}

        {/* ══ STOCKS ══ */}
        {page==="stocks"&&(
          <div className="page-wrap product-page product-stocks-page">
            <div className="stocks-page-heading"><div><div className="stitle">Stocks</div><p>Live quotes for paper trading only — no brokerage execution.</p></div><span className="stocks-market-status"><i/> Live market data</span></div>
            <div className="stocks-ticker"><ErrorBoundary boundaryName="stocks-tradingview-ticker" fallback={null}><TradingViewTicker symbols={STOCK_TICKER_SYMBOLS} colorTheme={resolvedTheme==="Light"?"light":"dark"}/></ErrorBoundary></div>
            <div className="stock-search-wrap"><AppIcon name="stocks" size={18}/><input className="inp" aria-label="Search stocks" placeholder="Search ticker or company name" value={stockSearch} onChange={e=>setStockSearch(e.target.value)}/></div>

            <div className="tgrid">
              <div className="stock-card-grid">
                {Object.entries(STOCK_NAMES).filter(([sym,name])=>{
                  const q=stockSearch.trim().toLowerCase();
                  return !q||sym.toLowerCase().includes(q)||name.toLowerCase().includes(q);
                }).map(([sym,name])=>{
                  const p=prices[sym];
                  const chg=p?.change24h||0;
                  return (
                    <div key={sym} className={`gcard stock-card ${selStock===sym?"selected":""}`} onClick={()=>setSelStock(sym)}>
                      <div className="stock-card-head">
                        <StockLogo symbol={sym} size={42} color={stockColor(sym)}/>
                        <div className="stock-card-name">
                          <div>{sym}</div>
                          <span>{name}</span>
                        </div>
                      </div>
                      {p?<>
                        <div className="stock-card-price">{cur(p.price)}</div>
                        <div className="stock-card-change" style={{color:chg>=0?"var(--green)":"var(--red)"}}>{chg>=0?"▲":"▼"} {Math.abs(chg).toFixed(2)}%</div>
                      </>:<div style={{fontSize:12,color:"var(--text3)"}}>Price not loaded yet</div>}
                    </div>
                  );
                })}
              </div>

              <div className="gcard tcrd">
                <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:14}}>
                  <StockLogo symbol={selStock} size={36} color={stockColor(selStock)}/>
                  <div><div style={{fontWeight:800}}>{selStock}</div><div style={{fontSize:11,color:"var(--text3)"}}>{STOCK_NAMES[selStock]}</div></div>
                </div>
                <div className="ttabs">
                  {(["buy","sell"] as const).map(t=>(
                    <button key={t} className={`ttab ${stockSide===t?`active ${t}`:""}`} onClick={()=>{setStockSide(t);setStockAmt("");}}>{t.charAt(0).toUpperCase()+t.slice(1)}</button>
                  ))}
                </div>
                <div className="tlab">Shares</div>
                <div className="tiwrap"><input className="tinp" type="number" placeholder="0" inputMode="decimal" autoComplete="off" value={stockAmt} onChange={e=>setStockAmt(e.target.value)}/><span className="tsfx">{selStock}</span></div>
                <div className="tsum">
                  <div className="trow"><span className="trl">Price</span><span className="trv">{cur(prices[selStock]?.price||0)}</span></div>
                  <div className="trow"><span className="trl">{stockSide==="buy"?"Total Cost":"You Receive"}</span><span className="trt">{cur((parseFloat(stockAmt)||0)*(prices[selStock]?.price||0))}</span></div>
                </div>
                <button className={`btn btn-primary btn-lg ${stockSide==="buy"?"btn-positive":"btn-negative"}`} style={{width:"100%"}} onClick={doStockTrade} disabled={loading||!prices[selStock]}>
                  {loading?<BusyText>Processing…</BusyText>:`${stockSide==="buy"?"Buy":"Sell"} ${selStock}`}
                </button>
                <div className="tbal">Available cash: <span>{cur(port.cashBalance)}</span></div>
              </div>
            </div>

            {(()=>{const stockHoldings=port.holdings.filter(h=>STOCK_NAMES[h.symbol]&&h.amount>0);
              return stockHoldings.length>0&&<div className="gcard" style={{marginTop:20}}>
                <div className="stitle">My Stock Holdings</div>
                {stockHoldings.map(h=>(
                  <div key={h.symbol} className="setting-row">
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <StockLogo symbol={h.symbol} size={34} color={stockColor(h.symbol)}/>
                      <div><div style={{fontWeight:700,fontSize:13}}>{h.symbol}</div><div style={{fontSize:11,color:"var(--text3)"}}>{h.amount} shares</div></div>
                    </div>
                    <div style={{fontWeight:800}}>{cur(h.value)}</div>
                  </div>
                ))}
              </div>;
            })()}

            <div className="gcard" style={{marginTop:20}}>
              <div className="stitle">Auto-Invest</div>
              <div style={{fontSize:12,color:"var(--text3)",marginBottom:16}}>Automatically buy a fixed dollar amount of a stock every week. If your balance can't cover it that week, we skip it and let you know — never a partial buy.</div>

              <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr auto",gap:10,marginBottom:20,alignItems:"end"}}>
                <div>
                  <div className="tlab">Stock</div>
                  <select className="inp" value={autoInvestSymbol} onChange={e=>setAutoInvestSymbol(e.target.value)}>
                    {Object.entries(STOCK_NAMES).map(([sym,name])=><option key={sym} value={sym}>{sym} — {name}</option>)}
                  </select>
                </div>
                <div>
                  <div className="tlab">Weekly amount (min $25)</div>
                  <input className="inp" type="number" placeholder="25" inputMode="decimal" value={autoInvestAmt} onChange={e=>setAutoInvestAmt(e.target.value)}/>
                </div>
                <button className="btn btn-primary" style={{height:44}} onClick={doCreateAutoInvest} disabled={autoInvestLoading}>{autoInvestLoading?<BusyText>Setting up…</BusyText>:"Start Plan"}</button>
              </div>

              {autoInvestPlans.filter(p=>p.status!=="cancelled").length>0&&<div>
                {autoInvestPlans.filter(p=>p.status!=="cancelled").map(p=>(
                  <div key={p.id} className="setting-row">
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <StockLogo symbol={p.symbol} size={34} color={stockColor(p.symbol)}/>
                      <div>
                        <div style={{fontWeight:700,fontSize:13}}>${p.weekly_amount}/week into {p.symbol}{p.status==="paused"&&<span className="badge badge-blue" style={{marginLeft:8,fontSize:9}}>Paused</span>}</div>
                        <div style={{fontSize:11,color:"var(--text3)"}}>Next: {new Date(p.next_run_at).toLocaleDateString()}</div>
                      </div>
                    </div>
                    <div style={{display:"flex",gap:8}}>
                      <button className="btn btn-ghost btn-sm" onClick={()=>doPauseResumeAutoInvest(p)}>{p.status==="active"?"Pause":"Resume"}</button>
                      <button className="btn btn-danger btn-sm" onClick={()=>doCancelAutoInvest(p)}>Cancel</button>
                    </div>
                  </div>
                ))}
              </div>}
            </div>
          </div>
        )}

        {/* ══ TRANSACTIONS ══ (deposit / withdraw — split out of Trade per the original request) */}
        {page==="transactions"&&(
          <div className="page-wrap product-page product-transactions-page">
            <div className="stitle">Account Ledgers</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14,marginBottom:22}}>
              <div className="plate">
                <div className="plate-index-stamp"><span>MAIN CASH WALLET</span></div>
                <div className="kpi-value" style={{margin:"10px 0 4px"}}>{cur(port.cashBalance)}</div>
                <div className="muted" style={{fontSize:12}}>Used for trading, deposits & withdrawals</div>
              </div>
              {myCopiers.map(c=>(
                <div key={`w-copier-${c.portfolioId}`} className="plate">
                  <div className="plate-index-stamp"><span>SIGNAL COPIER</span></div>
                  <div style={{fontWeight:700,marginTop:6}}>{c.strategyName}</div>
                  <div className="kpi-value" style={{margin:"6px 0 4px"}}>{cur(c.totalValue)}</div>
                  <div className="muted" style={{fontSize:12}}>Mirrored custody sub-ledger</div>
                </div>
              ))}
              {myManaged.map(m=>(
                <div key={`w-managed-${m.portfolioId}`} className="plate">
                  <div className="plate-index-stamp"><span>MANAGED ACCOUNT</span></div>
                  <div className="kpi-value" style={{margin:"10px 0 4px"}}>{cur(m.totalValue)}</div>
                  <div className="muted" style={{fontSize:12}}>{m.allocation.length} asset{m.allocation.length===1?"":"s"}</div>
                </div>
              ))}
            </div>

            {balanceHistory.length>1&&<WalletBalanceHistoryChart points={balanceHistory} mobile={mob}/>}

            {walletAnalytics&&<div className="gcard" style={{marginBottom:22}}>
              <div className="stitle">Wallet analytics</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:14,marginTop:8}}>
                {[
                  ["Total deposited",cur(walletAnalytics.totalDeposited)],
                  ["Total withdrawn",cur(walletAnalytics.totalWithdrawn)],
                  ["Net flow",cur(walletAnalytics.netFlow)],
                  ["Deposits made",String(walletAnalytics.depositCount)],
                  ["Largest deposit",cur(walletAnalytics.largestDeposit)],
                  ["Bonus earned",cur(walletAnalytics.totalBonusEarned)],
                ].map(([k,v])=>(
                  <div key={k}><div style={{fontSize:11,color:"var(--text3)"}}>{k}</div><div style={{fontSize:16,fontWeight:800,marginTop:2}}>{v}</div></div>
                ))}
              </div>
              {walletAnalytics.failedWithdrawalAttempts>0&&<div style={{fontSize:11,color:"var(--text3)",marginTop:14,paddingTop:12,borderTop:"1px solid var(--border)"}}>{walletAnalytics.failedWithdrawalAttempts} failed withdrawal attempt{walletAnalytics.failedWithdrawalAttempts===1?"":"s"} on record.</div>}
            </div>}

            <div className="tgrid">
              <div className="gcard tcrd">
                <div className="ttabs">
                  {(["deposit","withdraw"] as const).map(t=>(
                    <button key={t} className={`ttab ${ttype===t?`active ${t==="deposit"?"buy":"sell"}`:""}`} onClick={()=>{setTtype(t);setTamt("");}}>
                      {t.charAt(0).toUpperCase()+t.slice(1)}
                    </button>
                  ))}
                </div>
                {(ttype==="deposit"||ttype==="withdraw")&&<>
                  <div className="tlab">Amount (USD){ttype==="deposit"&&<span style={{color:"var(--text3)",fontWeight:400}}> — $100 minimum</span>}</div>
                  <div className="tiwrap"><input className="tinp" type="number" placeholder="0.00" inputMode="decimal" autoComplete="off" value={tamt} onChange={e=>setTamt(e.target.value)}/><span className="tsfx">USD</span></div>
                  <div style={{display:"flex",gap:6,marginBottom:14,flexWrap:"wrap"}}>
                    {(ttype==="deposit"?["100","250","500","1000"]:["50","100","500","1000"]).map(v=><button key={v} className={`qpill ${tamt===v?"act":""}`} onClick={()=>setTamt(v)}>${v}</button>)}
                  </div>

                  {ttype==="deposit"&&<>
                    {Object.keys(depositMethods).length===0?
                      <div style={{fontSize:12,color:"var(--text3)",background:"var(--surface2)",borderRadius:8,padding:"10px 12px",marginBottom:14}}>No deposit methods are configured yet. Check back soon.</div>
                    :<>
                      <div className="tlab">Deposit method</div>
                      <div style={{display:"flex",gap:6,marginBottom:14,flexWrap:"wrap"}}>
                        {(["paypal","crypto","bank_transfer"]as const).filter(m=>depositMethods[m]).map(m=>(
                          <button key={m} className={`qpill ${depositMethod===m?"act":""}`} onClick={()=>{setDepositMethod(m);setDepositReference("");setConnectedWallet("");}}>
                            {m==="paypal"?"PayPal":m==="crypto"?"Crypto":"Bank transfer"}
                          </button>
                        ))}
                        <button className="qpill" disabled style={{opacity:.45,cursor:"not-allowed"}} title="Card deposits are coming soon">Card · Coming soon</button>
                      </div>

                      {depositMethod==="paypal"&&depositMethods.paypal&&<div style={{background:"var(--surface2)",borderRadius:10,padding:14,marginBottom:14,fontSize:13}}>
                        <div style={{fontSize:11,color:"var(--text3)",textTransform:"uppercase",letterSpacing:.5,marginBottom:4}}>Send payment to</div>
                        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                          <span style={{fontWeight:700,wordBreak:"break-all"}}>{depositMethods.paypal.email}</span>
                          <button className="btn btn-ghost btn-sm" onClick={()=>{navigator.clipboard?.writeText(depositMethods.paypal!.email);toast2("Copied");}}>Copy</button>
                        </div>
                        <div style={{fontSize:12,color:"var(--text3)",marginBottom:10,lineHeight:1.5}}>{depositMethods.paypal.instructions}</div>
                        <input className="inp" placeholder="PayPal transaction ID (optional, speeds up review)" value={depositReference} onChange={e=>setDepositReference(e.target.value)}/>
                      </div>}

                      {depositMethod==="crypto"&&depositMethods.crypto&&<div style={{background:"var(--surface2)",borderRadius:10,padding:14,marginBottom:14,fontSize:13}}>
                        <div className="tlab" style={{marginTop:0}}>Coin</div>
                        <div style={{display:"flex",gap:6,marginBottom:12,flexWrap:"wrap"}}>
                          {depositMethods.crypto.coins.map(c=>(
                            <button key={c.symbol} className={`qpill ${depositCoin===c.symbol?"act":""}`} onClick={()=>setDepositCoin(c.symbol)}>{c.symbol}</button>
                          ))}
                        </div>
                        {depositMethods.crypto.coins.filter(c=>c.symbol===depositCoin).map(c=>(
                          <div key={c.symbol}>
                            <div style={{fontSize:11,color:"var(--text3)",textTransform:"uppercase",letterSpacing:.5,marginBottom:4}}>{c.name} address ({c.network})</div>
                            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                              <span style={{fontWeight:700,wordBreak:"break-all",fontFamily:"monospace",fontSize:12}}>{c.address}</span>
                              <button className="btn btn-ghost btn-sm" onClick={()=>{navigator.clipboard?.writeText(c.address);toast2("Address copied");}}>Copy</button>
                            </div>
                          </div>
                        ))}
                        <button type="button" className="btn btn-secondary" style={{width:"100%",marginBottom:10}} onClick={doConnectWallet} disabled={walletConnecting}>
                          {walletConnecting?"Connecting…":connectedWallet?`Connected: ${connectedWallet.slice(0,6)}…${connectedWallet.slice(-4)}`:"Connect Wallet"}
                        </button>
                        <div style={{fontSize:11,color:"var(--text3)",marginBottom:10,lineHeight:1.5}}>Connecting confirms which wallet you're sending from for our records — it doesn't send funds automatically. Send the amount to the address above from your wallet app, then submit below.</div>
                        <input className="inp" placeholder="Transaction hash (optional, speeds up review)" value={depositReference} onChange={e=>setDepositReference(e.target.value)}/>
                      </div>}

                      {depositMethod==="bank_transfer"&&depositMethods.bank_transfer&&<div style={{background:"var(--surface2)",borderRadius:10,padding:14,marginBottom:14,fontSize:13}}>
                        {[["Bank",depositMethods.bank_transfer.bankName],["Account name",depositMethods.bank_transfer.accountName],["Account number",depositMethods.bank_transfer.accountNumber],["Routing number",depositMethods.bank_transfer.routingNumber],["IBAN",depositMethods.bank_transfer.iban],["SWIFT/BIC",depositMethods.bank_transfer.swift]].filter(([,v])=>v).map(([k,v])=>(
                          <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderBottom:"1px solid var(--border)"}}>
                            <span style={{color:"var(--text3)"}}>{k}</span><span style={{fontWeight:700,fontFamily:"monospace",fontSize:12}}>{v}</span>
                          </div>
                        ))}
                        <div style={{fontSize:12,color:"var(--text3)",margin:"10px 0",lineHeight:1.5}}>{depositMethods.bank_transfer.instructions}</div>
                        <input className="inp" placeholder="Transfer reference (optional, speeds up review)" value={depositReference} onChange={e=>setDepositReference(e.target.value)}/>
                      </div>}
                    </>}
                  </>}

                  {ttype==="withdraw"&&<div className="tsum">
                    <div className="trow"><span className="trl">Fee (0.5%)</span><span className="trv">${tamt?(parseFloat(tamt)*0.005).toFixed(2):"0.00"}</span></div>
                    <div className="trow"><span className="trl">You'll be charged</span><span className="trt">${tamt?(parseFloat(tamt)*1.005).toFixed(2):"0.00"}</span></div>
                  </div>}
                  {ttype==="withdraw"&&<Turnstile key={withdrawTurnstileKey} onVerify={setWithdrawTurnstileToken} onError={()=>setWithdrawTurnstileToken("")}/>}
                  <button className={`btn btn-primary btn-lg ${ttype==="deposit"?"btn-positive":"btn-negative"}`} style={{width:"100%"}} onClick={doTrade} disabled={loading}>
                    {loading?<BusyText>Processing…</BusyText>:`${ttype==="deposit"?"Deposit":"Withdraw"}`}
                  </button>
                  <div className="tbal">Available cash: <span>{cur(port.cashBalance)}</span></div>
                  {ttype==="withdraw"&&tierInfo&&tierInfo.lockedBonus>0&&<div style={{fontSize:11,color:"var(--text3)",marginTop:6}}>🔒 {cur(tierInfo.lockedBonus)} of this is locked bonus funds, not yet withdrawable.</div>}
                </>}
              </div>

              <div className="gcard" style={{padding:0,overflow:"hidden"}}>
                <div style={{padding:mob?"14px 16px 12px":"22px 24px 16px",borderBottom:"1px solid var(--border)"}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,flexWrap:"wrap",gap:8}}>
                    <div className="stitle" style={{marginBottom:0}}>Deposits & withdrawals</div>
                  </div>
                  <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                    <input className="inp" placeholder="Search reference or amount…" value={txSearch} onChange={e=>{setTxSearch(e.target.value);setTxPage(1);}} style={{flex:"1 1 200px",minWidth:0}}/>
                    <select className="sel" value={txTypeFilter} onChange={e=>{setTxTypeFilter(e.target.value as any);setTxPage(1);}} style={{flex:"0 0 auto"}}>
                      <option value="all">All types</option>
                      <option value="deposit">Deposits</option>
                      <option value="withdraw">Withdrawals</option>
                    </select>
                    <select className="sel" value={txSort} onChange={e=>setTxSort(e.target.value as any)} style={{flex:"0 0 auto"}}>
                      <option value="date_desc">Newest first</option>
                      <option value="date_asc">Oldest first</option>
                      <option value="amount_desc">Amount: high to low</option>
                      <option value="amount_asc">Amount: low to high</option>
                    </select>
                  </div>
                </div>
                {(()=>{
                  let dw=txs.filter(tx=>tx.type==="deposit"||tx.type==="withdraw");
                  if(txTypeFilter!=="all") dw=dw.filter(tx=>tx.type===txTypeFilter);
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
                  return dw.length===0?<div style={{padding:"30px 20px",textAlign:"center",color:"var(--text3)",fontSize:13}}>No deposits or withdrawals match your filters.</div>:<>
                    <div style={{padding:"10px 16px",display:"flex",justifyContent:"flex-end"}}>
                      <button className="btn btn-ghost btn-sm" onClick={exportCsv}>⬇ Export CSV ({dw.length})</button>
                    </div>
                    <div className="txwrap"><table className="txt">
                      <thead><tr><th>Type</th><th>Amount</th><th>Reference</th><th>Date</th><th>Status</th></tr></thead>
                      <tbody>{pageRows.map(tx=>(
                        <tr key={tx.id} onClick={()=>setTxDetail(tx)} style={{cursor:"pointer"}}>
                          <td><span className={`badge ${tx.type==="deposit"?"badge-blue":"badge-gray"}`}>{tx.type}</span></td>
                          <td className="mono" style={{color:tx.type==="withdraw"?"var(--signal-vermilion)":"var(--signal-teal)",fontWeight:700}}>{tx.type==="withdraw"?"-":"+"}{cur(tx.total||0)}</td>
                          <td className="mono" style={{fontSize:12,color:"var(--ink-3)"}}>{tx.reference_id||"—"}</td>
                          <td className="mono" style={{fontSize:12}}>{(tx.created_at||"").slice(0,10)}</td>
                          <td><span className={`badge ${txStatusBadge(tx.status).cls}`}>{txStatusBadge(tx.status).icon} · {tx.status}</span></td>
                        </tr>
                      ))}</tbody>
                    </table></div>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"12px 16px",borderTop:"1px solid var(--border)"}}>
                      <span className="muted mono" style={{fontSize:11}}>Page {pageSafe} of {totalPages} · {dw.length} total</span>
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
              {txDetail&&<div style={{fontSize:13}}>
                <div style={{textAlign:"center",padding:"10px 0 20px",borderBottom:"1px dashed var(--border)",marginBottom:16}}>
                  <div style={{fontSize:11,color:"var(--ink-3)",textTransform:"uppercase",letterSpacing:1}}>{txDetail.type}</div>
                  <div className="mono" style={{fontSize:28,fontWeight:700,color:txDetail.type==="withdraw"?"var(--signal-vermilion)":"var(--signal-teal)",margin:"6px 0"}}>{txDetail.type==="withdraw"?"-":"+"}{cur(txDetail.total||0)}</div>
                  <span className={`badge ${txStatusBadge(txDetail.status).cls}`}>{txStatusBadge(txDetail.status).icon} · {txDetail.status}</span>
                </div>
                {[["Reference",txDetail.reference_id||"—"],["Date",new Date(txDetail.created_at).toLocaleString()],["Type",txDetail.type],["Amount",cur(txDetail.amount||0)],...(txDetail.fee?[["Fee",cur(txDetail.fee)]]:[]),["Total",cur(txDetail.total||0)]].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--border)"}}>
                    <span className="muted">{k}</span><span className="mono" style={{fontWeight:600}}>{v}</span>
                  </div>
                ))}
              </div>}
            </Modal>

            <Modal open={!!depositReceipt} onClose={()=>setDepositReceipt(null)} title="Deposit submitted">
              {depositReceipt&&<div style={{fontSize:13}}>
                <div style={{textAlign:"center",padding:"10px 0 20px",borderBottom:"1px dashed var(--border)",marginBottom:16}}>
                  <div style={{display:"flex",justifyContent:"center",marginBottom:8,color:"var(--accent-brass)"}}><ObservatoryIcons.Clock size={28} aria-hidden="true"/></div>
                  <div style={{fontSize:11,color:"var(--ink-3)",textTransform:"uppercase",letterSpacing:1}}>Sent for admin review</div>
                  <div className="mono" style={{fontSize:28,fontWeight:700,margin:"6px 0"}}>{cur(depositReceipt.amount)}</div>
                  <span className="badge badge-gray">Pending review</span>
                </div>
                <div style={{fontSize:11,color:"var(--text3)",fontWeight:700,letterSpacing:.5,textTransform:"uppercase",marginBottom:6}}>Account</div>
                <div style={{display:"flex",alignItems:"center",gap:10,padding:"8px 0 14px"}}>
                  <div style={{width:36,height:36,borderRadius:"50%",background:"var(--surface2)",display:"flex",alignItems:"center",justifyContent:"center",fontWeight:700,fontSize:13,color:"var(--text2)",overflow:"hidden",flexShrink:0}}>
                    {user?.avatarUrl?<img src={user.avatarUrl} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:user?.initials}
                  </div>
                  <div><div style={{fontWeight:700,color:"var(--text)"}}>{user?.name}</div><div style={{fontSize:12,color:"var(--text3)"}}>{user?.email}</div></div>
                </div>
                {[["Request ID",`#${depositReceipt.requestId}`],["Submitted",new Date(depositReceipt.timestamp).toLocaleString()],["Amount",cur(depositReceipt.amount)]].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",padding:"8px 0",borderBottom:"1px solid var(--border)"}}>
                    <span style={{color:"var(--text3)"}}>{k}</span><span style={{fontWeight:600,color:"var(--text)",fontFamily:k==="Request ID"?"monospace":undefined}}>{v}</span>
                  </div>
                ))}
                <div style={{fontSize:11,color:"var(--text3)",textAlign:"center",marginTop:16}}>Your balance updates once an admin approves this deposit.</div>
              </div>}
            </Modal>
          </div>
        )}
        {(page==="invest"||page==="copy"||page==="managed")&&(
          <div className="page-wrap product-page product-services-page">
            {page==="invest"&&<>
              <div className="plate" style={{padding:mob?20:28,marginBottom:20,background:"var(--ledger-bg)",color:"var(--ledger-ink)",borderColor:"var(--brass-rule)"}}>
                <div className="plate-index-stamp"><span>WAVE WEALTH</span></div>
                <h2 style={{fontFamily:"var(--font-display)",fontSize:mob?26:34,fontWeight:600,lineHeight:1.15,marginTop:8,color:"var(--ledger-ink)"}}>Invest automatically. Grow consistently.</h2>
                <p style={{color:"var(--ledger-muted)",fontSize:14,lineHeight:1.6,maxWidth:600,marginTop:10}}>Pick a tier, choose how much and how often, then let Wave build your investment habit.</p>
                <button type="button" className="btn" style={{marginTop:16,background:"var(--wave-mint)",color:"#061018",borderColor:"var(--wave-mint)"}} onClick={()=>document.getElementById("auto-invest")?.scrollIntoView({behavior:"smooth"})}>Set up auto-invest</button>
              </div>
              <div id="auto-invest" className="plate" style={{marginBottom:20}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"flex-start",marginBottom:18,flexWrap:"wrap"}}><div><div className="stitle" style={{marginBottom:5}}>Your auto-invest plan</div><div className="muted" style={{fontSize:12}}>You can pause or change this anytime.</div></div><span className="badge badge-green">No setup fee</span></div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:18}}>{[["Starter","$50 / month","A simple mix of global ETFs and bonds."],["Balanced","$250 / month","A diversified core with equities, ETFs and crypto."],["Growth","$1,000 / month","Higher-growth allocation for long-term builders."]].map(x=><button type="button" key={x[0]} onClick={()=>{setAutoTier(x[0]);setAutoAmount(x[1].split(" ")[0].slice(1));}} style={{textAlign:"start",padding:16,borderRadius:"var(--radius-md)",cursor:"pointer",border:`1px solid ${autoTier===x[0]?"var(--brass-rule)":"var(--border)"}`,background:autoTier===x[0]?"var(--brass-soft)":"var(--surface-raised)",color:"var(--ink)"}}><div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}><b>{x[0]}</b>{autoTier===x[0]&&<span className="badge badge-blue">Selected</span>}</div><div className="mono" style={{fontSize:13,fontWeight:700,marginBottom:6}}>{x[1]}</div><div className="muted" style={{fontSize:12,lineHeight:1.45}}>{x[2]}</div></button>)}</div>
                <div style={{display:"grid",gridTemplateColumns:mob?"1fr":"1fr 1fr 1.2fr",gap:12,alignItems:"end"}}><div><div className="tlab">Contribution</div><div className="tiwrap" style={{marginBottom:0}}><input className="tinp" type="number" min="10" value={autoAmount} onChange={e=>setAutoAmount(e.target.value)}/><span className="tsfx">USD</span></div></div><div><div className="tlab">Frequency</div><select className="sel" value={autoFrequency} onChange={e=>setAutoFrequency(e.target.value)}><option>Weekly</option><option>Bi-weekly</option><option>Monthly</option></select></div><button type="button" className="btn btn-primary btn-lg" onClick={handleAutoInvestActivation}>Activate plan</button></div>
              </div>
              <div className="plate" style={{padding:0,overflow:"hidden",marginBottom:20}}><div style={{padding:"14px 18px",display:"flex",justifyContent:"space-between",borderBottom:"1px solid var(--border)",fontWeight:700,fontSize:13}}><span>Live market pulse</span><span className="positive" style={{fontSize:11}}>Live pricing</span></div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))"}}>{Object.keys(COINS).map(s=>{const p=prices[s],up=(p?.change24h||0)>=0;return <a key={s} href={`https://www.tradingview.com/symbols/${s}USD/`} target="_blank" rel="noreferrer" style={{padding:"14px 18px",borderInlineEnd:"1px solid var(--border)",textDecoration:"none",color:"inherit"}}><b className="mono" style={{fontSize:12}}>{s}/USD</b><div className="mono" style={{fontSize:16,fontWeight:700,margin:"6px 0"}}>{cur(p?.price||0)}</div><span className={`mono ${up?"positive":"negative"}`} style={{fontSize:11,fontWeight:700}}>{up?"+":""}{(p?.change24h||0).toFixed(2)}% · TradingView</span></a>})}</div></div>
              <div className="stitle">Featured investment plans</div><div className="plate-grid-3" style={{marginBottom:24}}>{[["Foundation","$250","Conservative","Diversified income, bonds & global ETFs."],["Momentum","$1,000","Balanced","Growth-focused stocks, crypto & alternatives."],["Legacy","$10,000","Growth","Bespoke multi-asset strategy with advisor access."]].map((x,idx)=><div key={x[0]} className="survey-plate-item"><div className="plate-index-stamp"><span>PLAN 0{idx+1}</span><span>{x[2].toUpperCase()}</span></div><b className="survey-plate-title">{x[0]}</b><p className="survey-plate-copy">{x[3]}</p><div className="mono" style={{fontSize:13,fontWeight:700,margin:"8px 0"}}>Minimum {x[1]}</div><button type="button" className="btn btn-primary btn-full" onClick={()=>chargeCashBalance(`${x[0]} plan`, FEATURED_PLAN_PRICES[x[0]] || 0)}>Choose plan</button></div>)}</div>
              <div className="stitle">Investment categories</div><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(155px,1fr))",gap:10}}>{["Stocks","ETFs","Mutual Funds","Bonds & Commodities","Options International","Precious Metals","Crypto","DeFi","NFTs","Real Estate","Oil & Gas","Renewable Energy","Web3","Medical Cannabis","Loans & Grants","Financial Planning","Retirement Planning"].map(x=><button type="button" key={x} className="plate" onClick={()=>toast2(`${x} added to your investment interests.`)} style={{textAlign:"start",padding:"13px 14px",fontSize:13,fontWeight:600}}>{x}</button>)}</div>
            </>}
            {page==="copy"&&<>
              <div className="plate" style={{padding:24,marginBottom:18,background:"var(--ledger-bg)",color:"var(--ledger-ink)",borderColor:"var(--brass-rule)"}}>
                <div className="plate-index-stamp"><span>SIGNAL COPIER</span></div>
                <h2 style={{fontFamily:"var(--font-display)",fontSize:28,fontWeight:600,marginTop:8,color:"var(--ledger-ink)"}}>Copy strategies. Stay in control.</h2>
                <p style={{color:"var(--ledger-muted)",fontSize:13,marginTop:8}}>Mirror admin-managed strategies proportionally into your own account — every trade recorded here settles live.</p>
              </div>

              {copierLoading?<div className="gcard" style={{minHeight:120,marginBottom:18}}><PanelLoading rows={3} label="Loading copier portfolio"/></div>:<>

              {/* Available strategies not yet connected to */}
              {strategies.filter(s=>!myCopiers.some(c=>c.strategyId===s.id)).length>0&&(
                <div className="gcard" style={{marginBottom:18}}>
                  <div style={{fontWeight:800,marginBottom:14}}>Available strategies</div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:14}}>
                    {strategies.filter(s=>!myCopiers.some(c=>c.strategyId===s.id)).map(s=>(
                      <div key={s.id} className="gcard" style={{padding:16}}>
                        <b>{s.name}</b>
                        <p style={{fontSize:12,color:"var(--text2)",lineHeight:1.5,margin:"6px 0 12px"}}>{s.description}</p>
                        <button className="btn btn-primary btn-sm" style={{width:"100%"}} onClick={()=>handleConnectStrategy(s.id,s.name)}>Connect — ${s.fee.toLocaleString()}</button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {strategies.length===0&&myCopiers.length===0&&(
                <div className="gcard" style={{marginBottom:18,textAlign:"center",color:"var(--text3)",fontSize:13}}>No strategies available yet — check back soon.</div>
              )}

              {/* Each connected strategy gets its own real balance + trade history */}
              {myCopiers.map(c=>(
                <div key={c.portfolioId} style={{marginBottom:18}}>
                  <div className="stats" style={{marginBottom:12}}>
                    {[
                      ["Balance",cur(c.totalValue),"var(--text)"],
                      ["Contributed",cur(c.contributed),"var(--text)"],
                      [c.unrealizedPnl>=0?"Unrealized gain":"Unrealized loss",`${c.unrealizedPnl>=0?"+":""}${cur(c.unrealizedPnl)}`,c.unrealizedPnl>=0?"var(--green)":"var(--red)"],
                      ["Open positions",String(c.holdings.length),"var(--text)"],
                    ].map((x,i)=><div className="stat" key={i}><div className="stat-label">{c.strategyName} — {x[0]}</div><div className="stat-value" style={{fontSize:21,color:x[2]}}>{x[1]}</div></div>)}
                  </div>
                  <div className="gcard" style={{padding:0,overflow:"hidden"}}>
                    <div style={{padding:"18px 22px",fontWeight:800}}>{c.strategyName} — mirrored trades</div>
                    <div className="txwrap"><table className="txt"><thead><tr><th>Instrument</th><th>Direction</th><th>Amount</th><th>Value</th><th>Opened</th></tr></thead><tbody>
                      {c.trades.length===0
                        ?<tr><td colSpan={5} style={{color:"var(--text3)",textAlign:"center",padding:20}}>No trades mirrored yet — trades appear here once the strategy makes a move.</td></tr>
                        :c.trades.map((t,i)=>(
                          <tr key={i}>
                            <td>{t.symbol}</td>
                            <td style={{color:t.side==="buy"?"var(--green)":"var(--red)",fontWeight:700,textTransform:"capitalize"}}>{t.side}</td>
                            <td>{t.amount}</td>
                            <td>{cur(t.value)}</td>
                            <td>{new Date(t.createdAt).toLocaleString()}</td>
                          </tr>
                        ))}
                    </tbody></table></div>
                  </div>
                </div>
              ))}
              </>}
            </>}
            {page==="managed"&&<><div style={{display:"grid",gridTemplateColumns:tab?"1fr":"1.2fr .8fr",gap:18}}><div className="plate" style={{padding:26,background:"var(--ledger-bg)",color:"var(--ledger-ink)",borderColor:"var(--brass-rule)"}}><div className="plate-index-stamp"><span>PRIVATE ACCOUNT MANAGEMENT</span></div><h2 style={{fontFamily:"var(--font-display)",fontSize:30,fontWeight:600,lineHeight:1.2,marginTop:8,color:"var(--ledger-ink)"}}>Your ambitions, professionally managed.</h2><p style={{color:"var(--ledger-muted)",fontSize:14,lineHeight:1.6,marginTop:10}}>A tailored allocation across traditional, alternative and digital assets.</p><button type="button" className="btn" style={{marginTop:18,background:"var(--wave-mint)",color:"#061018",borderColor:"var(--wave-mint)"}} onClick={()=>toast2("Consultation request sent.")}>Request a consultation</button></div><div className="plate">
              <div className="stitle">Account snapshot</div>
              {managedLoading?<PanelLoading rows={3} label="Loading managed accounts"/>
              :myManaged.length===0?<div className="muted" style={{padding:"20px 0",fontSize:13}}>No managed account yet — request a consultation to get started.</div>
              :myManaged.map(m=>[
                ["Managed value",cur(m.totalValue)],
                ["Cash",cur(m.cashBalance)],
                ["Allocation",`${m.allocation.length} asset${m.allocation.length===1?"":"s"}`],
              ].map(x=><div key={x[0]} style={{display:"flex",justifyContent:"space-between",padding:"12px 0",borderBottom:"1px solid var(--border)",fontSize:13}}><span className="muted">{x[0]}</span><b className="mono">{x[1]}</b></div>))}
            </div></div>
            {myManaged.length>0&&myManaged.map(m=>(
              <React.Fragment key={m.portfolioId}>
                <div className="stitle" style={{marginTop:24}}>Managed portfolio allocation</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
                  {m.allocation.map((a,i)=>(
                    <div className="plate" key={a.symbol}>
                      <div className="plate-index-stamp"><span>{a.symbol}</span><span>ALLOCATION</span></div>
                      <div className="kpi-value" style={{margin:"10px 0 4px"}}>{a.pct.toFixed(1)}%</div>
                      <div className="muted mono" style={{fontSize:12,marginBottom:10}}>{cur(a.value)}</div>
                      <div className="admin-progress-track"><div className="admin-progress-fill" style={{width:`${a.pct}%`,background:["var(--signal-teal)","var(--brass-rule)","var(--signal-vermilion)"][i%3]}}/></div>
                    </div>
                  ))}
                </div>
              </React.Fragment>
            ))}
            <div className="plate" style={{marginTop:18}}><div className="stitle">VIP &amp; Inner Circle</div><div className="plate-grid-3">{[["VIP Monthly","$149 / month"],["VIP Lifetime","$1,499 once"],["Inner Circle","By invitation"]].map((x,idx)=><div key={x[0]} className="survey-plate-item"><div className="plate-index-stamp"><span>TIER 0{idx+1}</span></div><b>{x[0]}</b><div className="mono" style={{fontSize:18,fontWeight:700,margin:"8px 0"}}>{x[1]}</div><p className="muted" style={{fontSize:12}}>Premium signals, market briefings and priority support.</p><button type="button" className="btn btn-secondary btn-sm" style={{marginTop:12}} onClick={()=>toast2(`${x[0]} interest registered.`)}>Register interest</button></div>)}</div></div></>}
          </div>
        )}

        {page==="portfolio"&&<PortfolioPage portfolio={port} mobile={mob} tablet={tab} compactStats={useCompactStats} currency={cur} compactCurrency={compactCur} onOpenCoin={openCoin}/>}

        {/* ══ REFERRALS ══ */}
        {page==="referrals"&&<ReferralsPage data={referralData} loading={referralLoading} mobile={mob} notify={message=>toast2(message)}/>}


        {/* ══ HISTORY ══ */}
        {page==="history"&&<HistoryPage transactions={txs} mobile={mob}/>}


        {/* ══ SETTINGS ══ */}
        {page==="settings"&&(
          <div className="com-styler product-settings-page workspace-settings-page" style={{}}>
            {/* Profile banner */}
            <div className="plate" style={{marginBottom:18}}>
              <div style={{display:"flex",alignItems:"center",gap:16,flexWrap:"wrap"}}>
                <div onClick={()=>{setEditName(user.name);setAvatarPreview(null);setEditOpen(true);}} style={{cursor:"pointer",borderRadius:"50%",border:"2px solid var(--brass-rule)"}}>
                  <AvatarDisplay size={72} fontSize={26}/>
                </div>
                <div style={{flex:1}}>
                  <div style={{fontFamily:"var(--font-display)",fontWeight:600,fontSize:22,color:"var(--ink)"}}>{user.name}</div>
                  <div className="muted" style={{fontSize:13,marginTop:2}}>{user.email}</div>
                  {user.phone&&<div className="muted mono" style={{fontSize:12,marginTop:2}}>{user.phone}</div>}
                  <div style={{display:"flex",alignItems:"center",gap:8,marginTop:10,flexWrap:"wrap"}}>
                    <span className="status-pill status-pill-ok"><ObservatoryIcons.CheckCircle2 size={12} aria-hidden="true"/><span>Account Verified</span></span>
                    {kycStatus.phone==="verified"&&<span className="status-pill status-pill-ok"><ObservatoryIcons.Smartphone size={12} aria-hidden="true"/><span>Phone Verified</span></span>}
                    {kycStatus.id==="verified"&&<span className="status-pill status-pill-ok"><ObservatoryIcons.ShieldCheck size={12} aria-hidden="true"/><span>ID Verified</span></span>}
                    {tierInfo&&tierInfo.tier&&<span className="plate-tag">{tierInfo.tierName}{tierInfo.tier==="platinum"?" · VIP":""}</span>}
                  </div>
                </div>
                <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                  <button type="button" className="btn btn-secondary" onClick={()=>{setEditName(user.name);setAvatarPreview(null);setEditOpen(true);}}>Edit Profile</button>
                  <button type="button" className="btn btn-secondary" onClick={()=>setPwOpen(true)}>Change Password</button>
                </div>
              </div>
            </div>

            {tierInfo&&<div className="plate" style={{marginBottom:18}}>
              <div style={{display:"flex",alignItems:"center",gap:12,marginBottom:14}}>
                <ObservatoryIcons.Shield size={22} className="positive" aria-hidden="true"/>
                <div>
                  <div style={{fontSize:16,fontWeight:700,color:"var(--ink)"}}>{tierInfo.tier?`${tierInfo.tierName} member`:"Standard tier"}</div>
                  <div className="muted mono" style={{fontSize:12}}>Based on ${tierInfo.lifetimeDeposits.toLocaleString()} in lifetime deposits</div>
                </div>
              </div>
              {tierInfo.next?<>
                <div className="admin-progress-track" style={{marginBottom:8}}>
                  <div className="admin-progress-fill" style={{width:`${Math.min(100,(tierInfo.lifetimeDeposits/tierInfo.next.min)*100)}%`}}/>
                </div>
                <div className="muted" style={{fontSize:12}}>${tierInfo.next.remaining.toLocaleString()} more in deposits to reach <b>{tierInfo.next.tierName}</b></div>
              </>:<div className="muted" style={{fontSize:12}}>You have reached the highest tier.</div>}
              {tierInfo.tier==="platinum"&&<div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--border)",fontSize:12,lineHeight:1.6}}>
                <b>VIP benefits active:</b> zero deposit/withdrawal fees, plus a 12% deposit bonus.
              </div>}
              {tierInfo.lockedBonus>0&&<div style={{marginTop:14,paddingTop:14,borderTop:"1px solid var(--border)"}}>
                <div style={{fontSize:12,display:"flex",alignItems:"center",gap:6}}>
                  <ObservatoryIcons.Lock size={13} aria-hidden="true"/>
                  <span>
                    <b>{cur(tierInfo.lockedBonus)}</b> in bonus funds — usable for trading now
                    {tierInfo.bonusGrants?.length ? `, available to withdraw on ${new Date(tierInfo.bonusGrants[tierInfo.bonusGrants.length-1].unlock_at).toLocaleDateString()}` : "."}
                  </span>
                </div>
              </div>}
            </div>}

            <div className="settings-grid">
              {/* Security */}
              <div className="gcard">
                <div className="plate-header">
                  <div>
                    <div className="stitle" style={{marginBottom:2,display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.Lock size={15} aria-hidden="true"/><span>Security</span></div>
                    <div className="muted" style={{fontSize:12}}>Manage your account security</div>
                  </div>
                </div>
                <div className="setting-row">
                  <div><div className="setting-label">Two-Factor Auth</div><div className="setting-desc">{user?.totpEnabled?"Enabled — an authenticator app is required at login":"Require an authenticator app code at login"}</div></div>
                  <Toggle on={!!user?.totpEnabled} onToggle={()=>{user?.totpEnabled?setTwoFADisableOpen(true):startTwoFASetup();}}/>
                </div>
                {([
                  {key:"notifications",label:"Login Notifications", desc:"Email alert on new sign-in"},
                ] as const).map(s=>(
                  <div key={s.key} className="setting-row">
                    <div><div className="setting-label">{s.label}</div><div className="setting-desc">{s.desc}</div></div>
                    <Toggle on={appSettings[s.key as keyof AppSettings] as boolean} onToggle={()=>{
                      const newVal=!appSettings[s.key as keyof AppSettings];
                      setAppSettings(p=>({...p,[s.key]:newVal}));
                      toast2(`${s.label} ${newVal?"enabled":"disabled"}`);
                    }}/>
                  </div>
                ))}
              </div>

              {/* Preferences */}
              <div className="gcard">
                <div className="plate-header">
                  <div>
                    <div className="stitle" style={{marginBottom:2,display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.SlidersHorizontal size={15} aria-hidden="true"/><span>{t("preferences")}</span></div>
                    <div className="muted" style={{fontSize:12}}>Customise your Wave experience</div>
                  </div>
                </div>
                {[
                  {label:"Currency",   desc:"Displayed prices",    key:"currency", opts:["USD","EUR","GBP","NGN","BTC"]},
                  {label:"Theme",      desc:"App appearance",      key:"theme",    opts:["Dark","Light","System"]},
                  {label:"Language",   desc:"Interface language",  key:"language", opts:LANGUAGE_OPTIONS},
                ].map((s,i)=>(
                  <div key={i} className="setting-row">
                    <div><div className="setting-label">{s.label}</div><div className="setting-desc">{s.desc}</div></div>
                    <select className="sel" style={{inlineSize:140}} aria-label={s.label}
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
              <div className="gcard">
                <div className="plate-header">
                  <div>
                    <div className="stitle" style={{marginBottom:2,display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.FileCheck2 size={15} aria-hidden="true"/><span>KYC Verification</span></div>
                    <div className="muted" style={{fontSize:12}}>Increase your limits by verifying your identity</div>
                  </div>
                </div>
                {[
                  {label:"Email",         status:"done",              action:null},
                  {label:"Phone Number",  status:kycStatus.phone,     action:()=>setPhoneOpen(true)},
                  {label:"Gov. ID",       status:kycStatus.id,        action:()=>setIdOpen(true)},
                  {label:"Address Proof", status:kycStatus.address,   action:()=>setAddrOpen(true)},
                ].map((v,i)=>(
                  <div key={i} className="setting-row">
                    <div className="setting-label">{v.label}</div>
                    {v.status==="done"||v.status==="verified" ?<span className="status-pill status-pill-ok"><ObservatoryIcons.Check size={12} aria-hidden="true"/><span>Verified</span></span>
                    :v.status==="review"   ?<span className="status-pill status-pill-warn"><ObservatoryIcons.Clock size={12} aria-hidden="true"/><span>In Review</span></span>
                    :<button type="button" className="btn btn-primary btn-sm" onClick={v.action||undefined}>
                      {v.label.includes("Phone")?"Add Number":"Upload"}
                    </button>}
                  </div>
                ))}
              </div>

              {/* Account */}
              <div className="gcard">
                <div className="plate-header">
                  <div>
                    <div className="stitle" style={{marginBottom:2,display:"flex",alignItems:"center",gap:8}}><ObservatoryIcons.User size={15} aria-hidden="true"/><span>{t("account")}</span></div>
                    <div className="muted" style={{fontSize:12}}>Manage your account and data</div>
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
          onTradeAlerts={()=>toast2("Order and execution alerts updated")}
          onManagePriceAlerts={()=>setPriceAlertsOpen(true)}
          onToggleBalancePush={()=>balancePushSubscribed?disableBalancePush():enableBalancePush()}
          onToggleAdminPush={()=>pushSubscribed?disableAdminPush():enableAdminPush()}
          onSignOutDevice={signOutDevice}
          onRevokeDeviceTrust={revokeDeviceTrust}
          onLogout={doLogout}
        />}


      </div>

      {/* Bottom nav */}
      <div className="bnav">
        <div className="bnavr">
          {NAV.filter(n=>n.id==="dashboard"||n.id==="stocks").map(n=>(
            <div key={n.id} className={`bni ${page===n.id?"active":""}`} onClick={()=>nav(n.id)} onKeyDown={e=>onActivate(e,()=>nav(n.id))} role="button" tabIndex={0} aria-current={page===n.id?"page":undefined}>
              <span className="bni-icon"><AppIcon name={n.icon} size={19}/></span><span>{n.short}</span>
            </div>
          ))}
          <div className="bnav-fab" onClick={()=>nav("trade")} onKeyDown={e=>onActivate(e,()=>nav("trade"))} role="button" tabIndex={0} aria-label="Quick trade">+</div>
          {NAV.filter(n=>n.id==="portfolio"||n.id==="history").map(n=>(
            <div key={n.id} className={`bni ${page===n.id?"active":""}`} onClick={()=>nav(n.id)} onKeyDown={e=>onActivate(e,()=>nav(n.id))} role="button" tabIndex={0} aria-current={page===n.id?"page":undefined}>
              <span className="bni-icon"><AppIcon name={n.icon} size={19}/></span><span>{n.short}</span>
            </div>
          ))}
        </div>
      </div>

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
