"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useProduct } from "../../components/product-provider";
import type { AdminClient, AdminAppealDetailView, AppealRejectCode, UndoActionPreviewView } from "./admin-client";
import { isAdminRole, useAdminRoles, useRemoteList, ListState, formatDate } from "./admin-ui";
import styles from "./admin-shell.module.css";

const urgency = { OPEN: "Bekliyor", DUE_SOON: "Süre yaklaşıyor", OVERDUE: "Hedef aşıldı" } as const;

export function AppealsPanel({admin}: {admin:AdminClient}) {
  const {user}=useProduct();
  const roles=useAdminRoles();
  if(!user || !isAdminRole(roles)) return <p role="alert">Bu bölüm yalnız yöneticilere açıktır.</p>;
  return <Queue key={user.id} admin={admin}/>;
}

function Queue({admin}: {admin:AdminClient}) {
  const load=useCallback((cursor:string|undefined, signal:AbortSignal)=>admin.appealQueue(cursor,signal),[admin]);
  const remote=useRemoteList(load);
  const [selected,setSelected]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  const opener=useRef<HTMLButtonElement|null>(null);
  const close=()=>{
    setSelected(null);
    opener.current?.focus();
  };
  const complete=(message:string)=>{
    setSelected(null);
    setNotice(message);
    heading.current?.focus();
    remote.reload();
  };
  return <section className="kv-card screen-stack" aria-label="Bekleyen itirazlar">
    <h2 ref={heading} tabIndex={-1}>İtiraz kuyruğu</h2>
    <p>14 günlük süre bir operasyon hedefidir; hiçbir otomatik karar uygulanmaz. Kuyruk yalnız dosya metaverilerini gösterir. Gerekçeyi tek dosyada aç; erişim denetim kaydına yazılır.</p>
    <button className="kv-button kv-button--secondary" onClick={()=>{setSelected(null);remote.reload();}} disabled={remote.loading || busy}>Kuyruğu yenile</button>
    {notice && <p role="status">{notice}</p>}
    {!remote.loading && !remote.error && remote.items.length>0 && <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">Dosya kimliği</th><th scope="col">Anket kimliği</th><th scope="col">Başvuru</th><th scope="col">Hedef</th><th scope="col">Durum</th><th scope="col">İncele</th></tr></thead>
      <tbody>{remote.items.map(row=><tr key={row.rejectionActionId}><td style={{overflowWrap:"anywhere"}}>{row.rejectionActionId}</td><td style={{overflowWrap:"anywhere"}}>{row.pollId}</td><td>{formatDate(row.filedAt)}</td><td>{formatDate(row.resolutionTargetAt)}</td><td>{urgency[row.urgency]}</td><td><button className="kv-button kv-button--secondary" aria-label={`İtiraz gerekçesini aç: ${row.rejectionActionId}`} aria-expanded={selected===row.rejectionActionId} disabled={busy} onClick={event=>{
        if(selected===row.rejectionActionId){close();return;}
        opener.current=event.currentTarget;
        setNotice("");
        setSelected(row.rejectionActionId);
      }}>Gerekçeyi aç</button></td></tr>)}</tbody>
    </table></div>}
    {!remote.loading && !remote.error && selected && remote.items.some(row=>row.rejectionActionId===selected) && <AppealDetail key={selected} admin={admin} id={selected} close={close} onBusy={setBusy} onComplete={complete}/>}
    <ListState remote={remote} empty="Bekleyen itiraz bulunmuyor."/>
  </section>;
}

