'use strict';
const crypto=require('node:crypto');
const {ADMIN_READY,sql,send,goodOrigin,requestBody,short,rateLimit}=require('../lib/auetal');
module.exports=async(req,res)=>{
 if(!ADMIN_READY())return send(res,503,{error:'not_configured'});
 if(req.method!=='POST')return send(res,405,{error:'method_not_allowed'});
 if(!goodOrigin(req))return send(res,403,{error:'origin_denied'});
 try{
  const d=requestBody(req);
  if(typeof d.token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(d.token))return send(res,404,{error:'form_not_found'});
  if(await rateLimit(req,d.action==='submit'?'team-submit':'team-read',d.action==='submit'?12:120,3600))return send(res,429,{error:'try_later'});
  const db=sql(),hash=crypto.createHash('sha256').update(d.token).digest('hex');
  const f=(await db.query('SELECT id,kind,title,questions FROM auetal_team_forms WHERE token_hash=$1 AND active=true',[hash]))[0];
  if(!f)return send(res,404,{error:'form_not_found'});
  if(d.action==='read')return send(res,200,{kind:f.kind,title:f.title,questions:f.questions});
  if(d.action!=='submit'||d.privacy!==true||!Array.isArray(d.answers))return send(res,422,{error:'invalid_fields'});
  const answers=f.questions.map((q,i)=>({question:q,answer:short(d.answers[i],1500)}));
  const web=f.kind!=='survey'&&d.consentWeb===true,social=f.kind!=='survey'&&d.consentSocial===true;
  let photo=null;
  if(d.photo){
   if(f.kind==='survey'||d.ownPhoto!==true||typeof d.photo!=='string'||d.photo.length>1066668||!/^[A-Za-z0-9+/]+={0,2}$/.test(d.photo))return send(res,422,{error:'invalid_photo'});
   const b=Buffer.from(d.photo,'base64');
   if(b.length>800000||b.length<8||b[0]!==255||b[1]!==216||b[2]!==255||b[b.length-2]!==255||b[b.length-1]!==217)return send(res,422,{error:'invalid_photo'});
   photo=b.toString('base64');
  }
  if(!answers.some(a=>a.answer)&&!photo)return send(res,422,{error:'empty_submission'});
  if(f.kind==='profile'&&(!answers[0]?.answer||!answers[2]?.answer))return send(res,422,{error:'name_role_required'});
  if(f.kind==='media'&&!photo&&!answers[0]?.answer&&!answers[1]?.answer)return send(res,422,{error:'empty_submission'});
  const rows=await db.query("INSERT INTO auetal_team_submissions(form_id,answers,image_jpeg,consent_web,consent_social) SELECT id,$2::jsonb,decode($3,'base64'),$4,$5 FROM auetal_team_forms WHERE id=$1 AND active=true RETURNING id",[f.id,JSON.stringify(answers),photo,web,social]);
  return send(res,rows.length?201:404,rows.length?{success:true}:{error:'form_not_found'});
 }catch(e){console.error('auetal_team_submit_failed');return send(res,503,{error:'service_unavailable'});}
};