"use strict";
/* Học Tiếng Anh — flashcards, spaced repetition, quiz, progress, backup, card reports */

const LEVELS=["all","a1","a2","b1","b2","c1"];
const LV_COLOR={a1:"var(--a1)",a2:"var(--a2)",b1:"var(--b1)",b2:"var(--b2)",c1:"var(--c1)"};
const $=id=>document.getElementById(id);
const POS_VI={"noun":"danh từ","verb":"động từ","adjective":"tính từ","adverb":"trạng từ","preposition":"giới từ","conjunction":"liên từ","pronoun":"đại từ","determiner":"từ hạn định","exclamation":"thán từ","number":"số từ","indefinite article":"mạo từ","definite article":"mạo từ","modal verb":"động từ khuyết thiếu","auxiliary verb":"trợ động từ","ordinal number":"số thứ tự","infinitive marker":"tiểu từ to","linking verb":"động từ nối"};
const REPORT_TYPES={ipa:"Phiên âm IPA",audio:"Phát âm",vi:"Nghĩa tiếng Việt",ex:"Câu ví dụ",exvi:"Bản dịch câu ví dụ",other:"Khác"};
const QTYPES=[["mix","Trộn"],["mean","Nghĩa"],["word","Chọn từ"],["listen","Nghe"],["spell","Chính tả"]];
const QKIND_VI={mean:"Chọn nghĩa",word:"Chọn từ",listen:"Nghe",spell:"Chính tả"};

/* decks: each tab has its own data, audio files and saved progress */
const scripts={};
function loadScript(src){return scripts[src]||(scripts[src]=new Promise((ok,bad)=>{const s=document.createElement("script");s.src=src;s.onload=ok;s.onerror=()=>{delete scripts[src];bad()};document.body.appendChild(s)}))}
const DECKS={
  phr:{name:"Oxford Phrase List",short:"Phrase List",unit:"cụm từ",prefix:"opl.",total:750,data:()=>window.PHRASES,load:()=>loadScript("phrases.js"),
       audio:i=>loadScript("audio.js").then(()=>window.AUDIO&&window.AUDIO[i])},
  w5:{name:"Oxford 5000",short:"Oxford 5000",unit:"từ",prefix:"ox5.",total:4957,has3000:true,data:()=>window.WORDS,load:()=>loadScript("words.js"),
      audio:i=>{const k=Math.floor(i/500);return loadScript(`w5a_${String(k).padStart(2,"0")}.js`).then(()=>window.AUD5&&window.AUD5[k]&&window.AUD5[k][i-k*500])}}
};
for(const k in DECKS)Object.assign(DECKS[k],{sources:[k],ready:()=>!!DECKS[k].data()});
/* views: tabs built from the source decks; their progress (thuộc, lịch ôn, báo sai) is saved in the source deck */
const srcIx={};function srcIndex(k){const D=DECKS[k].data();if(!srcIx[k]||srcIx[k].D!==D)srcIx[k]={D,m:new Map(D.map((d,i)=>[d.p,i]))};return srcIx[k].m}
function viewItem(k,si,extra){return Object.assign({},DECKS[k].data()[si],{src:k,si},extra)}
const viewAudio=i=>{const d=DATA[i];return DECKS[d.src].audio(d.si)};
const VIEWS={
  topic:{name:"Từ theo chủ đề",short:"Chủ đề",unit:"từ",prefix:"tp.",fword:"chủ đề",view:true,topics:true,sources:["w5"],audio:viewAudio,
    ready:()=>!!(window.WORDS&&window.TOPICS),load:()=>Promise.all([DECKS.w5.load(),loadScript("topics.js")]),
    build(){if(this.cache)return this.cache;const m=srcIndex("w5"),out=[];
      window.TOPICS.forEach((t,n)=>t.w.forEach(p=>{const si=m.get(p);if(si!==undefined)out.push(viewItem("w5",si,{tk:"t"+n}))}));return this.cache=out}},
  mine:{name:"Danh sách của tôi",short:"Của tôi",unit:"thẻ",prefix:"my.",fword:"danh sách",view:true,mine:true,sources:["phr","w5"],audio:viewAudio,
    ready:()=>!!(window.PHRASES&&window.WORDS),load:()=>Promise.all([DECKS.phr.load(),DECKS.w5.load()]),
    build(){const out=[],at=new Map();
      for(const l of getLists())for(const [k,p] of l.items){if(!DECKS[k].data())continue;const key=k+"\u0001"+p;
        if(at.has(key)){out[at.get(key)].ls.push(l.id);continue}
        const si=srcIndex(k).get(p);if(si!==undefined){at.set(key,out.length);out.push(viewItem(k,si,{ls:[l.id]}))}}
      return out}}
};
const TABS=Object.assign({},DECKS,VIEWS);

/* storage: localStorage can be missing or full; every access is guarded */
function mkStore(prefix){return{
  get(k,d){try{const v=localStorage.getItem(prefix+k);return v==null?d:JSON.parse(v)}catch(e){return d}},
  set(k,v){try{localStorage.setItem(prefix+k,JSON.stringify(v));return true}catch(e){return false}}}}
const app=mkStore("app.");

/* personal lists: [{id, name, items:[[source deck, headword], …]}]; the first version had one list in app.my */
function getLists(){let L=app.get("lists",null);
  if(!Array.isArray(L)){const old=app.get("my",[]);L=[{id:"l1",name:"Yêu thích",items:Array.isArray(old)?old:[]}];app.set("lists",L)}
  return L.filter(l=>l&&typeof l.id==="string"&&Array.isArray(l.items)).map(l=>({id:l.id,name:String(l.name||"Danh sách"),items:l.items.filter(x=>Array.isArray(x)&&DECKS[x[0]]&&typeof x[1]==="string")}))}
let mySet=null;function isMine(k,p){if(!mySet)mySet=new Set(getLists().flatMap(l=>l.items.map(x=>x[0]+"\u0001"+x[1])));return mySet.has(k+"\u0001"+p)}
function srcOf(d){return d.src||deckKey}
let deckKey=null,cfg=null,PS=[],DATA=[],store=null,known=new Set(),srs={},flags={},st={},seed=0;
let deck=[],idx=0,flipped=false,query="";
let mode=["cards","review","quiz"].includes(app.get("mode","cards"))?app.get("mode","cards"):"cards";
let rv=null,qz=null,loading=false,loadFailed=false,dataKey=null,gen=0,lastRateAt=0,sessionDay=today();

