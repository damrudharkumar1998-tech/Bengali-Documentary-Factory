const DB_NAME = "bdf-local-workspace";
const DB_VERSION = 1;
const STORE_NAME = "handles";
const FOLDERS = ["story", "research", "script", "narration", "visuals", "scenes", "subtitles", "exports"];
let rootHandle = null;
let projects = [];
let activeProject = null;
let activeDocument = "story";
let researchSources = [];
let evidenceRecords = [];
let researchQuestions = [];
let timelineEvents = [];
let productionScenes = [];
let sceneDrafts = [];
let editingSceneId = null;
const DOCUMENTS = {
  story: { folder: "story", file: "story-brief.md", eyebrow: "STORY DEVELOPMENT", title: "Story brief", hint: "Define the documentary promise before investing in deep research or scripting.", starter: "# Story brief\n\n## Working title\n\n## One-sentence premise\n\n## Why this story, why now?\n\n## Audience\n\n## Central question\n\n## Point of view and narrative angle\n\n## Main characters, communities or institutions\n\n## What the audience should understand or feel\n\n## Scope and boundaries\n\n## Open questions and assumptions\n\n## Greenlight decision\n- What must be true for this story to be worth producing?\n" },
  research: { folder: "research", file: "research.md", eyebrow: "RESEARCH", title: "Research brief", hint: "Collect facts, sources, key dates and unanswered questions for this story.", starter: "# Research brief\n\n## Central question\n\n## Key facts and timeline\n\n## Sources\n\n## Open questions\n" },
  script: { folder: "script", file: "script.md", eyebrow: "SCRIPT", title: "Documentary script", hint: "Build the narrative, scene by scene. Keep claims grounded in your research.", starter: "# Documentary script\n\n## Opening hook\n\n## Act 1 — Context\n\n## Act 2 — Conflict\n\n## Act 3 — Resolution\n\n## Closing\n" }
};

const $ = (id) => document.getElementById(id);
const toast = (message) => {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2600);
};
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function saveHandle(handle) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(handle, "root");
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
async function loadHandle() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).get("root");
    request.onsuccess = () => { db.close(); resolve(request.result || null); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}
async function ensurePermission(handle, write = true) {
  const options = { mode: write ? "readwrite" : "read" };
  if (await handle.queryPermission(options) === "granted") return true;
  return (await handle.requestPermission(options)) === "granted";
}
async function getOrCreateDir(parent, name) {
  return parent.getDirectoryHandle(name, { create: true });
}
async function readProjects() {
  projects = [];
  if (!rootHandle) return;
  const projectsDir = await getOrCreateDir(rootHandle, "projects");
  for await (const [slug, handle] of projectsDir.entries()) {
    if (handle.kind !== "directory") continue;
    try {
      const file = await handle.getFileHandle("project.json");
      const data = JSON.parse(await (await file.getFile()).text());
      projects.push({ ...data, slug });
    } catch (error) {
      console.warn("Skipping unreadable project", slug, error);
    }
  }
  projects.sort((a,b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}
function slugify(value) {
  return value.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0,64) || "documentary";
}
async function connectFolder() {
  if (!("showDirectoryPicker" in window)) {
    toast("Please open this studio in Chrome on your Mac.");
    return;
  }
  try {
    const handle = await window.showDirectoryPicker({ id: "bdf-workspace", mode: "readwrite" });
    if (!(await ensurePermission(handle))) { toast("Folder permission was not granted."); return; }
    rootHandle = handle;
    await saveHandle(handle);
    await getOrCreateDir(rootHandle, "projects");
    await getOrCreateDir(rootHandle, "exports");
    await refresh();
    toast("Your Mac folder is connected.");
  } catch (error) {
    if (error.name !== "AbortError") toast("Could not connect that folder.");
  }
}
async function createProject(title, description) {
  if (!rootHandle || !(await ensurePermission(rootHandle))) throw new Error("Connect your local folder first.");
  const projectsDir = await getOrCreateDir(rootHandle, "projects");
  const base = slugify(title);
  let slug = base, suffix = 2;
  while (true) {
    try { await projectsDir.getDirectoryHandle(slug); slug = base + "-" + suffix++; }
    catch (error) { if (error.name === "NotFoundError") break; throw error; }
  }
  const projectDir = await projectsDir.getDirectoryHandle(slug, { create: true });
  for (const folder of FOLDERS) await getOrCreateDir(projectDir, folder);
  const now = new Date().toISOString();
  const project = { id: crypto.randomUUID(), title, description, status: "In production", createdAt: now, updatedAt: now, version: 1 };
  const file = await projectDir.getFileHandle("project.json", { create: true });
  const writable = await file.createWritable();
  await writable.write(JSON.stringify(project, null, 2));
  await writable.close();
  await refresh();
  return project;
}
function renderProjects(targetId, limit = Infinity) {
  const target = $(targetId);
  const items = projects.slice(0, limit);
  if (!items.length) {
    target.innerHTML = '<div class="empty-state' + (targetId === "all-project-list" ? ' compact' : '') + '"><div class="empty-art">✳</div><h3>Your next great story starts here.</h3><p>Connect your Mac folder, then create your first documentary project.</p><button class="button button-outline" data-action="create">Create your first project <span>→</span></button></div>';
    target.querySelector('[data-action="create"]')?.addEventListener("click", openProjectDialog);
    return;
  }
  target.innerHTML = items.map(project => {
    const date = new Date(project.updatedAt || project.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    return '<article class="project-card"><div class="project-card-top"><span class="project-icon">✳</span><span class="project-status">' + escapeHtml(project.status || "In production") + '</span></div><h3>' + escapeHtml(project.title) + '</h3><p>' + escapeHtml(project.description || "No description added yet.") + '</p><div class="project-card-foot"><span>Updated ' + date + '</span><button class="project-open" data-open-project="' + escapeHtml(project.slug) + '">Open project →</button></div></article>';
  }).join("");
  target.querySelectorAll("[data-open-project]").forEach(button => button.addEventListener("click", () => openProject(button.dataset.openProject)));
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char]);
}
async function refresh() {
  if (rootHandle) await readProjects();
  $("storage-status").textContent = rootHandle ? rootHandle.name : "Not connected";
  $("storage-dot").classList.toggle("connected", !!rootHandle);
  $("settings-folder").textContent = rootHandle ? rootHandle.name + " · On this Mac" : "No folder connected";
  $("connect-banner").style.display = rootHandle ? "none" : "flex";
  $("stat-projects").textContent = projects.length;
  $("stat-active").textContent = projects.filter(p => p.status !== "Completed").length;
  $("stat-completed").textContent = projects.filter(p => p.status === "Completed").length;
  $("project-count").textContent = projects.length + (projects.length === 1 ? " project" : " projects");
  renderProjects("project-list", 4);
  renderProjects("all-project-list");
}
function openProjectDialog() {
  if (!rootHandle) { toast("Connect your Mac folder first."); return; }
  $("form-error").textContent = "";
  $("project-form").reset();
  $("project-dialog").showModal();
  $("project-title").focus();
}

