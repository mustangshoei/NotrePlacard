/*
 * Interface du Carnet Commun : port fidèle du prototype V2 (reference/carnet-commun-v2-source.html).
 * Les règles et calculs viennent du cœur (src/core, sans DOM) ; ici, seulement l'affichage et les gestes.
 * Étape « socle » : mode démo local (localStorage), sans Drive.
 */
import {
  CATEGORIES, UNITS, PLURAL, STEP, FAMILY, BASE, UNDO_KEYS,
  round, parseNum, stepOf, stepDelta, unitsOfFamily,
  plain, nameKey, brandKey, brandName, safeUrl, uid,
  fmt, unitLabel, qtyText, euros, today, dateText,
  stamp as makeStamp,
  isLow, parseThreshold, sameLine, findInCart, cartEntryFor, increment, decrement, addToLine, putAway as putAwayCore,
  familyOf, productKey, perBase, baseUnit, byDate, recordsFor as recordsIn, offers as offersIn, trend,
  storeOf as storeIn, activeStores as activeIn, storeColor as colorIn, cartOffers as cartOffersIn, plan as planIn, estimate, ensureStore as ensureIn, isOld,
  ART_INFO, artFor as artForCore, artChoices, isPhoto, suggestPlace,
  groupByPlace, activeSubs, subOf, suggestSub, ensureSub, autoFile,
  removeRecords, setArtPref, setProfiles, mergeDb,
  demoData, COLLECTIONS,
} from "../core/index.ts";
import { ART, svgFor } from "../art/svgs.ts";
import { LocalStore } from "../storage/local.ts";
import { Sync } from "../sync/engine.ts";

/* ---------- Icônes (tracés façon Lucide) ---------- */
const PATHS = {
  jar:'<path d="M7 3h10v3H7z"/><path d="M7 6c-1.5 1-2 2-2 4v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9c0-2-.500-3-2-4"/><path d="M5 12h14M5 17h14"/>',
  basket:'<path d="m5 10 4-7M19 10l-4-7M2 10h20l-2 9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 14v3M15 14v3"/>',
  heart:'<path d="M19 14c1.500-1.500 3-3.200 3-5.500A5.500 5.500 0 0 0 16.500 3c-1.800 0-3 .500-4.500 2-1.500-1.500-2.700-2-4.500-2A5.500 5.500 0 0 0 2 8.500C2 10.800 3.500 12.500 5 14l7 7z"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  plus:'<path d="M5 12h14M12 5v14"/>', minus:'<path d="M5 12h14"/>',
  check:'<path d="M20 6 9 17l-5-5"/>', x:'<path d="M18 6 6 18M6 6l12 12"/>',
  pencil:'<path d="M17 3a2.800 2.800 0 0 1 4 4L7.500 20.500 2 22l1.500-5.500zM15 5l4 4"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m21 21-4.300-4.300"/>',
  link:'<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  alert:'<path d="m21.700 18-8-14a2 2 0 0 0-3.400 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.700-3M12 9v4M12 17h.01"/>',
  box:'<path d="M3 8h18v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM2 4h20v4H2zM10 12h4"/>',
  tags:'<path d="M3 3h8l10 10-8 8L3 11z"/><path d="M7.500 7.500h.01"/>',
  trash:'<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>'
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

/* ---------- Dessins ---------- */
const artFor = item => artForCore(item, db.artPrefs || {}, k => k in ART);
function picture(item){
  if(isPhoto(item.photo)) return `<img src="${item.photo}" alt="">`;
  return `<svg viewBox="0 0 64 64" aria-hidden="true">${svgFor(artFor(item).key)}</svg>`;
}
/* Réduit la photo choisie en vignette carrée 240 px */
function shrink(file){
  return new Promise((resolve,reject)=>{
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const side = Math.min(img.width,img.height), c = document.createElement("canvas");
      c.width = c.height = 240;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#EFE6D4"; ctx.fillRect(0,0,240,240);
      ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,240,240);
      URL.revokeObjectURL(url); resolve(c.toDataURL("image/jpeg",.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(); };
    img.src = url;
  });
}

/* ---------- Onglets ---------- */
const TABS = {
  placards:{label:"Nos Placards", icon:"jar", tag:"Ce qu'on a déjà, pour éviter le sixième paquet de riz.", add:"Ajouter au placard"},
  panier:{label:"Le Panier", icon:"basket", tag:"Un coup de pouce, et c'est dans le caddie.", add:"Ajouter au panier"},
  prix:{label:"Comparateur", short:"Prix", icon:"tags", tag:"Le même produit, moins cher ailleurs ?", add:"Noter un prix"},
  envies:{label:"Nos Envies", icon:"heart", tag:"Les « un jour, on devrait… » enfin notés quelque part.", add:"Ajouter une envie"}
};

/* ---------- Stockage local : IndexedDB (src/storage) ; Drive à l'étape suivante ---------- */
const Store = LocalStore;

let db;
const ui = {tab:"placards", q:"", cat:"Tout", list:"all", favOnly:false, pq:"", pfilter:"all", cartSort:"rayon", cartStore:"all", zoom:2};

/* ---------- Utilitaires d'affichage ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stepText = (item, key) => { const c = stepOf(item,key); return qtyText(c.value,c.unit); };
const inCart = i => findInCart(db.cart, i);
const stamp = verb => makeStamp(db.activeProfile, verb);
const badge = l => `<span class="by ${l.by==="elle"?"elle":"lui"}">${esc(l.verb)} par ${esc(db.profiles[l.by])}</span>`;

function commit(){ Store.save(db); Sync.changed(); render(); }

/* ---------- Notification avec action ---------- */
let toastTimer, toastAction;
function toast(msg, label, action){
  const el = $("#toast");
  clearTimeout(toastTimer);
  toastAction = action;
  el.innerHTML = `<span>${esc(msg)}</span>${label?`<button data-act="toast">${esc(label)}</button>`:""}`;
  el.hidden = false;
  toastTimer = setTimeout(()=>el.hidden=true, label ? 6000 : 3200);
}
/* Annulation ciblée : on photographie les collections (et les tombstones) avant l'action */
function undoable(msg, mutate){
  const before = JSON.stringify(UNDO_KEYS.map(k=>db[k]));
  mutate(); commit();
  const after = JSON.stringify(UNDO_KEYS.map(k=>db[k]));
  toast(msg, "Annuler", ()=>{
    if(JSON.stringify(UNDO_KEYS.map(k=>db[k])) !== after){ toast("Le carnet a changé depuis, annulation impossible."); return; }
    const current = JSON.parse(after);
    JSON.parse(before).forEach((v,n)=>{ if(v===null || v===undefined) delete db[UNDO_KEYS[n]]; else db[UNDO_KEYS[n]] = v; });
    restamp(current);
    commit(); toast("C'est annulé, comme si de rien n'était.");
  });
}

/* Après une annulation : ce qui revient (ou redevient comme avant) est daté de maintenant,
   sinon la synchro pourrait préférer la version annulée déjà envoyée sur le Drive. */
function restamp(afterSnapshot){
  const at = Date.now(), by = db.activeProfile;
  COLLECTIONS.forEach(coll=>{
    const n = UNDO_KEYS.indexOf(coll), was = new Map((afterSnapshot[n] || []).map(r=>[r.id, JSON.stringify(r)]));
    db[coll].forEach(r=>{ if(was.get(r.id)!==JSON.stringify(r)) r.last = {...(r.last || {by, verb:"modifié"}), at}; });
  });
  const prefsAt = afterSnapshot[UNDO_KEYS.indexOf("artPrefs")] || {};
  const keys = new Set([...Object.keys(prefsAt), ...Object.keys(db.artPrefs || {})]);
  keys.forEach(k=>{ if(prefsAt[k]!==db.artPrefs?.[k]) (db.artPrefsAt ??= {})[k] = at; });
}

/* ---------- Comparateur : liaisons avec le carnet courant ---------- */
const perLabel = r => `${euros(Math.round(perBase(r)*100)/100)}/${baseUnit(r)}`;
const storeOf = id => storeIn(db.stores, id);
const storeName = id => storeOf(id)?.name || "Enseigne inconnue";
const activeStores = () => activeIn(db.stores);
const storeColor = id => colorIn(db.stores, id);
const recordsFor = key => recordsIn(db.prices, key);
const offers = records => offersIn(records, db.stores);
const cartOffers = c => cartOffersIn(c, db.prices, db.stores);
const plan = c => planIn(c, db.prices, db.stores);
const ensureStore = name => ensureIn(db.stores, name);
function trendOf(r){
  const change = trend(r, db.prices);
  if(change===null) return "";
  if(!change) return '<span class="trend">= stable</span>';
  return `<span class="trend ${change>0?"up":"down"}">${change>0?"↑ +":"↓ −"}${fmt(Math.abs(change))} %</span>`;
}

/* ---------- Écran Comparateur ---------- */
function viewPrices(){
  const inBasket = new Set(db.cart.map(productKey));
  const chips = chip("pfilter","all","Tous les produits",ui.pfilter==="all") +
    chip("pfilter","cart",`${icon("basket")}Dans notre panier`,ui.pfilter==="cart") +
    `<button class="chip dashed" data-act="stores" data-key="stores">${icon("pencil")}Gérer les enseignes</button>`;
  const groups = new Map();
  db.prices.forEach(r=>{ const k = productKey(r); if(!groups.has(k)) groups.set(k,[]); groups.get(k).push(r); });
  const q = plain(ui.pq);
  const products = [...groups.entries()].map(([key,list])=>{
      list.sort(byDate);
      return {key, list, name:list[list.length-1].name};
    }).filter(p => (ui.pfilter==="all" || inBasket.has(p.key)) && (!q || plain(p.name+" "+p.list.map(r=>r.brand+" "+storeName(r.storeId)).join(" ")).includes(q)))
    .sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  const html = products.map(p=>{
    const current = offers(p.list), best = current[0];
    const brands = new Set(p.list.map(r=>brandKey(r.brand))).size;
    const rows = current.slice(1,3).map(r=>`<li><span><i style="background:${storeColor(r.storeId)}"></i>${esc(storeName(r.storeId))} · ${esc(brandName(r.brand))}</span><b>${perLabel(r)}</b></li>`).join("");
    return `<article class="card price-card">
      <button class="hit" data-act="product" data-id="${esc(p.key)}" data-key="g-${esc(p.key)}" aria-label="Voir les prix de ${esc(p.name)}"></button>
      <div class="labels"><div class="thumb">${picture(cartPicture({name:p.name, category:db.stock.find(s=>productKey(s)===p.key)?.category, unit:p.list[0].unit}))}</div>
      <div class="info-col"><div class="name">${esc(p.name)}</div><div class="meta"><span>${p.list.length} relevé${p.list.length>1?"s":""} · ${brands} marque${brands>1?"s":""}</span>${p.list.some(r=>r.demo)?'<span class="demo-tag">exemple</span>':""}</div></div></div>
      ${best ? `<div class="best"><span class="best-label">Le moins cher relevé</span><div class="best-line"><b>${perLabel(best)}</b>${trendOf(best)}</div>
        <div class="best-where"><i style="background:${storeColor(best.storeId)}"></i><strong>${esc(storeName(best.storeId))}</strong> · ${esc(brandName(best.brand))}</div>
        <div class="best-detail">${qtyText(best.qty,best.unit)} à ${euros(best.price)} · ${dateText(best.date)}${isOld(best)?" · à revérifier":""}</div></div>`
      : '<p class="note">Aucun prix dans vos enseignes actuelles.</p>'}
      ${rows?`<ul class="others">${rows}</ul>`:""}
    </article>`;
  }).join("");
  const demo = db.prices.some(r=>r.demo) ? `<div class="demo-note"><p><strong>Prix d'exemple, inventés.</strong> Ils ne reflètent pas les tarifs de ces enseignes.</p><button data-act="clear-demo">Effacer les exemples</button></div>` : "";
  const empty = !db.prices.length
    ? emptyBox("Aucun prix pour l'instant","Notez le premier en faisant les courses.","add","Noter un prix")
    : emptyBox("Aucun résultat","Pas de prix relevé pour cette recherche.","reset-prices","Voir tous les produits");
  return [chips, demo + `<div class="list">${html || empty}</div>`];
}

/* ---------- Fiche produit : prix en cours, évolution, historique ---------- */
function productSheet(key, brand="*"){
  const all = recordsFor(key);
  if(!all.length){ closeSheet(); return; }
  const name = all[all.length-1].name;
  const brands = [...new Map(all.map(r=>[brandKey(r.brand), r.brand])).entries()];
  if(brand!=="*" && !brands.some(b=>b[0]===brand)) brand = "*";
  const list = all.filter(r=>brand==="*" || brandKey(r.brand)===brand);
  const current = offers(list);
  const ranking = current.map((r,n)=>{
    const gap = n ? Math.round((perBase(r)/perBase(current[0])-1)*100) : 0;
    return `<li class="${n?"":"first"}"><i style="background:${storeColor(r.storeId)}"></i><div><strong>${esc(storeName(r.storeId))}</strong> · ${esc(brandName(r.brand))}<small>${qtyText(r.qty,r.unit)} à ${euros(r.price)} · ${dateText(r.date)}${isOld(r)?" · à revérifier":""}</small></div><div class="rank-price"><b>${perLabel(r)}</b><small>${n?`+${gap} %`:"le moins cher"}</small></div></li>`;
  }).join("");
  const history = [...list].reverse().map(r=>`<li><button type="button" data-record="${esc(r.id)}" aria-label="Corriger le relevé du ${dateText(r.date)} chez ${esc(storeName(r.storeId))}">
      <div><strong>${dateText(r.date)}</strong> · ${esc(storeName(r.storeId))}${storeOf(r.storeId)?.hidden?" (retirée)":""}<small>${esc(brandName(r.brand))} · ${qtyText(r.qty,r.unit)} à ${euros(r.price)}</small></div>
      <div class="rank-price"><b>${perLabel(r)}</b>${trendOf(r)}</div>${icon("pencil")}</button></li>`).join("");
  const base = BASE[familyOf(all[0])][0];
  openSheet({
    title:name,
    body:`${brands.length>1?`<div class="field"><span>Marques</span><div class="brand-chips">${[["*","Toutes regroupées"],...brands.map(([k,b])=>[k,brandName(b)])].map(([k,l])=>`<button type="button" class="chip" data-brand="${esc(k)}" aria-pressed="${k===brand}">${esc(l)}</button>`).join("")}</div></div>`:""}
      <section><h4 class="sub">Prix en cours</h4>${ranking?`<ul class="ranking">${ranking}</ul>`:'<p class="info">Aucun prix dans vos enseignes actuelles.</p>'}</section>
      <section><h4 class="sub">Évolution du prix au ${base==="L"?"litre":base==="kg"?"kilo":base}</h4><div id="chart" class="chart"></div></section>
      <section><h4 class="sub">Historique · toucher une ligne pour la corriger</h4><ul class="history">${history}</ul></section>`,
    foot:`<button type="button" class="btn primary" id="newPrice">${icon("plus")}Nouveau prix</button>`
  });
  $("#sheetRoot .sheet").classList.add("wide");
  document.querySelectorAll("#sheetRoot [data-brand]").forEach(b=>b.addEventListener("click", ()=>productSheet(key, b.dataset.brand)));
  document.querySelectorAll("#sheetRoot [data-record]").forEach(b=>b.addEventListener("click", ()=>priceSheet({id:b.dataset.record})));
  $("#newPrice").addEventListener("click", ()=>{
    const from = list[list.length-1];
    priceSheet({preset:{name, unit:from.unit, qty:from.qty, brand:from.brand, storeId:from.storeId}});
  });
  drawChart($("#chart"), list);
}

/* Courbes : une par enseigne et par marque, pour ne jamais relier deux produits différents */
function drawChart(box, list){
  const series = [...list.reduce((m,r)=>{ const k=`${r.storeId}|${brandKey(r.brand)}`; if(!m.has(k)) m.set(k,[]); m.get(k).push(r); return m; }, new Map()).values()];
  if(!series.some(s=>s.length>1)){ box.innerHTML = '<p class="info">La courbe apparaîtra au deuxième relevé d\'un même produit dans la même enseigne.</p>'; return; }
  const W = Math.max(260, box.clientWidth), H = 190, L = 46, R = 12, T = 12, B = 26;
  const time = r => new Date(r.date+"T12:00:00").getTime();
  const xs = list.map(time), ys = list.map(perBase);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const pad = (Math.max(...ys)-Math.min(...ys))*.15 || Math.max(...ys)*.1;
  const y0 = Math.max(0, Math.min(...ys)-pad), y1 = Math.max(...ys)+pad;
  const X = t => x1===x0 ? (L+W-R)/2 : L + (t-x0)/(x1-x0)*(W-L-R);
  const Y = v => T + (y1-v)/(y1-y0)*(H-T-B);
  const grid = [0,.5,1].map(f=>{ const v = y0+(y1-y0)*f; return `<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${v.toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</text>`; }).join("");
  const iso = list.map(r=>r.date).sort();
  const axis = `<text x="${L}" y="${H-6}">${dateText(iso[0],true)}</text><text x="${W-R}" y="${H-6}" text-anchor="end">${dateText(iso[iso.length-1],true)}</text>`;
  const seen = {};
  const dashes = ["","7 4","2 4","10 3 2 3"];
  let marks = "", legend = "";
  const points = [];
  series.forEach(s=>{
    const color = storeColor(s[0].storeId), n = seen[s[0].storeId] = (seen[s[0].storeId] ?? -1) + 1, dash = dashes[n%4];
    if(s.length>1) marks += `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="${dash}" points="${s.map(r=>`${X(time(r))},${Y(perBase(r))}`).join(" ")}"/>`;
    s.forEach(r=>{ marks += `<circle cx="${X(time(r))}" cy="${Y(perBase(r))}" r="4.500" fill="${color}" stroke="#1D1C19" stroke-width="2"/>`; points.push(r); });
    legend += `<li><svg width="24" height="8" aria-hidden="true"><line x1="0" x2="24" y1="4" y2="4" stroke="${color}" stroke-width="3" stroke-dasharray="${dash}"/></svg>${esc(storeName(s[0].storeId))} · ${esc(brandName(s[0].brand))}</li>`;
  });
  const hits = points.map((r,i)=>`<circle class="point" data-i="${i}" cx="${X(time(r))}" cy="${Y(perBase(r))}" r="13" fill="transparent" tabindex="0" aria-label="${esc(storeName(r.storeId))}, ${esc(brandName(r.brand))}, ${dateText(r.date)} : ${perLabel(r)}"/>`).join("");
  box.innerHTML = `<div class="plot"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Évolution des prix, détail dans l'historique">${grid}${axis}${marks}${hits}</svg><div class="tip" hidden></div></div>${series.length>1?`<ul class="legend">${legend}</ul>`:`<ul class="legend one">${legend}</ul>`}`;
  const tip = box.querySelector(".tip");
  const showTip = e => {
    const r = points[e.target.dataset.i];
    if(!r) return;
    /* si plusieurs relevés se superposent, l'infobulle les liste tous */
    const stacked = points.filter(o=>Math.abs(X(time(o))-X(time(r)))<6 && Math.abs(Y(perBase(o))-Y(perBase(r)))<6);
    tip.textContent = stacked.map(o=>`${perLabel(o)} · ${storeName(o.storeId)} · ${brandName(o.brand)} · ${dateText(o.date)}`).join("\n");
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(W-tip.offsetWidth, X(time(r))-tip.offsetWidth/2))+"px";
    tip.style.top = Math.max(0, Y(perBase(r))-tip.offsetHeight-12)+"px";
  };
  ["pointerover","focusin","click"].forEach(t=>box.querySelector("svg").addEventListener(t, showTip));
  box.querySelector("svg").addEventListener("pointerleave", ()=>tip.hidden=true);
}