/* ---------- helpers ---------- */
function today(){const d=new Date();return Math.floor((d.getTime()-d.getTimezoneOffset()*60000)/864e5)}
function dayDate(n){return new Date(n*864e5)} /* read with getUTC* */
const WD=["CN","T2","T3","T4","T5","T6","T7"];
function dayShort(n){const d=dayDate(n);return `${d.getUTCDate()}/${d.getUTCMonth()+1}`}
function dayLong(n){const d=dayDate(n);return `${WD[d.getUTCDay()]}, ${d.getUTCDate()}/${d.getUTCMonth()+1}`}
function rng(s){return()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function shuffled(a,r){a=a.slice();r=r||Math.random;for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function fold(s){return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/đ/g,"d")}
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}
/* find the headword in its example: inflected forms (applied, went, moving), placeholders (sb/sth, do, x) as gaps */
const IRR={"be":"is|are|was|were|been|being|am|'m|'re|'s","have":"has|had|having|'ve","do":"does|did|done|doing","go":"goes|went|gone|going","get":"gets|got|gotten|getting","make":"makes|made|making","take":"takes|took|taken|taking","come":"comes|came|coming","give":"gives|gave|given|giving","find":"finds|found|finding","keep":"keeps|kept|keeping","bring":"brings|brought|bringing","think":"thinks|thought|thinking","hold":"holds|held|holding","run":"runs|ran|running","put":"puts|putting","set":"sets|setting","let":"lets|letting","say":"says|said|saying","tell":"tells|told|telling","see":"sees|saw|seen|seeing","know":"knows|knew|known|knowing","leave":"leaves|left|leaving","feel":"feels|felt|feeling","stand":"stands|stood|standing","fall":"falls|fell|fallen|falling","catch":"catches|caught|catching","break":"breaks|broke|broken|breaking","pay":"pays|paid|paying","lose":"loses|lost|losing","buy":"buys|bought|buying","sell":"sells|sold|selling","win":"wins|won|winning","hide":"hides|hid|hidden|hiding","draw":"draws|drew|drawn|drawing","bear":"bears|bore|borne|bearing","lie":"lies|lay|lain|lying","lay":"lays|laid|laying","lead":"leads|led|leading","mean":"means|meant|meaning","meet":"meets|met|meeting","send":"sends|sent|sending","spend":"spends|spent|spending","build":"builds|built|building","fight":"fights|fought|fighting","teach":"teaches|taught|teaching","seek":"seeks|sought|seeking","grow":"grows|grew|grown|growing","throw":"throws|threw|thrown|throwing","write":"writes|wrote|written|writing","speak":"speaks|spoke|spoken|speaking","choose":"chooses|chose|chosen|choosing","rise":"rises|rose|risen|rising","drive":"drives|drove|driven|driving","ride":"rides|rode|ridden|riding","eat":"eats|ate|eaten|eating","drink":"drinks|drank|drunk|drinking","begin":"begins|began|begun|beginning","sing":"sings|sang|sung|singing","swim":"swims|swam|swum|swimming","shake":"shakes|shook|shaken|shaking","wake":"wakes|woke|woken|waking","wear":"wears|wore|worn|wearing","tear":"tears|tore|torn|tearing","steal":"steals|stole|stolen|stealing","freeze":"freezes|froze|frozen|freezing","forget":"forgets|forgot|forgotten|forgetting","forgive":"forgives|forgave|forgiven|forgiving","understand":"understands|understood|understanding","sleep":"sleeps|slept|sleeping","sit":"sits|sat|sitting","shoot":"shoots|shot|shooting","strike":"strikes|struck|striking","stick":"sticks|stuck|sticking","hang":"hangs|hung|hanged|hanging","dig":"digs|dug|digging","feed":"feeds|fed|feeding","flee":"flees|fled|fleeing","fly":"flies|flew|flown|flying","light":"lights|lit|lighted|lighting","bind":"binds|bound|binding","bend":"bends|bent|bending","lend":"lends|lent|lending","deal":"deals|dealt|dealing","hear":"hears|heard|hearing","read":"reads|reading","cut":"cuts|cutting","hit":"hits|hitting","shut":"shuts|shutting","spread":"spreads|spreading","cost":"costs|costing","hurt":"hurts|hurting","quit":"quits|quitting","split":"splits|splitting","bet":"bets|betting","sink":"sinks|sank|sunk|sinking","swing":"swings|swung|swinging","ring":"rings|rang|rung|ringing","blow":"blows|blew|blown|blowing","bite":"bites|bit|bitten|biting","undertake":"undertakes|undertook|undertaken|undertaking","overcome":"overcomes|overcame|overcoming","withdraw":"withdraws|withdrew|withdrawn|withdrawing","arise":"arises|arose|arisen|arising","oversee":"oversees|oversaw|overseen|overseeing","forbid":"forbids|forbade|forbidden|forbidding","seize":"seizes|seized|seizing","mislead":"misleads|misled|misleading","uphold":"upholds|upheld|upholding","slide":"slides|slid|sliding","stride":"strides|strode|striding","weep":"weeps|wept|weeping","sweep":"sweeps|swept|sweeping","creep":"creeps|crept|creeping","cling":"clings|clung|clinging","sting":"stings|stung|stinging","spin":"spins|spun|spinning","shine":"shines|shone|shined|shining","breed":"breeds|bred|breeding","bleed":"bleeds|bled|bleeding","grind":"grinds|ground|grinding","wind":"winds|wound|winding","prove":"proves|proved|proven|proving","show":"shows|showed|shown|showing","one":"one's","shrink":"shrinks|shrank|shrunk|shrinking","had":"'d"};
const PH_ONE="sth|sb|sb's|sth's|one's|somebody|someone|something|yourself|oneself";
const PH_GAP=new RegExp("^((sth|sb|sb's|sth's|one's)|("+PH_ONE+")(\\/("+PH_ONE+"))+)$","i");
const NUMW="[0-9]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|a few|several|many";
function wordPat(w,multi,prev){
  w=w.toLowerCase();
  if(multi&&w==="do"&&prev==="to")return"[a-z]+";if(multi&&w==="x")return"(?:"+NUMW+")";
  if(IRR[w])return"(?:"+w+"|"+IRR[w]+")";
  const e=w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");if(w.length<=2)return e;
  if(w==="doing")return"[a-z]+ing";
  const stem=/[^aeiou]y$/.test(w)?e.slice(0,-1)+"(?:y|i)":/e$/.test(w)?e.slice(0,-1)+"e?":/[^aeiou][aeiou][bdgmnprt]$/.test(w)?e+e.slice(-1)+"?":e;
  return stem+"[a-z']*";
}
const hlCache=new Map();
function hlRe(p){
  if(hlCache.has(p))return hlCache.get(p);
  const toks=p.replace(/\([^)]*\)/g," ").replace(/[^A-Za-z0-9'\/\- ]+/g," ").trim().split(/\s+/).filter(Boolean);
  let re="",gap=false,n=0,lead=false,prev="";
  for(const t of toks){
    if(PH_GAP.test(t)){gap=true;continue}
    const alt="(?:"+t.split("/").map(w=>wordPat(w,toks.length>1,prev)).join("|")+")";prev=t.toLowerCase();
    if(!n&&toks.length>1&&/^(be|have|had)$/i.test(t)){re="(?:"+alt.replace(/\|'(m|re|s|ve|d)/g,"")+"\\s+)?";lead=true;n++;continue}
    if(lead&&gap)re=re.slice(0,-2)+"(?:[^\\s.,;!?]+\\s+){0,4}?)?";
    re+=(n&&!lead?(gap?"(?:\\s+[^\\s.,;!?]+){0,4}?\\s+":"(?:\\s+[a-z]+)??\\s+"):"")+alt;gap=false;lead=false;n++;
  }
  const r=re?new RegExp("(^|[^A-Za-z])("+re+")(?![A-Za-z])","i"):null;hlCache.set(p,r);return r;
}
function highlight(ex,p){
  let r=null;try{r=hlRe(p)}catch(e){}
  if(!r)return esc(ex);
  const g=new RegExp(r.source,"gi"),hits=[];let m;
  while((m=g.exec(ex))){if(m[2]){const i=m.index+m[1].length;hits.push([i,i+m[2].length])}else g.lastIndex=m.index+1}
  if(!hits.length)return esc(ex);
  const txt=h=>ex.slice(h[0],h[1]),lo=p.toLowerCase();
  let best=hits.findIndex(h=>txt(h)===p);if(best<0)best=hits.findIndex(h=>txt(h).toLowerCase()===lo);if(best<0)best=0;
  let s="",at=0;hits.forEach((h,n)=>{s+=esc(ex.slice(at,h[0]))+(n===best?"<mark>":'<mark class="alt">')+esc(txt(h))+"</mark>";at=h[1]});
  return s+esc(ex.slice(at));
}
function posLine(d){return d.pos?d.pos.split(", ").map(p=>`<i>${esc(p)}</i>${POS_VI[p]?` (${POS_VI[p]})`:""}`).join(" · "):""}
let toastT;
function toast(msg,act){const t=$("toast");t.textContent="";t.removeAttribute("style");t.onclick=null;t.classList.remove("bar");
  const m=document.createElement("span");m.className="toast-msg";m.textContent=msg;t.appendChild(m);
  if(act){const b=document.createElement("button");b.className="toast-act";b.textContent=act.label;b.onclick=e=>{e.stopPropagation();clearTimeout(toastT);t.hidden=true;act.fn()};t.appendChild(b)}
  t.classList.toggle("top",!!act||!$("reportDlg").hidden||!$("listDlg").hidden||!$("statsSheet").hidden||!$("sheet").hidden||!$("dictSheet").hidden);
  t.hidden=false;placeToast();clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,act?5000:2800)}
/* an undo toast is a bar over the deck tabs, left of the streak and list buttons; it stops at the top edge while the top bar
   scrolls away, and becomes the plain centred toast once the top bar is off screen */
function placeToast(){const t=$("toast");if(t.hidden||!t.querySelector(".toast-act"))return;
  const tb=document.querySelector(".topbar").getBoundingClientRect(),sb=$("statBtn").getBoundingClientRect(),w=sb.left-8-tb.left;
  const bar=$("reportDlg").hidden&&$("listDlg").hidden&&$("statsSheet").hidden&&$("sheet").hidden&&$("dictSheet").hidden&&sb.height>0&&sb.bottom>0&&w>150;
  /* over the tabs a tap on the bar closes it; once the page is scrolled taps pass through to the content below */
  t.classList.toggle("bar",bar);t.classList.toggle("pass",bar&&sb.top<0);
  if(bar){Object.assign(t.style,{left:tb.left+"px",top:`max(${sb.top}px, env(safe-area-inset-top, 0px))`,width:w+"px",minHeight:sb.height+"px"});t.onclick=()=>{clearTimeout(toastT);t.hidden=true}}
  else{t.removeAttribute("style");t.onclick=null}}
document.addEventListener("scroll",placeToast,{capture:true,passive:true});addEventListener("resize",placeToast);
function dropActToast(){const t=$("toast");if(!t.hidden&&t.querySelector(".toast-act")){clearTimeout(toastT);t.hidden=true}}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function persist(s,k,v){if(s&&s.set(k,v))return true;toast("Bộ nhớ máy đã đầy, không lưu được tiến độ.");return false}

/* ---------- filters ---------- */
function fhas(d,l){return l==="all"||(cfg.mine?d.ls.includes(l):(cfg.topics?d.tk:d.lv)===l)}
function inFilter(i){const d=DATA[i];return fhas(d,st.level)&&(!st.only3000||!cfg.has3000||d.o3===1)}
function filterKeys(){return cfg.topics?["all",...window.TOPICS.map((_,n)=>"t"+n)]:cfg.mine?["all",...getLists().map(l=>l.id)]:LEVELS}
/* topic icons: one-line shapes drawn in the text colour */
const TICON={"👪": "<circle cx=\"8\" cy=\"8\" r=\"3\"/><circle cx=\"16.5\" cy=\"9\" r=\"2.5\"/><path d=\"M3 20c0-3 2.2-5 5-5s5 2 5 5M13.5 20c0-2.5 1.3-4 3-4s3 1.5 3 4\"/>", "🧍": "<path d=\"M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z\"/>", "🍎": "<circle cx=\"12\" cy=\"14\" r=\"6\"/><path d=\"M12 8V4M12 6c1-1.5 2.5-2 4-2\"/>", "🏠": "<path d=\"M4 11l8-7 8 7v9H4z\"/>", "👕": "<path d=\"M9 4 3 7l2 4 3-1v10h8V10l3 1 2-4-6-3c-.6 1.5-1.7 2.2-3 2.2S9.6 5.5 9 4z\"/>", "🏙️": "<path d=\"M3 20h18M5 20v-9h5M10 20V4h6v16M16 20v-7h3v7\"/>", "🚗": "<path d=\"M3 11 21 3l-7 18-3-7z\"/>", "🌳": "<circle cx=\"12\" cy=\"9\" r=\"5.5\"/><path d=\"M12 14.5V21\"/>", "🐾": "<circle cx=\"6.5\" cy=\"11\" r=\"1.8\"/><circle cx=\"10\" cy=\"6.5\" r=\"1.8\"/><circle cx=\"14.5\" cy=\"6.5\" r=\"1.8\"/><circle cx=\"18\" cy=\"11\" r=\"1.8\"/><path d=\"M8 18.5c0-3 1.8-5 4-5s4 2 4 5c0 1.2-1 1.8-2 1.5-.7-.2-1.3-.5-2-.5s-1.3.3-2 .5c-1 .3-2-.3-2-1.5z\"/>", "💼": "<rect x=\"3\" y=\"8\" width=\"18\" height=\"12\"/><path d=\"M9 8V5h6v3M3 13h18\"/>", "🎓": "<path d=\"M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z\"/>", "💰": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><circle cx=\"12\" cy=\"12\" r=\"3.5\"/>", "📈": "<path d=\"M3 20h18M5 15l5-5 4 3 6-7M15 6h5v5\"/>", "💻": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"12\"/><path d=\"M8 20h8M12 16v4\"/>", "⚽": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M4.5 9.5c5 0 10 1.5 15 5\"/>", "🎨": "<path d=\"M9 18V5l10-2v13\"/><circle cx=\"6.5\" cy=\"18\" r=\"2.5\"/><circle cx=\"16.5\" cy=\"16\" r=\"2.5\"/>", "😊": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01\"/>", "🏛️": "<path d=\"M3 9h18l-9-5zM5.5 9v9M10 9v9M14 9v9M18.5 9v9M3 20h18\"/>", "🔬": "<path d=\"M9 3h6M10 3v6l-5 10h14l-5-10V3\"/>", "🕒": "<circle cx=\"12\" cy=\"12\" r=\"8\"/><path d=\"M12 8v4l3 2\"/>", "🔢": "<rect x=\"4\" y=\"4\" width=\"7\" height=\"7\"/><circle cx=\"16.5\" cy=\"7.5\" r=\"3.5\"/><path d=\"M7.5 13.5 11 20H4zM14 14h6v6h-6z\"/>", "💬": "<path d=\"M4 5h16v11H10l-6 4z\"/>", "🏃": "<path d=\"M4 12h15M13 6l6 6-6 6\"/>", "📏": "<path d=\"M3 12V4h8l10 10-8 8z\"/><circle cx=\"7.5\" cy=\"8.5\" r=\"1\"/>", "💡": "<path d=\"M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5V16h8v-2.5A6 6 0 0 0 12 3z\"/>", "🔗": "<path d=\"M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1\"/>"};
function ticon(t){const d=t&&TICON[t.e];return d?`<svg class="ti" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`:""}
function filterLabel(l,short){if(l==="all")return"Tất cả";if(cfg.mine){const x=getLists().find(y=>y.id===l);return x?x.name:"Tất cả"}if(cfg.topics){const t=window.TOPICS[+l.slice(1)];return t?(short?t.n.split(/ [&,] /)[0]:t.n):l}return l.toUpperCase()}
function fword(){return cfg.fword||"mức"}
function filteredIds(){const a=[];for(let i=0;i<DATA.length;i++)if(inFilter(i))a.push(i);return a}
function ck(){return st.level+(st.only3000&&cfg.has3000?"|3":"")}
function buildDeck(keepId){
  let ids=filteredIds();
  if(query){const q=fold(query);const starts=ids.filter(i=>fold(DATA[i].p).startsWith(q));
    const rest=ids.filter(i=>!fold(DATA[i].p).startsWith(q)&&(fold(DATA[i].p).includes(q)||fold(DATA[i].vi).includes(q)));ids=starts.concat(rest)}
  if(st.shuffle&&!query) ids=shuffled(ids,rng(seed));
  if(st.hideKnown) ids=ids.filter(i=>!known.has(DATA[i].p)||i===keepId);
  deck=ids;
  const k=deck.indexOf(keepId);idx=k>=0?k:(query?0:Math.min(idx,Math.max(0,deck.length-1)));
}
function renderLevels(){
  const c=$("levels");c.innerHTML="";c.classList.toggle("scrollrow",!!(cfg.topics||cfg.mine));
  filterKeys().forEach(l=>{
    let n=0;for(const d of DATA)if(fhas(d,l)&&(!st.only3000||!cfg.has3000||d.o3===1))n++;
    const b=document.createElement("button");b.className="chip";b.setAttribute("aria-pressed",st.level===l);
    b.innerHTML=(cfg.topics&&l!=="all"?ticon(window.TOPICS[+l.slice(1)]):"")+esc(filterLabel(l,true))+` <span class="n">${n}</span>`;
    b.onclick=()=>{if(!DATA.length&&!cfg.mine)return;st.level=l;store.set("level",l);refilter()};
    c.appendChild(b);
  });
  if(cfg.mine){const b=document.createElement("button");b.className="chip chip-add";b.innerHTML='<span aria-hidden="true">+</span> Danh sách';b.setAttribute("aria-label","Tạo, đổi tên hoặc xóa danh sách");b.onclick=()=>openLists(false);c.appendChild(b)}
  if(cfg.topics||cfg.mine){const a=c.querySelector('[aria-pressed="true"]');if(a)c.scrollLeft=a.offsetLeft-c.offsetLeft-(c.clientWidth-a.offsetWidth)/2}
}
function refilter(){if(!DATA.length&&!cfg.mine)return;gen++;idx=0;buildDeck(st.curBy[ck()]??-1);renderLevels();restartMode();render(true)}

/* ---------- spaced repetition ----------
   record per card: [due day, interval days, ease×100, reps in a row, lapses]
   Quên = again (due today, reps reset) · Nhớ mờ = hard (×1.2) · Nhớ chắc = good (×ease) */
function plan(rec,r){
  const t=today();if(rec&&r>1&&rec[0]>t)return rec.slice(); /* practising ahead of schedule: keep the planned review */
  let [due,ivl,ease,reps,lapses]=rec||[t,0,250,0,0];
  if(r===1){if(reps>0)lapses++;reps=0;ivl=0;ease=Math.max(130,ease-20);due=t}
  else if(r===2){ivl=reps===0?1:Math.max(ivl+1,Math.round(ivl*1.2));ease=Math.max(130,ease-15);reps++}
  else{const hard=Math.max(ivl+1,Math.round(ivl*1.2));ivl=reps===0?3:Math.max(hard+1,Math.round(Math.max(ivl,1)*ease/100));ease=Math.min(300,ease+5);reps++}
  ivl=Math.min(ivl,365);if(r!==1)due=t+ivl;
  return [due,ivl,ease,reps,lapses];
}
function ivlText(n){return n<=0?"hôm nay":n<30?`${n} ngày`:n<365?`${Math.round(n/30)} tháng`:"1 năm"}
function loadProgress(){
  PS=cfg.sources.map(k=>({s:mkStore(DECKS[k].prefix),has:cfg.view?new Set(DECKS[k].data().map(d=>d.p)):null}));
  known=new Set();srs={};flags={};
  for(const x of PS){x.s.get("known",[]).forEach(p=>known.add(p));Object.assign(srs,x.s.get("srs",{}));Object.assign(flags,x.s.get("flags",{}))}
}
function saveProg(key,val){let ok=true;
  for(const x of PS){let v;
    if(val instanceof Set)v=x.has?[...val].filter(p=>x.has.has(p)):[...val];
    else if(x.has){v={};for(const p in val)if(x.has.has(p))v[p]=val[p]}else v=val;
    if(!persist(x.s,key,v))ok=false}
  return ok}
function saveKnown(){return saveProg("known",known)}
function saveSrs(){return saveProg("srs",srs)}
function saveFlags(){return saveProg("flags",flags)}
function srsState(p){
  if(known.has(p))return["known","Đã thuộc"];
  const r=srs[p];if(!r)return["new","Thẻ mới"];
  const d=r[0]-today();return d<=0?["due","Cần ôn hôm nay"]:["later",`Ôn lại sau ${ivlText(d)}`];
}
/* daily counters are kept in the source deck, so Chủ đề and ☆ share the allowance of Oxford 5000 / Phrase List */
const dstore=k=>mkStore(DECKS[k].prefix);
function deckDone(){if(!cfg||!store)return 0;let n=0;for(const k of cfg.sources){const x=dstore(k).get("dd",null);if(x&&x.d===today())n+=x.n}return n}
function noteDone(k){const s=dstore(k),x=s.get("dd",null),t=today();persist(s,"dd",{d:t,n:(x&&x.d===t?x.n:0)+1})}
function newDay(k){const nd=dstore(k).get("newDay",null),t=today();return nd&&nd.d===t?nd:{d:t,c:0,x:0}}
function newAllowance(k){const nd=newDay(k);return Math.max(0,app.get("newPerDay",10)+(nd.x||0)-(nd.c||0))}
function noteNew(k){const nd=newDay(k);nd.c++;persist(dstore(k),"newDay",nd);bump("n")}

/* activity log for streak and chart: {day:[ratings,new cards,quiz answers,quiz correct]} */
function bump(k,ok){
  const L=app.get("log",{}),t=today(),a=L[t]||[0,0,0,0];
  if(k==="r")a[0]++;else if(k==="n")a[1]++;else if(k==="q"){a[2]++;if(ok)a[3]++}
  L[t]=a;let s0=t;while(L[s0-1]&&(L[s0-1][0]+L[s0-1][2])>0)s0--;
  for(const d in L)if(+d<Math.min(t-400,s0))delete L[d];
  persist(app,"log",L);updateStreak();
}
function streak(){
  const L=app.get("log",{}),t=today(),act=d=>{const a=L[d];return !!a&&(a[0]+a[2])>0};
  let d=act(t)?t:t-1,n=0;while(act(d)){n++;d--}return n;
}
function updateStreak(){const n=streak(),b=$("statBtn");$("streakNum").textContent=n;b.toggleAttribute("data-zero",n===0);
  b.setAttribute("aria-label",`Tiến độ và cài đặt. Chuỗi ${n} ngày học liên tiếp`)}

let lvOrdData=null,lvOrd=[];
function levelOrder(){if(lvOrdData!==DATA){lvOrdData=DATA;lvOrd=DATA.map((_,i)=>i).sort((a,b)=>LEVELS.indexOf(DATA[a].lv)-LEVELS.indexOf(DATA[b].lv)||(DATA[b].o3|0)-(DATA[a].o3|0)||a-b)}return lvOrd}
function reviewCandidates(){
  const t=today(),ids=filteredIds().filter(i=>!known.has(DATA[i].p));
  const due=ids.filter(i=>{const r=srs[DATA[i].p];return r&&r[0]<=t})
    .sort((a,b)=>srs[DATA[a].p][0]-srs[DATA[b].p][0]||srs[DATA[b].p][4]-srs[DATA[a].p][4]);
  const fresh=st.shuffle?shuffled(ids.filter(i=>!srs[DATA[i].p]),rng(seed+t)):levelOrder().filter(i=>inFilter(i)&&!known.has(DATA[i].p)&&!srs[DATA[i].p]);
  const left={};for(const k of cfg.sources)left[k]=newAllowance(k);
  return{due,fresh:fresh.filter(i=>left[srcOf(DATA[i])]-->0),freshLeft:fresh.length};
}
function updateBadge(){
  const b=$("dueBadge");if(!DATA.length){b.textContent="0";b.setAttribute("data-zero","");return}
  const c=reviewCandidates(),n=c.due.length+c.fresh.length;
  b.textContent=n;b.toggleAttribute("data-zero",n===0);
}
function startReview(){dropActToast();gen++;const c=reviewCandidates();rv={queue:c.due.concat(c.fresh),done:0,day:today()}}

function rate(r){
  const L=viewList();if(!L.length||sliding||loading)return;
  const now=performance.now();if(now-lastRateAt<450)return;lastRateAt=now;
  const i=L[viewIdx()],p=DATA[i].p,prev=srs[p];
  srs[p]=plan(prev,r);saveSrs();bump("r");const sk=srcOf(DATA[i]);noteDone(sk);if(!prev)noteNew(sk);
  if(mode==="review"){
    const R0=rv;
    slide(1,()=>{if(rv!==R0||mode!=="review"){render(true);return}const q=rv.queue;if(q[0]===i){q.shift();rv.done++;if(r===1)q.splice(Math.min(3,q.length),0,i)}render(true)});
  }else{
    if(deck.length<2){render(true);toast(r===1?"Thẻ này sẽ hiện lại trong bài ôn hôm nay":`Đã hẹn ôn lại sau ${ivlText(srs[p][0]-today())}`);return}
    slide(1);
  }
}

/* ---------- card view ---------- */
function viewList(){return mode==="review"?(rv?rv.queue:[]):deck}
function viewIdx(){return mode==="review"?0:idx}
function curId(){const L=viewList();return L.length?L[viewIdx()]:-1}
function answerUp(){return st.backFirst?!flipped:flipped}

function emptyHTML(){
  if(loading)return"<b>Đang tải danh sách…</b>";
  if(loadFailed)return"<b>Không tải được danh sách.</b><br>Kiểm tra mạng rồi bấm lại vào tab.";
  if(cfg.mine&&!DATA.length)return`<b>Danh sách của bạn đang trống.</b><br>Bấm ngôi sao ☆ ở góc trên thẻ (tab Phrase List, Oxford 5000 hoặc Chủ đề) để thêm vào đây.`;
  if(cfg.mine&&st.level!=="all"&&!query&&!filteredIds().length)return`<b>Danh sách “${esc(filterLabel(st.level))}” chưa có thẻ nào.</b><br>Bấm ngôi sao ☆ trên thẻ ở các tab khác để thêm vào.`;
  if(mode==="quiz"&&DATA.length<4)return`<b>Cần ít nhất 4 thẻ để làm bài kiểm tra.</b><br>Danh sách đang có ${DATA.length} thẻ.`;
  const ids=filteredIds(),F=fword();
  if(!ids.length&&!query)return`<b>${cap(F)} này không có ${cfg.unit} nào${st.only3000&&cfg.has3000?" trong Oxford 3000":""}.</b><br>Chọn ${F} khác${st.only3000&&cfg.has3000?" hoặc tắt “Chỉ Oxford 3000”":""}.`;
  if(mode==="review"){
    const c=reviewCandidates(),t=today();
    let tomorrow=0;for(const i of ids){const p=DATA[i].p,r=srs[p];if(r&&r[0]===t+1&&!known.has(p))tomorrow++}
    const head=rv&&rv.done?`<h3>Xong bài ôn hôm nay!</h3><p>Bạn vừa ôn ${rv.done} lượt thẻ.</p>`:`<h3>Hôm nay không còn thẻ nào cần ôn.</h3>`;
    const more=c.freshLeft>0?`<button class="btn primary" data-act="more-new">Học thêm ${Math.min(10,c.freshLeft)} thẻ mới</button>`:"";
    return `<div class="done">${head}<p>Ngày mai có ${tomorrow} thẻ đến hạn.</p><div class="acts">${more}<button class="btn" data-act="go-quiz">Kiểm tra nhanh</button><button class="btn" data-act="go-cards">Lướt thẻ</button></div></div>`;
  }
  if(query){const tips=[];if(st.level!=="all")tips.push(`chọn ${fword()} “Tất cả”`);if(st.only3000&&cfg.has3000)tips.push("tắt “Chỉ Oxford 3000”");if(st.hideKnown)tips.push("tắt “Ẩn thẻ đã thuộc”");
    return`<b>Không tìm thấy “${esc(query)}”.</b><br>Thử ${cfg.unit} khác${tips.length?" hoặc "+tips.join(", "):""}.`}
  return`<b>Bạn đã thuộc hết ${cfg?cfg.unit:"thẻ"} ở ${fword()} này.</b><br>Tắt “Ẩn thẻ đã thuộc” hoặc chọn ${fword()} khác để ôn lại.`;
}
function renderProgress(){
  $("progressRow").hidden=mode==="quiz";
  if(mode==="review"){
    const left=rv?rv.queue.length:0,done=rv?rv.done:0;
    $("pos").textContent=`Còn ${left} thẻ`;$("posBar").style.width=(left+done?done/(left+done)*100:100)+"%";
    $("knownBar").style.width="0";$("knownCount").textContent=`Hôm nay đã ôn ${deckDone()} lượt`;return;
  }
  const has=deck.length>0,total=deck.length;
  $("pos").textContent=has?`${idx+1} / ${total}`:"0 / 0";
  $("posBar").style.width=has?((idx+1)/total*100)+"%":"0";
  let n=0,kn=0;for(let i=0;i<DATA.length;i++)if(inFilter(i)){n++;if(known.has(DATA[i].p))kn++}
  $("knownCount").textContent=`${kn} / ${n} đã thuộc`;$("knownBar").style.width=(n?kn/n*100:0)+"%";
}
function render(resetFlip){
  updateBadge();renderProgress();
  if(mode==="quiz")return;
  const L=viewList(),has=L.length>0&&!loading;
  $("drag").hidden=!has;$("empty").hidden=has;
  if(resetFlip||!has){flipped=!!st.backFirst;const c=$("card");c.style.transition="none";c.classList.toggle("flipped",flipped);c.classList.remove("seen");void c.offsetWidth;c.style.transition=""}
  if(!has){$("emptyText").innerHTML=emptyHTML();return}
  const id=L[viewIdx()],d=DATA[id];
  if(mode==="cards"){st.cur=id;store.set("cur",id);if(!query){st.curBy[ck()]=id;store.set("curBy",st.curBy)}}
  $("card").classList.toggle("rev",!!st.backFirst);
  const host=$(st.backFirst?"fCheck":"bCheck").parentNode;if($("rate").parentNode!==host)host.appendChild($("rate"));
  const [s,label]=srsState(d.p),k=known.has(d.p),f=!!flags[d.p];
  for(const p of ["f","b"]){const e=$(p+"Lv");e.textContent=d.lv.toUpperCase();e.style.setProperty("--lvc",LV_COLOR[d.lv]);
    const c=$(p+"Check");c.setAttribute("aria-pressed",k);c.setAttribute("aria-label",k?"Bỏ đánh dấu đã thuộc":"Đánh dấu đã thuộc");c.title=k?"Đã thuộc":"Đánh dấu đã thuộc";
    const t=$(p+"Tag");t.textContent=label;t.dataset.s=s;
    const fl=$(p+"Flag");fl.setAttribute("aria-pressed",f);fl.title=f?"Đã báo thẻ sai — bấm để sửa":"Báo thẻ sai";
    const sr=$(p+"Star"),m=isMine(srcOf(d),d.p);sr.setAttribute("aria-pressed",m);sr.setAttribute("aria-label",m?"Đang trong danh sách của tôi — bấm để chọn danh sách":"Thêm vào danh sách của tôi");sr.title=m?"Trong danh sách của tôi":"Thêm vào danh sách"}
  $("fPhrase").textContent=d.p;$("fIpa").textContent=d.ipa||"";
  $("fPos").innerHTML=posLine(d);$("fPos").hidden=!d.pos;
  $("bVi").textContent=d.vi||"";$("bPhrase").innerHTML=esc(d.p)+(d.pos?" · <i>"+esc(d.pos)+"</i>":"");
  {const h=highlight(d.ex||"",d.p);$("bEx").innerHTML=h;$("bEx").classList.toggle("nomark",!h.includes("<mark>"))}$("bExVi").textContent=d.exvi||"";
  {const t=today(),a=plan(srs[d.p],2)[0]-t,b=plan(srs[d.p],3)[0]-t;let ta=ivlText(a),tb=ivlText(b);if(ta===tb&&a!==b){ta=a+" ngày";tb=b+" ngày"}
   $("ri1").textContent="lại hôm nay";$("ri2").textContent=ta;$("ri3").textContent=tb}
  const n=L.length;
  if(mode==="cards"){$("slotPrev").hidden=$("slotNext").hidden=n<2;if(n>1){mini($("miniPrev"),L[(idx-1+n)%n]);mini($("miniNext"),L[(idx+1)%n])}}
  else{$("slotPrev").hidden=true;$("slotNext").hidden=n<2;if(n>1)mini($("miniNext"),L[1])}
  fitStage();
}
try{document.fonts.ready.then(()=>{if(mode!=="quiz"&&!$("drag").hidden)fitStage()})}catch(e){}
let rzT;addEventListener("resize",()=>{clearTimeout(rzT);rzT=setTimeout(()=>{if(mode!=="quiz"&&!$("drag").hidden)fitStage()},150)});
/* grow the card when a long meaning/example would not fit (small phones); faces overflow at the bottom only */
function fitStage(){
  const box=$("stage");box.style.minHeight="";
  const extra=Math.max(0,...[...document.querySelectorAll("#card .face")].map(f=>f.scrollHeight-f.clientHeight));
  if(extra>0)box.style.minHeight=(box.clientHeight+extra+2)+"px";
}
function go(dir){if(!deck.length)return;idx=(idx+dir+deck.length)%deck.length;render(true)}
function flip(){flipped=!flipped;const c=$("card");c.classList.toggle("flipped",flipped);if(answerUp())c.classList.add("seen")}
function toggleKnown(){
  if(sliding||loading)return;
  const id=curId();if(id<0)return;const p=DATA[id].p;
  if(known.has(p))known.delete(p);else known.add(p);
  saveKnown();
  if(mode==="review"&&known.has(p)){const R0=rv,K=dataKey;let add;rv.queue.shift();
    if(!srs[p]){const c=reviewCandidates();add=c.fresh.find(j=>!rv.queue.includes(j));if(add!==undefined)rv.queue.push(add)}
    render(true);
    toast(`Đã thuộc “${p}”`,{label:"Hoàn tác",fn:()=>{
      if(loading||sliding||dataKey!==K||!known.has(p))return;known.delete(p);saveKnown();
      if(mode==="review"&&rv===R0){if(add!==undefined&&!srs[DATA[add].p]){const k=rv.queue.lastIndexOf(add);if(k>=0)rv.queue.splice(k,1)}rv.queue.unshift(id)}
      render(true)}});
    return}
  if(mode==="cards"&&st.hideKnown&&known.has(p)){const nextId=deck[idx+1];buildDeck(nextId===undefined?-1:nextId);render(true)}else render(false);
}

/* ---------- personal lists ---------- */
function saveLists(L){mySet=null;return persist(app,"lists",L)}
function rebuildMine(keep){ /* keep = [source deck, headword] of the card to stay on */
  gen++;const old=DATA;DATA=cfg.build();if(!filterKeys().includes(st.level)){st.level="all";store.set("level","all")}
  const at=new Map(DATA.map((d,i)=>[d.src+"\u0001"+d.p,i])),rm=i=>old[i]?at.get(old[i].src+"\u0001"+old[i].p):undefined;
  const k=keep?DATA.findIndex(d=>d.src===keep[0]&&d.p===keep[1]):-1;
  idx=0;renderLevels();buildDeck(k);
  /* a quiz or review in progress carries over to the new list when its cards are still there */
  if(mode==="quiz"&&qz&&qz.items.length&&DATA.length>=4){
    const rq=x=>{const j=rm(x);return j!==undefined&&inFilter(j)?j:undefined};
    const gone=qz.phase!=="done"&&qz.items[qz.i]&&rq(qz.items[qz.i].id)===undefined,items=[];let i=0;
    qz.items.forEach((it,n)=>{const id=rq(it.id);if(id===undefined)return;if(n<qz.i)i++;items.push({id,kind:it.kind})});
    if(items.length){qz.items=items;qz.i=Math.min(i,items.length-1);qz.ans=qz.ans.filter(a=>rq(a.id)!==undefined).map(a=>({...a,id:rm(a.id)}));qz.pool=quizPool();
      if(qz.phase!=="done"&&(gone||qz.phase==="q"&&(qz.opts||[]).some(o=>rm(o)===undefined))){if(gone&&i>=items.length)qz.phase="done";else{qz.i=i;qz.phase="q";prepQuestion()}}
      else{if(qz.opts)qz.opts=qz.opts.map(rm).filter(o=>o!==undefined);if(typeof qz.given==="number")qz.given=rm(qz.given)}
      renderQuiz();render(true);return}}
  if(mode==="review"&&rv){rv.queue=rv.queue.map(rm).filter(i=>i!==undefined&&inFilter(i));render(true);return}
  restartMode();render(true)}
let pickFor=null,listsDirty=false,delArm={id:null,t:0};
/* pick=true: tick the lists that hold the current card; pick=false: create, rename or delete lists */
function openLists(pick,item){
  let it=null;
  if(item)it=item;else if(pick){if(sliding||loading)return;const id=curId();if(id<0)return;const d=DATA[id];it=[srcOf(d),d.p]}
  else if(sliding||loading)return;
  stopAll();dropActToast();pickFor=it;listsDirty=false;$("newListName").value="";
  $("listTitle").firstChild.textContent=pick?"Thêm vào danh sách":"Danh sách của tôi";$("listWord").textContent=pick?it[1]:"Tạo, đổi tên hoặc xóa danh sách";
  drawLists();$("listDlg").hidden=false;lockScroll(true);
}
function drawLists(){
  const L=getLists(),box=$("listChecks");
  box.innerHTML=L.map(l=>{const n=l.items.length;
    if(pickFor){const on=l.items.some(x=>x[0]===pickFor[0]&&x[1]===pickFor[1]);
      return`<label><input type="checkbox" data-l="${esc(l.id)}" ${on?"checked":""}><span>${esc(l.name)}</span><small>${n}</small></label>`}
    return`<div class="lrow"><input type="text" data-r="${esc(l.id)}" value="${esc(l.name)}" maxlength="40" aria-label="Tên danh sách"><small>${n} thẻ</small><button class="linkbtn" data-del="${esc(l.id)}">${delArm.id===l.id&&Date.now()-delArm.t<6000?"Bấm lần nữa để xóa":"Xóa"}</button></div>`}).join("")
    ||`<p class="note">Chưa có danh sách nào.</p>`;
}
function closeLists(){
  if($("listDlg").hidden)return;const nm=$("newListName").value.trim();if(nm&&pickFor)addList(nm);
  $("listDlg").hidden=true;lockScroll(!$("statsSheet").hidden||!$("sheet").hidden||!$("dictSheet").hidden);
  if(!$("dictSheet").hidden&&dView)dshow(dView.w,dView.dir);
  if(listsDirty&&cfg&&cfg.mine&&!loading){const c=curId()>=0?DATA[curId()]:null,L=viewList(),still=c&&isMine(c.src,c.p);
    const nx=still?c:(L.length>1?DATA[L[(viewIdx()+1)%L.length]]:null);rebuildMine(nx&&[nx.src,nx.p])}
  else if(listsDirty&&cfg)render(false);
  pickFor=null;
}
function addList(name){const L=getLists();let n=L.length+1;while(L.some(l=>l.id==="l"+n))n++;
  const l={id:"l"+n,name:name.slice(0,40),items:pickFor?[pickFor]:[]};L.push(l);if(!saveLists(L))return;listsDirty=true;$("newListName").value="";drawLists();
  toast(pickFor?`Đã tạo “${l.name}” và thêm “${pickFor[1]}”`:`Đã tạo danh sách “${l.name}”`)}
$("listChecks").addEventListener("change",e=>{const i=e.target;const L=getLists();
  if(i.dataset.l&&pickFor){const l=L.find(x=>x.id===i.dataset.l);if(!l)return;const at=l.items.findIndex(x=>x[0]===pickFor[0]&&x[1]===pickFor[1]);
    if(i.checked&&at<0)l.items.push(pickFor);else if(!i.checked&&at>=0)l.items.splice(at,1);if(saveLists(L)){listsDirty=true;drawLists()}}
  else if(i.dataset.r){const l=L.find(x=>x.id===i.dataset.r),v=i.value.trim();if(l&&v){l.name=v.slice(0,40);if(saveLists(L))listsDirty=true}else i.value=l?l.name:""}});
$("listChecks").addEventListener("click",e=>{const b=e.target.closest("[data-del]");if(!b)return;const id=b.dataset.del;
  if(delArm.id!==id||Date.now()-delArm.t>6000){delArm={id,t:Date.now()};drawLists();return}
  delArm={id:null,t:0};const L=getLists().filter(l=>l.id!==id);if(saveLists(L)){listsDirty=true;drawLists();toast("Đã xóa danh sách")}});
$("newListBtn").onclick=()=>{const nm=$("newListName").value.trim();if(!nm){$("newListName").focus();return}addList(nm)};
$("newListName").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("newListBtn").click()}});
$("listDone").onclick=closeLists;
$("listDlg").addEventListener("click",e=>{if(e.target===$("listDlg"))closeLists()});

