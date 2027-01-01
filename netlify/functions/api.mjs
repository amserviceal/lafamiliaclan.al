import { getStore } from "@netlify/blobs";

const STORE_NAME = "la-familia-clan";
const MEMBERS_KEY = "members.json";
const DEFAULT_MEMBERS = [
  { id: "leader-kristi", role: "LEADER", name: "KRISTI", gameId: "ELBAS4N1", tiktok: "@lf_kristi" },
  { id: "leader-black", role: "LEADER 2", name: "BLACK", gameId: "BLACK001", tiktok: "@user_black007" },
  { id: "leader-krutani", role: "LEADER 2", name: "KRUTANI", gameId: "AK000111", tiktok: "@krutan111" },
  { id: "president-ledi", role: "PRESIDENT", name: "LEDI", gameId: "QN424864", tiktok: "@lf_ledi_007" },
  { id: "admin-bigu", role: "ADMIN", name: "BIGU", gameId: "KL000000", tiktok: "@b1gu_5" },
  { id: "admin-ledi", role: "ADMIN", name: "LEDI", gameId: "LEDI007", tiktok: "@lf_ledi_007" }
];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const imageStore = () => getStore({ name: STORE_NAME, consistency: "strong" });
const clean = v => String(v ?? "").trim().slice(0, 80);
function b64url(bytes) { let s=""; for (const b of bytes) s+=String.fromCharCode(b); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
function unb64url(s) { s=s.replace(/-/g,"+").replace(/_/g,"/"); const raw=atob(s+"=".repeat((4-s.length%4)%4)); return Uint8Array.from(raw,c=>c.charCodeAt(0)); }
async function keyFor(secret) { return crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]); }
async function makeToken(secret) { const payload=b64url(new TextEncoder().encode(JSON.stringify({exp:Date.now()+8*60*60*1000}))); const sig=new Uint8Array(await crypto.subtle.sign("HMAC",await keyFor(secret),new TextEncoder().encode(payload))); return payload+"."+b64url(sig); }
async function checkToken(request,secret) { const auth=request.headers.get("authorization")||""; const token=auth.startsWith("Bearer ")?auth.slice(7):""; const [payload,signature,extra]=token.split("."); if(!payload||!signature||extra)return false; try { const ok=await crypto.subtle.verify("HMAC",await keyFor(secret),unb64url(signature),new TextEncoder().encode(payload)); return ok && JSON.parse(new TextDecoder().decode(unb64url(payload))).exp>Date.now(); } catch { return false; } }
async function readMembers(store) { const data=await store.get(MEMBERS_KEY,{type:"json",consistency:"strong"}); return Array.isArray(data)?data:DEFAULT_MEMBERS; }
async function writeMembers(store,members) { await store.setJSON(MEMBERS_KEY,members); }
function publicMembers(members,requestUrl) { const base=new URL(requestUrl); return members.map(m=>({...m,photoUrl:m.photoKey?`${base.pathname}?photo=${encodeURIComponent(m.id)}&v=${encodeURIComponent(m.photoVersion||"1")}`:null})); }
function validatePhoto(file) { return file instanceof File && ["image/jpeg","image/png","image/webp"].includes(file.type) && file.size>0 && file.size<=3*1024*1024; }

export default async (request) => {
  const store=imageStore();
  const adminCode=Netlify.env.get("LA_FAMILIA_ADMIN_CODE");
  const sessionSecret=Netlify.env.get("LA_FAMILIA_SESSION_SECRET");
  const url=new URL(request.url);

  // Public player-photo delivery. Only photos linked to a current player can be read.
  if(request.method==="GET" && url.searchParams.has("photo")) {
    const id=url.searchParams.get("photo");
    const members=await readMembers(store); const member=members.find(m=>m.id===id);
    if(!member?.photoKey)return json({error:"Photo not found."},404);
    const found=await store.getWithMetadata(member.photoKey,{type:"blob",consistency:"strong"});
    if(!found?.data)return json({error:"Photo not found."},404);
    const contentType=found.metadata?.contentType||"image/jpeg";
    return new Response(found.data,{headers:{"content-type":contentType,"cache-control":"public, max-age=300","x-content-type-options":"nosniff"}});
  }
  if(request.method==="GET") return json({members:publicMembers(await readMembers(store),request.url)});

  if(request.method==="POST") {
    if(!adminCode||!sessionSecret)return json({error:"Admin secrets are not configured in Netlify."},503);
    let body;try{body=await request.json();}catch{return json({error:"Invalid JSON."},400);}
    if(body.action!=="login"||typeof body.code!=="string"||body.code!==adminCode)return json({error:"Kodi i administratorit nuk është i saktë."},401);
    return json({token:await makeToken(sessionSecret),expiresIn:28800});
  }
  if(["PUT","PATCH","DELETE"].includes(request.method)) {
    if(!sessionSecret||!(await checkToken(request,sessionSecret)))return json({error:"Unauthorized."},401);
    const members=await readMembers(store);
    if(request.method==="PUT") {
      let form;try{form=await request.formData();}catch{return json({error:"Formulari nuk është i vlefshëm."},400);}
      const role=clean(form.get("role")).toUpperCase(),name=clean(form.get("name"));
      if(!role||!name)return json({error:"Emri dhe roli janë të detyrueshëm."},400);
      if(members.length>=200)return json({error:"Member limit reached."},400);
      const member={id:crypto.randomUUID(),role,name,gameId:clean(form.get("gameId")),tiktok:clean(form.get("tiktok"))};
      const photo=form.get("photo");
      if(photo && photo.size>0) {
        if(!validatePhoto(photo))return json({error:"Fotoja duhet të jetë JPG, PNG ose WEBP dhe maksimumi 3 MB."},400);
        member.photoKey=`photos/${member.id}`;member.photoVersion=Date.now().toString();
        await store.set(member.photoKey,photo,{metadata:{contentType:photo.type}});
      }
      members.push(member);await writeMembers(store,members);
      return json({members:publicMembers(members,request.url)});
    }
    if(request.method==="PATCH") {
      let form;try{form=await request.formData();}catch{return json({error:"Formulari nuk është i vlefshëm."},400);}
      const id=clean(form.get("id"));const member=members.find(m=>m.id===id);
      if(!member)return json({error:"Lojtari nuk u gjet."},404);
      const oldKey=member.photoKey;
      if(form.get("removePhoto")==="true") { delete member.photoKey;delete member.photoVersion; }
      else {
        const photo=form.get("photo");
        if(!validatePhoto(photo))return json({error:"Fotoja duhet të jetë JPG, PNG ose WEBP dhe maksimumi 3 MB."},400);
        member.photoKey=`photos/${member.id}-${Date.now()}`;member.photoVersion=Date.now().toString();
        await store.set(member.photoKey,photo,{metadata:{contentType:photo.type}});
      }
      await writeMembers(store,members);
      if(oldKey && oldKey!==member.photoKey)await store.delete(oldKey);
      return json({members:publicMembers(members,request.url)});
    }
    const id=url.searchParams.get("id");if(!id)return json({error:"Member id is required."},400);
    const member=members.find(m=>m.id===id);if(!member)return json({error:"Member not found."},404);
    const updated=members.filter(m=>m.id!==id);await writeMembers(store,updated);
    if(member.photoKey)await store.delete(member.photoKey);
    return json({members:publicMembers(updated,request.url)});
  }
  return json({error:"Method not allowed."},405);
};
