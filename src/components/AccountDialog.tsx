"use client";
import { useEffect, useState } from "react";
import type { Account } from "@/lib/useAccount";
import { useT } from "@/lib/i18n";

/** Renders a translated sentence with the {name} placeholder shown in bold. */
function withName(sentence: string, name: string | null) {
  const [before, after = ""] = sentence.split("{name}");
  return (
    <>
      {before}
      <strong style={{ color: "var(--ink)", fontWeight: 500 }}>{name}</strong>
      {after}
    </>
  );
}

type Props = { account: Account; onClose: () => void; onClearLocal: () => void; onDone: (msg: string) => void };

export default function AccountDialog({ account, onClose, onClearLocal, onDone }: Props) {
  // Escape closes the dialog wherever focus is.
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const t = useT();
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

  const title = { signin: t("Sign in"), signup: t("Create an account"), manage: t("Account"), password: t("Change password"), delete: t("Delete account") }[mode];

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog narrow" role="dialog" aria-modal="true" aria-labelledby="acct-title">
        <div className="dialog-head">
          <h2 id="acct-title">{title}</h2>
          <button type="button" className="close" aria-label={t("Close")} onClick={onClose}>×</button>
        </div>

        {(mode === "signin" || mode === "signup") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                if (mode === "signup") await account.signup(username, password);
                else await account.login(username, password);
                onDone(mode === "signup" ? t("Account created. Your projects are synced.") : t("Signed in. Your projects are synced."));
              });
            }}
          >
            <div className="dialog-body">
              {account.google && (
                <>
                  <button type="button" className="btn google-btn" onClick={() => account.signInWithGoogle()}>
                    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 38.2 44 33 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    {t("Continue with Google")}
                  </button>
                  <div className="or"><span>{t("or use a username")}</span></div>
                </>
              )}
              <p style={{ color: "var(--faint)", fontSize: 15, marginBottom: 14 }}>
                {mode === "signup"
                  ? t("An account keeps your projects in sync across devices. The projects already in this browser are added to it.")
                  : t("Sign in to sync your projects across devices.")}
              </p>
              <label className="field" htmlFor="acct-user">
                <span>{t("Username")}</span>
                <input id="acct-user" autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(e) => setUsername(e.target.value)} required />
              </label>
              <label className="field" htmlFor="acct-pass">
                <span>{t("Password")}</span>
                <input id="acct-pass" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "signup" ? 8 : 1} />
                {mode === "signup" && <div className="hint">{t("At least 8 characters. There's no email, so a forgotten password can't be reset. A password manager helps.")}</div>}
              </label>
              {error && <div className="notice error">{t(error)}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(null); }}>
                {mode === "signup" ? t("Have an account? Sign in") : t("New here? Create an account")}
              </button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? <span className="spin" aria-label={t("Working")} /> : mode === "signup" ? t("Create account") : t("Sign in")}
              </button>
            </div>
          </form>
        )}

        {mode === "manage" && (
          <>
            <div className="dialog-body">
              <p>
                {withName(
                  account.profile.google
                    ? account.profile.email
                      ? t("Signed in as {name} with Google ({email}).", { email: account.profile.email })
                      : t("Signed in as {name} with Google.")
                    : t("Signed in as {name}."),
                  account.username,
                )}
              </p>
              <p style={{ marginTop: 6, color: "var(--faint)", fontSize: 15 }}>
                {account.status === "error" ? t("Last sync failed. It will retry when you make a change.") : account.status === "syncing" ? t("Syncing…") : t("Your projects are synced to this account.")}
              </p>
              <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 16, fontSize: 15 }}>
                <input type="checkbox" checked={clearLocal} onChange={(e) => setClearLocal(e.target.checked)} />
                {t("When signing out, also remove the projects from this browser")}
              </label>
              {error && <div className="notice error">{t(error)}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("password")}>{account.profile.hasPassword ? t("Change password") : t("Add a password")}</button>
              {account.google && !account.profile.google && (
                <button type="button" className="link-btn" onClick={() => account.signInWithGoogle()}>{t("Link Google")}</button>
              )}
              <button type="button" className="link-btn" onClick={() => setMode("delete")}>{t("Delete account")}</button>
              <span className="spacer" />
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await account.logout();
                    if (clearLocal) onClearLocal();
                    onDone(t("Signed out."));
                  })
                }
              >
                {t("Sign out")}
              </button>
            </div>
          </>
        )}

        {mode === "password" && (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.changePassword(password, next); onDone(account.profile.hasPassword ? t("Password changed.") : t("Password added.")); }); }}>
            <div className="dialog-body">
              {account.profile.hasPassword ? (
                <label className="field" htmlFor="pw-cur">
                  <span>{t("Current password")}</span>
                  <input id="pw-cur" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              ) : (
                <p style={{ color: "var(--faint)", fontSize: 15, marginBottom: 14 }}>
                  {withName(t("With a password you can also sign in as {name} without Google."), account.username)}
                </p>
              )}
              <label className="field" htmlFor="pw-new">
                <span>{t("New password")}</span>
                <input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
              </label>
              {error && <div className="notice error">{t(error)}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("manage")}>{t("Back")}</button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>{account.profile.hasPassword ? t("Change password") : t("Add password")}</button>
            </div>
          </form>
        )}

        {mode === "delete" && (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await account.deleteAccount(password, password); onDone(t("Account deleted. Your projects are still in this browser.")); }); }}>
            <div className="dialog-body">
              <p>{t("This permanently deletes the account and its synced copy. The projects stay in this browser.")}</p>
              {account.profile.hasPassword ? (
                <label className="field" htmlFor="del-pw" style={{ marginTop: 14 }}>
                  <span>{t("Password")}</span>
                  <input id="del-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              ) : (
                <label className="field" htmlFor="del-pw" style={{ marginTop: 14 }}>
                  <span>{t("Type your username, {name}, to confirm", { name: account.username ?? "" })}</span>
                  <input id="del-pw" autoComplete="off" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} required />
                </label>
              )}
              {error && <div className="notice error">{t(error)}</div>}
            </div>
            <div className="dialog-foot">
              <button type="button" className="link-btn" onClick={() => setMode("manage")}>{t("Back")}</button>
              <span className="spacer" />
              <button type="submit" className="btn primary" disabled={busy}>{t("Delete account")}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
