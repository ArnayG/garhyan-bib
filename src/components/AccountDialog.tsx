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
              {account.google && (
                <>
                  <button type="button" className="btn google-btn" onClick={() => account.signInWithGoogle()}>
                    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 38.2 44 33 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    Continue with Google
                  </button>
                  <div className="or"><span>or use a username</span></div>
                </>
              )}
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
                Signed in as <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{account.username}</strong>
                {account.profile.google ? <> with Google{account.profile.email ? <> ({account.profile.email})</> : null}</> : null}.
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
              <button type="button" className="link-btn" onClick={() => setMode("password")}>{account.profile.hasPassword ? "Change password" : "Add a password"}</button>
              {account.google && !account.profile.google && (
                <button type="button" className="link-btn" onClick={() => account.signInWithGoogle()}>Link Google</button>
              )}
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
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.changePassword(password, next); onDone(account.profile.hasPassword ? "Password changed." : "Password added."); }); }}>
            <div className="dialog-body">
              {account.profile.hasPassword ? (
                <label className="field" htmlFor="pw-cur">
                  <span>Current password</span>
                  <input id="pw-cur" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              ) : (
                <p style={{ color: "var(--faint)", fontSize: 15, marginBottom: 14 }}>
                  With a password you can also sign in as <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{account.username}</strong> without Google.
                </p>
              )}
              <label className="field" htmlFor="pw-new">
                <span>New password</span>
                <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
              </label>
              {error && <div className="notice error">{error}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("manage")}>Back</button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>{account.profile.hasPassword ? "Change password" : "Add password"}</button>
            </div>
          </form>
        )}

        {mode === "delete" && (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.deleteAccount(password, password); onDone("Account deleted. Your projects are still in this browser."); }); }}>
            <div className="dialog-body">
              <p>This permanently deletes the account and its synced copy. The projects stay in this browser.</p>
              {account.profile.hasPassword ? (
                <label className="field" htmlFor="del-pw" style={{ marginTop: 14 }}>
                  <span>Password</span>
                  <input id="del-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              ) : (
                <label className="field" htmlFor="del-pw" style={{ marginTop: 14 }}>
                  <span>Type your username, {account.username}, to confirm</span>
                  <input id="del-pw" autoComplete="off" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              )}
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