/* ---------- modes ---------- */
function modeUI(m){
  document.querySelectorAll(".mode").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mode===m));
  $("stage").hidden=m==="quiz";$("quiz").hidden=m!=="quiz";
  $("hideKnown").hidden=m!=="cards";$("searchField").hidden=m!=="cards";
  $("shuffle").hidden=m==="quiz";$("backFirst").hidden=m==="quiz";
}
function setMode(m){
  mode=m;app.set("mode",m);stopAll();gen++;modeUI(m);
  if(m!=="cards"&&query){query="";$("search").value="";buildDeck(st.cur)}
  restartMode();render(true);
}
function restartMode(){if(!DATA.length){if(mode==="quiz"){qz=null;renderQuiz()}return}if(mode==="review")startReview();else if(mode==="quiz")startQuiz()}
document.querySelectorAll(".mode").forEach(b=>b.onclick=()=>{
  if(loading||(!DATA.length&&!(cfg&&cfg.mine)))return;
  if(b.dataset.mode!==mode)setMode(b.dataset.mode);
  else if(mode==="review"&&(!rv||!rv.queue.length||rv.day!==today())){startReview();render(true)}
});
$("emptyText").addEventListener("click",e=>{
  const a=e.target.closest("[data-act]");if(!a)return;
  if(a.dataset.act==="more-new"){const per=app.get("newPerDay",10);for(const k of cfg.sources){const nd=newDay(k);nd.x=Math.max(nd.x||0,(nd.c||0)-per)+10;persist(dstore(k),"newDay",nd)}startReview();render(true)}
  else if(a.dataset.act==="go-quiz")setMode("quiz");else if(a.dataset.act==="go-cards")setMode("cards");
});

