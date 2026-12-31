import React, { useEffect, useId, useRef, useState } from "react";
import { api } from "../api/client";
import { User } from "../types";
import { ObservatoryIcons } from "./ObservatoryIcons";
import { SupportMediaAttachment, type SupportAttachmentMeta } from "./SupportMediaAttachment";

export interface SupportMessageItem {
  id: number;
  sender_type: "user" | "ai" | "agent" | "system";
  sender_name?: string | null;
  body: string;
  created_at?: string;
  attachments?: SupportAttachmentMeta[];
}

interface PendingSupportMedia {
  filename: string;
  mimeType: string;
  mediaType: "image" | "video";
  dataUrl: string;
  width?: number;
  height?: number;
  durationSec?: number;
}

const SUPPORT_ALLOWED_IMAGES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SUPPORT_ALLOWED_VIDEOS = new Set(["video/mp4", "video/webm", "video/quicktime"]);

async function validateSupportMediaFile(file: File): Promise<{ media?: PendingSupportMedia; error?: string }> {
  const isImage = SUPPORT_ALLOWED_IMAGES.has(file.type);
  const isVideo = SUPPORT_ALLOWED_VIDEOS.has(file.type);
  if (!isImage && !isVideo) {
    return { error: "Only JPG, PNG, WebP images and MP4, WebM, or MOV videos are allowed." };
  }
  const maxBytes = isImage ? 5 * 1024 * 1024 : 18 * 1024 * 1024;
  if (file.size > maxBytes) {
    return { error: isImage ? "Image must be 5MB or smaller." : "Video must be 18MB or smaller." };
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });

  if (isImage) {
    try {
      const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
        img.onerror = () => reject(new Error("Invalid image file."));
        img.src = dataUrl;
      });
      if (dims.w < 100 || dims.h < 100) {
        return { error: `Image dimensions (${dims.w}x${dims.h}px) are too small. Minimum is 100x100px.` };
      }
      if (dims.w > 4096 || dims.h > 4096) {
        return { error: `Image dimensions (${dims.w}x${dims.h}px) exceed the 4096x4096px limit.` };
      }
      return { media: { filename: file.name, mimeType: file.type, mediaType: "image", dataUrl, width: dims.w, height: dims.h } };
    } catch {
      return { error: "Could not read image dimensions. Choose a valid JPG, PNG, or WebP file." };
    }
  }

  try {
    const meta = await new Promise<{ w: number; h: number; dur: number }>((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      const timer = window.setTimeout(() => resolve({ w: 0, h: 0, dur: 0 }), 3000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve({ w: video.videoWidth || 0, h: video.videoHeight || 0, dur: Number(video.duration || 0) });
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        resolve({ w: 0, h: 0, dur: 0 });
      };
      video.src = dataUrl;
    });
    if (meta.dur > 180) {
      return { error: "Videos must be 3 minutes (180 seconds) or shorter." };
    }
    return {
      media: {
        filename: file.name,
        mimeType: file.type,
        mediaType: "video",
        dataUrl,
        width: meta.w || undefined,
        height: meta.h || undefined,
        durationSec: meta.dur || undefined,
      },
    };
  } catch {
    return { media: { filename: file.name, mimeType: file.type, mediaType: "video", dataUrl } };
  }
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
    localStorage.removeItem(VISITOR_KEY);
  } catch {
    /* ignore */
  }
  try {
    const existing = sessionStorage.getItem(VISITOR_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `wv_${crypto.randomUUID().replace(/-/g, "")}`
        : `wv_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    sessionStorage.setItem(VISITOR_KEY, generated);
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
  const [pendingMedia, setPendingMedia] = useState<PendingSupportMedia | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [err, setErr] = useState("");
  const titleId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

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

  // Poll live agent replies when escalated, chat dialog is open, and tab is visible
  useEffect(() => {
    if (!open || conversation?.status !== "escalated") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") loadConversation();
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
    const attachment = textOverride ? null : pendingMedia;
    if ((!body && !attachment) || sending) return;
    setErr("");
    setSending(true);
    if (!textOverride) {
      setDraft("");
      setPendingMedia(null);
    }
    try {
      const res = await api.post("/support/message", {
        visitorToken,
        message: body,
        attachment: attachment || undefined,
        guestName: !user && guestName.trim() ? guestName.trim() : undefined,
        guestEmail: !user && guestEmail.trim() ? guestEmail.trim() : undefined,
      });
      if (res?.conversation) setConversation(res.conversation);
      if (Array.isArray(res?.messages)) setMessages(res.messages);
    } catch (e: any) {
      setErr(e?.message || "Could not send message. Please try again.");
      if (!textOverride) {
        setDraft(body);
        if (attachment) setPendingMedia(attachment);
      }
    } finally {
      setSending(false);
    }
  };

  const handleMediaPick = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setErr("");
    const result = await validateSupportMediaFile(file);
    if (result.error) {
      setErr(result.error);
      return;
    }
    if (result.media) setPendingMedia(result.media);
    if (mediaInputRef.current) mediaInputRef.current.value = "";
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
      setErr(e?.message || "Couldn't connect to our support team right now. Please try again.");
    } finally {
      setEscalating(false);
    }
  };

  const statusLabel =
    conversation?.status === "escalated"
      ? "Live support • Team notified"
      : conversation?.status === "resolved"
        ? "Resolved • Reply to reopen"
        : "Wave Support • Online";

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
            <span>Get instant answers first, or connect directly with our support team anytime.</span>
          </div>

          <div className="support-messages" ref={listRef}>
            {messages.length === 0 && (
              <div className="support-welcome">
                <div className="support-msg ai">
                  <div className="support-msg-sender">Wave Support</div>
                  <div className="support-msg-body">
                    Hi{user?.name ? `, ${user.name.split(" ")[0]}` : ""}. Ask about identity verification, card or crypto deposits, withdrawal protection, or chat with our support team anytime.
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
                          ? "Support Update"
                          : "You")}
                </div>
                <div className="support-msg-body">{m.body}</div>
                {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                  <div className="support-msg-media-list">
                    {m.attachments.map((att) => (
                      <SupportMediaAttachment key={att.id} attachment={att} visitorToken={visitorToken} />
                    ))}
                  </div>
                )}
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
                <span>{escalating ? "Connecting to team…" : "Connect to Human Agent"}</span>
              </button>
            )}
            {conversation?.status === "escalated" && (
              <div className="support-escalated-banner">
                <ObservatoryIcons.Bell size={13} aria-hidden="true" />
                <span>Support team notified. You can reply right here.</span>
              </div>
            )}
          </div>

          {pendingMedia && (
            <div className="support-pending-media">
              <div className="support-pending-media-info">
                {pendingMedia.mediaType === "image" ? (
                  <img src={pendingMedia.dataUrl} alt="" className="support-pending-thumb" />
                ) : (
                  <ObservatoryIcons.Activity size={16} aria-hidden="true" />
                )}
                <div>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{pendingMedia.filename}</div>
                  <div className="muted" style={{ fontSize: 11 }}>
                    {pendingMedia.mediaType.toUpperCase()}
                    {pendingMedia.width && pendingMedia.height ? ` · ${pendingMedia.width}x${pendingMedia.height}px` : ""}
                    {pendingMedia.durationSec ? ` · ${Math.round(pendingMedia.durationSec)}s` : ""}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Remove attachment"
                onClick={() => setPendingMedia(null)}
              >
                <ObservatoryIcons.X size={14} aria-hidden="true" />
              </button>
            </div>
          )}

          <form
            className="support-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
          >
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
              style={{ display: "none" }}
              onChange={(e) => void handleMediaPick(e.target.files)}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              style={{ flexShrink: 0, paddingInline: 9 }}
              title="Upload image (JPG/PNG/WebP) or video (MP4/WebM/MOV)"
              aria-label="Upload image or video"
              disabled={sending}
              onClick={() => mediaInputRef.current?.click()}
            >
              <ObservatoryIcons.Upload size={14} aria-hidden="true" />
            </button>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                conversation?.status === "escalated"
                  ? "Message our support team…"
                  : "Ask Wave Support…"
              }
              aria-label="Support message"
              disabled={sending}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={sending || (!draft.trim() && !pendingMedia)}>
              <ObservatoryIcons.Send size={14} aria-hidden="true" />
              <span className="visually-hidden">Send</span>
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
        <span>{open ? "Close" : "Support"}</span>
      </button>
    </div>
  );
};
