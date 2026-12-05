"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useProduct } from "../../components/product-provider";
import { ApiClient } from "../../lib/api-client";
import { ErrorMessage, Field } from "../../components/fields";
import { MediaUpload } from "./media-upload";
import type { MediaSelection } from "./media-upload";
import {
  categories,
  emptyDraft,
  UiError,
  validateDraft,
  needsAdultDeclaration,
} from "../../lib/model";
import type { FieldErrors } from "../../lib/model";
import styles from "./polls.module.css";
export function Composer() {
  const { client, demo, draft, setDraft, user, syncUser, requireUser, notify } =
    useProduct();
  const router = useRouter();
  const [remoteCategories, setRemoteCategories] = useState<{id: string; name: string}[]>([]);
  const [categoryError, setCategoryError] = useState("");
  const [categoryAttempt, retryCategories] = useState(0);
  useEffect(() => {
    if (!(client instanceof ApiClient)) return;
    let active = true;
    setCategoryError("");
    client.publicationCategories().then(items => { if (active) setRemoteCategories(items); }).catch(error => { if (active) setCategoryError(error.message); });
    return () => { active = false; };
  }, [client, categoryAttempt]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activeStep, setActiveStep] = useState("compose-story");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [media, setMedia] = useState<MediaSelection>({ids:[],blocked:false});
  const dialog = useRef<HTMLDialogElement>(null);
  const previewButton = useRef<HTMLButtonElement>(null);
  const lock = useRef(false);
  const request = useRef({ fingerprint: "", key: "" });
  useEffect(() => {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        const title = entry.target.querySelector("h2");
        if (title?.id) setActiveStep(title.id);
      }
    }, { rootMargin: "-15% 0px -65% 0px", threshold: 0 });
    document.querySelectorAll(".compose-workspace form > section").forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  const publishCost = user?.publishCost ?? 10;
  const update = (change: Partial<typeof draft>) => {
    setDraft({ ...draft, ...change });
    setErrors({});
    setError("");
  };
  function review(event: FormEvent) {
    event.preventDefault();
    if (media.blocked) { setError("Görsel yüklemelerini tamamla veya sorunlu görselleri listeden kaldır."); return; }
    const next = validateDraft(draft);
    if (!demo && !remoteCategories.some(c => c.id === draft.categoryId)) next.category = "Geçerli bir kategori seçmelisin.";
    setErrors(next);
    if (Object.keys(next).length) {
      setTimeout(
        () => document.getElementById(Object.keys(next)[0])?.focus(),
        0,
      );
      return;
    }
    if (!requireUser("/olustur", true)) return;
    dialog.current?.showModal();
  }
  async function publish() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const fingerprint = JSON.stringify([user?.id, draft, media.ids]);
    if (request.current.fingerprint !== fingerprint)
      request.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const poll = await client.create({...draft,mediaIds:media.ids}, request.current.key);
      syncUser();
      setDraft(emptyDraft());
      dialog.current?.close();
      if (poll.status === "UNDER_REVIEW") {
        notify("İçeriğin moderatör incelemesine alındı; henüz herkese açık değil. Gönderim puanı bakiyenden düşürüldü.");
        router.push("/");
      } else {
        notify(`İçeriğin yayımlandı. Bakiyenden ${publishCost} puan düşüldü.`);
        router.push(poll.canonicalPath || `/karar/${poll.id}`);
      }
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof UiError) setErrors(e.fields);
      syncUser();
      dialog.current?.close();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (needsAdultDeclaration(user)) return <section className="kv-card screen-stack"><h1>Katılım için 18+ beyanı gerekiyor.</h1><p>Görsel yüklemeden veya anket oluşturmadan önce yaş beyanını tamamla. Kamuya açık içerikleri okumaya devam edebilirsin.</p><Link className="kv-button" href="/hesap/yas-beyani?returnTo=%2Folustur">Yaş beyanına git</Link><Link href="/kesfet">İçerikleri keşfet</Link></section>;
  return (
    <section className={`screen-stack ${styles.editor}`}>
      <div>
        <span className="eyebrow">BİR SORU, YENİ BAKIŞ AÇILARI</span>
        <h1>Aklında ne var?</h1>
        <p className="kv-muted">
          Bir anket aç veya seçenek eklemeden bir tartışma başlat.
        </p>
        <p className="kv-help" role="note">
          KararVer V1'de kullanıcıların siyasi görüşünü, dinini, sağlık durumunu,
          etnik kökenini veya benzer hassas kişisel bilgilerini açığa çıkaran
          anketler ve gönderiler yayımlanamaz. Genel ürün ve hizmet
          değerlendirmeleri yapılabilir. Lütfen kişisel hassas bilgi isteme.
        </p>
      </div>
      <nav aria-label="Oluşturma adımları">
        <ol className={styles.steps}>{[["compose-story","01","Sorunu hazırla"],["compose-settings","02","Yayını düzenle"],["compose-media","03","Son dokunuş"]].map(([target,number,label])=><li key={target}><button type="button" aria-current={activeStep === target ? "step" : undefined} onClick={()=>document.getElementById(target)?.focus()}><span>{number}</span><strong>{label}</strong></button></li>)}</ol>
      </nav>
      <div className="compose-workspace">
      <form className="kv-card screen-stack" onSubmit={review} noValidate>
        <section className={styles.section} aria-labelledby="compose-story">
          <h2 id="compose-story" tabIndex={-1}>1 · Sorunu hazırla</h2>
          <p className={styles.hint}>Net bir soru yaz. Anket için birbirinden farklı seçenekler ekle.</p>
        <fieldset disabled={busy}>
          <legend>İçerik türü</legend>
          <div className="kind-switch">
            <label>
              <input
                type="radio"
                name="kind"
                value="poll"
                checked={draft.kind === "poll"}
                onChange={() => update({ kind: "poll" })}
              />{" "}
              Anket
            </label>
            <label>
              <input
                type="radio"
                name="kind"
                value="discussion"
                checked={draft.kind === "discussion"}
                onChange={() => update({ kind: "discussion" })}
              />{" "}
              Tartışma / soru
            </label>
          </div>
        </fieldset>
        <Field id="title" label="Sorun" error={errors.title}>
          <input
            className="kv-input"
            id="title"
            required
            maxLength={140}
            value={draft.title}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "title-error" : undefined}
            onChange={(e) => update({ title: e.target.value })}
          />
        </Field>
        <Field
          id="description"
          label="Açıklama (isteğe bağlı)"
          error={errors.description}
        >
          <textarea
            className="kv-input"
            id="description"
            maxLength={2000}
            value={draft.description}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={
              errors.description ? "description-error" : undefined
            }
            onChange={(e) => update({ description: e.target.value })}
          />
        </Field>
        {draft.kind === "poll" && (
          <fieldset id="options" tabIndex={-1}>
            <legend>Seçenekler · 2–6 seçenek</legend>
            <div className="screen-stack">
              {draft.options.map((option, i) => (
                <Field
                  key={i}
                  id={`option-${i}`}
                  label={`${i + 1}. seçenek`}
                  error={errors[`option-${i}`]}
                >
                  <div className="option-editor">
                    <input
                      className="kv-input"
                      id={`option-${i}`}
                      required
                      maxLength={120}
                      value={option}
                      aria-invalid={Boolean(errors[`option-${i}`])}
                      aria-describedby={
                        errors[`option-${i}`] ? `option-${i}-error` : undefined
                      }
                      onChange={(e) =>
                        update({
                          options: draft.options.map((v, index) =>
                            index === i ? e.target.value : v,
                          ),
                        })
                      }
                    />
                    <button
                      type="button"
                      className="kv-button kv-button--ghost"
                      aria-label={`${i + 1}. seçeneği kaldır`}
                      disabled={draft.options.length <= 2}
                      onClick={() => {
                        update({
                          options: draft.options.filter(
                            (_, index) => index !== i,
                          ),
                        });
                        setTimeout(
                          () =>
                            document
                              .getElementById(`option-${Math.max(0, i - 1)}`)
                              ?.focus(),
                          0,
                        );
                      }}
                    >
                      ×
                    </button>
                  </div>
                </Field>
              ))}
              {errors.options && (
                <p className="kv-field-error" role="alert">
                  {errors.options}
                </p>
              )}
              <button
                type="button"
                className="kv-button kv-button--secondary"
                disabled={draft.options.length >= 6}
                onClick={() => {
                  update({ options: [...draft.options, ""] });
                  setTimeout(
                    () =>
                      document
                        .getElementById(`option-${draft.options.length}`)
                        ?.focus(),
                    0,
                  );
                }}
              >
                + Seçenek ekle
              </button>
            </div>
          </fieldset>
        )}
        </section>
        <section className={styles.section} aria-labelledby="compose-settings">
          <h2 id="compose-settings" tabIndex={-1}>2 · Yayını düzenle</h2>
        <Field id="category" label="Kategori" error={errors.category}>
          <select
            id="category"
            className="kv-input"
            value={demo ? draft.category : draft.categoryId ?? ""}
            onChange={(e) => demo ? update({ category: e.target.value }) : update({ categoryId: e.target.value, category: remoteCategories.find(c => c.id === e.target.value)?.name ?? "" })}
          >
            {demo ? categories.map(c => <option key={c}>{c}</option>) : <><option value="">Kategori seç</option>{remoteCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</>}
          </select>
        </Field>
        {categoryError && <div><ErrorMessage message={categoryError} /><button type="button" className="kv-button" onClick={() => retryCategories(n => n + 1)}>Kategorileri tekrar yükle</button></div>}
        {draft.kind === "poll" && (
          <>
            <Field id="hours" label="Anket süresi">
              <select
                id="hours"
                className="kv-input"
                value={draft.hours}
                onChange={(e) => update({ hours: Number(e.target.value) })}
              >
                {[
                  [1, "1 saat"],
                  [24, "1 gün"],
                  [72, "3 gün"],
                  [168, "7 gün"],
                  [720, "30 gün"],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="visibility" label="Sonuç görünürlüğü">
              <select
                id="visibility"
                className="kv-input"
                value={draft.visibility}
                onChange={(e) =>
                  update({
                    visibility: e.target.value as "always" | "after_vote",
                  })
                }
              >
                <option value="always">Herkese açık (varsayılan)</option>
                <option value="after_vote">Oy verdikten sonra</option>
              </select>
              <p className="kv-help">Yeni anketlerde sonuçlar varsayılan olarak herkese açıktır. İstersen yayımlamadan önce oy sonrası gösterimi seçebilirsin; eski anketlerin değişmez.</p>
            </Field>
          </>
        )}
        <label className="kv-checkbox">
          <input
            type="checkbox"
            checked={draft.commentsEnabled}
            onChange={(e) => update({ commentsEnabled: e.target.checked })}
          />
          Yorumlara izin ver
        </label>
        </section>
        <section className={styles.section} aria-labelledby="compose-media">
          <h2 id="compose-media" tabIndex={-1}>3 · Görseller ve önizleme</h2>
        {client instanceof ApiClient && user?.verified ? <MediaUpload client={client.media} disabled={busy} onChange={setMedia}/> : <p className="kv-help">Fotoğraf zorunlu değil. {demo ? "Görsel yükleme gerçek API modunda kullanılabilir." : "Görsel eklemek için doğrulanmış hesabınla giriş yap."}</p>}
        <div className="cost-summary">
          <span>
            Yayın maliyeti <strong>{publishCost} puan</strong>
          </span>
          <span>
            {user
              ? `Bakiyen: ${user.balance ?? "…"} puan`
              : "İlk başarılı girişinde: 20 puan"}
          </span>
        </div>
        {user && user.balance !== null && user.balance < publishCost && (
          <p className="error-message" role="status">
            Bakiyen yetersiz. Taslağın korunuyor; okumaya ve oy vermeye devam
            edebilirsin.
          </p>
        )}
        <ErrorMessage message={error} />
        <button
          ref={previewButton}
          className="kv-button"
          disabled={busy || media.blocked || Boolean(user && user.balance !== null && user.balance < publishCost) || (!demo && !remoteCategories.length)}
        >
          {busy ? "Yayımlanıyor…" : "Yayın önizlemesi"}
        </button>
        </section>
      </form>
      <aside className="compose-preview" aria-labelledby="live-preview-title" data-expanded={previewExpanded}>
        <div className="compose-preview__top"><div><span>FİKRİN ŞEKİL ALIYOR</span><h2 id="live-preview-title">Canlı önizleme</h2></div><span className="compose-preview__live"><i /> TASLAK</span></div>
        <div className="compose-preview__mobile"><span>{draft.title.trim() || "Sorun burada hayat bulacak."}</span><button type="button" aria-controls="compose-live-card" aria-expanded={previewExpanded} onClick={() => setPreviewExpanded(value => !value)}>{previewExpanded ? "Kapat" : "Göster"}</button></div>
        <div className="compose-preview__card" id="compose-live-card">
          <div className="compose-preview__orbit" aria-hidden="true"><div className="compose-preview__planet" /></div>
          <div className="compose-preview__content"><span className="compose-preview__category">{draft.category || "Kategori seç"} · {draft.kind === "poll" ? "Anket" : "Tartışma"}</span><h3>{draft.title.trim() || "Sorun burada hayat bulacak."}</h3><p>{draft.description.trim() || "İstersen soruna birkaç detay ekle."}</p>
            {draft.kind === "poll" && <ul>{draft.options.map((option, index) => <li key={index}><i aria-hidden="true" />{option.trim() || `${index + 1}. seçenek`}</li>)}</ul>}
            <div className="compose-preview__footer">{draft.kind === "poll" ? `${draft.hours < 24 ? `${draft.hours} saat` : `${draft.hours / 24} gün`} · ${draft.visibility === "always" ? "Sonuçlar açık" : "Oy sonrası sonuç"}` : "Fikir alışverişi"}</div>
          </div>
        </div>
        <p>Yazdıkların anında burada görünür. Eklenen görselleri aşağıdaki yükleme alanında kontrol edebilirsin.</p>
      </aside>
      </div>
      <dialog
        ref={dialog}
        className="kv-dialog"
        aria-labelledby="publish-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => previewButton.current?.focus()}
      >
        <div className="screen-stack">
          <h2 id="publish-title">Yayımlamaya hazır mısın?</h2>
          <p>{draft.title}</p>
          {draft.description && <p className={styles.description}>{draft.description}</p>}
          {draft.kind==="poll" && <ol className={styles.previewOptions} aria-label="Yayımlanacak seçenekler">{draft.options.map((option,index)=><li key={index}>{option}</li>)}</ol>}
          <dl className={styles.summary}>
            <div><dt>Kategori</dt><dd>{draft.category}</dd></div>
            <div><dt>Yorumlar</dt><dd>{draft.commentsEnabled?"Açık":"Kapalı"}</dd></div>
            {draft.kind==="poll" && <><div><dt>Süre</dt><dd>{draft.hours<24?`${draft.hours} saat`:`${draft.hours/24} gün`}</dd></div><div><dt>Sonuçlar</dt><dd>{draft.visibility==="always"?"Herkese açık":"Oy verdikten sonra"}</dd></div></>}
            <div><dt>Eklenen görseller</dt><dd>{media.ids.length}</dd></div>
          </dl>
          <p>
            Bu yayın <strong>{publishCost} puan</strong> kullanır. İşlemden sonra{" "}
            <strong>{Math.max(0, (user?.balance ?? 0) - publishCost)} puanın</strong> kalır.
          </p>
          <button
            className="kv-button"
            onClick={publish}
            disabled={busy}
            aria-busy={busy}
          >
            {busy ? "Yayımlanıyor…" : `${publishCost} puan ile yayımla`}
          </button>
          <button
            autoFocus
            className="kv-button kv-button--secondary"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Düzenlemeye dön
          </button>
        </div>
      </dialog>
    </section>
  );
}
