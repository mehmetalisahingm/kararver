"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useProduct } from "../../components/product-provider";
import { ErrorMessage, Field } from "../../components/fields";
import { ApiClient } from "../../lib/api-client";
import { UiError, safeReturnTo, needsAdultDeclaration as isAdultDeclarationEnforced } from "../../lib/model";
import { clearWelcomeDraft, readWelcomeDraft } from "../../lib/welcome-draft";
import { WelcomeAuthContext } from "../onboarding/welcome";
export type AuthMode = "login" | "register" | "verify" | "forgot" | "reset";
const titles: Record<AuthMode, string> = {
  login: "Tekrar hoş geldin.",
  register: "Fikrinle aramıza katıl.",
  verify: "E-postanı doğrula.",
  forgot: "Şifreni mi unuttun?",
  reset: "Yeni bir şifre belirle.",
};
export function AuthScreen({
  mode,
  target,
  initialEmail = "",
  onboarding = false,
}: {
  mode: AuthMode;
  target?: string;
  initialEmail?: string;
  onboarding?: boolean;
}) {
  const { client, user, syncUser, notify, returnTo } = useProduct();
  const demo = process.env.NEXT_PUBLIC_KV_DATA_MODE === "demo"; // #187: build sabiti, api modunda demo notu ve hesapları bundle'dan elenir
  // #289: API'deki AGE_VERIFICATION_REQUIRED ile birlikte açılır (build sabiti). Belirteç yalnız kayıt isteğinde gönderilir, saklanmaz.
  const ageVerification = !demo && process.env.NEXT_PUBLIC_AGE_VERIFICATION_REQUIRED === "true";
  const router = useRouter();
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const [ageToken, setAgeToken] = useState("");
  const [needsAdultDeclaration, setNeedsAdultDeclaration] = useState(false);
  const [legacyAdultConfirmed, setLegacyAdultConfirmed] = useState(false);
  const legacyDeclaration = useRef<HTMLInputElement>(null);
  useEffect(() => { if (needsAdultDeclaration) legacyDeclaration.current?.focus(); }, [needsAdultDeclaration, user?.id]);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [postLoginError, setPostLoginError] = useState("");
  const [interactive, setInteractive] = useState(false);
  // Controlled fields must not accept input before hydration can preserve their change events.
  useEffect(() => { setInteractive(true); }, []);
  useEffect(() => {
    if (demo || !["verify", "reset"].includes(mode)) return;
    const token = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (token) {
      setCode(token);
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
  }, [demo, mode]);
  const destination = safeReturnTo(target || returnTo);
  const suffix = `?returnTo=${encodeURIComponent(destination)}${onboarding ? "&onboarding=1" : ""}`;
  const emailSuffix = `${suffix}&email=${encodeURIComponent(email)}`;

  async function applyWelcomeSelection() {
    const draft = readWelcomeDraft();
    if (!draft) return;
    if (demo || !(client instanceof ApiClient)) {
      clearWelcomeDraft();
      return;
    }
    if (draft.categoryIds.length === 0) {
      clearWelcomeDraft();
      return;
    }

    const existing = await client.interests();
    if (existing.length > 0) {
      clearWelcomeDraft();
      notify("Mevcut ilgi alanların korundu; tanıtımdaki seçimler hesabının üzerine yazılmadı.");
      return;
    }

    const activeCategories = await client.publicationCategories();
    const activeIds = new Set(activeCategories.map((category) => category.id));
    const validIds = draft.categoryIds.filter((id) => activeIds.has(id));
    if (validIds.length === 0) {
      clearWelcomeDraft();
      notify("Tanıtımda seçtiğin kategoriler artık aktif değil; tercihlerini daha sonra düzenleyebilirsin.");
      return;
    }

    await client.saveInterests(validIds);
    clearWelcomeDraft();
    notify("Tanıtımda seçtiğin ilgi alanları hesabına kaydedildi.");
  }

  function onWelcomeSaveFailure(reason: unknown) {
    setPassword("");
    if (!client.current()) {
      // 401 invalidates the API session synchronously. Retrying without login
      // would loop forever; keep the draft but restore the login form.
      setPostLoginError("");
      setError("Oturumun sona erdi. İlgi alanı seçimlerin korundu; yeniden giriş yap.");
      return;
    }
    setPostLoginError((reason as Error).message);
  }

  async function retryWelcomeSelection() {
    if (busy) return;
    setBusy(true);
    setPostLoginError("");
    try {
      await applyWelcomeSelection();
      router.push(destination);
    } catch (reason) {
      onWelcomeSaveFailure(reason);
    } finally {
      setBusy(false);
    }
  }
  async function finishSignIn() {
    const hasWelcomeDraft = Boolean(readWelcomeDraft());
    syncUser();
    setPassword("");
    // A successful login can still be unverified. Do not silently finish
    // onboarding or consume the saved interests until verification succeeds.
    if (!demo && client.current()?.verified === false) {
      notify("E-posta doğrulaması gerekiyor. Tanıtım seçimlerin korunuyor.");
      router.push(`/dogrula${emailSuffix}`);
      return;
    }
    // A pre-policy account may sign in but cannot publish, vote or comment until
    // it makes an explicit 18+ declaration. Do not redirect to an unusable page.
    if (!demo && isAdultDeclarationEnforced(client.current())) {
      setNeedsAdultDeclaration(true);
      return;
    }
    if (onboarding || hasWelcomeDraft) {
      try {
        await applyWelcomeSelection();
      } catch (reason) {
        onWelcomeSaveFailure(reason);
        return;
      }
    }
    notify(onboarding || hasWelcomeDraft ? "Giriş yaptın. KararVer akışın hazır." : "Giriş yaptın. Seçimin korunuyor; işlemi tamamlamak için yeniden onayla.");
    router.push(destination);
  }
  async function submitLegacyAdultDeclaration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !legacyAdultConfirmed || !(client instanceof ApiClient)) return;
    setBusy(true);
    setError("");
    try {
      const updated = await client.confirmAdultDeclaration();
      syncUser();
      if (updated?.adultDeclarationRequired) throw new Error("18+ beyanı henüz doğrulanamadı. Yeniden dene.");
      setNeedsAdultDeclaration(false);
      setLegacyAdultConfirmed(false);
      await finishSignIn();
    } catch (reason) {
      setNeedsAdultDeclaration(true);
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (mode === "login") {
        await client.login(email, password);
        await finishSignIn();
      }
      if (mode === "register") {
        if (!demo && !adultConfirmed) {
          setError("Kayıt için 18 yaşını doldurmuş olman gerekiyor.");
          return;
        }
        if (ageVerification && !ageToken.trim()) {
          setError("Kayıt için e-Devlet yaş doğrulama kodunu girmelisin.");
          return;
        }
        await client.register(name, email, password, username, adultConfirmed, ageVerification ? ageToken.trim() : undefined);
        if (demo) {
          router.push(`/dogrula${emailSuffix}`);
        } else {
          // A 202 is deliberately identical for a new and an existing email.
          // Only a successful login proves these credentials actually work.
          try {
            await client.login(email, password);
          } catch (reason) {
            setPassword("");
            if (reason instanceof UiError && reason.code === "INVALID_CREDENTIALS") {
              throw new UiError("REGISTRATION_SIGNIN_FAILED", "Kayıt isteğin alındı, ancak bu bilgilerle giriş tamamlanamadı. Daha önce kayıt olduysan mevcut şifrenle giriş yap veya şifreni sıfırla. Yeniden kayıt mevcut şifreni değiştirmez.");
            }
            throw reason;
          }
          await finishSignIn();
        }
      }
      if (mode === "verify") {
        await client.verify(email, code);
        setDone(true);
      }
      if (mode === "forgot") {
        await client.requestReset(email);
        setDone(true);
      }
      if (mode === "reset") {
        await client.reset(email, code, password);
        syncUser();
        setDone(true);
      }
      setPassword("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="auth-card kv-card screen-stack">
      {onboarding && <WelcomeAuthContext />}
      <span className="eyebrow">KARARVER TOPLULUĞU</span>
      <h1>{titles[mode]}</h1>
      <p className="kv-muted">
        {mode === "login"
          ? "Birlikte düşünmek için küçük bir adım."
          : demo ? "Örnek hesap akışını burada deneyebilirsin." : "Hesabını güvenle yönet."}
      </p>
      {mode === "verify" && !demo && user && !user.verified && !done && (
        <p className="kv-muted" role="status">E-posta adresin henüz doğrulanmadı. Gelen kutundaki bağlantıyı aç veya aşağıdan yeni bağlantı iste.</p>
      )}
      {demo && <div className="demo-note">
        Yalnızca demo bilgileri kullan. Hazır hesap:{" "}
        <strong>umit@example.test</strong> / <strong>Demo12345!</strong>. Diğer
        hesap: deniz@example.test. Yeni kayıt .test uzantılı olmalı. Kod:{" "}
        <strong>123456</strong>. Gerçek e-posta gönderilmez.
      </div>}
      {needsAdultDeclaration && !demo && user ? (
        <form className="screen-stack" onSubmit={submitLegacyAdultDeclaration}>
          <p role="status">Giriş başarılı. Hesabınla oy vermek, yorum yapmak veya anket yayımlamak için 18 yaşını doldurduğunu beyan etmen gerekiyor.</p>
          <label className="kv-check-row">
            <input ref={legacyDeclaration} type="checkbox" name="legacyAdultConfirmed" disabled={!interactive || busy}
              checked={legacyAdultConfirmed} onChange={event => setLegacyAdultConfirmed(event.target.checked)} required />
            <span>18 yaşımı doldurduğumu beyan ediyorum. Bu bir öz beyandır, kimlik doğrulaması değildir.</span>
          </label>
          <ErrorMessage message={error} />
          <button type="submit" className="kv-button" disabled={!interactive || busy || !legacyAdultConfirmed}>
            {busy ? "Kaydediliyor…" : "18+ beyanını kaydet ve devam et"}
          </button>
          <button type="button" className="kv-button kv-button--secondary" disabled={busy} onClick={() => {
            void client.logout().then(() => { syncUser(); setNeedsAdultDeclaration(false); setLegacyAdultConfirmed(false); })
              .catch(reason => setError((reason as Error).message));
          }}>Beyan vermeden çıkış yap</button>
        </form>
      ) : postLoginError ? (
        <div className="screen-stack" role="alert">
          <p>Giriş başarılı, ancak ilgi alanların kaydedilemedi: {postLoginError}</p>
          <p className="kv-muted">Seçimlerin korunuyor. Yeniden deneyebilir veya açıkça daha sonra ayarlamayı seçebilirsin.</p>
          <button type="button" className="kv-button" disabled={busy} onClick={() => void retryWelcomeSelection()}>
            {busy ? "Yeniden deneniyor…" : "İlgi alanlarını yeniden kaydet"}
          </button>
          <button type="button" className="kv-button kv-button--secondary" disabled={busy} onClick={() => {
            clearWelcomeDraft();
            router.push(destination);
          }}>
            İlgi alanlarını daha sonra ayarla
          </button>
        </div>
      ) : done ? (
        <div className="screen-stack">
          <p role="status">
            {mode === "register" ? "E-postanı kontrol et. Hesap uygunsa doğrulama bağlantısı gönderildi." : mode === "forgot"
              ? "Bu hesap varsa sıfırlama bağlantısı gönderildi."
              : mode === "verify"
                ? "E-postan doğrulandı. Şimdi giriş yapabilirsin."
                : "Şifren yenilendi. Yeniden giriş yap."}
          </p>
          <Link
            className="kv-button"
            href={
              mode === "forgot" && demo
                ? `/sifre-yenile${emailSuffix}`
                : `/giris${emailSuffix}`
            }
          >
            {mode === "forgot" && demo ? "Sıfırlama ekranına geç" : "Giriş yap"}
          </Link>
        </div>
      ) : (
        <form className="screen-stack" onSubmit={submit}>
          {mode === "register" && (
            <Field id="name" label="Görünen ad">
              <input
                id="name"
                disabled={!interactive}
                name="name"
                autoComplete="nickname"
                required
                maxLength={60}
                className="kv-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          )}
          {mode === "register" && !demo && <Field id="username" label="Kullanıcı adı" help="3–30 karakter: küçük harf, rakam, alt çizgi.">
            <input id="username" name="username" disabled={!interactive} className="kv-input" autoComplete="username" required pattern="[a-z0-9_]{3,30}" minLength={3} maxLength={30} value={username} onChange={e => setUsername(e.target.value)} />
          </Field>}
          {(demo || !["verify", "reset"].includes(mode)) && <Field id="email" label={demo ? "Demo e-posta" : "E-posta"}>
            <input
              id="email"
              disabled={!interactive}
              name="email"
              type="email"
              autoComplete="email"
              required
              className="kv-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>}
          {["login", "register", "reset"].includes(mode) && (
            <Field
              id="password"
              label={demo ? (mode === "reset" ? "Yeni demo şifre" : "Demo şifre") : "Şifre"}
              help={demo ? "En az 8 karakter. Gerçek şifreni kullanma." : mode === "login" ? "Mevcut şifreni gir." : "Yeni şifre 10–128 karakter olmalı."}
            >
              <input
                id="password"
                disabled={!interactive}
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
                minLength={demo ? 8 : mode === "login" ? 1 : 10}
                maxLength={128}
                className="kv-input"
                value={password}
                aria-describedby="password-help"
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          )}
          {mode === "register" && !demo && (
            <label className="kv-check-row">
              <input type="checkbox" name="adultConfirmed" disabled={!interactive} checked={adultConfirmed} onChange={event => setAdultConfirmed(event.target.checked)} required />
              <span>18 yaşımı doldurduğumu beyan ediyorum. KararVer'e yalnızca 18 yaş ve üzerindeki kişiler kayıt olabilir.</span>
            </label>
          )}
          {mode === "register" && ageVerification && (
            <Field id="ageToken" label="e-Devlet yaş doğrulama kodu" help="Kodu e-Devlet'teki yaş doğrulama hizmetinden alabilirsin. Kodda adın veya kimlik numaran yer almaz; yalnızca 18 yaşını doldurup doldurmadığın görülür. KararVer bu kodu saklamaz. e-Devlet şifreni asla KararVer'e veya başka bir siteye yazma.">
              <input
                id="ageToken"
                name="ageToken"
                disabled={!interactive}
                autoComplete="off"
                spellCheck={false}
                required
                maxLength={4096}
                className="kv-input"
                value={ageToken}
                aria-describedby="ageToken-help"
                onChange={(e) => setAgeToken(e.target.value)}
              />
            </Field>
          )}
          {demo && ["verify", "reset"].includes(mode) && (
            <Field id="code" label="Demo kodu">
              <input
                id="code"
                disabled={!interactive}
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                required
                maxLength={6}
                minLength={6}
                className="kv-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          )}
          {!demo && ["verify", "reset"].includes(mode) && <p className="kv-help">{code ? "E-postadaki bağlantı alındı. İşlemi tamamlamak için onayla." : "E-postana gönderilen bağlantıyı açmalısın."}</p>}
          <ErrorMessage message={error} />
          <button className="kv-button" disabled={!interactive || busy || (!demo && mode === "register" && !adultConfirmed) || (ageVerification && mode === "register" && !ageToken.trim()) || (!demo && ["verify", "reset"].includes(mode) && !code)} aria-busy={!interactive || busy}>
            {busy
              ? "İşlem sürüyor…"
              : mode === "login"
                ? "Giriş yap"
                : mode === "register"
                  ? (demo ? "Demo hesabı oluştur" : "Hesap oluştur")
                  : mode === "verify"
                    ? (demo ? "Kodu doğrula" : "E-postayı doğrula")
                    : mode === "forgot"
                      ? "Sıfırlama isteği oluştur"
                      : (demo ? "Demo şifreyi yenile" : "Şifreyi yenile")}
          </button>
        </form>
      )}
      {!demo && mode === "verify" && user && !user.verified && <button type="button" className="kv-button kv-button--secondary" disabled={busy} onClick={async () => {
        if (!(client instanceof ApiClient)) return;
        setBusy(true); setError("");
        try { await client.resendVerification(); notify("Doğrulama bağlantısı gönderildi."); } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
      }}>Doğrulama bağlantısını yeniden gönder</button>}
      <div className="auth-links">
        {mode === "reset" && !demo && !done && (
          <Link href={`/sifremi-unuttum${emailSuffix}`}>Yeni şifre sıfırlama bağlantısı iste</Link>
        )}
        {mode === "verify" && !demo && !done && (
          <Link href={`/giris${emailSuffix}`}>Hesabımla giriş yap ve yeni doğrulama bağlantısı iste</Link>
        )}
        {mode === "register" && !demo && <>
          <Link href={`/giris${emailSuffix}`}>Mevcut hesabımla giriş yap</Link>
          <Link href={`/sifremi-unuttum${emailSuffix}`}>Şifremi unuttum</Link>
        </>}
        {mode === "login" && (
          <>
            <Link href={`/kayit${suffix}`}>Yeni hesap oluştur</Link>
            <Link href={`/sifremi-unuttum${emailSuffix}`}>Şifremi unuttum</Link>
            <Link href={`/dogrula${emailSuffix}`}>E-postamı doğrula</Link>
          </>
        )}
        <Link href={destination}>← İşlem yapmadan geri dön</Link>
      </div>
    </section>
  );
}