async function openProject(slug) {
  if (!rootHandle || !(await ensurePermission(rootHandle, false))) {
    toast("Reconnect your Mac folder to open this project.");
    return;
  }
  try {
    const projectsDir = await rootHandle.getDirectoryHandle("projects");
    const projectDir = await projectsDir.getDirectoryHandle(slug);
    const projectFile = await projectDir.getFileHandle("project.json");
    activeProject = { ...JSON.parse(await (await projectFile.getFile()).text()), slug };
    $("workspace-title").textContent = activeProject.title;
    $("workspace-description").textContent = activeProject.description || "Your documentary workspace.";
    await loadDocument("story");
    await loadProductionScenes();
    await loadSources();
    await loadEvidence();
    await loadResearchBoard();
    renderScriptResearch();
    setView("project");
  } catch (error) {
    toast("Could not open this project. Refresh the workspace and try again.");
  }
}
async function loadDocument(key) {
  activeDocument = key;
  const config = DOCUMENTS[key];
  $("document-editor").value = "";
  $("document-eyebrow").textContent = config.eyebrow;
  $("document-heading").textContent = config.title;
  $("document-hint").textContent = config.hint;
  $("document-path").textContent = config.folder + "/" + config.file;
  document.querySelectorAll("[data-document]").forEach(button => {
    const selected = button.dataset.document === key;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-selected", String(selected));
  });
  $("document-status").textContent = "Loading…";
  $("sources-panel").hidden = key !== "research";
  $("evidence-panel").hidden = key !== "research";
  $("questions-panel").hidden = key !== "research";
  $("timeline-panel").hidden = key !== "research";
  $("research-quality-panel").hidden = key !== "research";
  $("script-research-panel").hidden = key !== "script";
  $("production-scenes-panel").hidden = key !== "script";
  try {
    const projectDir = await (await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);
    const folder = await projectDir.getDirectoryHandle(config.folder);
    try {
      const file = await folder.getFileHandle(config.file);
      $("document-editor").value = await (await file.getFile()).text();
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
      $("document-editor").value = config.starter;
    }
    $("document-status").textContent = "Saved on your Mac";
  } catch (error) {
    $("document-status").textContent = "Could not load document";
    toast("Could not read this document.");
  }
}
async function loadSources(){researchSources=[];$("source-list").innerHTML='<div class="source-empty">Loading sources…</div>';try{const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});try{const file=await folder.getFileHandle("sources.json");const parsed=JSON.parse(await(await file.getFile()).text());researchSources=Array.isArray(parsed)?parsed:[]}catch(e){if(e.name!=="NotFoundError")throw e}renderSources()}catch(e){$("source-list").innerHTML='<div class="source-empty">Could not load the source library.</div>'}}
function renderSources(){$("source-count").textContent=researchSources.length+(researchSources.length===1?" source":" sources");const list=$("source-list");if(!researchSources.length){list.innerHTML='<div class="source-empty">No sources saved yet. Add the first source above.</div>';return}list.innerHTML=researchSources.map((s,i)=>{let url="";try{const p=new URL(s.url);if(["http:","https:"].includes(p.protocol))url=p.href}catch(e){}const kind=s.kind||"Unclassified";const details=[s.author,s.publishedAt?"Published "+s.publishedAt:""].filter(Boolean).join(" · ");return '<article class="source-item"><div class="source-item-main"><div class="source-meta"><span class="source-kind">'+escapeHtml(s.type||"Unclassified")+'</span><span class="source-format">'+escapeHtml(kind)+'</span></div><h3>'+escapeHtml(s.title)+'</h3>'+(details?'<div class="source-details">'+escapeHtml(details)+'</div>':'')+(url?'<a href="'+escapeHtml(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(s.url)+' ↗</a>':'<span class="source-invalid">Invalid or unsupported URL</span>')+(s.notes?'<p>'+escapeHtml(s.notes).replace(/\n/g,"<br>")+'</p>':'')+'</div><button class="source-delete" type="button" data-delete-source="'+i+'" aria-label="Delete '+escapeHtml(s.title)+'">Delete</button></article>'}).join("");list.querySelectorAll("[data-delete-source]").forEach(b=>b.addEventListener("click",()=>deleteSource(Number(b.dataset.deleteSource))))}
async function persistSources(){const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});const file=await folder.getFileHandle("sources.json",{create:true});const w=await file.createWritable();await w.write(JSON.stringify(researchSources,null,2));await w.close();const mf=await dir.getFileHandle("project.json");const meta=JSON.parse(await(await mf.getFile()).text());meta.updatedAt=new Date().toISOString();const mw=await mf.createWritable();await mw.write(JSON.stringify(meta,null,2));await mw.close()}
async function addSource(event){event.preventDefault();$("source-error").textContent="";const title=$("source-title").value.trim(),raw=$("source-url").value.trim(),notes=$("source-notes").value.trim(),type=$("source-type").value,kind=$("source-kind").value,author=$("source-author").value.trim(),publishedAt=$("source-published").value;let url;try{url=new URL(raw)}catch(e){$("source-error").textContent="Enter a valid http or https URL.";return}if(!["http:","https:"].includes(url.protocol)){$("source-error").textContent="Only http and https links are supported.";return}if(!title)return;const button=$("source-form").querySelector('button[type="submit"]');button.disabled=true;try{researchSources.push({id:crypto.randomUUID(),title,url:url.href,type,kind,author,publishedAt,notes,addedAt:new Date().toISOString()});await persistSources();$("source-form").reset();renderSources();renderEvidence();renderScriptResearch();toast("Source saved with its research metadata.");await refresh()}catch(e){researchSources.pop();$("source-error").textContent=e.message||"Could not save this source."}finally{button.disabled=false}}
async function deleteSource(index){if(!Number.isInteger(index)||index<0||index>=researchSources.length)return;const removed=researchSources.splice(index,1)[0];try{await persistSources();renderSources();renderEvidence();renderScriptResearch();toast("Source removed.");await refresh()}catch(e){researchSources.splice(index,0,removed);renderSources();toast("Could not remove this source.")}}


