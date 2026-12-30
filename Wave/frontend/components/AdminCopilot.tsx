import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { ObservatoryIcons } from "../components/ObservatoryIcons";

interface PendingCopilotAction {
  type: string;
  summary: string;
  params: Record<string, any>;
}

interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  refused?: boolean;
  pendingAction?: PendingCopilotAction;
}

const QUICK_PROMPTS = [
  "List strategies",
  "List managed accounts",
  "List notifications",
  'Create Balanced strategy called "Core Momentum" with $250 fee',
];

export function AdminCopilot({
  onRefreshDomain,
  notify,
}: {
  onRefreshDomain: (domain?: string) => void;
  notify: (msg: string, icon?: string, ok?: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Scoped Admin Copilot ready. I can manage Signal Copiers, Account Management (managed portfolios), and Notifications (global or individual account).",
    },
  ]);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, open]);

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? draft).trim();
    if (!text || busy) return;
    setDraft("");
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text }]);
    setBusy(true);
    try {
      const res = await api.post("/admin/assistant", { message: text });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res?.reply || "Done.",
          refused: Boolean(res?.refused),
          pendingAction: res?.pendingAction || undefined,
        },
      ]);
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now()}`, role: "assistant", text: e?.message || "Copilot request failed.", refused: true },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const confirmAction = async (msgId: string, action: PendingCopilotAction) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.post("/admin/assistant", { confirmAction: action });
      setMessages((prev) => [
        ...prev.map((m) => (m.id === msgId ? { ...m, pendingAction: undefined } : m)),
        { id: `c-${Date.now()}`, role: "assistant", text: res?.reply || "Action completed." },
      ]);
      if (res?.refresh) onRefreshDomain(res.refresh);
      notify(res?.reply || "Copilot action completed", "OK");
    } catch (e: any) {
      notify(e?.message || "Action failed", "!", false);
      setMessages((prev) => [
        ...prev,
        { id: `ce-${Date.now()}`, role: "assistant", text: e?.message || "Could not complete action.", refused: true },
      ]);
    } finally {
      setBusy(false);
    }
  };

  const cancelAction = (msgId: string) => {
    setMessages((prev) => [
      ...prev.map((m) => (m.id === msgId ? { ...m, pendingAction: undefined } : m)),
      { id: `x-${Date.now()}`, role: "assistant", text: "Action cancelled." },
    ]);
  };

  return (
    <div className="admin-copilot-anchor">
      <button
        type="button"
        className={`btn btn-sm ${open ? "btn-primary" : "btn-secondary"}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <ObservatoryIcons.Sparkles size={14} aria-hidden="true" />
        <span>{open ? "Close Copilot" : "Admin Copilot"}</span>
      </button>

      {open && (
        <section className="admin-copilot-panel surface-panel" aria-label="Scoped Admin Copilot">
          <div className="admin-copilot-head">
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink)", display: "flex", alignItems: "center", gap: 6 }}>
                <ObservatoryIcons.Sparkles size={14} className="positive" aria-hidden="true" />
                <span>Admin Copilot</span>
              </div>
              <div className="admin-note">Scope: Signal Copiers · Managed Accounts · Notifications</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" aria-label="Close Copilot" onClick={() => setOpen(false)}>
              <ObservatoryIcons.X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="admin-copilot-chips">
            {QUICK_PROMPTS.map((q) => (
              <button key={q} type="button" className="support-chip" disabled={busy} onClick={() => void send(q)}>
                {q}
              </button>
            ))}
          </div>

          <div className="admin-copilot-messages">
            {messages.map((m) => (
              <div key={m.id} className={`admin-copilot-msg ${m.role} ${m.refused ? "refused" : ""}`}>
                <div style={{ whiteSpace: "pre-line" }}>{m.text}</div>
                {m.pendingAction && (
                  <div className="admin-copilot-confirm">
                    <div className="admin-copilot-confirm-text">{m.pendingAction.summary}</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void confirmAction(m.id, m.pendingAction!)}
                      >
                        Confirm &amp; Run
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy}
                        onClick={() => cancelAction(m.id)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form
            className="admin-copilot-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              type="text"
              className="input"
              placeholder="e.g. Send notification to user@email.com saying Welcome!"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={busy}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !draft.trim()}>
              <ObservatoryIcons.Send size={14} aria-hidden="true" />
              <span className="sr-only">Send</span>
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
