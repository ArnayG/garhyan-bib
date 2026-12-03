"use client";
import { useState } from "react";
import type { Account } from "@/lib/useAccount";

type Props = { account: Account; onClose: () => void; onClearLocal: () => void; onDone: (msg: string) => void };

export default function AccountDialog({ account, onClose, onClearLocal, onDone }: Props) {
  const signedIn = !!account.username;
  const [mode, setMode] = useState<"signin" | "signup" | "manage" | "password" | "delete">(signedIn ? "manage" : "signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [next, setNext] = useState("");
  const [clearLocal, setClearLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  const title = { signin: "Sign in", signup: "Create an account", manage: "Account", password: "Change password", delete: "Delete account" }[mode];

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="acct-title" onKeyDown={(e) => e.key === "Escape" && onClose()}>
        <div className="dialog-head">
          <h2 id="acct-title">{title}</h2>
          <button type="button" className="close" aria-label="Close" onClick={onClose}>×</button>
        </div>

        {(mode === "signin" || mode === "signup") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                if (mode === "signup") await account.signup(username, password);
                else await account.login(username, password);
                onDone(mode === "signup" ? "Account created. Your projects are synced." : "Signed in. Your projects are synced.");
              });
            }}
          >
            <div className="dialog-body">
              <p style={{ color: "var(--faint)", fontSize: 15, marginBottom: 14 }}>
                {mode === "signup"
                  ? "An account keeps your projects in sync across devices. The projects already in this browser are added to it."
                  : "Sign in to sync your projects across devices."}
              </p>
              <label className="field" htmlFor="acct-user">
                <span>Username</span>
                <input id="acct-user" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
              </label>
              <label className="field" htmlFor="acct-pass">
                <span>Password</span>
                <input id="acct-pass" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "signup" ? 8 : 1} />
                {mode === "signup" && <div className="hint">At least 8 characters. There&apos;s no email, so a forgotten password can&apos;t be reset. A password manager helps.</div>}
              </label>
              {error && <div className="notice error">{error}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(null); }}>
                {mode === "signup" ? "Have an account? Sign in" : "New here? Create an account"}
              </button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? <span className="spin" aria-label="Working" /> : mode === "signup" ? "Create account" : "Sign in"}
              </button>
            </div>
          </form>
        )}

        {mode === "manage" && (
          <>
            <div className="dialog-body">
              <p>
                Signed in as <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{account.username}</strong>.
              </p>
              <p style={{ marginTop: 6, color: "var(--faint)", fontSize: 15 }}>
                {account.status === "error" ? "Last sync failed. It will retry when you make a change." : account.status === "syncing" ? "Syncing…" : "Your projects are synced to this account."}
              </p>
              <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 16, fontSize: 15 }}>
                <input type="checkbox" checked={clearLocal} onChange={(e) => setClearLocal(e.target.checked)} />
                When signing out, also remove the projects from this browser
              </label>
              {error && <div className="notice error">{error}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("password")}>Change password</button>
              <button type="button" className="link-btn" onClick={() => setMode("delete")}>Delete account</button>
              <span className="spacer" />
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await account.logout();
                    if (clearLocal) onClearLocal();
                    onDone("Signed out.");
                  })
                }
              >
                Sign out
              </button>
            </div>
          </>
        )}

        {mode === "password" && (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.changePassword(password, next); onDone("Password changed."); }); }}>
            <div className="dialog-body">
              <label className="field" htmlFor="pw-cur">
                <span>Current password</span>
                <input id="pw-cur" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <label className="field" htmlFor="pw-new">
                <span>New password</span>
                <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
              </label>
              {error && <div className="notice error">{error}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("manage")}>Back</button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>Change password</button>
            </div>
          </form>
        )}

        {mode === "delete" && (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.deleteAccount(password); onDone("Account deleted. Your projects are still in this browser."); }); }}>
            <div className="dialog-body">
              <p>This permanently deletes the account and its synced copy. The projects stay in this browser.</p>
              <label className="field" htmlFor="del-pw" style={{ marginTop: 14 }}>
                <span>Password</span>
                <input id="del-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              {error && <div className="notice error">{error}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("manage")}>Back</button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>Delete account</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