function AppealDetail({admin,id,close,onBusy,onComplete}: {admin:AdminClient;id:string;close:()=>void;onBusy:(busy:boolean)=>void;onComplete:(message:string)=>void}) {
  const [detail,setDetail]=useState<AdminAppealDetailView|null>(null);
  const [failed,setFailed]=useState(false);
  const [mutating,setMutating]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus();},[]);
  useEffect(()=>{
    const controller=new AbortController();
    setDetail(null);setFailed(false);
    admin.appealDetail(id,controller.signal).then(value=>{
      if(controller.signal.aborted) return;
      if(value.rejectionActionId!==id) {setFailed(true);return;}
      setDetail(value);
    }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[admin,id]);
  return <section className="screen-stack" aria-label="Özel itiraz gerekçesi">
    <h3 ref={heading} tabIndex={-1}>Başvuru gerekçesi</h3>
    <button className="kv-button kv-button--secondary" onClick={close} disabled={mutating}>Gerekçeyi kapat</button>
    {failed ? <p role="alert">İtiraz gerekçesi yüklenemedi veya artık erişilebilir değil.</p> : !detail ? <p role="status">Gerekçe yükleniyor…</p> : <>
      <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{detail.reason}</p>
      <AppealDecision admin={admin} detail={detail} onBusy={value=>{setMutating(value);onBusy(value);}} onComplete={onComplete}/>
    </>}
  </section>;
}

const rejectionOptions: readonly {value:AppealRejectCode;label:string}[] = [
  {value:"SENSITIVE_DATA_REQUEST",label:"Hassas veri talebi"},
  {value:"CONTENT_POLICY_VIOLATION",label:"İçerik politikası ihlali"},
  {value:"ORIGINAL_DECISION_UPHELD",label:"İlk kararın geçerli bulunması"},
];

function AppealDecision({admin,detail,onBusy,onComplete}: {admin:AdminClient;detail:AdminAppealDetailView;onBusy:(busy:boolean)=>void;onComplete:(message:string)=>void}) {
  const [preview,setPreview]=useState<UndoActionPreviewView|null>(null);
  const [reason,setReason]=useState("");
  const [code,setCode]=useState<AppealRejectCode|"">("");
  const [reviewed,setReviewed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [uncertain,setUncertain]=useState(false);
  const inFlight=useRef(false);
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const validPreview=preview?.actionId===detail.rejectionActionId &&
    preview.targetId===detail.pollId && preview.kind==="polls" &&
    preview.originalAction==="REMOVE" && preview.undoAction==="RESTORE" &&
    preview.currentStatus==="REMOVED" && preview.outcome==="WILL_UNDO" &&
    preview.blocked===null && preview.label!==null;
  const begin=()=>{if(inFlight.current)return false;inFlight.current=true;setBusy(true);onBusy(true);setError("");return true;};
  const end=()=>{inFlight.current=false;setBusy(false);onBusy(false);};
  async function loadPreview(){
    if(uncertain || !begin())return;
    setPreview(null);setReviewed(false);
    const current=new AbortController();controller.current=current;
    try {
      const value=await admin.actionUndoPreview(detail.rejectionActionId,current.signal);
      if(current.signal.aborted)return;
      if(value.actionId!==detail.rejectionActionId || value.targetId!==detail.pollId) throw new Error("preview_mismatch");
      setPreview(value);
    } catch {if(!current.signal.aborted)setError("Karar önizlemesi doğrulanamadı.");}
    finally {if(!current.signal.aborted)end();}
  }
  async function decide(kind:"accept"|"reject"){
    if(uncertain || !validPreview || !reviewed || (kind==="accept" ? reason.trim().length<3 || reason.trim().length>500 : !code) || !begin())return;
    try {
      if(kind==="accept"){
        const result=await admin.undoAction(detail.rejectionActionId,reason.trim(),preview!.digest);
        if(result.undoOfId!==detail.rejectionActionId || result.outcome.id!==detail.pollId || result.outcome.status!=="ACTIVE")throw new Error("receipt_mismatch");
      }else{
        const result=await admin.rejectAppeal(detail.rejectionActionId,code as AppealRejectCode);
        if(result.rejectionActionId!==detail.rejectionActionId || result.reason!==code || result.outcome!=="REJECTED")throw new Error("receipt_mismatch");
      }
      end();
      onComplete(kind==="accept"?"İtiraz kabul edildi; içerik yeniden açıldı.":"İtiraz gerekçeli olarak reddedildi.");
    }catch{
      // A lost response does not prove that the server did not commit.
      // Reopen the queue before any retry; never submit automatically.
      setUncertain(true);setReviewed(false);setPreview(null);
      setError("Karar sonucu doğrulanamadı. Tekrar göndermeden önce kuyruğu yenileyip dosyanın durumunu kontrol et.");
      end();
    }
  }
  return <section className="screen-stack" aria-label="İtiraz kararı">
    <h4>İnsan incelemesi</h4>
    <p>İçerik ve ilk kararın kanıtlarını yönetici içerik ekranından ayrıca incele. Önizleme tek başına içerik güvenliği onayı değildir.</p>
    <button className="kv-button kv-button--secondary" disabled={busy || uncertain} onClick={()=>void loadPreview()}>Karar önizlemesini yükle</button>
    {preview && (validPreview ? <p>İlk karar: kaldırma. İçerik: {preview.label}</p> : <p role="alert">Bu dosyanın güncel kararı doğrulanamadı veya geri alma engelli. İşlem yapılamaz.</p>)}
    {validPreview && !uncertain && <fieldset disabled={busy}>
      <legend>Karar seçenekleri</legend>
      <label><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> Başvuru gerekçesini ve içerik kanıtlarını inceledim.</label>
      <label>Kabul gerekçesi <textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label>
      <button className="kv-button kv-button--secondary" disabled={!reviewed || reason.trim().length<3} onClick={()=>void decide("accept")}>İtirazı kabul et ve yeniden aç</button>
      <label>Ret gerekçesi <select value={code} onChange={e=>setCode(rejectionOptions.find(x=>x.value===e.target.value)?.value??"")}><option value="">Gerekçe seç</option>{rejectionOptions.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
      <button className="kv-button kv-button--secondary" disabled={!reviewed || !code} onClick={()=>void decide("reject")}>İtirazı reddet</button>
    </fieldset>}
    {busy && <p role="status">İşlem sürüyor…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
