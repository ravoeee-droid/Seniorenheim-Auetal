(() => {
'use strict';
const $=id=>document.getElementById(id),app=$('growthApp'),gate=$('growthGate');if(!app||!gate)return;
let active=false,epoch=0;
const txt=(id,v)=>{const x=$(id);if(x)x.textContent=String(v)};
const states={neu:'Neu',kontakt:'Kontakt',gespraech:'Gespräch',hospitation:'Hospitation',eingestellt:'Eingestellt',abgesagt:'Abgesagt',archiviert:'Archiviert'};
async function api(path,method='GET',data){const r=await fetch(path,{method,cache:'no-store',credentials:'same-origin',signal:AbortSignal.timeout(18000),...(data?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})});let d={};try{d=await r.json()}catch{}if(!r.ok){const e=Error(d.error||'request_failed');e.status=r.status;throw e}return d}
function lock(message='Bitte melde dich an.'){active=false;epoch++;app.hidden=true;gate.hidden=false;txt('growthGateStatus',message);for(const id of ['gApplicants','gNewApplicants','gReplies','gUnread','grTotal','grNew','grTalk','grHired'])txt(id,'–');document.dispatchEvent(new Event('auetal:lock'))}
async function refresh(){if(!active)return;const version=++epoch;const results=await Promise.allSettled([api('/api/admin/applicants?page=0'),api('/api/admin/team-content')]);if(version!==epoch||!active)return;
if(results.some(r=>r.status==='rejected'&&r.reason?.status===401)){lock('Deine Anmeldung ist abgelaufen.');return}
const [a,t]=results;if(a.status==='fulfilled'){const d=a.value,counts=Object.fromEntries((d.counts||[]).map(x=>[x.status,Number(x.count)]));txt('gApplicants',d.total||0);txt('gNewApplicants',counts.neu||0);txt('grTotal',d.total||0);txt('grNew',counts.neu||0);txt('grTalk',(counts.kontakt||0)+(counts.gespraech||0));txt('grHired',counts.eingestellt||0);}
if(t.status==='fulfilled'){const forms=t.value.forms||[];txt('gReplies',forms.reduce((n,f)=>n+Number(f.total||0),0));txt('gUnread',forms.reduce((n,f)=>n+Number(f.unread||0),0))}
txt('growthSignal',results.every(r=>r.status==='fulfilled')?'Verbunden':'Teilweise verbunden');txt('growthSignalText',results.every(r=>r.status==='fulfilled')?'Bewerbungen und Mitarbeiterinhalte aus der Datenbank.':'Einige Daten konnten nicht geladen werden. Bitte aktualisieren.')}
function unlock(){active=true;gate.hidden=true;app.hidden=false;document.dispatchEvent(new Event('auetal:unlock'));const v=location.hash.slice(1);showView(['recruiting','jobs','reputation','modules','team-surveys','team-profiles','team-stories'].includes(v)?v:'overview');refresh()}
$('growthLogin').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;txt('growthGateStatus','Anmeldung läuft …');try{await api('/api/admin/login','POST',{password:$('growthPassword').value});$('growthPassword').value='';unlock()}catch(e){txt('growthGateStatus',e.status===401?'Passwort nicht korrekt.':e.status===429?'Zu viele Versuche. Bitte später erneut versuchen.':'Anmeldung fehlgeschlagen. Bitte erneut versuchen.')}finally{b.disabled=false}};
$('growthLogout').onclick=async()=>{try{await api('/api/admin/logout','POST',{});lock('Du bist abgemeldet.')}catch{alert('Abmeldung fehlgeschlagen. Bitte erneut versuchen.')}};
addEventListener('auetal:applicants-updated',refresh);
document.addEventListener('auetal:session-expired',()=>lock('Bitte melde dich erneut an.'));
addEventListener('hashchange',()=>{if(!active)return;const v=location.hash.slice(1);const allowed=['overview','recruiting','jobs','reputation','modules','team-surveys','team-profiles','team-stories'];if(allowed.includes(v)){const current=document.querySelector('.mobile-nav [data-view].active')?.dataset.view;if(current!==v)showView(v)}});
addEventListener('auetal:growth-view',()=>{if(active&&($('overview').classList.contains('active')||$('recruiting').classList.contains('active')))refresh()});
(async()=>{try{const s=await api('/api/admin/login');if(s.authenticated)unlock();else lock(s.configured?'Bitte melde dich an.':'Der sichere Zugang ist noch nicht konfiguriert.')}catch{lock('Verbindung nicht verfügbar. Bitte Seite neu laden.')}})();
})();