/* ---------- Saisie ou correction d'un relevé ---------- */
function priceSheet({id, preset={}}={}){
  const item = db.prices.find(r=>r.id===id), isNew = !item;
  const v = item || {name:"", brand:"", storeId:"", price:"", qty:"", unit:"g", date:today(), ...preset};
  if(isNew){ v.price = ""; v.date = today(); }
  const stores = db.stores.filter(s=>!s.hidden || s.id===v.storeId);
  const names = [...new Map([...db.stock, ...db.cart, ...db.prices].map(x=>[nameKey(x.name), x.name])).values()].sort((a,b)=>a.localeCompare(b,"fr"));
  const brands = [...new Map([...db.prices, ...db.stock, ...db.cart].filter(x=>x.brand).map(x=>[brandKey(x.brand), x.brand])).values()];
  const datalist = (idName,values) => `<datalist id="${idName}">${values.map(x=>`<option value="${esc(x)}">`).join("")}</datalist>`;
  openSheet({
    title:isNew?"Noter un prix":"Corriger ce relevé",
    body: (isNew?"":'<p class="info">Pour un nouveau prix constaté, utilisez plutôt « Nouveau prix » : l\'ancien restera dans la courbe.</p>') +
      field("Produit (sans la marque)","name",v.name,'list="productNames" placeholder="Pennes" maxlength="80"') + datalist("productNames",names) +
      field("Marque (facultatif)","brand",v.brand||"",'list="brandNames" placeholder="Panzani, Lustucru…" maxlength="40"') + datalist("brandNames",brands) +
      select("Enseigne","storeId",v.storeId || stores[0]?.id || "__new",[...stores.map(s=>[s.id,s.name]),["__new","+ Nouvelle enseigne…"]]) +
      `<div id="newStoreBox">${field("Nom de la nouvelle enseigne","newStore","",'maxlength="40"')}</div>` +
      numField("Prix payé ou affiché (€)","price",v.price) +
      `<div class="two">${numField("Pour quelle quantité","qty",v.qty)}${select("Unité","unit",v.unit,UNITS.map(u=>[u,PLURAL[u]?u+"(s)":u]))}</div>` +
      '<p class="live" id="live" aria-live="polite"></p>' +
      field("Date du relevé","date",v.date,`type="date" max="${today()}"`),
    foot: formFoot(isNew,"Enregistrer le prix"),
    onSubmit(f){
      const name = f.get("name").trim(), price = parseNum(f.get("price").replace("€","")), qty = parseNum(f.get("qty")), date = f.get("date");
      let storeId = f.get("storeId");
      const newName = f.get("newStore").trim();
      if(!name) return fail("De quel produit s'agit-il ?","name");
      if(storeId==="__new" && !newName) return fail("Donnez un nom à la nouvelle enseigne.","newStore");
      if(!(price>0)) return fail("Indiquez un prix supérieur à zéro.","price");
      if(!(qty>0)) return fail("Indiquez la quantité correspondant à ce prix.","qty");
      if(!date || date>today()) return fail("Choisissez une date, aujourd'hui au plus tard.","date");
      if(storeId==="__new") storeId = ensureStore(newName);
      const typed = f.get("brand").trim();
      /* même marque écrite autrement : on garde l'orthographe déjà connue */
      const brand = brands.find(b=>brandKey(b)===brandKey(typed)) || typed;
      const data = {name, brand, storeId, price, qty, unit:f.get("unit"), date};
      if(isNew) db.prices.push({id:uid(), ...data, last:stamp("ajouté")});
      else Object.assign(db.prices.find(r=>r.id===id), data, {demo:false, last:stamp("modifié")});
      commit();
      productSheet(productKey(data));
      toast(isNew?"Prix enregistré.":"Relevé corrigé.");
    }
  });
  const control = n => $("#sheetForm").elements.namedItem(n);
  const refresh = () => {
    $("#newStoreBox").hidden = control("storeId").value!=="__new";
    const r = {price:parseNum(control("price").value.replace("€","")), qty:parseNum(control("qty").value), unit:control("unit").value};
    $("#live").textContent = r.price>0 && r.qty>0 ? `Soit ${perLabel(r)}` : "";
  };
  $("#sheetForm").addEventListener("input", refresh);
  $("#sheetForm").addEventListener("change", refresh);
  refresh();
  if(isNew) control(v.name?"price":"name").focus();
  else bindDelete("prices", id, `${item.name} · ${storeName(item.storeId)}`);
}

