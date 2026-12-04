"use client";
import { useCallback, useEffect, useState } from "react";
import { useProduct } from "../../components/product-provider";
import type { AdminClient, AdminAppealDetailView } from "./admin-client";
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
  return <section className="kv-card screen-stack" aria-label="Bekleyen itirazlar">
    <h2>İtiraz kuyruğu</h2>
    <p>14 günlük süre bir operasyon hedefidir; hiçbir otomatik karar uygulanmaz. Kuyruk yalnız dosya metaverilerini gösterir. Gerekçeyi tek dosyada aç; erişim denetim kaydına yazılır.</p>
    <button className="kv-button kv-button--secondary" onClick={()=>{setSelected(null);remote.reload();}} disabled={remote.loading}>Kuyruğu yenile</button>
    {!remote.loading && !remote.error && remote.items.length>0 && <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">Dosya kimliği</th><th scope="col">Anket kimliği</th><th scope="col">Başvuru</th><th scope="col">Hedef</th><th scope="col">Durum</th><th scope="col">İncele</th></tr></thead>
      <tbody>{remote.items.map(row=><tr key={row.rejectionActionId}><td style={{overflowWrap:"anywhere"}}>{row.rejectionActionId}</td><td style={{overflowWrap:"anywhere"}}>{row.pollId}</td><td>{formatDate(row.filedAt)}</td><td>{formatDate(row.resolutionTargetAt)}</td><td>{urgency[row.urgency]}</td><td><button className="kv-button kv-button--secondary" aria-label={`İtiraz gerekçesini aç: ${row.rejectionActionId}`} onClick={()=>setSelected(row.rejectionActionId)}>Gerekçeyi aç</button></td></tr>)}</tbody>
    </table></div>}
    {!remote.loading && !remote.error && selected && remote.items.some(row=>row.rejectionActionId===selected) && <AppealDetail key={selected} admin={admin} id={selected} close={()=>setSelected(null)}/>}
    <ListState remote={remote} empty="Bekleyen itiraz bulunmuyor."/>
  </section>;
}

function AppealDetail({admin,id,close}: {admin:AdminClient;id:string;close:()=>void}) {
  const [detail,setDetail]=useState<AdminAppealDetailView|null>(null);
  const [failed,setFailed]=useState(false);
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
    <h3>Başvuru gerekçesi</h3>
    <button className="kv-button kv-button--secondary" onClick={close}>Gerekçeyi kapat</button>
    {failed ? <p role="alert">İtiraz gerekçesi yüklenemedi veya artık erişilebilir değil.</p> : !detail ? <p role="status">Gerekçe yükleniyor…</p> : <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{detail.reason}</p>}
  </section>;
}