async function loadEvidence(){evidenceRecords=[];$("evidence-list").innerHTML='<div class="source-empty">Loading evidence…</div>';try{const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});try{const file=await folder.getFileHandle("evidence.json");const parsed=JSON.parse(await(await file.getFile()).text());evidenceRecords=Array.isArray(parsed)?parsed:[]}catch(e){if(e.name!=="NotFoundError")throw e}renderEvidence()}catch(e){$("evidence-list").innerHTML='<div class="source-empty">Could not load the evidence register.</div>'}}
function evidenceLinks(record){if(Array.isArray(record.sources))return record.sources;return record.sourceId?[{sourceId:record.sourceId,relationship:record.status==="contradicted"?"contradicts":"supports"}]:[]}
function renderEvidence(){const list=$("evidence-list");$("evidence-count").textContent=evidenceRecords.length+(evidenceRecords.length===1?" claim":" claims");const picker=$("evidence-source-options");picker.innerHTML=researchSources.length?researchSources.map(s=>'<div class="evidence-source-choice"><label><input type="checkbox" data-evidence-source="'+escapeHtml(s.id)+'"><span>'+escapeHtml(s.title)+'</span></label><select data-evidence-relationship="'+escapeHtml(s.id)+'" aria-label="Relationship for '+escapeHtml(s.title)+'"><option value="supports">Supports</option><option value="contradicts">Contradicts</option><option value="contextualizes">Context</option></select></div>').join(""):'<div class="source-empty">Add sources to the source library first.</div>';if(!evidenceRecords.length){list.innerHTML='<div class="source-empty">No claims recorded yet. Add a factual claim and connect its sources.</div>';renderResearchQuality();return}list.innerHTML=evidenceRecords.map((e,i)=>{const status=e.status==="contradicted"?"contested":(e.status||"needs-review");const label=status==="supported"?"Assessed as supported":status==="contested"?"Assessed as contested":"Needs review";const links=evidenceLinks(e);const linkMarkup=links.map(link=>{const source=researchSources.find(s=>s.id===link.sourceId);const relation=link.relationship||"supports";const relationLabel=relation==="contradicts"?"Contradicts":relation==="contextualizes"?"Context":"Supports";return '<div class="evidence-source-line"><span class="evidence-relation '+escapeHtml(relation)+'">'+relationLabel+'</span><span>'+(source?escapeHtml(source.title):"Source unavailable (original link retained)")+'</span></div>'}).join("");return '<article class="evidence-item"><div class="evidence-main"><div class="evidence-meta"><span class="evidence-status '+escapeHtml(status)+'">'+label+'</span><span>'+links.length+' linked '+(links.length===1?"source":"sources")+'</span></div><p class="evidence-claim">'+escapeHtml(e.claim)+'</p><div class="evidence-source-links">'+(linkMarkup||'<span class="evidence-notes">No source relationships recorded.</span>')+'</div>'+(e.notes?'<p class="evidence-notes">'+escapeHtml(e.notes)+'</p>':'')+'</div><button class="source-delete" type="button" data-delete-evidence="'+i+'" aria-label="Delete claim">Delete</button></article>'}).join("");list.querySelectorAll("[data-delete-evidence]").forEach(b=>b.addEventListener("click",()=>deleteEvidence(Number(b.dataset.deleteEvidence))));renderResearchQuality()}
async function persistEvidence(){const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});const file=await folder.getFileHandle("evidence.json",{create:true});const w=await file.createWritable();await w.write(JSON.stringify(evidenceRecords,null,2));await w.close()}
async function addEvidence(event){event.preventDefault();$("evidence-error").textContent="";const claim=$("evidence-claim").value.trim(),status=$("evidence-status").value,notes=$("evidence-notes").value.trim();const sources=[...$("evidence-source-options").querySelectorAll("[data-evidence-source]:checked")].map(input=>({sourceId:input.dataset.evidenceSource,relationship:$("evidence-source-options").querySelector('[data-evidence-relationship="'+CSS.escape(input.dataset.evidenceSource)+'"]').value}));if(!claim||!sources.length){$("evidence-error").textContent="Add a claim and select at least one linked source.";return}const button=$("evidence-form").querySelector('button[type="submit"]');button.disabled=true;const record={id:crypto.randomUUID(),claim,sources,status,notes,createdAt:new Date().toISOString()};try{evidenceRecords.push(record);await persistEvidence();$("evidence-form").reset();renderEvidence();renderScriptResearch();toast("Claim and source relationships saved on your Mac.");await refresh()}catch(e){evidenceRecords=evidenceRecords.filter(item=>item!==record);$("evidence-error").textContent=e.message||"Could not save this claim."}finally{button.disabled=false}}
async function deleteEvidence(index){if(!Number.isInteger(index)||index<0||index>=evidenceRecords.length)return;const removed=evidenceRecords.splice(index,1)[0];try{await persistEvidence();renderEvidence();renderScriptResearch();toast("Claim removed.");await refresh()}catch(e){evidenceRecords.splice(index,0,removed);renderEvidence();toast("Could not remove this claim.")}}