function storesSheet(){
  openSheet({
    title:"Nos enseignes",
    body:`<p class="info">Retirer une enseigne l'enlève des choix et des comparaisons. Son historique de prix est conservé, et la rajouter sous le même nom le fait revenir.</p>
      <div id="storeRows" style="display:flex;flex-direction:column;gap:10px"></div>
      <button type="button" class="btn ghost wide" id="addStore">${icon("plus")}Ajouter une enseigne</button>`,
    foot:'<button type="button" class="btn ghost" data-act="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button>',
    onSubmit(){
      const rows = [...$("#storeRows").children].map(r=>({id:r.dataset.id, name:r.querySelector("input").value.trim()}));
      if(rows.some(r=>!r.name)) return fail("Chaque enseigne a besoin d'un nom.");
      if(new Set(rows.map(r=>plain(r.name))).size!==rows.length) return fail("Deux enseignes portent le même nom.");
      const clash = rows.find(r=>db.stores.some(s=>s.id!==r.id && plain(s.name)===plain(r.name) && storeOf(r.id)));
      if(clash) return fail(`Le nom « ${clash.name} » appartient déjà à une autre enseigne, peut-être retirée.`);
      closeSheet();
      undoable("Enseignes mises à jour.", ()=>{
        db.stores.forEach(s=>{
          const row = rows.find(r=>r.id===s.id);
          const next = row ? {name:row.name, hidden:false} : {name:s.name, hidden:true};
          if(next.name!==s.name || !!s.hidden!==next.hidden){ s.name = next.name; s.hidden = next.hidden; s.last = stamp("modifié"); }
        });
        rows.filter(r=>!db.stores.some(s=>s.id===r.id)).forEach(r=>{ const id = ensureStore(r.name); db.stores.find(s=>s.id===id).last = stamp("ajouté"); });
      });
    }
  });
  const box = $("#storeRows");
  const addRow = s => {
    const row = document.createElement("div");
    row.className = "row"; row.dataset.id = s.id;
    row.innerHTML = `<input value="${esc(s.name)}" aria-label="Nom de l'enseigne" placeholder="Nom de l'enseigne" maxlength="40"><button type="button" class="icon-btn" aria-label="Retirer cette enseigne">${icon("trash")}</button>`;
    const del = row.querySelector("button");
    del.addEventListener("click", ()=>{
      if(!del.classList.contains("armed")){ del.classList.add("armed"); del.innerHTML = icon("check"); del.setAttribute("aria-label","Confirmer le retrait"); return; }
      row.remove(); sheet.dirty = true;
    });
    box.appendChild(row);
    return row;
  };
  activeStores().forEach(addRow);
  $("#addStore").addEventListener("click", ()=>addRow({id:uid(),name:""}).querySelector("input").focus());
}

/* Bloc « Prix » présent dans la fiche d'un article du placard ou du panier */
const priceBlock = item => {
  if(!item) return "";
  const list = recordsFor(productKey(item)).filter(r=>!item.strict || brandKey(r.brand)===brandKey(item.brand));
  const best = offers(list)[0];
  return `<div class="price-block"><div><span>Prix relevés</span><strong>${best?`${perLabel(best)} chez ${esc(storeName(best.storeId))}`:"Aucun prix en cours"}</strong></div>
    <div class="price-actions">${recordsFor(productKey(item)).length?'<button type="button" class="btn ghost" data-prices="view">Historique</button>':""}<button type="button" class="btn ghost" data-prices="add">Noter un prix</button></div></div>`;
};
function bindPriceBlock(item){
  document.querySelectorAll("#sheetRoot [data-prices]").forEach(b=>b.addEventListener("click", ()=>{
    if(sheet.dirty) return fail("Enregistrez d'abord vos modifications, puis rouvrez la fiche pour les prix.");
    if(b.dataset.prices==="view") productSheet(productKey(item), item.strict && recordsFor(productKey(item)).some(r=>brandKey(r.brand)===brandKey(item.brand)) ? brandKey(item.brand) : "*");
    else priceSheet({preset:{name:item.name, unit:item.unit, qty:["unité","boîte","paquet"].includes(item.unit)?1:"", brand:item.brand||""}});
  }));
}
const brandFields = (v, label, help) => field("Marque (facultatif)","brand",v.brand||"",'placeholder="Panzani, Lustucru…" maxlength="40"') +
  `<label class="switch"><input type="checkbox" name="strict" ${v.strict?"checked":""}><span>${label}<small>${help}</small></span></label>`;

/* ---------- Zoom d'affichage (PC) ---------- */
const ZOOMS = ["Mosaïque","Compact","Normal","Grand"];
const ZOOM_KEY = "carnet-commun:zoom";
function readZoom(){ try{ const s = localStorage.getItem(ZOOM_KEY), n = Number(s); return s!==null && Number.isInteger(n) && n>=0 && n<ZOOMS.length ? n : 2; }catch(e){ return 2; } }
function applyZoom(){
  $("#app").dataset.zoom = ui.zoom;
  watchTools();
  if(!$("#zoomName")) return;
  $("#zoomName").textContent = ZOOMS[ui.zoom];
  $("[data-act=zoom-out]").disabled = ui.zoom===0;
  $("[data-act=zoom-in]").disabled = ui.zoom===ZOOMS.length-1;
}
function setZoom(step){
  ui.zoom = Math.max(0, Math.min(ZOOMS.length-1, ui.zoom+step));
  try{ localStorage.setItem(ZOOM_KEY, ui.zoom); }catch(e){}
  applyZoom();
}

/* ---------- Rendu ---------- */
function renderChrome(){
  $("#app").dataset.tab = ui.tab;
  $("#profiles").innerHTML = ["lui","elle"].map(p =>
    `<button class="${p}" data-act="profile" data-id="${p}" aria-pressed="${db.activeProfile===p}">${esc(db.profiles[p])}</button>`).join("");
  $("#namesBtn").innerHTML = icon("pencil");
  const low = db.stock.filter(isLow).length;
  const todo = db.cart.filter(c=>!c.checked).length;
  const checked = db.cart.length - todo;
  const bar = ui.tab==="panier" && checked>0;
  const nav = $("#nav");
  nav.innerHTML =
    (bar ? `<button class="putbar" data-act="putaway" data-key="putbar">${icon("box")}<span>${checked>1?`Ranger les ${checked} articles cochés`:"Ranger l'article coché"} dans Nos Placards</span></button>` : "") +
    `<div class="tabs"><button class="fab" data-act="add" data-key="fab" aria-label="${TABS[ui.tab].add}" title="${TABS[ui.tab].add}">${icon("plus")}<span class="fab-label">${TABS[ui.tab].add}</span></button>` +
    Object.entries(TABS).map(([k,t]) => {
      const n = k==="placards" ? low : k==="panier" ? todo : 0;
      const what = k==="placards" ? "en stock bas" : "à acheter";
      return `<button class="tab" data-act="tab" data-tab="${k}" data-key="tab-${k}" ${ui.tab===k?'aria-current="page"':""}>${icon(t.icon)}<span class="tab-long">${t.label}</span><span class="tab-short">${t.short||t.label}</span>${n?`<span class="count ${k==="placards"?"alert":""}" aria-label="${n} ${what}">${n}</span>`:""}</button>`;
    }).join("") + "</div>";
}

function renderShell(){
  const t = TABS[ui.tab];
  let tools = "";
  if(ui.tab==="placards") tools = `<div class="tools">
      <label class="search">${icon("search")}<input id="q" type="search" placeholder="Chercher dans les placards…" aria-label="Chercher dans les placards" value="${esc(ui.q)}" autocomplete="off"><button type="button" data-act="clearq" aria-label="Effacer la recherche" id="clearq" ${ui.q?"":"hidden"}>${icon("x")}</button></label>
      <div class="chips" id="chips"></div></div>`;
  if(ui.tab==="prix") tools = `<div class="tools">
      <label class="search">${icon("search")}<input id="pq" type="search" placeholder="Produit, marque ou enseigne…" aria-label="Chercher un prix" value="${esc(ui.pq)}" autocomplete="off"></label>
      <div class="chips" id="chips"></div></div>`;
  if(ui.tab==="envies") tools = `<div class="tools"><div class="chips" id="chips"></div></div>`;
  $("#main").innerHTML = `<div class="page-head"><div><h2>${t.label}</h2><p class="tagline">${t.tag}</p></div><div class="zoom" role="group" aria-label="Taille de l'affichage"><button data-act="zoom-out" title="Dézoomer : voir plus d'éléments" aria-label="Dézoomer">${icon("minus")}</button><span id="zoomName" aria-live="polite"></span><button data-act="zoom-in" title="Zoomer : voir en plus grand" aria-label="Zoomer">${icon("plus")}</button></div></div>${tools}<div id="content"></div>`;
  applyZoom();
  $("#main").scrollTop = 0;
}

const chip = (act,val,label,on,extra="") => `<button class="chip ${extra}" data-act="${act}" data-id="${esc(val)}" data-key="${act}-${esc(val)}" aria-pressed="${on}">${label}</button>`;
const emptyBox = (title,text,act,label) => `<div class="empty"><strong>${title}</strong>${text}${act?`<br><button data-act="${act}">${label}</button>`:""}</div>`;

/* ---------- Placard en sections : catégories puis sous-catégories, repliables (mémorisé sur l'appareil) ---------- */
const FOLD_KEY = "carnet-commun:replis";
let folds = new Set();
function readFolds(){ try{ const v = JSON.parse(localStorage.getItem(FOLD_KEY) || "[]"); return new Set(Array.isArray(v) ? v.filter(x=>typeof x==="string") : []); }catch(e){ return new Set(); } }
function toggleFold(cat){
  if(folds.has(cat)) folds.delete(cat); else folds.add(cat);
  try{ localStorage.setItem(FOLD_KEY, JSON.stringify([...folds])); }catch(e){}
  render();
}
/* les intitulés restent collés juste sous la recherche (dont la hauteur varie, et le zoom PC change l'échelle) */
let toolsWatch = null;
function watchTools(){
  toolsWatch?.disconnect(); toolsWatch = null;
  const tools = $("#main .tools"), content = $("#content");
  if(!content) return;
  const set = () => {
    const z = parseFloat(getComputedStyle(content).zoom) || 1;
    $("#main").style.setProperty("--sec-top", `${(tools ? tools.offsetHeight : 0) / z}px`);
  };
  if(tools && "ResizeObserver" in window){ toolsWatch = new ResizeObserver(set); toolsWatch.observe(tools); }
  set();
}
const subName = i => subOf(db.subcategories, i)?.name || "";

function stockCard(i){
  const low = isLow(i), there = inCart(i);
  const title = `<div class="name">${esc(i.name)}</div>`;
  const tags = `<div class="meta">${low?`<span class="flag">${icon("alert")}${i.qty<=0?"Épuisé":"Stock bas"}</span>`:""}<span>${esc(i.category)}</span>${i.strict?`<span class="brand-tag">${esc(i.brand)} uniquement</span>`:""}</div>`;
  const amount = `<div class="qty${i.qty<=0 && !low?" none":""}">${fmt(i.qty)}<small>${unitLabel(i.unit,i.qty)}</small></div>`;
  const note = i.note?`<p class="note">${esc(i.note)}</p>`:"";
  const head = `<div class="labels"><div class="thumb">${picture(i)}</div><div class="info-col"><div class="card-top">${title}${amount}</div>${tags}${note}</div></div>`;
  return `<article class="card stock ${low?"is-low":""}">
      <button class="hit" data-act="edit-stock" data-id="${esc(i.id)}" data-key="e-${esc(i.id)}" aria-label="Modifier ${esc(i.name)}"></button>
      ${head}
      <div class="actions above">
        <button class="step" data-act="dec" data-id="${esc(i.id)}" data-key="d-${esc(i.id)}" aria-label="Retirer ${stepText(i,"stepDown")} de ${esc(i.name)}" title="− ${stepText(i,"stepDown")}" ${i.qty<=0?"disabled":""}>${icon("minus")}</button>
        <button class="step" data-act="inc" data-id="${esc(i.id)}" data-key="i-${esc(i.id)}" aria-label="Ajouter ${stepText(i,"stepUp")} à ${esc(i.name)}" title="+ ${stepText(i,"stepUp")}">${icon("plus")}</button>
        <button class="send ${there?"in":""}" aria-label="${there?"Déjà au panier":"Envoyer au Panier"}" title="${there?"Déjà au panier":"Envoyer au Panier"}" data-act="send" data-id="${esc(i.id)}" data-key="p-${esc(i.id)}">${icon(there?"check":"basket")}<span>${there?"Déjà au panier":"Envoyer au Panier"}</span></button>
      </div>
      <div class="step-hint">${stepText(i,"stepDown")===stepText(i,"stepUp") ? `− / + par ${stepText(i,"stepUp")}` : `− retire ${stepText(i,"stepDown")} · + ajoute ${stepText(i,"stepUp")}`}</div>
    </article>`;
}