/* ---------- tabs ---------- */
async function openDeck(key){
  dropActToast();deckKey=key;cfg=TABS[key];app.set("deck",key);stopAll();gen++;loadFailed=false;
  $("search").placeholder=`gõ ${cfg.unit} hoặc nghĩa cần tìm…`;
  document.querySelectorAll(".tab").forEach(t=>t.setAttribute("aria-selected",t.dataset.deck===key));
  $("panel").setAttribute("aria-labelledby","tab-"+key);
  if(!cfg.ready()){
    loading=true;dataKey=null;DATA=[];deck=[];rv=null;qz=null;store=null;st={level:"all",curBy:{}};known=new Set();srs={};flags={};
    $("levels").innerHTML="";$("only3000").hidden=true;modeUI(mode);render(true);renderQuizTypes();$("qcard").innerHTML='<p class="note">Đang tải danh sách…</p>';
    try{await cfg.load()}catch(e){if(deckKey!==key)return;loading=false;loadFailed=true;render(true);$("qcard").innerHTML='<p class="note">Không tải được danh sách. Kiểm tra mạng rồi bấm lại vào tab.</p>';return}
    if(deckKey!==key)return;
  }
  loading=false;dataKey=key;
  for(const k in DECKS)migrateDeck(k);
  DATA=cfg.view?cfg.build():cfg.data();store=mkStore(cfg.prefix);rv=null;qz=null;
  loadProgress();
  st={level:store.get("level","all"),shuffle:store.get("shuffle",false),hideKnown:store.get("hideKnown",false),backFirst:store.get("backFirst",false),
      only3000:!!cfg.has3000&&store.get("only3000",false),cur:store.get("cur",null),curBy:store.get("curBy",{})};
  if(!filterKeys().includes(st.level))st.level="all";
  seed=store.get("seed",0)||Math.floor(Math.random()*1e9);
  ["shuffle","hideKnown","backFirst","only3000"].forEach(k=>$(k).setAttribute("aria-pressed",!!st[k]));
  $("only3000").hidden=!cfg.has3000;
  query="";$("search").value="";idx=0;
  renderLevels();buildDeck(st.curBy[ck()]??(st.cur==null?-1:st.cur));setMode(mode);
}
/* progress saved under the old all-lowercase headwords (monday, tv, i'm sorry…) moves to the new spelling */
function migrateDeck(k){
  const data=DECKS[k].data();if(!data)return 0;const s=mkStore(DECKS[k].prefix),LEG={"Wi-Fi":"wi-fi™"};
  const sr=s.get("srs",{}),kn=s.get("known",[]),fl=s.get("flags",{}),kset=new Set(kn);let ch=0;
  for(const d of data){const p=d.p,o=LEG[p]||p.toLowerCase();if(o===p)continue;
    if(sr[o]){if(!sr[p])sr[p]=sr[o];delete sr[o];ch|=1}
    if(kset.has(o)){kset.delete(o);kset.add(p);ch|=2}
    if(fl[o]){if(!fl[p])fl[p]=fl[o];delete fl[o];ch|=4}}
  if(ch&1)s.set("srs",sr);if(ch&2)s.set("known",[...kset]);if(ch&4)s.set("flags",fl);return ch;
}
document.querySelectorAll(".tab").forEach(t=>t.onclick=()=>{if(t.dataset.deck!==deckKey||(loadFailed&&!loading))openDeck(t.dataset.deck)});

/* ---------- voices and audio ---------- */
const FEMALE=/female|woman|samantha|allison|\bava\b|susan|victoria|karen|moira|tessa|fiona|zira|aria|jenny|michelle|\bemma\b|sonia|libby|natasha|clara|joanna|kendra|kimberly|salli|\bivy\b|serena|nicky|kathy|vicki|princess|catherine|hazel|heather|linda|eva|ana\b|google us english|google uk english female|nora|zoe|ellie|kate|lisa/i;
const MALE=/\bmale\b|daniel|alex\b|fred|david|mark|guy|george|ryan|james|thomas|arthur|aaron|tom\b|rishi|oliver|google uk english male/i;
let voices=[];
function isFemale(v){return FEMALE.test(v.name)&&!/\bmale\b/i.test(v.name.replace(/female/i,""))&&!(MALE.test(v.name)&&!/female/i.test(v.name))}
/* only the Oxford recordings are offered; a device voice reads example sentences and the few cards without a recording */
function fillVoices(){
  try{voices=speechSynthesis.getVoices().filter(v=>/^en[-_]/i.test(v.lang))}catch(e){voices=[]}
  const rank=v=>(isFemale(v)?0:2)+(/^en[-_]US/i.test(v.lang)?0:1);
  voices.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name));
}
try{speechSynthesis.onvoiceschanged=fillVoices}catch(e){}
{let tries=0;const vt=setInterval(()=>{if(voices.length||++tries>12){clearInterval(vt);return}fillVoices()},500)}
function pickVoice(){return voices[0]}

let player=null,speakToken=0;
function stopAll(){speakToken++;if(player){player.pause();player=null}try{speechSynthesis.cancel()}catch(e){}document.querySelectorAll(".speak.playing").forEach(b=>b.classList.remove("playing"))}
function tts(text,btn){
  try{const u=new SpeechSynthesisUtterance(text.replace(/\bsth\b/g,"something").replace(/\bsb\b/g,"somebody").replace(/…/g,""));
    const v=pickVoice();if(v){u.voice=v;u.lang=v.lang}else u.lang="en-US";u.rate=.9;
    btn.classList.add("playing");u.onend=u.onerror=()=>btn.classList.remove("playing");speechSynthesis.speak(u)}catch(e){btn.classList.remove("playing")}
}
function speakId(i,btn){
  stopAll();if(i<0||!DATA[i])return;btn=btn||document.createElement("i");const d=DATA[i];
  if(!voices.length)fillVoices();
  btn.classList.add("playing");const key=deckKey,token=speakToken;
  cfg.audio(i).then(a=>{
    if(key!==deckKey||token!==speakToken){btn.classList.remove("playing");return}
    if(!a){btn.classList.remove("playing");tts(d.p,btn);return}
    player=new Audio("data:audio/mpeg;base64,"+a);
    player.onended=player.onerror=()=>btn.classList.remove("playing");
    player.play().catch(err=>{btn.classList.remove("playing");if(token===speakToken&&!(err&&err.name==="AbortError"))tts(d.p,btn)});
  }).catch(()=>{btn.classList.remove("playing");if(token===speakToken)tts(d.p,btn)});
}
function speakCurrent(){
  if(mode==="quiz"){const it=qz&&qz.items[qz.i];if(it&&!(qz.phase==="q"&&it.kind==="word"))speakId(it.id,document.querySelector("#qcard .speak"));return}
  speakId(curId(),$("speak"));
}
$("speak").onclick=e=>{e.stopPropagation();speakCurrent()};
$("speakEx").onclick=e=>{e.stopPropagation();stopAll();const id=curId();if(id>=0)tts(DATA[id].ex,$("speakEx"))};
["fCheck","bCheck"].forEach(id=>$(id).onclick=e=>{e.stopPropagation();toggleKnown()});
["fStar","bStar"].forEach(id=>$(id).onclick=e=>{e.stopPropagation();openLists(true)});
$("rate").addEventListener("click",e=>{const b=e.target.closest("[data-r]");if(!b)return;e.stopPropagation();rate(+b.dataset.r)});