function renderResearchQuality(){const list=$("research-quality-list");if(!list)return;const items=[];for(const record of evidenceRecords){const links=evidenceLinks(record);const supporting=links.filter(x=>(x.relationship||"supports")==="supports").length;const contradicting=links.filter(x=>x.relationship==="contradicts").length;if(!links.length)items.push({level:"high",title:"Claim has no linked source",detail:record.claim});else if(!supporting)items.push({level:"high",title:"Claim has no supporting source",detail:record.claim});if(contradicting&&supporting)items.push({level:"review",title:"Conflicting evidence is linked",detail:record.claim});if(!record.status||record.status==="needs-review")items.push({level:"review",title:"Claim assessment still needs review",detail:record.claim})}const incomplete=researchSources.filter(s=>!s.author||!s.publishedAt);if(incomplete.length)items.push({level:"info",title:incomplete.length+" source"+(incomplete.length===1?" is":"s are")+" missing author or publication date",detail:"Add metadata when available; some original records may not have a conventional author or date."});const critical=researchQuestions.filter(q=>(q.priority||"Important")==="Critical");if(critical.length)items.push({level:"review",title:critical.length+" critical research question"+(critical.length===1?" remains":"s remain")+" open",detail:"Review these unresolved questions before treating research as complete."});$("quality-count").textContent=items.length+(items.length===1?" item to review":" items to review");list.innerHTML=items.length?items.map(item=>'<article class="quality-item"><span class="quality-level '+item.level+'">'+(item.level==="high"?"Priority":item.level==="review"?"Review":"Metadata")+'</span><div><strong>'+escapeHtml(item.title)+'</strong><p>'+escapeHtml(item.detail)+'</p></div></article>').join(""):'<div class="quality-clear">No obvious workflow gaps detected. This does not independently verify factual accuracy.</div>'}
async function readResearchJson(filename){const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});try{const file=await folder.getFileHandle(filename);const parsed=JSON.parse(await(await file.getFile()).text());return Array.isArray(parsed)?parsed:[]}catch(e){if(e.name==="NotFoundError")return [];throw e}}
async function writeResearchJson(filename,data){const dir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);const folder=await dir.getDirectoryHandle("research",{create:true});const file=await folder.getFileHandle(filename,{create:true});const w=await file.createWritable();await w.write(JSON.stringify(data,null,2));await w.close();const mf=await dir.getFileHandle("project.json");const meta=JSON.parse(await(await mf.getFile()).text());meta.updatedAt=new Date().toISOString();const mw=await mf.createWritable();await mw.write(JSON.stringify(meta,null,2));await mw.close()}
async function loadResearchBoard(){try{researchQuestions=await readResearchJson("questions.json");timelineEvents=await readResearchJson("timeline.json");renderResearchQuestions();renderTimeline();renderResearchQuality()}catch(e){$("question-list").innerHTML='<div class="source-empty">Could not load research planning data.</div>';$("timeline-list").innerHTML='<div class="source-empty">Could not load timeline data.</div>'}}
function renderResearchQuestions(){const list=$("question-list");$("question-count").textContent=researchQuestions.length+(researchQuestions.length===1?" question":" questions");if(!researchQuestions.length){list.innerHTML='<div class="source-empty">No research questions yet. Start with the most important unknown.</div>';renderResearchQuality();return}list.innerHTML=researchQuestions.map((q,i)=>'<article class="research-row"><div class="research-row-main"><span class="research-priority">'+escapeHtml(q.priority||"Important")+'</span><p>'+escapeHtml(q.question)+'</p>'+(q.notes?'<small>'+escapeHtml(q.notes)+'</small>':'')+'</div><button class="source-delete" type="button" data-delete-question="'+i+'" aria-label="Delete research question">Delete</button></article>').join("");list.querySelectorAll("[data-delete-question]").forEach(b=>b.addEventListener("click",()=>deleteResearchQuestion(Number(b.dataset.deleteQuestion))));renderResearchQuality()}
async function addResearchQuestion(event){event.preventDefault();$("question-error").textContent="";const question=$("question-text").value.trim(),priority=$("question-priority").value,notes=$("question-notes").value.trim();if(!question)return;const button=$("question-form").querySelector('button[type="submit"]');button.disabled=true;try{researchQuestions.push({id:crypto.randomUUID(),question,priority,notes,createdAt:new Date().toISOString()});await writeResearchJson("questions.json",researchQuestions);$("question-form").reset();renderResearchQuestions();toast("Research question saved on your Mac.");await refresh()}catch(e){researchQuestions.pop();$("question-error").textContent=e.message||"Could not save question."}finally{button.disabled=false}}
async function deleteResearchQuestion(i){if(!Number.isInteger(i)||i<0||i>=researchQuestions.length)return;const removed=researchQuestions.splice(i,1)[0];try{await writeResearchJson("questions.json",researchQuestions);renderResearchQuestions();toast("Question removed.");await refresh()}catch(e){researchQuestions.splice(i,0,removed);renderResearchQuestions();toast("Could not remove question.")}}
function renderTimeline(){const list=$("timeline-list");$("timeline-count").textContent=timelineEvents.length+(timelineEvents.length===1?" event":" events");const sorted=[...timelineEvents].sort((a,b)=>(a.date||"").localeCompare(b.date||""));if(!sorted.length){list.innerHTML='<div class="source-empty">No events recorded. Add dated events as evidence emerges.</div>';return}list.innerHTML=sorted.map(e=>'<article class="research-row timeline-row"><time>'+escapeHtml(e.date||"Date unknown")+'</time><div class="research-row-main"><p>'+escapeHtml(e.title)+'</p>'+(e.notes?'<small>'+escapeHtml(e.notes)+'</small>':'')+'</div><button class="source-delete" type="button" data-delete-event="'+escapeHtml(e.id)+'" aria-label="Delete timeline event">Delete</button></article>').join("");list.querySelectorAll("[data-delete-event]").forEach(b=>b.addEventListener("click",()=>deleteTimelineEvent(b.dataset.deleteEvent)))}
async function addTimelineEvent(event){event.preventDefault();$("timeline-error").textContent="";const title=$("timeline-title").value.trim(),date=$("timeline-date").value,notes=$("timeline-notes").value.trim();if(!title||!date)return;const button=$("timeline-form").querySelector('button[type="submit"]');button.disabled=true;try{timelineEvents.push({id:crypto.randomUUID(),title,date,notes,createdAt:new Date().toISOString()});await writeResearchJson("timeline.json",timelineEvents);$("timeline-form").reset();renderTimeline();toast("Timeline event saved on your Mac.");await refresh()}catch(e){timelineEvents.pop();$("timeline-error").textContent=e.message||"Could not save event."}finally{button.disabled=false}}
async function deleteTimelineEvent(id){const i=timelineEvents.findIndex(e=>e.id===id);if(i<0)return;const removed=timelineEvents.splice(i,1)[0];try{await writeResearchJson("timeline.json",timelineEvents);renderTimeline();toast("Timeline event removed.");await refresh()}catch(e){timelineEvents.splice(i,0,removed);renderTimeline();toast("Could not remove event.")}}