function viewStock(){
  const low = db.stock.filter(isLow).length;
  const cats = CATEGORIES.filter(c => db.stock.some(i=>i.category===c) || ui.cat===c);
  const chips = chip("cat","Tout","Tout",ui.cat==="Tout") +
    chip("cat","__low",`${icon("alert")}Stock bas · ${low}`,ui.cat==="__low","low") +
    cats.map(c=>chip("cat",c,esc(c),ui.cat===c)).join("") +
    `<button class="chip dashed" data-act="subs" data-key="subs">${icon("pencil")}Gérer les sous-catégories</button>`;
  const q = plain(ui.q);
  const items = db.stock.filter(i =>
    (ui.cat==="Tout" || (ui.cat==="__low" ? isLow(i) : i.category===ui.cat)) &&
    (!q || plain(`${i.name} ${i.category} ${subName(i)} ${i.note}`).includes(q))
  ).sort((a,b)=>a.name.localeCompare(b.name,"fr"));
  const html = groupByPlace(items, db.subcategories).map(s => {
    const open = !folds.has(s.category) || !!q; // une recherche ouvre tout
    const n = `${s.count} article${s.count>1?"s":""}`;
    const body = (s.loose.length ? `<div class="list">${s.loose.map(stockCard).join("")}</div>` : "") +
      s.subs.map(g=>`<h4 class="sub-head"><span>${esc(g.sub.name)}</span></h4><div class="list">${g.items.map(stockCard).join("")}</div>`).join("");
    return `<section class="sec${open?"":" folded"}" aria-label="${esc(s.category)}">
      <h3 class="sec-head"><button type="button" data-act="fold" data-id="${esc(s.category)}" data-key="fold-${esc(s.category)}" aria-expanded="${open}" title="${open?"Replier":"Déplier"} ${esc(s.category)}"><span class="sec-name">${esc(s.category)}</span><span class="sec-rule" aria-hidden="true"></span><span class="sec-n" aria-label="${n}">${s.count}</span>${icon("chevron")}</button></h3>
      ${open ? body : ""}</section>`;
  }).join("");
  const empty = db.stock.length===0
    ? emptyBox("Les placards sont vides","Même pas un vieux paquet de lentilles.","add","Ajouter un article")
    : ui.cat==="__low" && !q
      ? emptyBox("Rien ne manque","Les placards se portent à merveille.","reset-filters","Voir tout le stock")
      : emptyBox("Introuvable","On a fouillé jusqu'au fond de l'étagère.","reset-filters","Effacer les filtres");
  return [chips, html ? `<div class="sections">${html}</div>` : `<div class="list">${empty}</div>`];
}

const cartPicture = c => {
  const match = db.stock.find(s => isPhoto(s.photo) && nameKey(s.name)===nameKey(c.name));
  return {name:c.name, category:c.category, photo:match?.photo};
};

function cartCard(c, byStore){
  const where = byStore ? plan(c) : null;
  const brand = c.brand ? `<span class="brand-tag">${c.strict?`${esc(c.brand)} uniquement`:`${esc(c.brand)} ou autre`}</span>` : "";
  const priceLine = !byStore || !where.storeId ? (byStore?'<div class="buy-price none">Aucun prix relevé</div>':"")
    : where.offer ? `<div class="buy-price"><b>≈ ${euros(Math.round(estimate(c,where.offer)*100)/100)}</b><span>${perLabel(where.offer)}${where.offer.brand?" · "+esc(where.offer.brand):""}${isOld(where.offer)?" · à revérifier":""}</span><em>${where.chosen?"choisi":"le moins cher relevé"}</em></div>`
    : '<div class="buy-price none">Pas de prix relevé ici<em>choisi</em></div>';
  return `<article class="card buy ${c.checked?"done":""}">
      <button class="hit" role="checkbox" aria-checked="${c.checked}" aria-label="${esc(c.name)}, ${qtyText(c.qty,c.unit)}" data-act="toggle" data-id="${esc(c.id)}" data-key="t-${esc(c.id)}"></button>
      <span class="box">${icon("check")}</span>
      <div class="thumb">${picture(cartPicture(c))}</div>
      <div class="body"><div class="name">${esc(c.name)}</div><div class="meta"><span class="amount">${qtyText(c.qty,c.unit)}</span><span>${esc(c.category)}</span>${brand}</div>${priceLine}</div>
      <button class="icon-btn above" data-act="edit-cart" data-id="${esc(c.id)}" data-key="e-${esc(c.id)}" aria-label="Modifier ${esc(c.name)}">${icon("pencil")}</button>
    </article>`;
}

function viewCart(){
  if(!db.cart.length) return ["", `<div style="margin-top:18px">${emptyBox("Panier vide","Profitez-en, ça ne dure jamais.","add","Ajouter un article")}</div>`];
  const done = db.cart.filter(c=>c.checked).length;
  const byStore = ui.cartSort==="enseigne";
  const sortBar = `<div class="sortbar"><span>Trier par</span><div class="seg">${[["rayon","Rayon"],["enseigne","Enseigne"]].map(([k,l])=>`<button data-act="cart-sort" data-id="${k}" data-key="cs-${k}" aria-pressed="${ui.cartSort===k}">${l}</button>`).join("")}</div></div>`;
  const rank = c => { const n = CATEGORIES.indexOf(c.category); return n<0 ? 99 : n; };
  let filters = "", groups = "";
  if(!byStore){
    groups = groupByPlace(db.cart, db.subcategories).map(s =>
      `<section class="group"><h4 class="aisle">${esc(s.category)}</h4>${s.loose.map(c=>cartCard(c,false)).join("")}${
        s.subs.map(g=>`<h5 class="aisle sub">${esc(g.sub.name)}</h5>${g.items.map(c=>cartCard(c,false)).join("")}`).join("")}</section>`).join("");
  } else {
    const planned = db.cart.map(c=>({c, p:plan(c)}));
    const ids = [...activeStores().map(s=>s.id), ""].filter(id=>planned.some(x=>x.p.storeId===id));
    if(ui.cartStore!=="all" && !ids.some(id=>(id||"none")===ui.cartStore)) ui.cartStore = "all";
    filters = `<div class="store-filter">${chip("cart-store","all","Toutes",ui.cartStore==="all")}${ids.map(id=>chip("cart-store",id||"none",`${id?`<i style="background:${storeColor(id)}"></i>`:""}${id?esc(storeName(id)):"À choisir"} · ${planned.filter(x=>x.p.storeId===id).length}`,ui.cartStore===(id||"none"))).join("")}</div>`;
    groups = ids.filter(id=>ui.cartStore==="all" || ui.cartStore===(id||"none")).map(id=>{
      const items = planned.filter(x=>x.p.storeId===id).sort((a,b)=>rank(a.c)-rank(b.c));
      const priced = items.filter(x=>x.p.offer);
      const total = priced.reduce((sum,x)=>sum+estimate(x.c,x.p.offer),0), missing = items.length-priced.length;
      const sum = id ? [priced.length?`≈ ${euros(Math.round(total*100)/100)}`:"", missing?`${missing} sans prix`:""].filter(Boolean).join(" · ") : "";
      return `<section class="group"><h4 class="aisle store">${id?`<i style="background:${storeColor(id)}"></i>${esc(storeName(id))}`:"Enseigne à choisir"}${sum?`<small>${sum}</small>`:""}</h4>${items.map(x=>cartCard(x.c,true)).join("")}</section>`;
    }).join("");
    const demo = planned.some(x=>x.p.offer?.demo) ? " Certains prix sont des exemples inventés." : "";
    filters += `<p class="estimate-note">Estimations calculées au prorata de la quantité voulue.${demo}</p>`;
  }
  return ["", `<div class="progress"><span>${done} sur ${db.cart.length} dans le caddie</span><div class="track"><i style="width:${done/db.cart.length*100}%"></i></div></div>${sortBar}${filters}<div class="list cart">${groups}</div>`];
}

function viewWishes(){
  if(ui.list!=="all" && !db.lists.some(l=>l.id===ui.list)) ui.list="all";
  const chips = chip("list","all","Tout",ui.list==="all") +
    db.lists.map(l=>chip("list",l.id,esc(l.name),ui.list===l.id)).join("") +
    chip("favs","1",`${icon("heart")}Coups de cœur`,ui.favOnly) +
    `<button class="chip dashed" data-act="lists" data-key="lists">${icon("pencil")}Gérer les listes</button>`;
  const items = db.wishes.filter(w => (ui.list==="all"||w.listId===ui.list) && (!ui.favOnly||w.fav))
    .sort((a,b)=>(a.done-b.done)||(b.fav-a.fav));
  const open = items.filter(w=>!w.done);
  const total = open.reduce((s,w)=>s+(w.price||0),0);
  const html = items.map(w => {
    const list = db.lists.find(l=>l.id===w.listId);
    const url = safeUrl(w.url);
    return `<article class="card wish ${w.fav?"fav":""} ${w.done?"done":""}">
      <button class="hit" data-act="edit-wish" data-id="${esc(w.id)}" data-key="e-${esc(w.id)}" aria-label="Modifier ${esc(w.title)}"></button>
      <button class="heart" data-act="fav" data-id="${esc(w.id)}" data-key="f-${esc(w.id)}" aria-pressed="${w.fav}" aria-label="Coup de cœur pour ${esc(w.title)}">${icon("heart")}</button>
      <div class="name">${esc(w.title)}</div>
      <div class="meta"><span class="tag">${esc(list?list.name:"Sans liste")}</span>${w.fav?'<span class="tag love">Coup de cœur</span>':""}${w.done?'<span class="tag">✓ Réalisé / acheté</span>':""}</div>
      ${w.note?`<p class="note">${esc(w.note)}</p>`:""}
      <div class="wish-foot">${w.price!=null?`<span class="price">≈ ${euros(w.price)}</span>`:'<span class="price none">Prix à deviner</span>'}
      ${url?`<a class="link above" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${icon("link")}<span>${esc(new URL(url).hostname.replace(/^www\./,""))}</span></a>`:""}</div>
    </article>`;
  }).join("");
  const sum = items.length ? `<p class="summary">${open.length} envie${open.length>1?"s":""} en attente${total?` · environ ${euros(total)}`:""}</p>` : "";
  return [chips, sum + `<div class="list">${html || emptyBox("Rien par ici","Une idée qui traîne ? Notez-la avant qu'elle s'envole.","add","Ajouter une envie")}</div>`];
}

function render(){
  const focusKey = document.activeElement?.dataset?.key;
  const scroller = $("#chips"), x = scroller ? scroller.scrollLeft : 0;
  renderChrome();
  const [chips, content] = {placards:viewStock, panier:viewCart, prix:viewPrices, envies:viewWishes}[ui.tab]();
  if($("#chips")){ $("#chips").innerHTML = chips; $("#chips").scrollLeft = x; }
  $("#content").innerHTML = content;
  if(focusKey && !$("#sheetRoot").firstChild) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({preventScroll:true});
}