/* ---------- tools ---------- */
function toggleBtn(id,key,after){$(id).onclick=()=>{if(!DATA.length||loading||sliding)return;st[key]=!st[key];store.set(key,st[key]);$(id).setAttribute("aria-pressed",st[key]);after()}}
toggleBtn("shuffle","shuffle",()=>{gen++;if(st.shuffle){seed=Math.floor(Math.random()*1e9);store.set("seed",seed)}idx=0;buildDeck(-1);if(mode==="review")startReview();render(true)});
toggleBtn("hideKnown","hideKnown",()=>{buildDeck(deck[idx]);render(true)});
toggleBtn("backFirst","backFirst",()=>render(true));
toggleBtn("only3000","only3000",()=>refilter());
let qt;$("search").addEventListener("input",e=>{clearTimeout(qt);qt=setTimeout(()=>{if(!DATA.length)return;gen++;query=e.target.value.trim();idx=0;buildDeck(query?-1:st.cur);render(true)},150)});

/* ---------- keyboard ---------- */
document.addEventListener("keydown",e=>{
  if(!$("reportDlg").hidden){if(e.key==="Escape")closeReport();return}
  if(!$("listDlg").hidden){if(e.key==="Escape")closeLists();return}
  if(!$("dictSheet").hidden){if(e.key==="Escape"){e.preventDefault();if(dView)dback();else closeDict()}return}
  if(!$("statsSheet").hidden){if(e.key==="Escape")closeStats();return}
  if(!$("sheet").hidden){if(e.key==="Escape")closeList();return}
  if(e.target.closest&&e.target.closest("input,textarea,select"))return;
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(mode==="quiz"){quizKey(e);return}
  if(e.key===" "||e.key==="Enter"){if(e.target.tagName==="BUTTON"&&e.target.id!=="card")return;e.preventDefault();flip()}
  else if(e.key==="ArrowRight"&&mode==="cards")slide(1);else if(e.key==="ArrowLeft"&&mode==="cards")slide(-1);
  else if(k==="p")speakCurrent();else if(k==="k")toggleKnown();else if(k==="s")openLists(true);
  else if(answerUp()&&["1","2","3"].includes(e.key))rate(+e.key);
});

/* ---------- card stack: tap = flip; drag left/right = next/previous (Thẻ mode only) ---------- */
const drag=$("drag");let ds=null,sliding=false;
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
function mini(el,i){const d=DATA[i],top=`<div class="face-top"><span class="lv" style="--lvc:${LV_COLOR[d.lv]}">${d.lv.toUpperCase()}</span></div>`;
  el.innerHTML=top+(st.backFirst?`<div class="back-body"><div><div class="label">Nghĩa</div><div class="vi">${esc(d.vi||"")}</div></div></div>`
    :`<div class="front-body"><div class="phrase">${esc(d.p)}</div><div class="ipa">${esc(d.ipa||"")}</div></div>`)}
function slide(dir,apply){
  apply=apply||(()=>go(dir));
  const L=viewList();if(sliding||!L.length)return;
  const cur=$("slotCur");
  if(reduce||L.length<2){cur.style.transform="";apply();return}
  sliding=true;drag.classList.remove("dragging");const g=gen;
  const inc=$(dir>0?"slotNext":"slotPrev"),far=$(dir>0?"slotPrev":"slotNext");
  cur.style.transform="";cur.classList.add(dir>0?"out-l":"out-r");inc.classList.add("active");far.classList.add("gone");
  setTimeout(()=>{
    inc.classList.add("front");cur.classList.remove("out-l","out-r");cur.classList.add(dir>0?"to-prev":"to-next");
    setTimeout(()=>{
      drag.classList.add("instant");
      cur.classList.remove("to-prev","to-next");inc.classList.remove("active","front");far.classList.remove("gone");
      try{if(g===gen)apply();else render(true)}finally{
        const nf=$(dir>0?"slotNext":"slotPrev");nf.classList.add("gone");void drag.offsetWidth;
        drag.classList.remove("instant");void drag.offsetWidth;nf.classList.remove("gone");sliding=false;
      }
    },200);
  },170);
}
drag.addEventListener("pointerdown",e=>{if(sliding||e.button!==0||e.target.closest("button"))return;ds={x:e.clientX,y:e.clientY,dx:0,moved:false,id:e.pointerId,t:e.target}});
drag.addEventListener("pointermove",e=>{
  if(!ds||e.pointerId!==ds.id)return;const dx=e.clientX-ds.x,dy=e.clientY-ds.y;
  if(mode!=="cards"){if(Math.abs(dx)>10||Math.abs(dy)>10)ds=null;return}
  if(!ds.moved){if(Math.abs(dx)<8&&Math.abs(dy)<8)return;if(Math.abs(dy)>Math.abs(dx)){ds=null;return}
    ds.moved=true;try{drag.setPointerCapture(e.pointerId)}catch(_){}drag.classList.add("dragging")}
  ds.dx=dx;$("slotCur").style.transform=`translateX(${dx}px) rotate(${dx/22}deg)`;
});
function endDrag(e){
  if(!ds||e.pointerId!==ds.id)return;const d=ds;ds=null;
  if(!d.moved){if(e.type!=="pointerup")return;
    if(mode==="cards"&&deck.length>1){const r=$("slotCur").getBoundingClientRect();if(e.clientX<r.left){slide(-1);return}if(e.clientX>r.right){slide(1);return}}
    if(mode==="cards"&&d.t.closest("#slotPrev"))slide(-1);else if(mode==="cards"&&d.t.closest("#slotNext"))slide(1);
    else if(d.t.closest("#slotCur")&&performance.now()-lastRateAt>500)flip();return}
  drag.classList.remove("dragging");
  if(Math.abs(d.dx)>Math.min(90,drag.offsetWidth*.22)&&deck.length>1)slide(d.dx<0?1:-1);else $("slotCur").style.transform="";
}
drag.addEventListener("pointerup",endDrag);drag.addEventListener("pointercancel",endDrag);
drag.addEventListener("dragstart",e=>e.preventDefault());

/* ---------- quiz ---------- */
function quizPool(){
  const ids=filteredIds(),un=ids.filter(i=>!known.has(DATA[i].p));return un.length>=4?un:ids;
}
function wordCount(p){return normAns(p,true).split(" ").filter(Boolean).length}
function startQuiz(retryIds){
  const type=app.get("qtype","mix"),pool=quizPool();let pick;
  if(DATA.length<4)pick=[];
  else if(retryIds&&retryIds.length)pick=shuffled(retryIds);
  else{
    const seen=shuffled(pool.filter(i=>srs[DATA[i].p])),fresh=shuffled(pool.filter(i=>!srs[DATA[i].p]));
    pick=seen.slice(0,6);for(const i of fresh){if(pick.length>=10)break;pick.push(i)}
    for(const i of seen.slice(6)){if(pick.length>=10)break;pick.push(i)}
    pick=shuffled(pick);
  }
  const kinds=["mean","word","listen","spell"];
  const items=pick.slice(0,10).map(id=>{let kind=type;
    if(type==="mix"){const ok=kinds.filter(k=>k!=="spell"||wordCount(DATA[id].p)<=3);kind=ok[Math.floor(Math.random()*ok.length)]}
    return{id,kind}});
  gen++;qz={items,i:0,ans:[],phase:items.length?"q":"done",pool,opts:null,given:null,unknown:0};
  prepQuestion();renderQuiz();
}
function prepQuestion(){
  if(!qz||qz.phase!=="q")return;const it=qz.items[qz.i];qz.given=null;
  if(it.kind==="spell"){qz.opts=null;return}
  const d=DATA[it.id],src=qz.pool.length>=8?qz.pool:DATA.map((_,i)=>i);
  const vk=x=>fold(x).replace(/[^a-z0-9]+/g," ").trim();
  const seenP=new Set([vk(d.p)]),seenV=new Set([vk(d.vi)]),out=[it.id];
  const tryAdd=j=>{const e=DATA[j];if(!e||seenP.has(vk(e.p))||seenV.has(vk(e.vi)))return;seenP.add(vk(e.p));seenV.add(vk(e.vi));out.push(j)};
  for(let n=0;n<300&&out.length<4;n++)tryAdd(src[Math.floor(Math.random()*src.length)]);
  for(let j=0;j<DATA.length&&out.length<4;j++)tryAdd(j);
  qz.opts=shuffled(out);
}
const SPK=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>`;
function renderQuizTypes(){
  const type=app.get("qtype","mix");
  $("qtypes").innerHTML=QTYPES.map(([k,l])=>`<button class="chip" data-qt="${k}" aria-pressed="${k===type}">${l}</button>`).join("");
}
function renderQuiz(){
  renderQuizTypes();const c=$("qcard");
  if(!qz){c.innerHTML=cfg&&!loading&&!DATA.length&&!loadFailed?`<div class="qempty">${emptyHTML()}</div>`:"";return}
  if(qz.phase==="done"&&!qz.items.length){c.innerHTML=`<div class="qempty">${emptyHTML()}</div>`;return}
  const U=cfg.unit;
  if(qz.phase==="done"){
    const n=qz.ans.length,ok=qz.ans.filter(a=>a.ok).length,wrong=qz.ans.filter(a=>!a.ok);
    const msg=!n?`Không có thẻ nào để kiểm tra ở ${fword()} này.`:ok===n?"Tuyệt vời, đúng hết!":(ok>=n*.7?"Làm tốt lắm! ":"")+`Các ${U} sai đã được đưa vào bài ôn hôm nay.`;
    c.innerHTML=`<div class="qhead"><span>Kết quả</span><span>${esc(cfg.name)}</span></div>
      <div class="qresult"><div class="score">${ok}<small>/${n}</small></div><p>${msg}</p>
      ${wrong.length?`<ul class="qwrong">${wrong.map(a=>`<li><b>${esc(DATA[a.id].p)}</b><span>${esc(DATA[a.id].vi)}</span></li>`).join("")}</ul>`:""}</div>
      <div class="qactions">${wrong.length?`<button class="btn" data-q="retry">Làm lại câu sai</button><button class="btn" data-q="review">Ôn tập ngay</button>`:""}<button class="btn primary" data-q="new">Bài mới</button></div>`;
    return;
  }
  const it=qz.items[qz.i],d=DATA[it.id],fb=qz.phase==="fb",ok=fb&&qz.ans[qz.ans.length-1].ok;
  const right=qz.ans.filter(a=>a.ok).length;
  let prompt="";
  if(it.kind==="mean")prompt=`<div class="ask">Nghĩa của ${U} này là gì?</div><div class="phrase">${esc(d.p)}</div><div class="ipa-row"><span class="ipa">${esc(d.ipa||"")}</span><button class="speak" data-q="say" aria-label="Phát âm">${SPK}</button></div>`;
  else if(it.kind==="word")prompt=`<div class="ask">${cap(U)} nào có nghĩa là</div><div class="vi">${esc(d.vi)}</div>`;
  else if(it.kind==="listen")prompt=`<div class="ask">Nghe rồi chọn ${U} đúng</div><button class="speak big" data-q="say" aria-label="Nghe lại">${SPK}</button>`;
  else prompt=`<div class="ask">Nghe rồi gõ lại ${U}</div><button class="speak big" data-q="say" aria-label="Nghe lại">${SPK}</button><div class="note">Gợi ý nghĩa: ${esc(d.vi)}</div>`;
  let body="";
  if(it.kind==="spell"){
    const cls=fb?(ok?" ok":qz.given?" bad":" skip"):"";
    body=`<input class="qinput${cls}" id="qInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${fb?"(bỏ qua)":`gõ ${U} bạn nghe được`}" aria-label="${cap(U)} bạn nghe được" ${fb?"disabled":""} value="${fb?esc(qz.given||""):""}">
      ${fb?"":`<div class="qactions"><button class="btn" data-q="skip">Không biết</button><button class="btn primary" data-q="check">Kiểm tra</button></div>`}`;
  }else{
    body=`<div class="qopts">${qz.opts.map((o,n)=>{let cls="";if(fb){if(o===it.id)cls=" ok";else if(o===qz.given)cls=" bad"}
      return`<button class="qopt${cls}" data-o="${o}" ${fb?"disabled":""}><kbd>${n+1}</kbd><span>${esc(it.kind==="mean"?DATA[o].vi:DATA[o].p)}</span></button>`}).join("")}</div>`;
  }
  const last=qz.i===qz.items.length-1;
  const feedback=fb?`<div class="qfb"><div class="verdict ${ok?"ok":"bad"}">${ok?"Đúng rồi":"Chưa đúng"}</div>
      <div class="w">${esc(d.p)}<span class="ipa2">${esc(d.ipa||"")}</span></div><div>${esc(d.vi)}</div><div class="ex">${esc(d.ex||"")}</div></div>
      <div class="qactions"><button class="btn primary" data-q="next" id="qNext">${last?"Xem kết quả":"Câu tiếp"}</button></div>`:"";
  c.innerHTML=`<div class="qhead"><span>Câu ${qz.i+1}/${qz.items.length} · ${QKIND_VI[it.kind]}</span><span>Đúng ${right}</span></div>
    <div class="qprompt">${prompt}</div>${body}${feedback}`;
  if(!fb&&(it.kind==="listen"||it.kind==="spell"))setTimeout(()=>{if(mode==="quiz"&&qz&&qz.items[qz.i]===it&&qz.phase==="q"&&$("dictSheet").hidden&&$("listDlg").hidden&&$("sheet").hidden&&$("statsSheet").hidden)speakId(it.id,c.querySelector(".speak"))},250);
  if(fb){const nb=$("qNext");if(nb){nb.focus({preventScroll:true});requestAnimationFrame(()=>{const r=nb.getBoundingClientRect();if(r.bottom>innerHeight-8)nb.scrollIntoView({block:"end",behavior:reduce?"auto":"smooth"})})}}
  else if(it.kind==="spell"){const inp=$("qInput");if(inp&&matchMedia("(pointer:fine)").matches)inp.focus({preventScroll:true})}
}
/* answer normalisation for Chính tả. ph = the target uses sb/sth placeholders, which the learner may type out or leave out */
const PHW="sb|sth|sb's|sth's|one's|somebody|someone|something|somebody's|someone's|something's|yourself|oneself";
const PHG=new RegExp("\\b("+PHW+")(\\/("+PHW+"))+\\b","g");
function hasPh(p){return /(^|[^a-z])(sb|sth|sb's|sth's|one's)([^a-z]|$)/i.test(p)}
function normAns(s,ph,self){
  s=String(s||"").toLowerCase().replace(/[’‘`]/g,"'").replace(/…|\.\.\./g," ");
  if(ph){
    s=s.replace(PHG," ").replace(/\bsomething('s)?\b/g,"sth$1").replace(/\b(somebody|someone)('s)?\b/g,"sb$2");
  }
  s=s.replace(/[^a-z0-9' ]+/g," ");
  if(ph){const re=new RegExp("(^| )(sth|sb|sb's|sth's|one's"+(self?"|yourself|oneself":"")+")(?= |$)","g");s=s.replace(re," ").replace(re," ")}
  return s.replace(/\s+/g," ").trim();
}
/* 'such a/an…' → 'such a…', 'such an…' (placeholder groups like sb/sth are handled by normAns) */
const PHW1=new RegExp("^("+PHW+")$","i");
function slashAlts(t){
  const re=/([a-z']+)((?:\/[a-z']+)+)/gi;let m;
  while((m=re.exec(t))){const opts=[m[1],...m[2].slice(1).split("/")];if(opts.some(o=>PHW1.test(o)))continue;
    return opts.flatMap(o=>slashAlts(t.slice(0,m.index)+o+t.slice(m.index+m[0].length))).slice(0,16)}
  return[t];
}
const SPELL_ALT={"per cent":["percent"],"any more":["anymore"],"all right":["alright"]};
function spellOk(answer,target){
  const ph=hasPh(target),self=(target.toLowerCase().match(PHG)||[]).some(g=>/yourself|oneself/.test(g)),a=normAns(answer,ph,self);if(!a)return false;
  const base=[target,target.replace(/\([^)]*\)/g," "),target.replace(/[()]/g,""),...(SPELL_ALT[target]||[])];
  if(/['’]/.test(target))base.push(...base.map(b=>b.replace(/['’]/g,"")));
  const ts=new Set();for(const b of base)for(const t of [b,...slashAlts(b)])for(const h of [t,t.replace(/-/g,"")])ts.add(normAns(h,ph,self));
  return ts.has(a);
}
function answer(choice){
  if(!qz||qz.phase!=="q"||loading||!DATA.length)return;const it=qz.items[qz.i],d=DATA[it.id];
  const ok=it.kind==="spell"?spellOk(choice,d.p):choice===it.id;
  qz.given=choice;qz.ans.push({id:it.id,kind:it.kind,ok});qz.phase="fb";bump("q",ok);
  if(!ok){
    if(known.has(d.p)){known.delete(d.p);saveKnown();if(!qz.unknown++)toast("Thẻ đã thuộc nhưng trả lời sai được đưa lại vào danh sách cần ôn.")}
    srs[d.p]=plan(srs[d.p],1);saveSrs();updateBadge();
  }
  if(ok&&it.kind!=="listen"&&it.kind!=="spell")speakId(it.id,null);
  renderQuiz();
}
function nextQuestion(){if(!qz||loading)return;stopAll();qz.i++;if(qz.i>=qz.items.length){qz.phase="done"}else{qz.phase="q";prepQuestion()}renderQuiz()}
$("qtypes").addEventListener("click",e=>{const b=e.target.closest("[data-qt]");if(!b)return;app.set("qtype",b.dataset.qt);if(!DATA.length||loading){renderQuizTypes();return}stopAll();startQuiz()});
$("qcard").addEventListener("click",e=>{
  const o=e.target.closest("[data-o]");if(o){answer(+o.dataset.o);return}
  const b=e.target.closest("[data-q]");if(!b||!DATA.length||loading)return;const a=b.dataset.q;
  if(a==="say"&&qz&&qz.items[qz.i])speakId(qz.items[qz.i].id,b);
  else if(a==="check"){const v=$("qInput").value;if(!v.trim()){$("qInput").focus();toast(`Gõ ${cfg.unit} bạn nghe được, hoặc bấm Không biết.`);return}answer(v)}
  else if(a==="skip")answer("");
  else if(a==="next")nextQuestion();
  else if(a==="new")startQuiz();
  else if(a==="retry")startQuiz(qz.ans.filter(x=>!x.ok).map(x=>x.id));
  else if(a==="review")setMode("review");
});
$("qcard").addEventListener("keydown",e=>{if(e.target.id==="qInput"&&e.key==="Enter"){e.preventDefault();if(e.target.value.trim())answer(e.target.value)}});
function quizKey(e){
  if(!qz||loading)return;const k=e.key.toLowerCase();
  if(qz.phase==="q"&&qz.opts&&/^[1-4]$/.test(e.key)){const o=qz.opts[+e.key-1];if(o!==undefined)answer(o)}
  else if(e.key==="Enter"&&qz.phase==="fb"){if(e.target.tagName!=="BUTTON"){e.preventDefault();nextQuestion()}}
  else if(k==="p")speakCurrent();
}