function renderScriptResearch(){
 const list=$("script-research-list"); if(!list)return;
 const ready=evidenceRecords.filter(r=>r.status==="supported"), other=evidenceRecords.length-ready.length;
 $("script-research-count").textContent=ready.length+(ready.length===1?" assessed claim":" assessed claims");
 if(!evidenceRecords.length){list.innerHTML='<div class="source-empty">Record claims and link sources in the Research workspace first.</div>';return;}
 if(!ready.length){list.innerHTML='<div class="source-empty">No claims have been manually assessed as supported yet. Review the evidence register before bringing factual claims into the script.</div>';return;}
 list.innerHTML=ready.map(r=>{const links=evidenceLinks(r);const lines=links.map(l=>{const s=researchSources.find(x=>x.id===l.sourceId);return s?(s.title||"Untitled source")+(s.url?" — "+s.url:""):"Source unavailable (original reference retained)";});return '<article class="script-research-item"><div><span class="script-research-status">EDITOR ASSESSED · SUPPORTED</span><p>'+escapeHtml(r.claim)+'</p><small>'+links.length+' linked source'+(links.length===1?"":"s")+(r.notes?" · "+escapeHtml(r.notes):"")+'</small><ul>'+lines.map(x=>'<li>'+escapeHtml(x)+'</li>').join("")+'</ul></div><button class="button button-outline" type="button" data-insert-research="'+escapeHtml(r.id)+'">Insert into script</button></article>';}).join("");
 if(other)list.insertAdjacentHTML("beforeend",'<p class="script-research-footnote">'+other+' other claim'+(other===1?" is":"s are")+' not assessed as supported and are intentionally excluded from insertion.</p>');
 list.querySelectorAll("[data-insert-research]").forEach(b=>b.addEventListener("click",()=>insertResearchClaim(b.dataset.insertResearch)));
}
function insertResearchClaim(id){
 const r=evidenceRecords.find(x=>x.id===id&&x.status==="supported");if(!r){toast("Only manually assessed supported claims can be inserted.");return;}
 const refs=evidenceLinks(r).map(l=>{const s=researchSources.find(x=>x.id===l.sourceId);const rel=l.relationship==="contradicts"?"contradicts":l.relationship==="contextualizes"?"context":"supports";return s?"- "+(s.title||"Untitled source")+(s.url?" ("+s.url+")":"")+" — "+rel:"- Source unavailable (original reference retained)";});
 const block="> **Research claim (editor-assessed as supported):** "+r.claim.replace(/\n/g," ")+"\n> **Source trail:**\n"+refs.map(x=>"> "+x).join("\n");
 const ed=$("document-editor"),start=ed.selectionStart,end=ed.selectionEnd,current=ed.value,sep=current.trim()?"\n\n":"";
 ed.value=current.slice(0,start)+sep+block+"\n\n"+current.slice(end);const pos=start+sep.length+block.length+2;ed.focus();ed.setSelectionRange(pos,pos);$("document-status").textContent="Unsaved changes";toast("Claim and source trail added. Save the script to keep it.");
}


