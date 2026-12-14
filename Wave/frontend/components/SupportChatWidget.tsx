import React, { useEffect, useId, useRef, useState } from "react";
import { api } from "../api/client";
import { User } from "../types";
import { ObservatoryIcons } from "./ObservatoryIcons";

export interface SupportMessageItem {
  id: number;
  sender_type: "user" | "ai" | "agent" | "system";
  sender_name?: string | null;
  body: string;
  created_at?: string;
}

export interface SupportConversationState {
  id: number;
  status: "ai_active" | "escalated" | "resolved";
  category?: string;
  escalationReason?: string | null;
  escalatedAt?: string | null;
  assignedAdminEmail?: string | null;
}

interface SupportChatWidgetProps {
  user?: User | null;
  isAuthedWorkspace?: boolean;
}

const VISITOR_KEY = "wave_support_visitor_token";

function getOrCreateVisitorToken(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `wv_${crypto.randomUUID().replace(/-/g, "")}`
        : `wv_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    localStorage.setItem(VISITOR_KEY, generated);
    return generated;
  } catch {
    return `wv_session_${Date.now()}`;
  }
}

const QUICK_PROMPTS = [
  "How does mandatory KYC verification work?",
  "Card vs Crypto deposit options",
  "Why is there a 24-hour withdrawal hold?",
  "I want to speak with a human support agent",
];

export const SupportChatWidget: React.FC<SupportChatWidgetProps> = ({ user, isAuthedWorkspace }) => {
  const [open, setOpen] = useState(false);
  const [visitorToken] = useState<string>(() => getOrCreateVisitorToken());
  const [conversation, setConversation] = useState<SupportConversationState | null>(null);
  const [messages, setMessages] = useState<SupportMessageItem[]>([]);
  const [draft, setDraft] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [err, setErr] = useState("");
  const titleId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);

  const loadConversation = async () => {
    try {
      const data = await api.get(`/support/conversation?visitorToken=${encodeURIComponent(visitorToken)}`);
      if (data?.conversation) {
        setConversation(data.conversation);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
      }
    } catch {
      // Non-fatal on initial mount
    }
  };

  useEffect(() => {
    if (open) {
      loadConversation();
    }
  }, [open, user?.id]);

  // Poll live agent replies when escalated and chat dialog is open
  useEffect(() => {
    if (!open || conversation?.status !== "escalated") return;
    const timer = window.setInterval(() => {
      loadConversation();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [open, conversation?.status]);

  // Close with Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length, open]);

  const sendMessage = async (textOverride?: string) => {
    const body = (textOverride ?? draft).trim();
    if (!body || sending) return;
    setErr("");
    setSending(true);
    if (!textOverride) setDraft("");
    try {
      const res = await api.post("/support/message", {
        visitorToken,
        message: body,
        guestName: !user && guestName.trim() ? guestName.trim() : undefined,
        guestEmail: !user && guestEmail.trim() ? guestEmail.trim() : undefined,
      });
      if (res?.conversation) setConversation(res.conversation);
      if (Array.isArray(res?.messages)) setMessages(res.messages);
    } catch (e: any) {
      setErr(e?.message || "Could not send message. Please try again.");
      if (!textOverride) setDraft(body);
    } finally {
      setSending(false);
    }
  };

  const handleEscalate = async () => {
    if (escalating || conversation?.status === "escalated") return;
    setErr("");
    setEscalating(true);
    try {
      const res = await api.post("/support/escalate", {
        visitorToken,
        reason: "Customer requested direct transfer to live support agent",
        category: "live_agent_request",
      });
      if (res?.conversation) setConversation(res.conversation);
      if (Array.isArray(res?.messages)) setMessages(res.messages);
    } catch (e: any) {
      setErr(e?.message || "Unable to route to support queue right now.");
    } finally {
      setEscalating(false);
    }
  };

  const statusLabel =
    conversation?.status === "escalated"
      ? "Live Agent Queue • Admins Alerted"
      : conversation?.status === "resolved"
        ? "Resolved • Reply to Reopen"
        : "Wave AI Concierge • Online";

  const hasUserSpoken = messages.some((m) => m.sender_type === "user");

  return (
    <div className={`support-dock ${isAuthedWorkspace ? "support-dock-workspace" : ""}`}>
      {open && (
        <section
          className="support-dialog"
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
        >
          <header className="support-dialog-head">
            <div className="support-head-meta">
              <div className="support-head-title-row">
                <ObservatoryIcons.Sparkles size={15} aria-hidden="true" />
                <h2 id={titleId} className="support-head-title">
                  Wave Customer Service
                </h2>
              </div>
              <div className="support-head-status">
                <span
                  className={`support-status-dot ${conversation?.status === "escalated" ? "escalated" : "online"}`}
                />
                <span>{statusLabel}</span>
              </div>
            </div>
            <button
              type="button"
              className="support-close-btn"
              onClick={() => setOpen(false)}
              aria-label="Close customer service chat"
            >
              <ObservatoryIcons.X size={16} aria-hidden="true" />
            </button>
          </header>

          <div className="support-security-note">
            <ObservatoryIcons.Lock size={12} aria-hidden="true" />
            <span>AI answers instantly first. Complex issues route to on-duty human admins via push alert.</span>
          </div>

          <div className="support-messages" ref={listRef}>
            {messages.length === 0 && (
              <div className="support-welcome">
                <div className="support-msg ai">
                  <div className="support-msg-sender">Wave AI Concierge</div>
                  <div className="support-msg-body">
                    Hello{user?.name ? `, ${user.name.split(" ")[0]}` : ""}. Ask about encrypted KYC, Card &amp; Crypto deposits, 24-hour withdrawal protection, or request a human specialist anytime.
                  </div>
                </div>
                <div className="support-quick-chips">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className="support-chip"
                      onClick={() => sendMessage(q)}
                      disabled={sending}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`support-msg ${m.sender_type}`}>
                <div className="support-msg-sender">
                  {m.sender_name ||
                    (m.sender_type === "ai"
                      ? "Wave AI Concierge"
                      : m.sender_type === "agent"
                        ? "Wave Support Agent"
                        : m.sender_type === "system"
                          ? "Routing"
                          : "You")}
                </div>
                <div className="support-msg-body">{m.body}</div>
              </div>
            ))}

            {sending && (
              <div className="support-msg ai">
                <div className="support-msg-sender">Wave AI Concierge</div>
                <div className="support-msg-body">Thinking…</div>
              </div>
            )}
          </div>

          {!user && messages.length === 0 && (
            <div className="support-guest-row">
              <input
                type="text"
                placeholder="Name (optional)"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                aria-label="Your name (optional)"
              />
              <input
                type="email"
                placeholder="Email for agent follow-up (optional)"
                value={guestEmail}
                onChange={(e) => setGuestEmail(e.target.value)}
                aria-label="Your email (optional)"
              />
            </div>
          )}

          {err && (
            <div className="support-err" role="alert">
              {err}
            </div>
          )}

          <div className="support-actions-bar">
            {hasUserSpoken && conversation?.status !== "escalated" && (
              <button
                type="button"
                className="btn btn-secondary btn-sm support-escalate-btn"
                onClick={handleEscalate}
                disabled={escalating}
              >
                <ObservatoryIcons.ShieldCheck size={13} aria-hidden="true" />
                <span>{escalating ? "Alerting Admins…" : "Connect to Human Agent"}</span>
              </button>
            )}
            {conversation?.status === "escalated" && (
              <div className="support-escalated-banner">
                <ObservatoryIcons.Bell size={13} aria-hidden="true" />
                <span>Push alert sent to Admin devices. Reply live below.</span>
              </div>
            )}
          </div>

          <form
            className="support-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                conversation?.status === "escalated"
                  ? "Message live Wave support agent…"
                  : "Ask Wave AI Concierge…"
              }
              aria-label="Support message"
              disabled={sending}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={sending || !draft.trim()}>
              <ObservatoryIcons.Send size={14} aria-hidden="true" />
              <span className="sr-only">Send</span>
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`support-fab ${open ? "active" : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Minimize customer service chat" : "Open customer service chat"}
      >
        {open ? (
          <ObservatoryIcons.X size={18} aria-hidden="true" />
        ) : (
          <ObservatoryIcons.HelpCircle size={18} aria-hidden="true" />
        )}
        <span>{open ? "Close Support" : "Support • AI & Live"}</span>
      </button>
    </div>
  );
};