/* ---------- word list ---------- */
function lockScroll(on){document.body.style.overflow=on?"hidden":""}
const LS={rows:[],h:56,a:-1,b:-1};
function rowHTML(n,top){const d=DATA[deck[n]];
  return`<button class="row${n===idx&&mode==="cards"?" cur":""}" data-n="${n}" style="top:${top}px"><span class="no">${n+1}</span><span class="w"><span class="hw${d.p.length>23?" xl":d.p.length>17?" l":""}">${esc(d.p)}</span><span class="ipa2">${esc(d.ipa||"")}</span></span><span class="m">${esc(d.vi||"")}</span>${known.has(d.p)?'<span class="k" aria-label="đã thuộc">✓</span>':""}</button>`}
function drawList(f){
  const q=fold(f.trim()),lvl=filterLabel(st.level)+(st.only3000&&cfg.has3000?" · Oxford 3000":"");
  $("sheetTitle").textContent=`${lvl} · ${deck.length.toLocaleString("vi-VN")} ${cfg.unit}`;
  const rows=[];for(let n=0;n<deck.length;n++){if(q){const d=DATA[deck[n]];if(!fold(d.p).includes(q)&&!fold(d.vi).includes(q))continue}rows.push(n)}
  LS.rows=rows;LS.a=LS.b=-1;const L=$("list");
  if(!rows.length){L.innerHTML=`<p class="list-empty">Không có ${cfg.unit} nào khớp.</p>`;return}
  L.innerHTML=`<div class="vlist">${rowHTML(rows[0],0)}</div>`;
  const r0=L.querySelector(".row");LS.h=r0.getBoundingClientRect().height||56;
  L.firstChild.style.height=rows.length*LS.h+"px";paintList();
}
function paintList(){
  const L=$("list"),box=L.firstChild;if(!box||!box.classList||!box.classList.contains("vlist"))return;
  const h=LS.h,a=Math.max(0,Math.floor(L.scrollTop/h)-15),b=Math.min(LS.rows.length,Math.ceil((L.scrollTop+(L.clientHeight||innerHeight))/h)+15);
  if(a===LS.a&&b===LS.b)return;LS.a=a;LS.b=b;
  const fe=document.activeElement,fn=fe&&fe.classList&&fe.classList.contains("row")&&box.contains(fe)?fe.dataset.n:null;
  let s="";for(let k=a;k<b;k++)s+=rowHTML(LS.rows[k],k*h);box.innerHTML=s;
  if(fn!=null){const r=box.querySelector(`.row[data-n="${fn}"]`);if(r)r.focus({preventScroll:true})}
  /* shrink the few headwords that still overflow a narrow screen */
  const over=[...box.querySelectorAll(".hw")].filter(x=>x.scrollWidth>x.clientWidth);
  over.forEach(x=>x.parentNode.classList.add("tight"));
  over.map(x=>[x,x.clientWidth/x.scrollWidth,parseFloat(getComputedStyle(x).fontSize)]).forEach(([x,r,f])=>{if(r<1)x.style.fontSize=Math.max(11,Math.floor(f*r*10)/10)+"px"});
}
let lsRaf=0;$("list").addEventListener("scroll",()=>{if(!lsRaf)lsRaf=requestAnimationFrame(()=>{lsRaf=0;paintList()})},{passive:true});
function openList(){
  if(!DATA.length)return;stopAll();dropActToast();
  $("sheet").hidden=false;lockScroll(true);$("listFilter").value="";drawList("");
  const L=$("list"),k=mode==="cards"?LS.rows.indexOf(idx):-1;
  L.scrollTop=k>=0?Math.max(0,k*LS.h-(L.clientHeight-LS.h)/2):0;paintList();
}
function closeList(){$("sheet").hidden=true;lockScroll(false)}
$("listBtn").onclick=openList;$("sheetClose").onclick=closeList;
let lt;$("listFilter").addEventListener("input",e=>{clearTimeout(lt);lt=setTimeout(()=>{drawList(e.target.value);$("list").scrollTop=0;paintList()},120)});
$("list").addEventListener("click",e=>{const r=e.target.closest(".row");if(!r)return;const n=+r.dataset.n;closeList();if(mode!=="cards")setMode("cards");idx=n;render(true)});

/* ---------- dictionary: Anh → Việt (Wiktionary tiếng Việt), Việt → Anh (Wiktionary tiếng Anh), plus the Oxford cards ---------- */
const DPOS={noun:"danh từ",verb:"động từ",adj:"tính từ",adv:"phó từ",prep:"giới từ",conj:"liên từ",pron:"đại từ",intj:"thán từ",phrase:"cụm từ",
  det:"từ hạn định",num:"số từ",particle:"tiểu từ",classifier:"loại từ",prep_phrase:"cụm giới từ",abbrev:"viết tắt",suffix:"hậu tố",prefix:"tiền tố",
  proverb:"tục ngữ",article:"mạo từ",name:"tên riêng"};