/* ---------- Tiroir bas ---------- */
let sheet = null, opener = null;
function openSheet({title, body, foot, onSubmit}){
  if(!sheet) opener = document.activeElement?.dataset?.key;
  $("#toast").hidden = true;
  $("#sheetRoot").innerHTML = `<div class="veil" id="veil"><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
    <div class="sheet-head"><h3 id="sheetTitle">${esc(title)}</h3><button type="button" class="icon-btn" data-act="close" aria-label="Fermer">${icon("x")}</button></div>
    <form id="sheetForm" novalidate><div class="sheet-body">${body}<p class="error" id="formError" role="alert" hidden></p></div>${foot?`<div class="sheet-foot">${foot}</div>`:""}</form>
  </section></div>`;
  sheet = {onSubmit};
  $("#sheetForm").addEventListener("submit", e => { e.preventDefault(); sheet?.onSubmit?.(new FormData(e.target)); });
  ["header","main","nav"].forEach(s=>$(s).inert=true);
  $("#sheetRoot [data-act=close]").focus({preventScroll:true});
}
function closeSheet(){
  sheet = null;
  if(staleWhileSheet){ staleWhileSheet = false; setTimeout(reloadFromStore); }
  $("#sheetRoot").innerHTML = "";
  ["header","main","nav"].forEach(s=>$(s).inert=false);
  if(opener) document.querySelector(`[data-key="${CSS.escape(opener)}"]`)?.focus({preventScroll:true});
}
function fail(msg, name){
  const el = $("#formError");
  el.textContent = msg; el.hidden = false;
  el.scrollIntoView({block:"nearest"});
  if(name) $(`#sheetForm [name="${name}"]`)?.focus();
}
const field = (label,name,value,attrs="",help="") => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" autocomplete="off" ${attrs}>${help?`<small>${help}</small>`:""}</label>`;
const select = (label,name,value,opts) => `<label class="field"><span>${label}</span><select name="${name}">${opts.map(([v,l])=>`<option value="${esc(v)}" ${v===value?"selected":""}>${esc(l)}</option>`).join("")}</select></label>`;
const numField = (label,name,value,help) => field(label,name,value===""||value==null?"":String(value).replace(".",","),'type="text" inputmode="decimal"',help);
const noteField = v => `<label class="field"><span>Note</span><textarea name="note" placeholder="Un petit mot, une marque préférée…">${esc(v)}</textarea></label>`;
/* l'auteur n'apparaît que dans la fiche d'un élément existant */
const author = item => item ? `<div class="author">${badge(item.last)}</div>` : "";
const formFoot = (isNew, addLabel) => `${isNew?'<button type="button" class="btn ghost" data-act="close">Annuler</button>':`<button type="button" class="btn danger" data-act="delete">${icon("trash")}<span>Supprimer</span></button>`}<button type="submit" class="btn primary">${isNew?addLabel:"Enregistrer"}</button>`;
const catOptions = current => [...new Set([...CATEGORIES, current])].map(c=>[c,c]);

function bindDelete(collection, id, label){
  const btn = $("#sheetForm [data-act=delete]");
  if(!btn) return;
  btn.addEventListener("click", () => {
    if(!btn.classList.contains("armed")){
      btn.classList.add("armed"); btn.querySelector("span").textContent = "Confirmer ?";
      return;
    }
    closeSheet();
    undoable(`« ${label} » supprimé.`, ()=>removeRecords(db, collection, [id]));
  });
}

/* ---------- Choix du dessin d'un produit (fiches placard et panier) ---------- */
let artState = null;
const artField = mode => `<div class="field art-field"><span>${mode==="stock"?"Image du produit":"Dessin du produit"}</span>
  <div class="photo-row"><div class="thumb" id="preview"></div><div class="photo-actions">
    <p class="art-how" id="artHow" aria-live="polite"></p>
    ${mode==="stock"?'<label class="btn ghost">Choisir une photo<input type="file" id="photoInput" accept="image/*"></label>':""}
    <button type="button" class="btn ghost" id="artChange" aria-expanded="false" aria-controls="artPanel">Choisir un dessin</button>
    <button type="button" class="btn ghost" id="photoReset" hidden>Revenir au dessin automatique</button></div></div>
  <div class="art-panel" id="artPanel" hidden>
    <input id="artq" type="search" placeholder="Chercher un dessin : lait, pile, savon…" aria-label="Chercher un dessin" autocomplete="off">
    <div class="art-grid" id="artGrid"></div></div></div>`;
function bindArt({mode, getPhoto=()=>"", setPhoto=()=>{}}){
  const form = $("#sheetForm"), control = n => form.elements.namedItem(n);
  const st = artState = {art:"", touched:false};
  const item = () => ({name:control("name").value, category:control("category").value, photo:getPhoto(), art:st.touched?st.art:"", noMemo:st.touched && !st.art});
  const label = r => r.how==="photo" ? (mode==="cart" ? "Photo de l'article au placard" : "Photo personnalisée")
    : r.how==="choisi" ? `Dessin choisi : ${ART_INFO[r.key].nom}`
    : r.how==="memo" ? `Dessin mémorisé : ${ART_INFO[r.key].nom}`
    : r.how==="mot" ? `Dessin automatique : ${ART_INFO[r.key].nom}`
    : "Dessin par défaut du rayon";
  const grid = () => {
    const now = artFor(item()).key;
    const list = artChoices($("#artq").value, now, control("category").value);
    $("#artGrid").innerHTML = list.length ? list.map(e=>`<button type="button" class="art-tile" data-art="${e.key}" aria-pressed="${e.key===now}" aria-label="${esc(e.nom)}"><span class="pic"><svg viewBox="0 0 64 64" aria-hidden="true">${svgFor(e.key)}</svg></span><span>${esc(e.nom)}</span></button>`).join("")
      : '<p class="art-none">Aucun dessin ne correspond.</p>';
  };
  const refresh = () => {
    const it = item(), r = artFor(it);
    $("#preview").innerHTML = picture(it);
    $("#artHow").textContent = label(r);
    $("#artChange").hidden = mode==="cart" && !!getPhoto();
    $("#photoReset").hidden = !(getPhoto() && mode==="stock" || st.touched && st.art || !st.touched && r.how==="memo");
    if(!$("#artPanel").hidden) grid();
  };
  const toggle = open => { $("#artPanel").hidden = !open; $("#artChange").setAttribute("aria-expanded", open); if(open){ grid(); $("#artq").focus({preventScroll:false}); } };
  form.addEventListener("input", e=>{ if(e.target.name==="name" || e.target.name==="category") refresh(); });
  form.addEventListener("change", e=>{ if(e.target.name==="category") refresh(); });
  $("#artChange").addEventListener("click", ()=>toggle($("#artPanel").hidden));
  $("#artq").addEventListener("input", grid);
  $("#artq").addEventListener("keydown", e=>{ if(e.key==="Enter") e.preventDefault(); });
  $("#artGrid").addEventListener("click", e=>{
    const t = e.target.closest("[data-art]");
    if(!t) return;
    st.art = t.dataset.art; st.touched = true;
    if(getPhoto()) setPhoto("");
    sheet.dirty = true; toggle(false); refresh(); $("#artChange").focus();
  });
  $("#photoReset").addEventListener("click", ()=>{ if(getPhoto()) setPhoto(""); st.art = ""; st.touched = true; sheet.dirty = true; refresh(); });
  refresh();
  return {refresh};
}
/* à l'enregistrement : on retient le choix pour ce nom, ou on l'efface si retour à l'automatique */
function saveArtChoice(name){
  if(!artState?.touched) return;
  db.artPrefs = db.artPrefs || {};
  setArtPref(db, nameKey(name), artState.art);
}

/* ---------- Sous-catégorie dans la fiche d'un article (placard et panier) ---------- */
const subField = () => `<label class="field" id="subBox"><span>Sous-catégorie (facultatif)</span><select name="subcategory"></select></label>
  <p class="place-hint" id="placeHint" hidden></p>`;
/* Liste filtrée selon la catégorie ; suggestion d'après le nom : appliquée d'office sur un nouvel article
   tant qu'on n'a pas touché aux listes, sinon proposée en un bouton. */
