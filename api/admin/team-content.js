'use strict';
const crypto=require('node:crypto');
const {ADMIN_READY,authorized,sql,send,noStore,goodOrigin,requestBody,short}=require('../../lib/auetal');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const token=id=>crypto.createHmac('sha256',process.env.AUETAL_SESSION_SECRET).update('team-form:v1:'+id).digest('base64url');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const kinds=['profile','media','survey'];
const fixed={profile:['Vorname','Spitzname (freiwillig)','Tätigkeit','Was gefällt dir an deiner Arbeit?','Dein persönlicher Fun Fact (freiwillig)'],media:['Worauf möchtest du aufmerksam machen?','Erzähle uns davon – was ist passiert oder was schlägst du vor?','Was soll in einem Social-Media-Beitrag hervorgehoben werden? (freiwillig)','Vorname (freiwillig)']};
module.exports=async(req,res)=>{
 if(!ADMIN_READY())return send(res,503,{error:'admin_not_configured'});
 if(!authorized(req))return send(res,401,{error:'unauthorized'});
 try{
 const db=sql(),q=req.query||{};
 if(req.method==='GET'){
  if(q.photo){
   if(!uuid(q.photo))return send(res,400,{error:'invalid_id'});
   const rows=await db.query("SELECT encode(image_jpeg,'base64') AS photo FROM auetal_team_submissions WHERE id=$1",[q.photo]);
   if(!rows[0]?.photo)return send(res,404,{error:'not_found'});
   noStore(res);res.setHeader('Content-Type','image/jpeg');res.setHeader('Content-Disposition','inline; filename="auetal-foto.jpg"');return res.status(200).end(Buffer.from(rows[0].photo,'base64'));
  }
  const forms=await db.query("SELECT f.id,f.kind,f.title,f.questions,f.active,f.created_at,(SELECT count(*)::int FROM auetal_team_submissions s WHERE s.form_id=f.id) AS total,(SELECT count(*)::int FROM auetal_team_submissions s WHERE s.form_id=f.id AND s.status='new') AS unread FROM auetal_team_forms f ORDER BY f.created_at DESC LIMIT 100");
  let submissions=[];
  if(uuid(q.form)){const page=Math.max(0,Math.min(1000,parseInt(q.page,10)||0));submissions=await db.query("SELECT id,created_at,answers,consent_web,consent_social,status,consent_version,caption_draft,(image_jpeg IS NOT NULL) AS has_photo FROM auetal_team_submissions WHERE form_id=$1 ORDER BY created_at DESC LIMIT 50 OFFSET $2",[q.form,page*50]);}
  return send(res,200,{forms:forms.map(f=>({...f,token:token(f.id)})),submissions});
 }
 if(!goodOrigin(req))return send(res,403,{error:'origin_denied'});
 const d=requestBody(req);
 if(req.method==='POST'){
  const kind=d.kind,title=short(d.title,100);
  if(!kinds.includes(kind)||!title)return send(res,422,{error:'invalid_fields'});
  const questions=kind==='survey'?(Array.isArray(d.questions)?d.questions.map(v=>short(v,180)).filter(Boolean).slice(0,12):[]):fixed[kind];
  if(!questions.length)return send(res,422,{error:'questions_required'});
  const id=crypto.randomUUID();
  await db.query('INSERT INTO auetal_team_forms(id,token_hash,kind,title,questions) VALUES($1,$2,$3,$4,$5::jsonb)',[id,hash(token(id)),kind,title,JSON.stringify(questions)]);
  return send(res,201,{id,token:token(id)});
 }
 if(req.method==='PATCH'){
  if(!uuid(d.id))return send(res,422,{error:'invalid_id'});
  if(typeof d.active==='boolean'){
   await db.query('UPDATE auetal_team_forms SET active=$2 WHERE id=$1',[d.id,d.active]);return send(res,200,{success:true});
  }
  if(typeof d.captionDraft==='string'){
   const rows=await db.query('UPDATE auetal_team_submissions SET caption_draft=$2 WHERE id=$1 AND consent_social=true RETURNING id',[d.id,short(d.captionDraft,4000)]);
   return send(res,rows.length?200:422,rows.length?{success:true}:{error:'consent_required'});
  }
  if(!['new','reviewed','approved','rejected'].includes(d.status))return send(res,422,{error:'invalid_status'});
  const rows=await db.query("UPDATE auetal_team_submissions SET status=$2 WHERE id=$1 AND ($2<>'approved' OR consent_web OR consent_social) RETURNING id",[d.id,d.status]);
  return send(res,rows.length?200:422,rows.length?{success:true}:{error:'consent_required'});
 }
 if(req.method==='DELETE'&&uuid(d.id)&&d.confirm==='DELETE'){
  await db.query('DELETE FROM auetal_team_submissions WHERE id=$1',[d.id]);return send(res,200,{success:true});
 }
 return send(res,405,{error:'method_not_allowed'});
 }catch(e){console.error('auetal_team_admin_failed');return send(res,503,{error:'service_unavailable'});}
};