const DSHARDS="abcdefghijklmnopqrstuvwxyz0".split("");
const dsh={};
function dkey(f){const c=f.charAt(0);return c>="a"&&c<="z"?c:"0"}
function dnorm(s){return fold(s).replace(/[’`]/g,"'").replace(/\s+/g," ").trim()}
function loadShard(dir,k){const id=dir+"/"+k;
  return dsh[id]||(dsh[id]=fetch(`dict/${id}.json`).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
    .then(rows=>({rows,keys:rows.map(r=>dnorm(r[0]))})).catch(e=>{delete dsh[id];throw e}))}
/* the Oxford cards, indexed both ways */
let OX=null;
function oxIndex(){
  if(OX||!window.WORDS||!window.PHRASES)return OX;
  const en=[],map=new Map(),vi=new Map();
  for(const k of ["w5","phr"])DECKS[k].data().forEach((d,si)=>{
    const ref={src:k,si},key=dnorm(d.p.replace(/\([^)]*\)|…/g," "));en.push([key,ref]);
    const m=map.get(key)||[];m.push(ref);map.set(key,m);
    for(let t of String(d.vi||"").split(/[,;/]|\s+hoặc\s+/)){t=t.replace(/\([^)]*\)/g," ").replace(/\s+/g," ").trim();
      if(!t||t.length>40)continue;const x=t.toLowerCase().normalize("NFC"),e=vi.get(x)||{w:t,f:dnorm(t),refs:[]};if(!e.refs.some(r=>r.src===k&&r.si===si))e.refs.push(ref);vi.set(x,e)}});
  return OX={en,map,vi};
}
function oxCard(r){return DECKS[r.src].data()[r.si]}
let dDir="en",dHome="en",dTok=0,dView=null,dQT,dQP=false,dAuto=false,dPin=false,dScroll=0;
function dhist(){const h=app.get("dhist",[]);return Array.isArray(h)?h.filter(x=>Array.isArray(x)&&(x[0]==="en"||x[0]==="vi")&&typeof x[1]==="string"):[]}
function noteHist(dir,w){const h=dhist().filter(x=>!(x[0]===dir&&x[1]===w));h.unshift([dir,w]);app.set("dhist",h.slice(0,30))}
/* entries whose key starts with q: [{w,ipa,senses,refs}], best first */
function dq(q,dir){return dnorm(dir==="en"?q.replace(/\([^)]*\)|…/g," "):q)}
/* res.miss: the letter's data could not be loaded (offline before it was saved) */
async function dsearch(q,dir){
  const f=dq(q,dir);if(!f)return[];
  const ox=oxIndex(),qt=q.trim(),lo=qt.toLowerCase(),out=new Map();
  let S=null,miss=false;try{S=await loadShard(dir,dkey(f))}catch(e){if(!ox)throw e;miss=true}
  if(S){let a=0,b=S.keys.length;while(a<b){const m=(a+b)>>1;if(S.keys[m]<f)a=m+1;else b=m}
    for(let i=a;i<S.keys.length&&i<a+400&&S.keys[i].startsWith(f);i++){const r=S.rows[i];
      if(!out.has(r[0]))out.set(r[0],{w:r[0],ipa:r[1],senses:r[2],refs:[]})}}
  const ci=w=>{w=w.toLowerCase();for(const x of out.values())if(x.w.toLowerCase()===w)return x};
  if(ox){
    if(dir==="en"){for(const [key,ref] of ox.en)if(key.startsWith(f)){const d=oxCard(ref);
        const e=out.get(d.p)||ci(d.p)||[...out.values()].find(x=>dq(x.w,"en")===key)||{w:d.p,ipa:d.ipa||"",senses:[],refs:[]};if(d.ipa&&!e.oi){e.ipa=d.ipa;e.oi=1}
        if(!e.refs.some(r=>r.src===ref.src&&r.si===ref.si))e.refs.push(ref);out.set(e.w,e)}}
    else for(const v of ox.vi.values())if(v.f.startsWith(f)){const e=out.get(v.w)||ci(v.w)||{w:v.w,ipa:"",senses:[],refs:[]};
        for(const r of v.refs)if(!e.refs.some(x=>x.src===r.src&&x.si===r.si))e.refs.push(r);out.set(e.w,e)}
  }
  const rank=e=>{const n=dq(e.w,dir),l=e.w.toLowerCase();
    return[n===f?(e.w===qt?0:l===lo?1:2):(l.startsWith(lo)?3:4),e.refs.length?0:1,n.split(" ").length,n.length,n]};
  const res=[...out.values()].map(e=>[rank(e),e]).sort((x,y)=>{for(let i=0;i<5;i++)if(x[0][i]!==y[0][i])return x[0][i]<y[0][i]?-1:1;return 0}).slice(0,60).map(x=>x[1]);
  res.miss=miss;return res;
}
function setDDir(d,auto){dDir=d;dAuto=!!auto;if(!auto){dHome=d;app.set("ddir",d)}document.querySelectorAll("#dictDir .chip").forEach(b=>b.setAttribute("aria-pressed",b.dataset.dir===d));
  $("dictQ").placeholder=d==="en"?"gõ từ tiếng Anh…":"gõ từ tiếng Việt (có dấu hoặc không)…"}
function openDict(){
  stopAll();dropActToast();$("dictSheet").hidden=false;lockScroll(true);dPin=false;dScroll=0;setDDir(app.get("ddir","en")==="vi"?"vi":"en");
  dView=null;$("dictBack").hidden=true;$("dictTitle").textContent="Từ điển";dlist();
  Promise.all([DECKS.phr.load(),DECKS.w5.load()]).then(()=>{oxIndex();if(!$("dictSheet").hidden&&!dView)dlist()}).catch(()=>{});
  setTimeout(()=>{try{$("dictQ").focus({preventScroll:true})}catch(e){}},50);
}
function closeDict(){if($("dictSheet").hidden)return;stopAll();clearTimeout(dQT);dQP=false;$("dictSheet").hidden=true;lockScroll(!$("statsSheet").hidden||!$("sheet").hidden)}
const VIRE=/[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
function gloss1(e,dir){if(e.senses.length)return e.senses[0][1].slice(0,3).join("; ");
  return e.refs.map(r=>dir==="en"?oxCard(r).vi:oxCard(r).p).filter((x,i,a)=>a.indexOf(x)===i).slice(0,6).join(", ")}
function drow(e,dir){return`<button class="drow" data-w="${esc(e.w)}" data-dir="${dir}"><span class="dw"><b>${esc(e.w)}</b>${e.ipa?`<span class="ipa2">${esc(e.ipa)}</span>`:""}${e.refs.length&&dir==="en"?'<span class="oxtag">Oxford</span>':""}</span><span class="g">${esc(gloss1(e,dir))}</span></button>`}
async function dlist(){
  const q=$("dictQ").value.trim(),B=$("dictBody"),tok=++dTok;
  if(!q){dPin=false;if(dAuto)setDDir(dHome);const h=dhist();
    B.innerHTML=(h.length?`<div class="dsec"><h4>Tra gần đây</h4><div class="dlinks">${h.map(([d,w])=>`<button class="chip" data-w="${esc(w)}" data-dir="${d}">${esc(w)}</button>`).join("")}</div><button class="linkbtn" data-act="clear-hist">Xóa lịch sử</button></div>`:"")
      +`<p class="note dhelp">Gõ một từ để tra. Kết quả hiện ngay khi gõ; gõ tiếng Việt có dấu thì tự chuyển sang Việt → Anh. Từ có trong Oxford 5000 hay Phrase List được đánh dấu Oxford, có bản ghi gốc và nút mở thẻ.</p>`+dsrcHTML();return}
  const vi=VIRE.test(q);if(!vi)dPin=false;
  if(vi&&dDir==="en"&&!dPin)setDDir("vi",true);else if(dAuto&&(!vi||dPin))setDDir(dHome);
  B.innerHTML='<p class="list-empty">Đang tra…</p>';
  let res=[],dir=dDir,note="",miss=false;
  try{res=await dsearch(q,dir);miss=!!res.miss}catch(e){miss=true}
  if(!res.length&&!miss){const o=dir==="en"?"vi":"en";let r2=[];try{r2=await dsearch(q,o)}catch(e){r2.miss=true}
    if(r2.length){res=r2;dir=o;note=`Không thấy trong ${dDir==="en"?"Anh → Việt":"Việt → Anh"}. Kết quả ${o==="en"?"Anh → Việt":"Việt → Anh"}:`}miss=!!r2.miss}
  if(tok!==dTok)return;
  const net=miss?`<p class="${res.length?"note dnet":"list-empty"}">Không tải được dữ liệu từ điển cho chữ này. Kiểm tra mạng rồi thử lại${res.length?"; dưới đây chỉ là từ có trong Oxford":""}.</p>`:"";
  B.innerHTML=net+(res.length?(note?`<p class="note">${esc(note)}</p>`:"")+res.map(e=>drow(e,dir)).join(""):(net?"":`<p class="list-empty">Không tìm thấy “${esc(q)}”.</p>`));
  B.scrollTop=0;
}
async function dshow(w,dir){
  const tok=++dTok,B=$("dictBody");let e=null,miss=false;
  try{const R=await dsearch(w,dir);miss=!!R.miss;e=R.find(x=>x.w===w)||R.find(x=>x.w.toLowerCase()===w.toLowerCase())}catch(err){miss=true}
  if(tok!==dTok)return;
  const NET="Không tải được dữ liệu từ điển cho chữ này. Kiểm tra mạng rồi thử lại";
  if(!e){dView={w,dir};$("dictBack").hidden=false;B.innerHTML=`<p class="list-empty">${miss?NET+".":`Không tìm thấy “${esc(w)}”.`}</p>`;return}
  dView={w:e.w,dir};noteHist(dir,e.w);$("dictBack").hidden=false;$("dictTitle").textContent=dir==="en"?"Anh → Việt":"Việt → Anh";
  const ox=dir==="en"?e.refs:[],ref=ox[0];
  let h=(miss?`<p class="note dnet">${NET}; dưới đây chỉ là phần có trong Oxford.</p>`:"")+`<div class="dhead"><h2 lang="${dir}">${esc(e.w)}</h2>${e.ipa?`<span class="ipa">${esc(e.ipa)}</span>`:""}${dir==="en"?`<button class="speak" id="dSpeak" aria-label="Phát âm">${SPK}</button>`:""}</div>`;
  for(const r of ox){const d=oxCard(r),inMine=isMine(r.src,d.p);
    h+=`<div class="oxbox"><div class="oxh"><span class="lv" style="--lvc:${LV_COLOR[d.lv]}">${d.lv.toUpperCase()}</span><span>${esc(DECKS[r.src].name)}</span>${d.pos?`<i>${esc(d.pos)}</i>`:""}</div>
      <div class="dvi">${esc(d.vi||"")}</div>${d.ex?`<div class="dex">${highlight(d.ex,d.p)}</div><div class="dexvi">${esc(d.exvi||"")}</div>`:""}
      <div class="acts"><button class="btn" data-open="${r.src}:${r.si}">Mở thẻ</button><button class="btn" data-star="${r.src}:${r.si}">${inMine?"★ Trong danh sách":"☆ Thêm vào danh sách"}</button></div></div>`}
  if(e.senses.length)h+=`<div class="dsec">${ox.length?"<h4>Nghĩa khác (Wiktionary)</h4>":""}${e.senses.map(([p,g])=>`<div class="dpos"><i>${esc(DPOS[p]||p)}</i><ol>${g.map(x=>`<li>${esc(x)}</li>`).join("")}</ol></div>`).join("")}</div>`;
  if(dir==="vi"&&e.refs.length)h+=`<div class="dsec"><h4>Từ tiếng Anh trong Oxford</h4><div class="dlinks">${e.refs.slice(0,40).map(r=>{const d=oxCard(r);
      return`<button class="chip" data-w="${esc(d.p)}" data-dir="en" title="${esc(d.vi||"")}">${esc(d.p)}</button>`}).join("")}</div></div>`;
  h+=dsrcHTML();B.innerHTML=h;B.scrollTop=0;
  const sp=$("dSpeak");if(sp)sp.onclick=()=>{stopAll();const tk=speakToken;
    if(!ref){tts(e.w,sp);return}
    sp.classList.add("playing");DECKS[ref.src].audio(ref.si).then(a=>{if(tk!==speakToken){sp.classList.remove("playing");return}
      if(!a){sp.classList.remove("playing");tts(e.w,sp);return}
      player=new Audio("data:audio/mpeg;base64,"+a);player.onended=player.onerror=()=>sp.classList.remove("playing");
      player.play().catch(()=>{sp.classList.remove("playing");if(tk===speakToken)tts(e.w,sp)})}).catch(()=>{sp.classList.remove("playing");if(tk===speakToken)tts(e.w,sp)})};
}
function dsrcHTML(){return`<p class="dsrc">Dữ liệu: <a href="https://vi.wiktionary.org/" target="_blank" rel="noopener">Wiktionary tiếng Việt</a> (Anh → Việt) và <a href="https://en.wiktionary.org/" target="_blank" rel="noopener">Wiktionary tiếng Anh</a> (Việt → Anh), giấy phép CC BY-SA, trích xuất bởi kaikki.org; thẻ Oxford từ Oxford Learner's Dictionaries.
  <br><button class="linkbtn" data-act="dl-dict">Tải toàn bộ từ điển để tra khi không có mạng (khoảng 14 MB)</button><span id="dlProg"></span></p>`}
function dback(){dView=null;dTok++;$("dictBack").hidden=true;$("dictTitle").textContent="Từ điển";const y=dScroll;dlist().then(()=>{if(!dView)$("dictBody").scrollTop=y})}
async function openCardRef(src,si){
  closeDict();
  if(deckKey!==src)await openDeck(src);
  if(deckKey!==src||loading||!DATA.length)return;
  if(mode!=="cards")setMode("cards");
  if(query){query="";$("search").value=""}
  if(!inFilter(si)){st.level="all";store.set("level","all");if(st.only3000){st.only3000=false;store.set("only3000",false);$("only3000").setAttribute("aria-pressed","false")}renderLevels()}
  gen++;buildDeck(si);render(true);
}
async function dlAll(btn){
  btn.disabled=true;let n=0;const all=[];for(const d of ["en","vi"])for(const k of DSHARDS)all.push([d,k]);
  const P=$("dlProg");
  let bad=0;
  let C=null;try{if("caches" in window)C=await caches.open("hta-dict-1")}catch(e){} /* = DICT in sw.js */
  for(const [d,k] of all){const u=`dict/${d}/${k}.json`;
    try{if(C){if(!await C.match(u,{ignoreSearch:true}))await C.add(u)}else{const r=await fetch(u);if(!r.ok)throw new Error(r.status);await r.arrayBuffer()}}catch(e){bad++}
    n++;if(P)P.textContent=` ${Math.round(n/all.length*100)}%`}
  let sw=false;try{sw=!!(C&&navigator.serviceWorker&&(navigator.serviceWorker.controller||await navigator.serviceWorker.getRegistration()))}catch(e){}
  if(P)P.textContent=bad?` — còn ${bad} phần chưa tải được. Kiểm tra mạng rồi bấm lại để tải tiếp.`
    :sw?" — xong, đã lưu để tra khi không có mạng.":" — đã tải. Mở lại app rồi bấm lại một lần nữa để lưu cho lúc không có mạng.";
  btn.disabled=false;
}
$("dictBtn").onclick=openDict;$("dictClose").onclick=closeDict;$("dictBack").onclick=dback;
document.querySelectorAll("#dictDir .chip").forEach(b=>b.onclick=()=>{dPin=true;dScroll=0;setDDir(b.dataset.dir);if(dView)dback();else dlist();$("dictQ").focus()});
function dqRun(){dQP=false;dScroll=0;if(dView){dView=null;$("dictBack").hidden=true;$("dictTitle").textContent="Từ điển"}return dlist()}
$("dictQ").addEventListener("input",()=>{clearTimeout(dQT);dQP=true;dQT=setTimeout(dqRun,120)});
$("dictQ").addEventListener("keydown",async e=>{if(e.key!=="Enter")return;e.preventDefault();
  if(dQP){clearTimeout(dQT);await dqRun()}if(dView)return;const r=$("dictBody").querySelector(".drow");if(r)r.click()});
$("dictBody").addEventListener("click",e=>{
  const w=e.target.closest("[data-w]");if(w){const d=w.dataset.dir;if(!dView)dScroll=$("dictBody").scrollTop;if(d!==dDir)setDDir(d,true);dshow(w.dataset.w,d);return}
  const o=e.target.closest("[data-open]");if(o){const [s,i]=o.dataset.open.split(":");openCardRef(s,+i);return}
  const s=e.target.closest("[data-star]");if(s){const [k,i]=s.dataset.star.split(":");openLists(true,[k,DECKS[k].data()[+i].p]);return}
  const a=e.target.closest("[data-act]");if(!a)return;
  if(a.dataset.act==="clear-hist"){app.set("dhist",[]);dlist()}else if(a.dataset.act==="dl-dict")dlAll(a);
});

/* ---------- report a wrong card ---------- */
let reportFor=null;
function openReport(){
  if(sliding||loading)return;const id=curId();if(id<0)return;const p=DATA[id].p,f=flags[p]||{t:[],n:""};
  dropActToast();reportFor=p;$("reportWord").textContent=`${cfg.name} · ${p}`;
  document.querySelectorAll("#reportChecks input").forEach(i=>i.checked=f.t.includes(i.value));
  $("reportNote").value=f.n||"";$("reportDel").hidden=!flags[p];$("reportDlg").hidden=false;lockScroll(true);
}
function closeReport(){$("reportDlg").hidden=true;reportFor=null;lockScroll(!$("statsSheet").hidden||!$("sheet").hidden||!$("dictSheet").hidden)}
["fFlag","bFlag"].forEach(id=>$(id).onclick=e=>{e.stopPropagation();openReport()});
$("reportCancel").onclick=closeReport;
let downOnBackdrop=false;
$("reportDlg").addEventListener("pointerdown",e=>{downOnBackdrop=e.target===$("reportDlg")});
$("reportDlg").addEventListener("click",e=>{if(e.target===$("reportDlg")&&downOnBackdrop)closeReport()});
$("reportSave").onclick=()=>{
  if(!reportFor)return;const t=[...document.querySelectorAll("#reportChecks input:checked")].map(i=>i.value),n=$("reportNote").value.trim();
  if(!t.length&&!n){toast("Chọn ít nhất một mục sai hoặc viết ghi chú.");return}
  const prev=flags[reportFor];flags[reportFor]={t,n,d:today()};
  if(!saveFlags()){if(prev)flags[reportFor]=prev;else delete flags[reportFor];return}
  closeReport();render(false);toast("Đã lưu báo cáo. Xem danh sách trong mục Tiến độ.");
};
$("reportDel").onclick=()=>{if(!reportFor)return;delete flags[reportFor];saveFlags();closeReport();render(false);toast("Đã bỏ báo cáo")};
function allReports(){
  const out=[];for(const k in DECKS){const f=k===dataKey?flags:mkStore(DECKS[k].prefix).get("flags",{});
    for(const p in f)out.push({k,p,...f[p]})}
  return out.sort((a,b)=>(b.d||0)-(a.d||0));
}
function reportText(){
  const R=allReports();if(!R.length)return"";
  return `Báo thẻ sai — Học Tiếng Anh (${dayShort(today())}, ${R.length} thẻ)\n`+R.map(r=>`• [${DECKS[r.k].name}] ${r.p}: ${r.t.map(x=>REPORT_TYPES[x]||x).join(", ")||"(không chọn mục)"}${r.n?` — ${r.n}`:""}`).join("\n");
}

/* ---------- progress sheet: streak, chart, totals, settings, backup, reports ---------- */
function deckTotals(k){
  const mine=k===dataKey,s=mine?store:mkStore(DECKS[k].prefix),kn=mine?known:new Set(s.get("known",[])),rs=mine?srs:s.get("srs",{});
  const total=(DECKS[k].data()||[]).length||DECKS[k].total,t=today();
  let learning=0,due=0,tom=0;for(const p in rs){if(kn.has(p))continue;learning++;if(rs[p][0]<=t)due++;else if(rs[p][0]===t+1)tom++}
  return{total,known:kn.size,learning,fresh:Math.max(0,total-kn.size-learning),due,tom};
}
function reportsHTML(){const R=allReports();clearArm=0;return`<h3>Báo thẻ sai (${R.length})</h3>
    ${R.length?`<ul class="rlist">${R.map(r=>`<li><div><b>${esc(r.p)}</b> <small>${esc(DECKS[r.k].name)} · ${esc(r.t.map(x=>REPORT_TYPES[x]||x).join(", ")||"Ghi chú")}${r.n?` — ${esc(r.n)}`:""}</small></div><button class="linkbtn" data-act="del-report" data-k="${r.k}" data-p="${esc(r.p)}">Xóa</button></li>`).join("")}</ul>
      <div class="acts" style="justify-content:flex-start"><button class="btn primary" data-act="copy-reports">Sao chép danh sách</button><button class="btn danger" data-act="clear-reports" id="clearReports">Xóa hết</button></div>
      <textarea class="code" id="reportOut" readonly hidden aria-label="Danh sách báo cáo"></textarea>
      <p class="note">Dán danh sách này vào cuộc trò chuyện với Claude để sửa các thẻ sai.</p>`
    :`<p class="note">Chưa có thẻ nào bị báo sai. Khi thấy IPA, nghĩa hay ví dụ chưa đúng, bấm biểu tượng lá cờ ở góc trên bên phải thẻ.</p>`}`}
function drawStats(){
  const t=today(),L=app.get("log",{}),a=L[t]||[0,0,0,0],s=streak(),per=app.get("newPerDay",10);
  restoreArm=clearArm=0;
  const days=[...Array(14)].map((_,n)=>t-13+n),vals=days.map(d=>{const x=L[d];return x?x[0]+x[2]:0}),top=Math.max(0,...vals),max=Math.max(1,top);
  const bars=days.map((d,n)=>`<button class="col${d===t?" today":""}" data-n="${n}" aria-label="${dayLong(d)}: ${vals[n]} lượt ôn và kiểm tra"><div class="cbar" style="height:${vals[n]?Math.max(3,vals[n]/max*100):0}%"></div></button>`).join("");
  const xl=days.map((d,n)=>`<span>${n===0||n===7?dayShort(d):d===t?"Hôm nay":""}</span>`).join("");
  const tots=Object.keys(DECKS).map(k=>[k,deckTotals(k)]);
  const rows=tots.map(([k,x])=>`<tr><td>${DECKS[k].short}</td><td>${x.fresh}</td><td>${x.learning}</td><td>${x.known}</td><td>${x.due}</td></tr>`).join("");
  const tomLine=tots.map(([k,x])=>`${x.tom} thẻ ${DECKS[k].short}`).join(", ");
  $("statsBody").innerHTML=`
  <section class="sec"><h3>Hôm nay</h3>
    <div class="hero">
      <div class="stat"><div class="big">${s}</div><div class="lbl">ngày học liên tiếp</div></div>
      <div class="stat"><div class="big">${a[0]}</div><div class="lbl">lượt ôn thẻ</div></div>
      <div class="stat"><div class="big">${a[1]}</div><div class="lbl">thẻ mới</div></div>
      <div class="stat"><div class="big">${a[3]}<small style="font-size:22px;color:var(--muted)">/${a[2]}</small></div><div class="lbl">câu kiểm tra đúng</div></div>
    </div>
    ${s===0?'<p class="note">Ôn hoặc kiểm tra ít nhất một thẻ mỗi ngày để giữ chuỗi ngày học.</p>':""}
  </section>
  <section class="sec"><h3>Số lượt ôn và kiểm tra, 14 ngày gần đây</h3>
    <div class="chartwrap" id="chartwrap"><div class="chart-max">${top?`Cao nhất: ${top} lượt/ngày`:"Chưa có lượt nào trong 14 ngày qua"}</div><div class="chart" id="chart">${bars}</div><div class="chart-x">${xl}</div></div>
  </section>
  <section class="sec"><h3>Từng bộ thẻ</h3>
    <div class="tblwrap"><table class="dtable"><thead><tr><th>Bộ</th><th>Mới</th><th>Đang học</th><th>Đã thuộc</th><th>Đến hạn</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">“Đến hạn” là thẻ đã học tới ngày ôn, tính mọi mức A1–C1, chưa gồm thẻ mới mỗi ngày. Ngày mai đến hạn: ${tomLine}.</p>
  </section>
  <section class="sec"><h3>Cài đặt</h3>
    <div class="setrow"><div>Thẻ mới mỗi ngày<div class="note">Số thẻ chưa học được thêm vào bài ôn mỗi ngày, cho mỗi bộ thẻ.</div></div>
      <div class="stepper"><button data-act="npd-" aria-label="Bớt 5 thẻ">−</button><output id="npd">${per}</output><button data-act="npd+" aria-label="Thêm 5 thẻ">+</button></div></div>
  </section>
  <section class="sec"><h3>Sao lưu tiến độ</h3>
    <p class="note">Tiến độ chỉ lưu trên máy và trình duyệt này. App trên iPhone và trang trên máy tính không dùng chung dữ liệu. Sao lưu để chuyển sang máy khác hoặc phòng khi xóa app.</p>
    <div class="acts" style="justify-content:flex-start"><button class="btn primary" data-act="copy-backup">Sao chép mã sao lưu</button><button class="btn" data-act="file-backup">Tải file sao lưu</button></div>
    <textarea class="code" id="backupOut" readonly hidden aria-label="Mã sao lưu"></textarea>
    <label class="field" for="backupIn" style="flex:none"><span>Khôi phục</span></label>
    <textarea class="code" id="backupIn" placeholder="Dán mã sao lưu vào đây, hoặc chọn file sao lưu" aria-label="Dán mã sao lưu"></textarea>
    <div class="acts" style="justify-content:flex-start"><span class="btn filebtn">Chọn file…<input type="file" id="backupFile" accept=".json,application/json,text/plain" aria-label="Chọn file sao lưu"></span><button class="btn danger" data-act="restore" id="restoreBtn">Khôi phục</button></div>
  </section>
  <section class="sec" id="reportSec">${reportsHTML()}</section>`;
  $("backupFile").onchange=e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{$("backupIn").value=String(r.result||"");toast("Đã đọc file. Bấm Khôi phục để dùng bản sao lưu này.")};r.readAsText(f)};
  const chart=$("chart"),wrap=$("chartwrap");
  const showTip=col=>{let tip=wrap.querySelector(".tip");if(!tip){tip=document.createElement("div");tip.className="tip";wrap.appendChild(tip)}
    const n=+col.dataset.n,d=days[n],x=L[d]||[0,0,0,0];tip.textContent=`${dayLong(d)}: ${x[0]} lượt ôn · ${x[2]} câu kiểm tra`;
    const h=tip.offsetWidth/2;tip.style.left=Math.min(Math.max(col.offsetLeft+col.offsetWidth/2,h),wrap.clientWidth-h)+"px";tip.style.bottom=`calc(100% - ${chart.offsetTop}px + 6px)`};
  const hideTip=()=>{const tip=wrap.querySelector(".tip");if(tip)tip.remove()};
  chart.querySelectorAll(".col").forEach(col=>{col.onfocus=col.onclick=()=>showTip(col);col.onpointerenter=e=>{if(e.pointerType==="mouse")showTip(col)}});
  chart.onpointerleave=e=>{if(e.pointerType==="mouse")hideTip()};
  chart.onfocusout=e=>{if(!chart.contains(e.relatedTarget))hideTip()};
  $("statsBody").onpointerdown=e=>{if(!chart.contains(e.target))hideTip()};
}
function openStats(){stopAll();dropActToast();drawStats();$("statsSheet").hidden=false;$("statsBody").scrollTop=0;lockScroll(true);
  for(const k in DECKS)if(!DECKS[k].data()&&Object.keys(mkStore(DECKS[k].prefix).get("flags",{})).length)
    DECKS[k].load().then(()=>{const r=$("reportSec");if(migrateDeck(k)&&r&&!$("statsSheet").hidden)r.innerHTML=reportsHTML()}).catch(()=>{})}
function closeStats(){$("statsSheet").hidden=true;lockScroll(false)}
$("statBtn").onclick=openStats;$("statsClose").onclick=closeStats;

function backupCode(){
  const data={};try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^(opl|ox5|tp|my|app)\./.test(k))data[k]=localStorage.getItem(k)}}catch(e){}
  return JSON.stringify({app:"hoc-tieng-anh",v:2,at:new Date().toISOString(),data});
}
function copyText(text,ta,okMsg){
  ta.value=text;ta.hidden=false;
  const fallback=()=>{ta.focus();ta.select();let ok=false;try{ok=document.execCommand("copy")}catch(e){}
    toast(ok?okMsg:"Hãy chọn và sao chép đoạn mã bên dưới.")};
  try{navigator.clipboard.writeText(text).then(()=>toast(okMsg),fallback)}catch(e){fallback()}
}
let restoreArm=0,clearArm=0;
$("statsBody").addEventListener("click",e=>{
  const b=e.target.closest("[data-act]");if(!b)return;const a=b.dataset.act;
  if(a==="npd-"||a==="npd+"){const v=Math.max(0,Math.min(50,app.get("newPerDay",10)+(a==="npd+"?5:-5)));persist(app,"newPerDay",v);$("npd").textContent=v;
    if(DATA.length&&!loading){if(mode==="review")startReview();render(true)}}
  else if(a==="copy-backup")copyText(backupCode(),$("backupOut"),"Đã sao chép mã sao lưu. Hãy dán vào Ghi chú hoặc tin nhắn để cất giữ.");
  else if(a==="file-backup"){const code=backupCode(),d=dayDate(today());
    try{const url=URL.createObjectURL(new Blob([code],{type:"application/json"}));const l=document.createElement("a");l.href=url;
      l.download=`hoc-tieng-anh-${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}-${String(d.getUTCDate()).padStart(2,"0")}.json`;
      document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}catch(err){}
    $("backupOut").value=code;$("backupOut").hidden=false;toast("Đang tải file. Nếu không thấy file, hãy dùng nút Sao chép.")}
  else if(a==="restore"){
    const text=$("backupIn").value.trim();if(!text){toast("Dán mã sao lưu hoặc chọn file trước.");return}
    let o;try{o=JSON.parse(text)}catch(err){toast("Mã sao lưu không đọc được. Hãy dán lại toàn bộ đoạn mã.");return}
    if(!o||o.app!=="hoc-tieng-anh"||!o.data||typeof o.data!=="object"){toast("Đây không phải mã sao lưu của app Học Tiếng Anh.");return}
    if(Date.now()-restoreArm>6000){restoreArm=Date.now();b.textContent="Bấm lần nữa để thay toàn bộ tiến độ";setTimeout(()=>{if(b.isConnected)b.textContent="Khôi phục"},6000);return}
    const snap={},mine=k=>/^(opl|ox5|tp|my|app)\./.test(k);
    try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(mine(k))snap[k]=localStorage.getItem(k)}}catch(err){toast("Không đọc được dữ liệu trên máy.");return}
    try{Object.keys(snap).forEach(k=>localStorage.removeItem(k));
      for(const k in o.data)if(mine(k)&&typeof o.data[k]==="string")localStorage.setItem(k,o.data[k]);
    }catch(err){
      try{const now=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(mine(k))now.push(k)}now.forEach(k=>localStorage.removeItem(k))}catch(_){}
      for(const k in snap)try{localStorage.setItem(k,snap[k])}catch(_){}
      toast("Máy không đủ chỗ để khôi phục. Tiến độ cũ vẫn được giữ nguyên.");return}
    toast("Đã khôi phục tiến độ.");setTimeout(()=>location.reload(),600);
  }
  else if(a==="copy-reports")copyText(reportText(),$("reportOut"),"Đã sao chép danh sách thẻ sai.");
  else if(a==="del-report"){const k=b.dataset.k,p=b.dataset.p;if(k===dataKey){delete flags[p];saveFlags()}else{const s=mkStore(DECKS[k].prefix),f=s.get("flags",{});delete f[p];s.set("flags",f)}if(cfg&&cfg.view&&DATA.length)loadProgress();drawStats();render(false)}
  else if(a==="clear-reports"){
    if(Date.now()-clearArm>6000){clearArm=Date.now();b.textContent="Bấm lần nữa để xóa hết";setTimeout(()=>{if(b.isConnected)b.textContent="Xóa hết"},6000);return}
    for(const k in DECKS)mkStore(DECKS[k].prefix).set("flags",{});flags={};if(cfg&&cfg.view&&DATA.length)loadProgress();drawStats();render(false);toast("Đã xóa danh sách báo cáo");
  }
});

/* ---------- start ---------- */
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
fillVoices();updateStreak();
function dayCheck(){
  if(!DATA.length||loading)return;updateStreak();
  if(today()!==sessionDay){sessionDay=today();if(mode==="review"){startReview();render(true)}else if(mode!=="quiz")render(false)}
  updateBadge();renderProgress();
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")dayCheck()});
setInterval(()=>{if(document.visibilityState==="visible"&&today()!==sessionDay)dayCheck()},60000);
openDeck(TABS[app.get("deck","phr")]?app.get("deck","phr"):"phr");