function bindPlace(v, isNew){
  const form = $("#sheetForm"), control = n => form.elements.namedItem(n);
  let touched = !isNew, applying = false;
  const fill = keep => {
    const cat = control("category").value, sel = control("subcategory");
    const current = db.subcategories.find(s=>s.id===keep && s.category===cat);
    const opts = [...activeSubs(db.subcategories, cat), ...(current?.hidden ? [current] : [])];
    sel.innerHTML = '<option value="">Aucune</option>' + opts.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}${s.hidden?" (retirée)":""}</option>`).join("");
    sel.value = opts.some(s=>s.id===keep) ? keep : "";
    $("#subBox").hidden = !opts.length;
  };
  const apply = (cat, subId) => {
    applying = true;
    const sel = control("category");
    if(![...sel.options].some(o=>o.value===cat)) sel.insertAdjacentHTML("beforeend", `<option value="${esc(cat)}">${esc(cat)}</option>`);
    sel.value = cat;
    sel.dispatchEvent(new Event("change", {bubbles:true})); // le dessin par défaut du rayon suit
    fill(subId);
    applying = false;
  };
  const hint = () => {
    const name = control("name").value, p = suggestPlace(name);
    const box = $("#placeHint");
    if(!p || !name.trim()){ box.hidden = true; return; }
    const sub = suggestSub(db.subcategories, name, p.category);
    if(!touched){ apply(p.category, sub?.id || ""); box.hidden = true; return; }
    const differs = p.category!==control("category").value || (sub && sub.id!==control("subcategory").value);
    box.hidden = !differs;
    if(differs) box.innerHTML = `<button type="button" class="linkish" id="applyPlace">Suggestion : ${esc(p.category)}${sub?` › ${esc(sub.name)}`:""}</button>`;
  };
  form.addEventListener("change", e=>{
    if(applying) return;
    if(e.target.name==="category"){ touched = true; fill(control("subcategory").value); hint(); }
    if(e.target.name==="subcategory"){ touched = true; hint(); }
  });
  form.addEventListener("input", e=>{ if(e.target.name==="name") hint(); });
  form.addEventListener("click", e=>{
    if(e.target.id!=="applyPlace") return;
    const p = suggestPlace(control("name").value);
    if(!p) return;
    apply(p.category, suggestSub(db.subcategories, control("name").value, p.category)?.id || "");
    sheet.dirty = true; $("#placeHint").hidden = true;
  });
  fill(v.subcategory || "");
  hint();
}
/* à l'enregistrement : la sous-catégorie choisie, si elle appartient bien à la catégorie */
function placeOf(f){
  const id = f.get("subcategory"), cat = f.get("category");
  return db.subcategories.some(s=>s.id===id && s.category===cat) ? id : "";
}
const setPlace = (rec, id) => { if(id) rec.subcategory = id; else delete rec.subcategory; };

/* ---------- Gérer les sous-catégories : ajouter, renommer, retirer (archiver), ranger automatiquement ---------- */
function subsSheet(){
  openSheet({
    title:"Nos sous-catégories",
    body:`<p class="info">Retirer une sous-catégorie l'enlève des choix : ses articles y restent rangés, et la rajouter sous le même nom la fait revenir.</p>
      <div class="auto-file"><p class="info">« Ranger automatiquement » donne une sous-catégorie aux articles qui n'en ont pas encore, d'après leur nom. Rien d'autre ne change, et c'est annulable.</p>
      <button type="button" class="btn ghost wide" id="autoFile">Ranger automatiquement</button></div>
      ${CATEGORIES.map(c=>`<section class="sub-cat" data-cat="${esc(c)}"><h4 class="sub">${esc(c)}</h4><div class="sub-rows"></div>
        <button type="button" class="btn ghost" data-add-sub="${esc(c)}">${icon("plus")}Ajouter dans ${esc(c)}</button></section>`).join("")}`,
    foot:'<button type="button" class="btn ghost" data-act="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button>',
    onSubmit(){
      const rows = [...document.querySelectorAll("#sheetRoot .sub-cat")].flatMap(sec=>[...sec.querySelectorAll(".row")].map(r=>({id:r.dataset.id, category:sec.dataset.cat, name:r.querySelector("input").value.trim()})));
      if(rows.some(r=>!r.name)) return fail("Chaque sous-catégorie a besoin d'un nom.");
      const dup = rows.find((r,n)=>rows.some((o,m)=>m<n && o.category===r.category && plain(o.name)===plain(r.name)));
      if(dup) return fail(`Deux sous-catégories « ${dup.name} » dans ${dup.category}.`);
      const clash = rows.find(r=>db.subcategories.some(s=>s.id!==r.id && s.category===r.category && plain(s.name)===plain(r.name) && db.subcategories.some(x=>x.id===r.id)));
      if(clash) return fail(`Le nom « ${clash.name} » appartient déjà à une autre sous-catégorie de ${clash.category}, peut-être retirée.`);
      closeSheet();
      undoable("Sous-catégories mises à jour.", ()=>{
        db.subcategories.forEach(s=>{
          const row = rows.find(r=>r.id===s.id);
          const next = row ? {name:row.name, hidden:false} : {name:s.name, hidden:true};
          if(next.name!==s.name || !!s.hidden!==next.hidden){ s.name = next.name; s.hidden = next.hidden; s.last = stamp("modifié"); }
        });
        rows.filter(r=>!db.subcategories.some(s=>s.id===r.id)).forEach(r=>ensureSub(db, r.category, r.name, db.activeProfile));
      });
    }
  });
  const addRow = (box, s) => {
    const row = document.createElement("div");
    row.className = "row"; row.dataset.id = s.id;
    row.innerHTML = `<input value="${esc(s.name)}" aria-label="Nom de la sous-catégorie" placeholder="Nom de la sous-catégorie" maxlength="40"><button type="button" class="icon-btn" aria-label="Retirer cette sous-catégorie">${icon("trash")}</button>`;
    const del = row.querySelector("button");
    del.addEventListener("click", ()=>{
      if(!del.classList.contains("armed")){ del.classList.add("armed"); del.innerHTML = icon("check"); del.setAttribute("aria-label","Confirmer le retrait"); return; }
      row.remove(); sheet.dirty = true;
    });
    box.appendChild(row);
    return row;
  };
  document.querySelectorAll("#sheetRoot .sub-cat").forEach(sec=>activeSubs(db.subcategories, sec.dataset.cat).forEach(s=>addRow(sec.querySelector(".sub-rows"), s)));
  document.querySelectorAll("#sheetRoot [data-add-sub]").forEach(b=>b.addEventListener("click", ()=>{
    addRow(b.previousElementSibling, {id:uid(), name:""}).querySelector("input").focus();
  }));
  $("#autoFile").addEventListener("click", ()=>{
    if(sheet.dirty) return fail("Enregistrez d'abord vos modifications, puis rouvrez la fiche pour ranger automatiquement.");
    closeSheet();
    /* essai à blanc d'abord : pas d'« Annuler » s'il n'y a rien à ranger */
    if(!autoFile(JSON.parse(JSON.stringify(db)), db.activeProfile)){ toast("Rien à ranger : aucune suggestion pour les articles sans sous-catégorie."); return; }
    let n = 0;
    undoable("Rangé.", ()=>{ n = autoFile(db, db.activeProfile); });
    $("#toast span").textContent = `${n} article${n>1?"s":""} rangé${n>1?"s":""} dans ${n>1?"leur":"sa"} sous-catégorie.`;
  });
}

function stockSheet(id){
  const item = db.stock.find(x=>x.id===id), isNew = !item;
  const v = item || {name:"", category:CATEGORIES.includes(ui.cat)?ui.cat:CATEGORIES[0], qty:"", unit:"g", threshold:"", note:""};
  let photo = isPhoto(v.photo) ? v.photo : "";
  const photoBlock = artField("stock");
  openSheet({
    title:isNew?"Nouveau dans les placards":"Modifier l'article",
    body: author(item) + priceBlock(item) + photoBlock + field("Nom précis","name",v.name,'placeholder="Coquillettes, riz basmati…" maxlength="80"') +
      brandFields(v,"Garder cette marque à part","Décoché : toutes les marques sont additionnées sous ce nom.") +
      select("Catégorie","category",v.category,catOptions(v.category)) + subField() +
      `<div class="two">${numField("Quantité exacte","qty",v.qty)}${select("Unité","unit",v.unit,UNITS.map(u=>[u,PLURAL[u]?u+"(s)":u]))}</div>` +
      numField("Seuil d'alerte stock bas","threshold",v.threshold,"Vide : jamais d'alerte, même à zéro. 0 : alerte quand il n'y en a plus. Sinon, alerte dès que la quantité atteint ce seuil (même unité).") +
      `<fieldset class="steps"><legend>Intervalles des boutons − / +</legend>${[["stepDown","Le bouton − retire"],["stepUp","Le bouton + ajoute"]].map(([key,label])=>
        `<div class="step-row">${numField(label, key+"Value", v[key]?.value ?? "")}<label class="field"><span>Unité</span><select name="${key}Unit"></select></label></div>`).join("")}<p>Champ vide : intervalle automatique, indiqué en gris.</p></fieldset>` +
      noteField(v.note),
    foot: formFoot(isNew,"Ranger au placard"),
    onSubmit(f){
      const name = f.get("name").trim(), qty = parseNum(f.get("qty"));
      const threshold = parseThreshold(f.get("threshold"));
      if(!name) return fail("Il faut un petit nom à cet article.","name");
      if(isNaN(qty)) return fail("Indiquez une quantité positive ou zéro, par exemple 450 ou 1,5.","qty");
      if(isNaN(threshold)) return fail("Le seuil doit être un nombre positif, ou rester vide.","threshold");
      const steps = {};
      for(const [key,sign] of [["stepDown","−"],["stepUp","+"]]){
        const text = f.get(key+"Value").trim(), stepUnit = f.get(key+"Unit");
        if(!text){ steps[key] = null; continue; }
        const value = parseNum(text);
        if(!(value>0) || value*FAMILY[stepUnit][1]/FAMILY[f.get("unit")][1] < .001) return fail(`L'intervalle du bouton ${sign} doit être un nombre supérieur à zéro, et pas trop petit pour l'unité.`, key+"Value");
        steps[key] = {value, unit:stepUnit};
      }
      const brand = f.get("brand").trim(), strict = f.has("strict");
      if(strict && !brand) return fail("Indiquez la marque à garder à part.","brand");
      saveArtChoice(name);
      const data = {name, qty, threshold, unit:f.get("unit"), category:f.get("category"), note:f.get("note").trim(), photo, brand, strict, ...steps};
      const place = placeOf(f);
      const twin = isNew && db.stock.find(x=>sameLine(x,data));
      if(twin){
        closeSheet(); ui.q=""; ui.cat="Tout"; renderShell();
        let total = 0;
        undoable("Regroupé.", ()=>{ const line = db.stock.find(x=>x.id===twin.id); total = addToLine(line, data, stamp("ajouté")); if(!subOf(db.subcategories, line) && place && line.category===data.category) line.subcategory = place; });
        $("#toast span").textContent = `Regroupé avec « ${twin.name} » : ${qtyText(total,twin.unit)} au total.`;
        return;
      }
      if(isNew){
        const rec = {id:uid(), ...data, last:stamp("ajouté")};
        setPlace(rec, place); db.stock.push(rec);
        ui.q=""; ui.cat="Tout"; renderShell();
      } else {
        const current = db.stock.find(x=>x.id===id);
        Object.assign(current, data, {last:stamp("modifié")});
        setPlace(current, place);
      }
      closeSheet(); commit();
      toast(!Store.ok ? "Mémoire du navigateur indisponible ou pleine : changement non sauvegardé." : isNew?`« ${name} » a trouvé sa place.`:"Placard mis à jour.");
    }
  });
  if(isNew) $("#sheetForm [name=name]").focus(); else { bindDelete("stock",id,item.name); bindPriceBlock(item); }
  /* Les unités proposées suivent celle de l'article (g/kg, ml/L, ou l'unité de comptage seule) */
  const control = n => $("#sheetForm").elements.namedItem(n);
  let family = FAMILY[v.unit][0];
  const syncSteps = (first, itemUnitChanged) => {
    const unit = control("unit").value, changed = FAMILY[unit][0]!==family;
    family = FAMILY[unit][0];
    const choices = unitsOfFamily(family);
    ["stepDown","stepUp"].forEach(key=>{
      const input = control(key+"Value"), sel = control(key+"Unit");
      if(changed) input.value = "";
      /* à l'ouverture : l'unité enregistrée ; ensuite on respecte le choix fait, sauf champ vide quand l'unité de l'article change */
      const wanted = first ? (input.value.trim() ? v[key]?.unit : unit) : (itemUnitChanged && !input.value.trim() ? unit : sel.value);
      sel.innerHTML = choices.map(u=>`<option value="${u}">${u}</option>`).join("");
      sel.value = choices.includes(wanted) ? wanted : unit;
      input.placeholder = fmt(STEP[unit]*FAMILY[unit][1]/FAMILY[sel.value][1]);
    });
  };
  syncSteps(true);
  $("#sheetForm").addEventListener("change", e => { if(/^(unit|step(Down|Up)Unit)$/.test(e.target.name)) syncSteps(false, e.target.name==="unit"); });
  const art = bindArt({mode:"stock", getPhoto:()=>photo, setPhoto:v=>{ photo=v; }});
  bindPlace(v, isNew);
  $("#photoInput").addEventListener("change", async e => {
    const file = e.target.files[0];
    if(!file) return;
    const current = sheet;
    try{
      const result = await shrink(file);
      if(sheet!==current) return;
      photo = result; sheet.dirty = true; $("#formError").hidden = true; art.refresh();
    }catch(err){ if(sheet===current) fail("Impossible de lire cette image. Essayez un JPEG ou un PNG."); }
  });
}

function cartSheet(id){
  const item = db.cart.find(x=>x.id===id), isNew = !item;
  const v = item || {name:"", category:CATEGORIES[0], qty:1, unit:"unité"};
  openSheet({
    title:isNew?"À mettre dans le panier":"Modifier avant l'achat",
    body: author(item) + priceBlock(item) + artField("cart") + field("Nom","name",v.name,'placeholder="Beurre demi-sel…" maxlength="80"') +
      brandFields(v,"Imposer cette marque","Décoché : n'importe quelle marque convient.") +
      `<div class="two">${numField("Quantité à acheter","qty",v.qty)}${select("Unité","unit",v.unit,UNITS.map(u=>[u,PLURAL[u]?u+"(s)":u]))}</div>` +
      select("Catégorie / rayon","category",v.category,catOptions(v.category)) + subField() +
      '<label class="field"><span>Où l\'acheter ?</span><select name="storeId"></select></label>',
    foot: formFoot(isNew,"Mettre au panier"),
    onSubmit(f){
      const name = f.get("name").trim(), qty = parseNum(f.get("qty"));
      if(!name) return fail("Qu'est-ce qu'on achète ?","name");
      if(!(qty>0)) return fail("La quantité à acheter doit être supérieure à zéro.","qty");
      const brand = f.get("brand").trim(), strict = f.has("strict");
      if(strict && !brand) return fail("Indiquez la marque à imposer.","brand");
      saveArtChoice(name);
      const data = {name, qty, unit:f.get("unit"), category:f.get("category"), brand, strict, storeId:f.get("storeId")};
      const rec = isNew ? {id:uid(), checked:false, ...data, last:stamp("ajouté")} : Object.assign(db.cart.find(x=>x.id===id), data, {last:stamp("modifié")});
      setPlace(rec, placeOf(f));
      if(isNew) db.cart.push(rec);
      closeSheet(); commit();
      toast(isNew?`« ${name} » est au panier.`:"Panier mis à jour.");
    }
  });
  /* la liste des enseignes affiche le prix relevé pour le produit et la marque saisis */
  const control = n => $("#sheetForm").elements.namedItem(n);
  const fillStores = first => {
    const sel = control("storeId"), keep = first ? (v.storeId||"") : sel.value;
    const found = cartOffers({name:control("name").value, unit:control("unit").value, brand:control("brand").value, strict:control("strict").checked});
    sel.innerHTML = '<option value="">Automatique : le moins cher relevé</option>' + activeStores().map(s=>{ const o = found.find(r=>r.storeId===s.id); return `<option value="${esc(s.id)}">${esc(s.name)}${o?` · ${perLabel(o)}`:""}</option>`; }).join("");
    sel.value = activeStores().some(s=>s.id===keep) ? keep : "";
  };
  fillStores(true);
  $("#sheetForm").addEventListener("input", e=>{ if(e.target.name!=="storeId") fillStores(false); });
  bindPlace(v, isNew);
  bindArt({mode:"cart", getPhoto:()=>db.stock.find(x=>isPhoto(x.photo) && nameKey(x.name)===nameKey(control("name").value))?.photo || ""});
  if(isNew) control("name").focus(); else { bindDelete("cart",id,item.name); bindPriceBlock(item); }
}

function wishSheet(id){
  const item = db.wishes.find(x=>x.id===id), isNew = !item;
  const v = item || {title:"", listId:ui.list!=="all"?ui.list:db.lists[0].id, price:null, url:"", note:"", fav:ui.favOnly, done:false};
  openSheet({
    title:isNew?"Une nouvelle envie":"Modifier l'envie",
    body: author(item) + field("Titre","title",v.title,'placeholder="Un week-end à la mer…" maxlength="120"') +
      select("Sous-liste","listId",v.listId,db.lists.map(l=>[l.id,l.name])) +
      numField("Prix estimé en € (facultatif)","price",v.price) +
      field("Lien (facultatif)","url",v.url,'type="url" inputmode="url" placeholder="https://…"') +
      noteField(v.note) +
      `<label class="switch"><input type="checkbox" name="fav" ${v.fav?"checked":""}>Coup de cœur</label>` +
      `<label class="switch"><input type="checkbox" name="done" ${v.done?"checked":""}>Réalisé / acheté</label>`,
    foot: formFoot(isNew,"Noter l'envie"),
    onSubmit(f){
      const title = f.get("title").trim(), raw = f.get("price").replace("€","").trim();
      const price = raw==="" ? null : parseNum(raw);
      const url = safeUrl(f.get("url"));
      if(!title) return fail("Donnez un titre à cette envie.","title");
      if(Number.isNaN(price)) return fail("Le prix doit être un nombre, ou rester vide.","price");
      if(url===null) return fail("Ce lien ne ressemble pas à une adresse web.","url");
      const data = {title, price, url, listId:f.get("listId"), note:f.get("note").trim(), fav:f.has("fav"), done:f.has("done")};
      if(isNew){ db.wishes.unshift({id:uid(), ...data, last:stamp("ajouté")}); ui.list = ui.list==="all"?"all":data.listId; ui.favOnly = ui.favOnly && data.fav; }
      else Object.assign(db.wishes.find(x=>x.id===id), data, {last:stamp("modifié")});
      closeSheet(); commit();
      toast(isNew?"Envie notée. Il n'y a plus qu'à.":"Envie mise à jour.");
    }
  });
  if(isNew) $("#sheetForm [name=title]").focus(); else bindDelete("wishes",id,item.title);
}

function listsSheet(){
  openSheet({
    title:"Nos sous-listes",
    body: `<p class="info">Renommez, ajoutez ou retirez des listes. Les envies d'une liste supprimée rejoignent la première liste restante. Les changements sont appliqués à l'enregistrement.</p>
      <div id="listRows" style="display:flex;flex-direction:column;gap:10px"></div>
      <button type="button" class="btn ghost wide" id="addList">${icon("plus")}Nouvelle liste</button>`,
    foot:'<button type="button" class="btn ghost" data-act="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button>',
    onSubmit(){
      const rows = [...$("#listRows").children].map(r=>({id:r.dataset.id, name:r.querySelector("input").value.trim()}));
      if(rows.some(r=>!r.name)) return fail("Chaque liste a besoin d'un nom.");
      if(new Set(rows.map(r=>plain(r.name))).size!==rows.length) return fail("Deux listes portent le même nom.");
      closeSheet();
      undoable("Listes mises à jour.", ()=>{
        removeRecords(db, "lists", db.lists.filter(l=>!rows.some(r=>r.id===l.id)).map(l=>l.id));
        db.lists = rows.map(r=>{ const old = db.lists.find(l=>l.id===r.id); return old && old.name===r.name ? old : {...r, last:stamp(old?"modifié":"ajouté")}; });
        db.wishes.forEach(w=>{ if(!rows.some(r=>r.id===w.listId)){ w.listId = rows[0].id; w.last = stamp("modifié"); } });
      });
    }
  });
  const box = $("#listRows");
  const addRow = (l) => {
    const row = document.createElement("div");
    row.className = "row"; row.dataset.id = l.id;
    row.innerHTML = `<input value="${esc(l.name)}" aria-label="Nom de la liste" placeholder="Nom de la liste" maxlength="40"><button type="button" class="icon-btn" aria-label="Supprimer cette liste">${icon("trash")}</button>`;
    const del = row.querySelector("button");
    del.addEventListener("click", ()=>{
      if(box.children.length===1) return fail("Gardez au moins une liste.");
      if(!del.classList.contains("armed")){ del.classList.add("armed"); del.innerHTML = icon("check"); del.setAttribute("aria-label","Confirmer la suppression"); return; }
      row.remove();
    });
    box.appendChild(row);
    return row;
  };
  db.lists.forEach(addRow);
  $("#addList").addEventListener("click", ()=>addRow({id:uid(),name:""}).querySelector("input").focus());
}

function namesSheet(){
  openSheet({
    title:"Qui partage ce carnet ?",
    body: field("Prénom du profil « Lui »","lui",db.profiles.lui,'maxlength="20"') + field("Prénom du profil « Elle »","elle",db.profiles.elle,'maxlength="20"'),
    foot:'<button type="button" class="btn ghost" data-act="close">Annuler</button><button type="submit" class="btn primary">Enregistrer</button>',
    onSubmit(f){
      setProfiles(db, {lui:f.get("lui").trim()||"Lui", elle:f.get("elle").trim()||"Elle"});
      closeSheet(); commit(); toast("Prénoms mis à jour partout.");
    }
  });
}

/* ---------- État de la synchro (bouton du haut) ---------- */
function ago(t){
  if(!t) return "pas encore";
  const s = Math.round((Date.now()-t)/1000);
  if(s<60) return "à l'instant";
  if(s<3600) return `il y a ${Math.round(s/60)} min`;
  if(s<86400) return `il y a ${Math.round(s/3600)} h`;
  return `le ${new Date(t).toLocaleDateString("fr-FR",{day:"numeric",month:"short"})}`;
}
function syncLabel(){
  return {
    demo: Sync.mode===null ? ["Bienvenue","Créer ou rejoindre"] : ["Mode démo","Créer ou rejoindre"],
    auth:["Reconnexion","Toucher pour synchroniser"],
    syncing:["Synchro…","Envoi et réception"],
    ok:["À jour", ago(Sync.lastSyncAt)],
    offline:["Hors ligne","Envoi au retour du réseau"],
    lost:["Carnet inaccessible","Toucher pour voir"],
    error:["Synchro en pause","Toucher pour voir"],
  }[Sync.state];
}
const SYNC_SENTENCE = {
  demo:"Démo : rien n'est partagé. Toucher pour créer ou rejoindre votre carnet",
  auth:"Reconnexion nécessaire : toucher pour synchroniser",
  syncing:"Synchronisation en cours",
  ok:"Carnet à jour",
  offline:"Hors ligne : les modifs partiront dès le retour du réseau",
  lost:"Carnet inaccessible : toucher pour voir",
  error:"Synchro en pause : toucher pour voir",
};
function renderSync(){
  const btn = $(".sync");
  if(!btn) return;
  const [a,b] = syncLabel();
  btn.dataset.state = Sync.state;
  btn.querySelector("span").innerHTML = `${esc(a)}<br>${esc(b)}`;
  btn.setAttribute("aria-label", `${SYNC_SENTENCE[Sync.state]}${Sync.state==="ok"?`, ${ago(Sync.lastSyncAt)}`:""}. Détails`);
}

/* ---------- Fiche « état du carnet » ---------- */
function syncSheet(){
  if(Sync.mode!=="drive") return demoSheet();
  const info = {
    ok:"Tout est à jour. Vos changements partent tout seuls, et ceux de l'autre arrivent toutes les 20 secondes environ.",
    syncing:"Synchronisation en cours…",
    auth: Sync.redirectMode
      ? "La connexion Google a expiré (elle dure une heure). Touche « Synchroniser maintenant » : tu passes une seconde par Google et tu reviens ici."
      : "La connexion Google a expiré (elle dure une heure). Touche « Synchroniser maintenant » : une petite fenêtre Google s'ouvre et se referme.",
    offline:"Pas de réseau. Tout reste enregistré sur ce téléphone et partira dès le retour du réseau.",
    lost:Sync.message || "Le carnet n'est plus accessible depuis ce compte.",
    error:`La dernière synchro a échoué : ${Sync.message || "erreur inconnue"}. Rien n'est perdu : vos changements sont gardés ici.`,
    demo:"",
  }[Sync.state];
  openSheet({
    title:"Notre carnet sur Drive",
    body:`<p class="info">${esc(info)}</p>
      <dl class="facts">
        <div><dt>Compte Google</dt><dd>${esc(Sync.account || "—")}</dd></div>
        <div><dt>Dernière synchro</dt><dd>${esc(ago(Sync.lastSyncAt))}</dd></div>
        <div><dt>Contenu</dt><dd>${db.stock.length} en stock · ${db.cart.length} au panier · ${db.wishes.length} envie${db.wishes.length>1?"s":""} · ${db.prices.length} prix</dd></div>
        <div><dt>Copie sur cet appareil</dt><dd>${Store.ok?(Store.where==="IndexedDB"?"Active":"Active (mode réduit)"):"Indisponible ici"}</dd></div>
      </dl>
      <button type="button" class="btn primary wide" id="syncNow">Synchroniser maintenant</button>
      <button type="button" class="btn ghost wide" id="invite">Envoyer le lien d'invitation</button>
      <a class="btn ghost wide" href="${esc(Sync.folderUrl())}" target="_blank" rel="noopener noreferrer">Ouvrir le dossier dans Drive</a>
      <button type="button" class="btn danger wide" id="leave"><span>Quitter ce carnet sur cet appareil</span></button>
      <p class="info" style="font-size:12.5px">Quitter n'efface rien sur le Drive : vous pourrez le rejoindre à nouveau avec le lien.</p>`
  });
  $("#syncNow").addEventListener("click", ()=>{ Sync.now(); closeSheet(); });
  $("#invite").addEventListener("click", ()=>shareInvite());
  const leave = $("#leave");
  leave.addEventListener("click", async ()=>{
    if(!leave.classList.contains("armed")){ leave.classList.add("armed"); leave.firstElementChild.textContent = "Confirmer : quitter sur cet appareil"; return; }
    closeSheet();
    await Sync.leave();
    LocalStore.use("demo"); db = await Store.load(); renderShell(); render(); renderSync();
    welcomeSheet();
  });
}