function splitScriptIntoSceneUnits(script){
  const lines=String(script||"").replace(/\r/g,"").split("\n");
  const units=[];let heading="",buffer=[];
  const flush=()=>{const narration=buffer.join("\n").trim();if(narration)units.push({heading,narration});buffer=[];};
  for(const raw of lines){const line=raw.trim();if(!line) {if(buffer.length)flush();continue;}
    if(/^#{1,3}\s+/.test(line)){flush();heading=line.replace(/^#{1,3}\s+/,"").trim();continue;}
    if(/^[-*]\s+/.test(line)){buffer.push(line.replace(/^[-*]\s+/,""));continue;}
    buffer.push(line);
  }flush();return units;
}
function sceneTitleFrom(unit,index){
  if(unit.heading)return unit.heading.slice(0,90);
  const first=unit.narration.split(/[.!?।\n]/).map(x=>x.trim()).find(Boolean)||"নতুন দৃশ্য";
  return first.length>58?first.slice(0,55).trim()+"…":first;
}
function proposeScenesFromScript(){
  if(activeDocument!=="script"){toast("Open the documentary script first.");return;}
  const script=$("document-editor").value.trim();
  if(!script){toast("Write or load your script before generating scenes.");return;}
  const units=splitScriptIntoSceneUnits(script).filter(unit=>unit.narration.length>35);
  if(!units.length){$("scene-error").textContent="Add script paragraphs (or Markdown sections) with narration first.";return;}
  // Keep narration byte-for-byte as extracted; this is a transparent structural draft, not an AI rewrite.
  sceneDrafts=units.map((unit,index)=>({id:crypto.randomUUID(),order:index+1,title:sceneTitleFrom(unit,index+1),duration:Math.max(8,Math.round(unit.narration.split(/\s+/).length/2.4)),narration:unit.narration,visual:"Visual direction to be developed: identify the people, place, archival material, objects or establishing shots that can support this narration.",status:"Planned",source:"script-structure-draft"}));
  const replace=productionScenes.length&& !confirm("Existing saved scenes will be kept. Add these "+sceneDrafts.length+" proposed scenes after them?");
  if(replace){sceneDrafts=[];return;}
  const start=productionScenes.length;
  sceneDrafts.forEach((scene,index)=>scene.order=start+index+1);
  productionScenes.push(...sceneDrafts);sceneDrafts=[];
  persistProductionScenes().then(()=>{renderProductionScenes();toast("Scene draft created from the script. Review and edit each scene.");refresh();}).catch(error=>{productionScenes=productionScenes.slice(0,start);$("scene-error").textContent=error.message||"Could not save the scene draft.";renderProductionScenes();});
}
async function loadProductionScenes(){
  productionScenes=[];
  try{
    const projectDir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);
    const folder=await projectDir.getDirectoryHandle("scenes",{create:true});
    try{const file=await folder.getFileHandle("scenes.json");const parsed=JSON.parse(await(await file.getFile()).text());productionScenes=Array.isArray(parsed)?parsed:[];}
    catch(error){if(error.name!=="NotFoundError")throw error;}
    renderProductionScenes();
  }catch(error){$("scene-list").innerHTML='<div class="source-empty">Could not load the scene plan.</div>';}
}
async function persistProductionScenes(){
  const projectDir=await(await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);
  const folder=await projectDir.getDirectoryHandle("scenes",{create:true});
  const file=await folder.getFileHandle("scenes.json",{create:true});
  const writer=await file.createWritable();await writer.write(JSON.stringify(productionScenes,null,2));await writer.close();
  const metaFile=await projectDir.getFileHandle("project.json");
  const meta=JSON.parse(await(await metaFile.getFile()).text());meta.updatedAt=new Date().toISOString();
  const metaWriter=await metaFile.createWritable();await metaWriter.write(JSON.stringify(meta,null,2));await metaWriter.close();
}
function renderProductionScenes(){
  const list=$("scene-list");if(!list)return;
  $("scene-count").textContent=productionScenes.length+(productionScenes.length===1?" scene":" scenes");
  const total=productionScenes.reduce((sum,scene)=>sum+(Number(scene.duration)||0),0);
  $("scene-runtime").textContent=total?Math.floor(total/60)+"m "+String(total%60).padStart(2,"0")+"s planned":"Runtime not set";
  if(!productionScenes.length){list.innerHTML='<div class="source-empty">No scenes yet. Add the opening scene from your script to start production.</div>';return;}
  list.innerHTML=[...productionScenes].sort((a,b)=>a.order-b.order).map(scene=>'<article class="scene-card"><div class="scene-number">SCENE '+String(scene.order).padStart(2,"0")+'</div><div class="scene-main"><div class="scene-title-row"><h3>'+escapeHtml(scene.title)+'</h3><span class="scene-status">'+escapeHtml(scene.status||"Planned")+'</span></div><div class="scene-meta">'+(Number(scene.duration)||0)+' sec'+(scene.narration?' · Narration added':' · Narration pending')+'</div>'+(scene.narration?'<p><strong>Narration</strong> '+escapeHtml(scene.narration)+'</p>':'')+(scene.visual?'<p><strong>Visual direction</strong> '+escapeHtml(scene.visual)+'</p>':'')+'</div><div class="scene-actions"><button type="button" data-edit-scene="'+escapeHtml(scene.id)+'">Edit</button><button type="button" data-delete-scene="'+escapeHtml(scene.id)+'">Delete</button></div></article>').join("");
  list.querySelectorAll("[data-edit-scene]").forEach(button=>button.addEventListener("click",()=>editProductionScene(button.dataset.editScene)));
  list.querySelectorAll("[data-delete-scene]").forEach(button=>button.addEventListener("click",()=>deleteProductionScene(button.dataset.deleteScene)));
}
function editProductionScene(id){
  const scene=productionScenes.find(item=>item.id===id);if(!scene)return;
  editingSceneId=id;$("scene-title").value=scene.title;$("scene-duration").value=scene.duration||30;
  $("scene-narration").value=scene.narration||"";$("scene-visual").value=scene.visual||"";
  $("scene-status-select").value=scene.status||"Planned";$("scene-form-heading").textContent="Edit scene";
  $("scene-submit").textContent="Save scene";$("scene-cancel").hidden=false;$("scene-title").focus();
}
function resetSceneForm(){
  editingSceneId=null;$("scene-form").reset();$("scene-duration").value=30;
  $("scene-form-heading").textContent="Add a scene";$("scene-submit").textContent="Add scene";
  $("scene-cancel").hidden=true;
}
async function saveProductionScene(event){
  event.preventDefault();$("scene-error").textContent="";
  const title=$("scene-title").value.trim();if(!title)return;
  const existing=editingSceneId?productionScenes.find(item=>item.id===editingSceneId):null;
  const scene={id:editingSceneId||crypto.randomUUID(),order:existing?.order||productionScenes.length+1,title,
    duration:Math.max(0,Number($("scene-duration").value)||0),narration:$("scene-narration").value.trim(),
    visual:$("scene-visual").value.trim(),status:$("scene-status-select").value};
  const previous=existing?{...existing}:null;
  if(existing)Object.assign(existing,scene);else productionScenes.push(scene);
  const button=$("scene-submit");button.disabled=true;
  try{await persistProductionScenes();renderProductionScenes();resetSceneForm();toast(existing?"Scene updated.":"Scene added to production plan.");await refresh();}
  catch(error){if(existing)Object.assign(existing,previous);else productionScenes=productionScenes.filter(item=>item.id!==scene.id);$("scene-error").textContent=error.message||"Could not save this scene.";renderProductionScenes();}
  finally{button.disabled=false;}
}
async function deleteProductionScene(id){
  const index=productionScenes.findIndex(item=>item.id===id);if(index<0)return;
  const removed=productionScenes.splice(index,1)[0];
  productionScenes.sort((a,b)=>a.order-b.order).forEach((scene,i)=>scene.order=i+1);
  try{await persistProductionScenes();renderProductionScenes();toast("Scene deleted.");await refresh();}
  catch(error){productionScenes.splice(index,0,removed);renderProductionScenes();toast("Could not delete scene.");}
}

