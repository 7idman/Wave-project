/**
 * Preserved Wave geometric brand logo and unified Lucide line icons.
 */
import { type SVGProps } from "react";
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
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={`wave-logo-mark ${className}`.trim()}
      {...rest}
    >
      <path
        d="M4.8 8.2c.7-.35 1.55-.06 1.9.64l4.12 8.22 3.52-7.3c.46-.96 1.82-.98 2.3-.04l3.64 7.16 4.04-8.06a1.43 1.43 0 0 1 2.56 1.28l-5.32 10.62c-.52 1.04-2.01 1.04-2.54 0l-3.64-7.16-3.54 7.34c-.5 1.03-1.97 1.05-2.5.02L4.16 10.12a1.43 1.43 0 0 1 .64-1.92Z"
        fill="var(--ink)"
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