function demoSheet(){
  openSheet({
    title:Sync.mode===null?"Bienvenue":"Mode démo",
    body:`<p class="info">Ce carnet est une <strong>démo</strong> : il reste sur cet appareil et n'est pas partagé. Pour un vrai carnet à deux, créez-le ou rejoignez celui de votre moitié.</p>
      <dl class="facts">
        <div><dt>Sauvegarde sur cet appareil</dt><dd>${Store.ok?(Store.where==="IndexedDB"?"Active":"Active (mode réduit)"):"Indisponible ici"}</dd></div>
        <div><dt>Contenu</dt><dd>${db.stock.length} en stock · ${db.cart.length} au panier · ${db.wishes.length} envie${db.wishes.length>1?"s":""} · ${db.prices.length} prix</dd></div>
      </dl>
      <button type="button" class="btn primary wide" id="toWelcome">Créer ou rejoindre notre carnet</button>
      <button type="button" class="btn danger wide" id="reset"><span>Réinitialiser les données de démo</span></button>`
  });
  $("#toWelcome").addEventListener("click", ()=>welcomeSheet());
  const b = $("#reset");
  b.addEventListener("click", ()=>{
    if(!b.classList.contains("armed")){ b.classList.add("armed"); b.firstElementChild.textContent = "Confirmer : tout remplacer par la démo"; return; }
    closeSheet();
    db = demoData(); Object.assign(ui,{q:"",cat:"Tout",list:"all",favOnly:false,pq:"",pfilter:"all",cartSort:"rayon",cartStore:"all"});
    renderShell(); commit(); toast("La démo est comme neuve.");
  });
}