async function saveDocument() {
  if (!activeProject || !rootHandle) return;
  const button = $("save-document");
  button.disabled = true;
  $("document-status").textContent = "Saving…";
  try {
    if (!(await ensurePermission(rootHandle))) throw new Error("Folder permission was not granted.");
    const config = DOCUMENTS[activeDocument];
    const projectDir = await (await rootHandle.getDirectoryHandle("projects")).getDirectoryHandle(activeProject.slug);
    const folder = await projectDir.getDirectoryHandle(config.folder, { create: true });
    const file = await folder.getFileHandle(config.file, { create: true });
    const writable = await file.createWritable();
    await writable.write($("document-editor").value);
    await writable.close();
    const projectFile = await projectDir.getFileHandle("project.json");
    const projectData = JSON.parse(await (await projectFile.getFile()).text());
    projectData.updatedAt = new Date().toISOString();
    const metaWriter = await projectFile.createWritable();
    await metaWriter.write(JSON.stringify(projectData, null, 2));
    await metaWriter.close();
    $("document-status").textContent = "Saved on your Mac";
    toast("Changes saved to your Mac.");
    await refresh();
  } catch (error) {
    $("document-status").textContent = "Save failed";
    toast(error.message || "Could not save this document.");
  } finally {
    button.disabled = false;
  }
}

