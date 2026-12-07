/**
 * Preserved Wave geometric brand logo and unified Lucide line icons.
 */
import { useId, type SVGProps } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Globe,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Scale,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";

export function WaveLogo({
  size = 28,
  className = "",
  ...rest
}: SVGProps<SVGSVGElement> & { size?: number }) {
  const gradientId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      role="img"
      aria-label="Wave"
      className={`wave-logo-mark ${className}`.trim()}
      {...rest}
    >
      <defs>
        <linearGradient id={gradientId} x1="4" y1="3" x2="32" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#536DFF" />
          <stop offset="1" stopColor="#20B9D6" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="33" height="33" rx="10.5" fill={`url(#${gradientId})`} />
      <path
        d="M7.1 13.1C9.5 13.1 9.9 22.9 12.6 22.9C15.2 22.9 15.5 13.1 18.1 13.1C20.7 13.1 21 22.9 23.6 22.9C26.1 22.9 26.5 13.1 29 13.1"
        stroke="#FFFFFF"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.2 9.2H12.4"
        stroke="#FFFFFF"
        strokeOpacity=".5"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const ObservatoryIcons = {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  Filter,
  Globe,
  HelpCircle,
  KeyRound,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  PieChart,
  Plus,
  RefreshCw,
  Repeat,
  Scale,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
};