/* ---------- Accueil : créer, rejoindre, ou essayer ---------- */
function welcomeSheet(invite = Sync.readInvite(), resumed = null){
  const ready = Sync.configured();
  /* Google se charge pendant qu'on lit l'accueil ; les boutons attendent qu'il soit prêt */
  const loading = ready ? Sync.prepare() : Promise.resolve();
  let me = resumed?.profile || (invite ? "elle" : "lui");
  const meField = `<div class="field"><span>Sur ce téléphone, je suis…</span><div class="seg" role="group" aria-label="Qui utilise ce téléphone" id="me">${["lui","elle"].map(p=>`<button type="button" class="${p}" data-me="${p}" aria-pressed="${p===me}">${p==="lui"?"Lui":"Elle"}</button>`).join("")}</div></div>`;
  const body = !ready
    ? `<p class="info">La connexion à Google n'est pas encore réglée dans cette version : seule la démo est disponible pour l'instant.</p>`
    : invite
      ? `<p class="info">Un carnet t'attend ! Touche « Rejoindre », connecte-toi avec ton compte Google, puis sélectionne les deux fichiers proposés, l'un après l'autre : <strong>carnet.json</strong>, puis <strong>photos.json</strong>.</p>${meField}
        <button type="button" class="btn primary wide" id="join">Rejoindre le carnet</button>`
      : `<p class="info">Un carnet pour deux : les placards, le panier, les prix et vos envies. Il est rangé dans votre Google Drive et se met à jour sur vos deux téléphones.</p>${meField}
        ${field("Gmail de ta moitié (conseillé)","partner","",'type="email" inputmode="email" placeholder="prenom@gmail.com" maxlength="120"',"Pour lui partager le dossier tout de suite. Son adresse doit aussi être dans les « utilisateurs test » de la console Google.")}
        <button type="button" class="btn primary wide" id="create">Créer notre carnet</button>
        ${field("Tu as reçu un lien d'invitation ?","link","",'type="url" inputmode="url" placeholder="Colle le lien ici"')}
        <button type="button" class="btn ghost wide" id="joinLink">Rejoindre avec ce lien</button>`;
  openSheet({
    title: invite && ready ? "Rejoindre notre carnet" : "Bienvenue dans le Carnet Commun",
    body: body + `<button type="button" class="btn ghost wide" id="demo">${Sync.mode==="demo"?"Rester en démo":"Essayer en démo"}</button>`
  });
  $("#me")?.addEventListener("click", e=>{
    const b = e.target.closest("[data-me]"); if(!b) return;
    me = b.dataset.me;
    document.querySelectorAll("#me [data-me]").forEach(x=>x.setAttribute("aria-pressed", String(x.dataset.me===me)));
  });
  if(ready && !Sync.googleReady && !Sync.redirectMode){
    const wait = [...document.querySelectorAll("#create,#join,#joinLink")];
    wait.forEach(b=>{ b.disabled = true; b.dataset.label = b.textContent; b.textContent = "Connexion à Google…"; });
    loading.then(()=>wait.forEach(b=>{ b.disabled = false; b.textContent = b.dataset.label; }))
      .catch(e=>{ wait.forEach(b=>{ b.textContent = b.dataset.label; }); fail(`Google est injoignable : ${e.message}. Vérifie le réseau, ou un bloqueur de publicité, puis rouvre cette fiche.`); });
  }
  const busy = (on, text) => {
    document.querySelectorAll("#sheetRoot .btn").forEach(b=>b.disabled = on);
    if(on){ $("#formError").hidden = true; toast(text); }
  };
  const done = async (r, created) => {
    db = r.db; db.activeProfile = me;
    await Store.save(db);
    Sync.clearInviteFromUrl();
    closeSheet(); renderShell(); render(); renderSync();
    if(created) readySheet(r.shared);
    else toast("Bienvenue dans le carnet ! Tout est synchronisé.");
    Sync.run();
  };
  const go = (promise, created, text) => {
    busy(true, text);
    promise.then(r=>done(r, created)).catch(e=>{ busy(false); $("#toast").hidden = true; fail(e.message || String(e)); });
  };
  /* la fenêtre Google doit s'ouvrir dans le geste : Sync.create / Sync.join sont appelés directement ici */
  $("#create")?.addEventListener("click", ()=>{
    const email = $("#sheetForm [name=partner]").value.trim();
    if(email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Cette adresse ne ressemble pas à un e-mail.","partner");
    go(Sync.create(me, email), true, "Création du carnet dans ton Drive…");
  });
  $("#join")?.addEventListener("click", ()=>go(Sync.join(invite, me), false, "Connexion au carnet…"));
  $("#joinLink")?.addEventListener("click", ()=>{
    const ids = Sync.readInvite($("#sheetForm [name=link]").value);
    if(!ids) return fail("Ce lien ne ressemble pas à une invitation du Carnet Commun.","link");
    go(Sync.join(ids, me), false, "Connexion au carnet…");
  });
  $("#demo").addEventListener("click", async ()=>{
    await Sync.chooseDemo(); Sync.clearInviteFromUrl();
    closeSheet(); renderSync();
  });
  /* retour de Google (téléphone) : on reprend là où on en était */
  if(resumed?.promise) go(resumed.promise, resumed.kind==="create", resumed.kind==="create" ? "Création du carnet dans ton Drive…" : "Ouverture du choix des fichiers…");
  else if(resumed?.error) fail(resumed.error);
}

function readySheet(shared){
  openSheet({
    title:"Votre carnet est prêt",
    body:`<p class="info">Il est rangé dans ton Drive, dossier <strong>« Le Carnet Commun »</strong>. Dernière étape : envoie ce lien à ta moitié. Elle l'ouvre dans Chrome, touche « Rejoindre », puis « Sélectionner ».</p>
      ${shared ? `<p class="info">Le dossier lui est déjà partagé : elle a reçu un e-mail de Google.</p>` : `<p class="info"><strong>Pense à lui partager le dossier</strong> « Le Carnet Commun » dans Drive (en « Éditeur ») : sans ça, elle ne pourra pas le rejoindre.</p>`}
      <button type="button" class="btn primary wide" id="invite">Envoyer le lien d'invitation</button>
      <a class="btn ghost wide" href="${esc(Sync.folderUrl())}" target="_blank" rel="noopener noreferrer">Ouvrir le dossier dans Drive</a>`,
    foot:'<button type="button" class="btn ghost" data-act="close">Plus tard</button>'
  });
  $("#invite").addEventListener("click", ()=>shareInvite());
}

async function shareInvite(){
  const url = Sync.inviteLink();
  try{
    if(navigator.share){ await navigator.share({title:"Le Carnet Commun", text:"Rejoins notre carnet :", url}); return; }
  }catch(e){ if(e?.name==="AbortError") return; }
  try{ await navigator.clipboard.writeText(url); toast("Lien copié : colle-le dans un message."); }
  catch(e){ toast(url); }
}

/* ---------- Actions ---------- */
function goTab(tab){
  if(ui.tab===tab){ $("#main").scrollTo({top:0,behavior:"smooth"}); return; }
  ui.tab = tab; $("#toast").hidden = true;
  renderShell(); render();
}

function sendToCart(id){
  const s = db.stock.find(x=>x.id===id);
  const there = inCart(s);
  if(there){ cartSheet(there.id); return; }
  const entry = cartEntryFor(s, db.activeProfile);
  db.cart.push(entry); commit();
  toast(`${s.name} : ${qtyText(entry.qty,s.unit)} au panier.`, "Ajuster", ()=>cartSheet(entry.id));
}

function putAway(){
  if(!db.cart.some(c=>c.checked)) return;
  let r = {added:0, created:0};
  undoable("Courses rangées.", ()=>{ r = putAwayCore(db, db.activeProfile); });
  const msg = [r.added&&`${r.added} stock${r.added>1?"s":""} complété${r.added>1?"s":""}`, r.created&&`${r.created} nouvel${r.created>1?"s":""} article${r.created>1?"s":""}`].filter(Boolean).join(", ");
  $("#toast span").textContent = `Courses rangées : ${msg}.`;
}

const ACTIONS = {
  tab:(id,el)=>goTab(el.dataset.tab),
  add:()=>({placards:stockSheet, panier:cartSheet, prix:priceSheet, envies:wishSheet}[ui.tab])(),
  profile:id=>{ db.activeProfile=id; commit(); },
  names:namesSheet, sync:syncSheet, lists:listsSheet, close:closeSheet,
  toast:()=>{ $("#toast").hidden=true; toastAction?.(); },
  cat:id=>{ ui.cat=id; render(); },
  fold:id=>toggleFold(id), subs:()=>subsSheet(),
  list:id=>{ ui.list=id; render(); },
  favs:()=>{ ui.favOnly=!ui.favOnly; render(); },
  clearq:()=>{ ui.q=""; $("#q").value=""; $("#clearq").hidden=true; render(); $("#q").focus(); },
  "reset-filters":()=>{ ui.q=""; ui.cat="Tout"; renderShell(); render(); },
  stores:storesSheet, product:id=>productSheet(id),
  pfilter:id=>{ ui.pfilter=id; render(); },
  "reset-prices":()=>{ ui.pq=""; ui.pfilter="all"; renderShell(); render(); },
  "clear-demo":()=>undoable("Prix d'exemple effacés.", ()=>removeRecords(db, "prices", db.prices.filter(r=>r.demo).map(r=>r.id))),
  "cart-sort":id=>{ ui.cartSort=id; render(); },
  "cart-store":id=>{ ui.cartStore=id; render(); },
  "zoom-in":()=>setZoom(1), "zoom-out":()=>setZoom(-1),
  inc:id=>{ increment(db.stock.find(x=>x.id===id), db.activeProfile); commit(); },
  dec:id=>{ decrement(db.stock.find(x=>x.id===id), db.activeProfile); commit(); },
  send:sendToCart, putaway:putAway,
  toggle:id=>{ const c=db.cart.find(x=>x.id===id); c.checked=!c.checked; c.last=stamp("modifié"); commit(); },
  fav:id=>{ const w=db.wishes.find(x=>x.id===id); w.fav=!w.fav; w.last=stamp("modifié"); commit(); },
  "edit-stock":stockSheet, "edit-cart":cartSheet, "edit-wish":wishSheet
};

/* ---------- Mise en page : PC dès 900 px (le prototype la forçait avec body.pc) ---------- */
const WIDE = "(min-width: 900px)";
function applyLayout(){ document.body.classList.toggle("pc", matchMedia(WIDE).matches); }

/* un autre onglet a enregistré : on fusionne sa version (jamais d'écrasement), après la fiche ouverte s'il y en a une */
let staleWhileSheet = false;
async function reloadFromStore(){
  if(sheet){ staleWhileSheet = true; return; }
  const other = await Store.load();
  db = mergeDb(db, other).db; render();
}

export function notify(msg, label, action){ toast(msg, label, action); }

/* le carnet change sous nos yeux (synchro) : on remplace, on enregistre ici, on réaffiche */
function applyDb(next){
  next.activeProfile = db?.activeProfile || next.activeProfile;
  db = next; Store.save(db); render();
}
/* mes modifications écrasées par une version plus récente de l'autre */
function onLost(lost){
  if(lost.length===1){
    const l = lost[0], name = l.kept.name || l.kept.title || "un élément";
    toast(`« ${name} » a aussi été modifié par ${db.profiles[l.kept.last?.by] || "l'autre"} : sa version est gardée.`, "Garder la mienne", ()=>{
      const list = db[l.coll], i = list.findIndex(x=>x.id===l.mine.id);
      const mine = {...l.mine, last:{...l.mine.last, at:Date.now()}};
      if(i>=0) list[i] = mine; else list.push(mine);
      commit(); toast("Ta version est remise.");
    });
  } else toast(`${lost.length} modifications faites en même temps des deux côtés : les plus récentes sont gardées.`);
}

export async function start(){
  const mode = await Sync.init({ getDb:()=>db, applyDb, onLost, onStatus:renderSync });
  db = await Store.load();
  Store.onExternalSave(reloadFromStore);
  setInterval(renderSync, 30_000);
  applyLayout();
  matchMedia(WIDE).addEventListener("change", applyLayout);
  /* un geste peut renouveler la connexion Google (seul moment où la fenêtre est permise) */
  document.addEventListener("click", () => Sync.gesture(), true);
  document.addEventListener("click", e => {
    if(e.target.id==="veil"){
      /* un tap à côté ferme le tiroir, sauf si une saisie serait perdue */
      if(!sheet?.dirty) closeSheet(); else fail("Modifications non enregistrées : utilisez Enregistrer, ou la croix pour abandonner.");
      return;
    }
    const el = e.target.closest("[data-act]");
    if(el) ACTIONS[el.dataset.act]?.(el.dataset.id, el);
  });
  document.addEventListener("input", e => {
    if(e.target.id==="q"){ ui.q=e.target.value; $("#clearq").hidden=!ui.q; render(); }
    else if(e.target.id==="pq"){ ui.pq=e.target.value; render(); }
    else if(sheet && e.target.closest("#sheetForm") && e.target.id!=="artq") sheet.dirty = true;
  });
  document.addEventListener("keydown", e => { if(e.key==="Escape" && sheet) closeSheet(); });
  ui.zoom = readZoom();
  folds = readFolds();
  renderShell();
  render();
  renderSync();
  /* retour de Google après une redirection (téléphone) : reprendre la création ou la jonction */
  const resumed = Sync.resume();
  if(resumed && resumed.kind!=="sync"){ welcomeSheet(resumed.kind==="join" ? resumed.ids : null, resumed); return; }
  if(resumed?.error) toast(resumed.error);
  /* premier lancement, ou lien d'invitation reçu */
  const invite = Sync.readInvite();
  if(invite && !(mode==="drive" && Sync.ids?.carnet===invite.carnet)) welcomeSheet(invite);
  else if(mode===null) welcomeSheet(null);
  else Sync.clearInviteFromUrl();
  if(mode==="drive") Sync.run();
}