function setView(view) {
  document.querySelectorAll(".view").forEach(node => node.classList.toggle("active-view", node.id === view + "-view"));
  document.querySelectorAll(".nav-item[data-view]").forEach(node => node.classList.toggle("active", node.dataset.view === view));
  $("breadcrumb-current").textContent = view === "project" ? "Project" : view.charAt(0).toUpperCase() + view.slice(1);
}
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
$("back-to-projects").addEventListener("click", () => setView("projects"));
document.querySelectorAll("[data-document]").forEach(button => button.addEventListener("click", () => loadDocument(button.dataset.document)));
$("save-document").addEventListener("click", saveDocument);
$("source-form").addEventListener("submit", addSource);
$("evidence-form").addEventListener("submit", addEvidence);
$("question-form").addEventListener("submit", addResearchQuestion);
$("timeline-form").addEventListener("submit", addTimelineEvent);
$("scene-form").addEventListener("submit", saveProductionScene);
$("scene-cancel").addEventListener("click", resetSceneForm);
$("document-editor").addEventListener("input", () => { $("document-status").textContent = "Unsaved changes"; });
["connect-folder","settings-connect"].forEach(id => $(id).addEventListener("click", connectFolder));
["new-project-top","new-project-list","empty-create"].forEach(id => $(id).addEventListener("click", openProjectDialog));
["close-dialog","cancel-dialog"].forEach(id => $(id).addEventListener("click", () => $("project-dialog").close()));
$("project-form").addEventListener("submit", async event => {
  event.preventDefault();
  const title = $("project-title").value.trim();
  if (!title) return;
  try {
    await createProject(title, $("project-description").value.trim());
    $("project-dialog").close();
    toast("Project created on your Mac.");
    setView("projects");
  } catch (error) {
    $("form-error").textContent = error.message || "Could not create the project.";
  }
});
(async function init() {
  if (!("showDirectoryPicker" in window)) {
    $("storage-status").textContent = "Use Chrome on desktop";
  }
  try {
    const saved = await loadHandle();
    // Do not trigger a permission prompt during page load; browsers require a user gesture.
    if (saved && await saved.queryPermission({ mode: "readwrite" }) === "granted") rootHandle = saved;
    await refresh();
  } catch (error) {
    console.warn("Local workspace needs reconnection", error);
    await refresh();
  }
})();
