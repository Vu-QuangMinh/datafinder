// Data finder v1: reads a biology question, then searches Europe PMC (papers),
// ENA (sequencing runs) and PRIDE (proteomics) straight from the browser.
// No server, no AI, no keys.
{
const V = window.VOCAB;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uniq = a => [...new Set(a.map(x => String(x).trim().toLowerCase()).filter(Boolean))];
const EBI = "https://www.ebi.ac.uk";
const ENA_FIELDS = "run_accession,study_accession,study_title,experiment_title,sample_title,sample_description,library_strategy,library_source,library_layout,instrument_model,read_count,fastq_ftp,fastq_bytes,tissue_type,cell_type,dev_stage,strain,first_public,scientific_name";
const TIERS = [["very", "Very similar"], ["somewhat", "Somewhat close"], ["not", "Not similar"]];
const SCORED = ["dataType", "gene", "tissue", "condition", "control"];
const LABEL = { dataType: "what was measured", gene: "gene", tissue: "tissue", condition: "condition", control: "control", organism: "organism" };

const state = { run: 0, fields: null, papers: null, data: null, tab: "papers", ptier: "very", dtier: "very", demo: false, question: "" };

/* ---------- reading the question ---------- */
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
  {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1); // swapped letters count once
  }
  return d[a.length][b.length];
}
const norm = s => " " + s.toLowerCase().replace(/[^a-z0-9.\-' ]/g, " ").replace(/\.\s*$/, "").replace(/\s+/g, " ").trim() + " ";

// exact phrase, or a close spelling for single words of 6+ letters
function findPhrase(text, phrase) {
  const t = norm(text), p = phrase.toLowerCase();
  if (t.includes(" " + p + " ")) return p;
  if (t.replace(/-/g, " ").includes(" " + p.replace(/-/g, " ") + " ")) return p; // crude-oil = crude oil
  for (const suf of ["s", "es"]) if (t.includes(" " + p + suf + " ")) return p + suf; // livers = liver
  if (!p.includes(" ") && p.length === 5) {
    const sorted = x => [...x].sort().join("");
    for (const tok of t.split(" ")) if (tok.length === 5 && sorted(tok) === sorted(p) && lev(tok, p) <= 2) return tok;
  }
  if (!p.includes(" ") && p.length >= 6) {
    for (const tok of t.split(" ")) {
      // typos rarely change the first letter (stops degeneration -> regeneration); two typos only in long words
      if (tok.length < 4 || tok[0] !== p[0] || Math.abs(tok.length - p.length) > 2) continue;
      if (lev(tok, p) <= (p.length >= 11 ? 2 : 1)) return tok;
    }
  }
  return null;
}
function bestMatch(text, groups) {
  let best = null;
  for (const g of groups) for (const term of g) {
    const m = findPhrase(text, term);
    if (!m) continue;
    const rank = (m === term.toLowerCase() ? 1000 : 0) + term.length; // exact spellings beat close ones
    if (!best || rank > best.rank) best = { group: g, term, rank, m };
  }
  return best;
}
function splitComparison(q) {
  const m = q.split(/\b(?:versus|vs\.?|compared\s+(?:to|with)|relative\s+to|against|rather\s+than)\b/i);
  return [m[0] || "", m.slice(1).join(" ")];
}
const clean = s => (s || "").replace(/[?.!]+$/g, "").replace(/\b(the|a|an|conditions?|treatment|samples?)\b/gi, " ").replace(/\s+/g, " ").trim();

function parseQuestion(q) {
  const F = { dataType: "", gene: "", tissue: "", organism: "", condition: "", control: "", syn: {} };
  const [main, ctrl] = splitComparison(q);

  const ORGS = V.organisms.map(o => [o.name.toLowerCase(), ...o.syn]);
  const used = []; // words already explained by organism, data type, tissue or gene
  const org = bestMatch(q, ORGS);
  if (org) { F.organism = V.organisms.find(o => o.name.toLowerCase() === org.group[0]).name; used.push(org.m); }


  const dt = bestMatch(q, V.dataTypes.map(d => [d.label.toLowerCase(), ...d.syn]));
  if (dt) { F.dataType = V.dataTypes.find(d => d.label.toLowerCase() === dt.group[0]).key; used.push(dt.m, ...dt.group); } // all words for this data type are used up

  const cond = bestMatch(main, V.conditions);
  const tisText = cond ? norm(main).replace(" " + cond.m + " ", " ") : main;
  const tis = bestMatch(tisText, V.tissues);
  if (tis) {
    F.tissue = tis.term; F.syn.tissue = tis.group; used.push(tis.m);
    // a second tissue word ("brain synapses") is kept too, as part of the same box
    const tis2 = bestMatch(norm(tisText).replace(" " + tis.m + " ", " "), V.tissues.filter(g => g !== tis.group));
    if (tis2) { F.tissue = `${tis2.term} ${tis.term}`; F.syn.tissue = [...tis.group, ...tis2.group]; used.push(tis2.m); }
  }
  else {
    const m = main.match(/\bin\s+(?:the\s+)?([a-z][a-z \-]{2,30}?)\s+(?:of|from|under)\b/i);
    if (m && !bestMatch(m[1], ORGS)) { F.tissue = clean(m[1]); used.push(F.tissue.toLowerCase()); }
  }

  const notGene = w => V.notGenes.includes(w.toUpperCase()) || V.dataTypes.some(d => d.syn.includes(w.toLowerCase()))
    || V.organisms.some(o => o.syn.includes(w.toLowerCase()));
  const geneLike = w => /^[a-z]{2,5}-\d+[a-z]?$/i.test(w) || (/^[A-Za-z][A-Za-z0-9]{1,9}$/.test(w) && /\d/.test(w)) || /^[A-Z][A-Z0-9]{2,9}$/.test(w);
  const forM = main.match(/\bfor\s+(?:the\s+)?(?:gene\s+)?([A-Za-z0-9\-]+)/);
  if (forM && geneLike(forM[1]) && !notGene(forM[1])) F.gene = forM[1];
  else for (const w of q.split(/[\s,?()]+/)) if (w && geneLike(w) && (/\d/.test(w) || /^[a-z]+-/i.test(w)) && !notGene(w) && !/^\d/.test(w) && !findPhrase(F.organism, w)) { F.gene = w; break; }
  // an all-capitals symbol such as CTCF or BRCA (not a known acronym or condition word)
  if (!F.gene) for (const w of q.split(/[\s,?()]+/)) if (/^[A-Z][A-Z0-9]{2,7}$/.test(w) && !notGene(w) && !bestMatch(w, V.conditions)) { F.gene = w; break; }
  // a named protein: "spike glycoprotein", "insulin receptor", "p38 kinase"
  if (!F.gene) { const pm = main.match(/\b(?:of|for|on|in)\s+(?:the\s+|a\s+)?((?:[a-z0-9\-]+\s+)?[a-z0-9\-]+\s+(?:glycoprotein|protein|receptor|kinase|channel|transporter|enzyme|antibody|antibodies))\b/i);
    if (pm && !V.filler.includes(pm[1].split(" ")[0].toLowerCase())) F.gene = pm[1].replace(/\s+(antibodies)$/i, " antibody"); }
  if (F.gene) used.push(F.gene.toLowerCase());

  // whatever is left of the question (minus filler words) describes the condition
  const dash = x => x.replace(/-/g, " ");
  let rest = dash(norm(main));
  const myOrg = V.organisms.find(o => o.name === F.organism);
  if (myOrg) used.push(myOrg.name.toLowerCase(), ...myOrg.syn); // drop every name of the organism, not just the one matched
  for (const u of used) rest = rest.split(" " + dash(u) + " ").join(" ");
  rest = rest.split(" ").filter(w => w && !/^\d+$/.test(w) && !V.filler.includes(w) && !V.generic.includes(w)).join(" ");
  if (cond) {
    F.syn.condition = cond.group;
    if (cond.m !== cond.term.toLowerCase()) rest = norm(rest).split(" " + dash(cond.m) + " ").join(" " + dash(cond.term) + " ").trim(); // fix spelling
    F.condition = (" " + dash(rest) + " ").includes(" " + dash(cond.term) + " ") && dash(rest).split(" ").length <= 3 ? rest : cond.term;
    F.recognized = cond.group[0];
  } else {
    const m = main.match(/\b(?:under|exposed to|treated with|exposure to|after)\s+(.+?)(?:\s+\b(?:in|of|for)\b\s|$)/i);
    F.condition = m ? clean(m[1]) : rest.split(" ").length <= 6 ? rest : "";
  }

  if (ctrl.trim()) {
    const c = bestMatch(ctrl, [V.controls, ...Object.values(V.controlFor)]);
    const whole = clean(ctrl);
    F.control = whole && whole.split(" ").length <= 3 ? whole : c ? c.term : whole;
  }
  // typo fixes ("Did you mean"), and words we could not place in any box
  const dashed = x => x.toLowerCase().replace(/-/g, " ");
  F.fixes = [org, dt, tis, cond].filter(m => m && ![m.term, m.term + "s", m.term + "es"].map(dashed).includes(dashed(m.m)))
    .map(m => ({ typed: m.m, meant: m.term }));
  const known = dashed([F.organism, ...(myOrg ? myOrg.syn : []), F.condition, F.tissue, F.gene, F.control, ...used, ...F.fixes.map(f => f.typed),
    ...(F.syn.condition || []), ...(F.syn.tissue || [])].join(" ")).split(" ");
  F.unused = uniq(dashed(norm(q)).split(" ").filter(w => w.length > 2 && !/^\d+$/.test(w) && !known.includes(w) && !V.filler.includes(w) && !V.generic.includes(w)
    && !["versus", "compared", "relative", "against", "than", "rather"].includes(w)));
  return F;
}

function controlSyn(F) {
  if (!F.control) return [];
  const base = V.controls.some(c => c === F.control.toLowerCase()) ? ["control", "wild type", "wild-type", "untreated", "mock"] : [];
  const g = V.conditions.find(g => (F.syn.condition || []).includes(g[0]) || g.includes((F.condition || "").toLowerCase()));
  return uniq([...base, ...(g && V.controlFor[g[0]] || [])]);
}

// adds ontology synonyms from EBI's Ontology Lookup Service (EFO, UBERON, CL, MONDO)
async function olsSynonyms(term) {
  try {
    const u = `${EBI}/ols4/api/search?q=${encodeURIComponent(term)}&ontology=efo,uberon,cl,mondo,ecto,exo,chebi&rows=8&fieldList=label,synonym`;
    const j = await (await fetch(u)).json();
    const t = term.toLowerCase(), out = [];
    for (const d of j.response.docs) {
      const names = [d.label, ...(d.synonym || [])].map(s => String(s).toLowerCase());
      if (names.includes(t)) out.push(...names);
    }
    return uniq(out).filter(s => s.length < 35 && !/[,(]/.test(s) && s !== t).slice(0, 6);
  } catch { return []; }
}

/* ---------- field boxes ---------- */
const FIELD_ORDER = ["organism", "dataType", "condition", "control", "tissue", "gene"];
function renderFields(F) {
  state.fields = F;
  const dtOpts = `<option value="">Everything (all kinds, split by type)</option>` + V.dataTypes.filter(d => d.key !== "other").map(d => `<option value="${d.key}"${F.dataType === d.key ? " selected" : ""}>${esc(d.label)}</option>`).join("");
  const box = (k, input, hint) => `<div class="field${k === "organism" ? " req" : ""}"><label for="f-${k}">${esc(LABEL[k][0].toUpperCase() + LABEL[k].slice(1))}${k === "organism" ? " <span class=\"opt\">recommended</span>" : k === "dataType" ? " <span class=\"opt\">optional</span>" : ""}</label>${input}${hint || ""}</div>`;
  const syn = k => `<input class="syn" id="s-${k}" value="${esc((F.syn[k] || []).filter(s => s !== String(F[k]).toLowerCase()).join(", "))}" placeholder="also search for… (comma separated)" aria-label="${LABEL[k]} synonyms">`;
  $("#fields").innerHTML = FIELD_ORDER.map(k => {
    if (k === "dataType") return box(k, `<select id="f-dataType">${dtOpts}</select>`, `<p class="hint">Leave on “Everything” to search all sources. Results are split by data type.</p>`);
    if (k === "organism") return box(k, `<input id="f-organism" list="orgs" value="${esc(F.organism)}" placeholder="e.g. Caenorhabditis elegans" autocomplete="off">`, `<p class="hint" id="taxhint">${F.organism ? "" : "Empty = all species. Start typing a species name to narrow it."}</p>`);
    return box(k, `<input id="f-${k}" value="${esc(F[k])}" placeholder="${{ condition: "e.g. hypoxia", control: "e.g. control", tissue: "e.g. liver (optional)", gene: "e.g. hif-1 (optional)" }[k]}">`, syn(k) + (k === "condition" && F.condition ? `<p class="hint" id="condhint">${F.recognized ? "Recognised. Related words are added above; edit them freely." : "Not in our word list yet, so it will be searched as typed and word by word."}</p>` : ""));
  }).join("");
  $("#fieldsWrap").hidden = false;
  const tips = [];
  if (F.fixes?.length) tips.push(`Did you mean ${F.fixes.map(f => `<b>${esc(f.meant)}</b> (you typed “${esc(f.typed)}”)`).join(", ")}? We searched the corrected spelling.`);
  if (F.unused?.length) tips.push(`We didn't use: ${F.unused.map(w => `<b>${esc(w)}</b>`).join(", ")}. If a word matters, type it into the right box below.`);
  if (!F.organism) tips.push("No organism found, so every species will be searched. Add one in the Organism box (common names like “mouse” or “zebrafish” work) to get fewer, closer results.");
  if (!F.organism && !F.condition && !F.tissue && !F.gene) tips.push("Please add an organism, or a condition, gene or tissue, so there is something to search for.");
  if (F.organism && !F.condition && !F.tissue && !F.gene) tips.push("Tip: add a condition (e.g. hypoxia, heat stress, a drug) so the results are about your question, not everything on this organism.");
  if (F.condition && !F.recognized && !(F.syn.condition || []).length) tips.push(`“${esc(F.condition)}” isn't in our word list, so it's searched as typed. Add other words for it in the “also search for” line to widen the search.`);
  $("#readtips").innerHTML = tips.map(t => `<li>${t}</li>`).join("");
  $("#readtips").hidden = !tips.length;
  for (const el of document.querySelectorAll("#fields input, #fields select")) el.addEventListener("input", sentence);
  $("#f-organism").addEventListener("input", orgSuggest);
  sentence();
}
function readFields() {
  const F = { syn: {} };
  for (const k of FIELD_ORDER) F[k] = ($("#f-" + k)?.value || "").trim();
  for (const k of ["condition", "control", "tissue", "gene"]) F.syn[k] = uniq(($("#s-" + k)?.value || "").split(","));
  return F;
}
function sentence() {
  const F = readFields(), dt = V.dataTypes.find(d => d.key === F.dataType);
  const b = (v, ph) => v ? `<b>${esc(v)}</b>` : `<i>${ph}</i>`;
  $("#sentence").innerHTML = `What ${dt ? b(dt.label) + " data" : b("", "data of any type")} exists for ${b(F.gene, "any gene")} in ${b(F.tissue, "any tissue")} of ${b(F.organism, "any organism")} under ${b(F.condition, "any condition")} compared to ${b(F.control, "anything")}?`;
}
let sugTimer;
function orgSuggest(e) {
  clearTimeout(sugTimer);
  const v = e.target.value.trim();
  if (v.length < 3) return;
  sugTimer = setTimeout(async () => {
    try {
      const j = await (await fetch(`${EBI}/ena/taxonomy/rest/suggest-for-search/${encodeURIComponent(v)}?limit=8`)).json();
      $("#orgs").innerHTML = j.map(t => `<option value="${esc(t.scientificName)}">${esc(t.commonName || "")}</option>`).join("");
    } catch {}
  }, 300);
}
// when no organism was recognised, try the leftover words (and pairs of words) as species names
// Exact-name lookup in NCBI Taxonomy (via ENA) for organisms not in our list. Word pairs are tried first
// ("Schmidtea mediterranea"), then single words; only exact scientific or common names count, so
// "Hydra regeneration" can't become a species.
async function organismFromWords(text) {
  // words that name a data type, tissue or condition are never tried ("metagenomes" is a taxonomy entry, not an organism)
  const known = new Set([...V.dataTypes.flatMap(d => [d.key, ...d.syn]), ...V.tissues.flat(), ...V.conditions.flat()].flatMap(x => x.toLowerCase().split(/[\s-]+/)));
  const w = text.split(" ").filter(x => x.length >= 3 && !V.filler.includes(x) && !V.generic.includes(x) && !/^\d+$/.test(x) && !known.has(x) && !known.has(x.replace(/s$/, "")));
  const tries = uniq([...w.slice(0, -1).map((x, i) => x + " " + w[i + 1]), ...w]);
  const look = async t => {
    for (const name of [t, t.replace(/s$/, "")]) {
      try {
        const r = await timed(`${EBI}/ena/taxonomy/rest/any-name/${encodeURIComponent(name)}`);
        if (!r.ok) continue;
        const j = await r.json();
        const ok = j.filter(x => !/metagenome|environmental|unidentified|synthetic|construct/i.test(x.scientificName));
        const hit = ok.find(x => x.rank === "species") || ok[0];
        if (hit) return { found: t, name: hit.scientificName, taxid: +hit.taxId };
      } catch {}
    }
    return null;
  };
  const hits = await Promise.all(tries.slice(0, 10).map(look));
  return hits.find(Boolean) || null;
}
async function resolveOrganism(name) {
  const t = name.toLowerCase();
  const local = V.organisms.find(o => o.name.toLowerCase() === t || o.syn.includes(t));
  if (local) return { name: local.name, taxid: local.taxid, common: local.syn };
  const tries = [`${EBI}/ena/taxonomy/rest/any-name/${encodeURIComponent(name)}`, `${EBI}/ena/taxonomy/rest/suggest-for-search/${encodeURIComponent(name)}?limit=1`];
  for (const u of tries) {
    try { const j = await (await fetch(u)).json(); if (j[0]) return { name: j[0].scientificName, taxid: +j[0].taxId, common: j[0].commonName ? [j[0].commonName] : [] }; } catch {}
  }
  return null;
}

/* ---------- scoring ---------- */
function termsFor(F, k) {
  if (k === "dataType") { const d = V.dataTypes.find(d => d.key === F.dataType); return d ? uniq([d.label, ...d.syn]) : []; }
  const t = [F[k], ...(F.syn[k] || [])];
  // a phrase we don't recognise is also searched word by word (skipping very common words)
  if (k === "condition" && !(F.syn[k] || []).length && /\s/.test(F[k] || "")) t.push(...F[k].split(/\s+/).filter(w => w.length >= 5 && !V.generic.includes(w.toLowerCase())));
  return uniq(t);
}
function hasTerm(text, terms) {
  return terms.some(t => {
    const s = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${s}${t.length < 5 ? "($|[^a-z0-9])" : ""}`).test(text);
  });
}
function score(F, text, dtMatch) {
  const t = text.toLowerCase(), hit = {}, used = SCORED.filter(k => F[k]);
  for (const k of used) hit[k] = k === "dataType" && dtMatch !== undefined ? dtMatch : hasTerm(t, termsFor(F, k));
  const n = used.filter(k => hit[k]).length, r = used.length ? n / used.length : 1;
  return { hit, tier: r === 1 ? "very" : r >= 0.5 ? "somewhat" : "not" };
}
const chips = (F, s) => SCORED.filter(k => F[k]).map(k => `<span class="chip ${s.hit[k] ? "yes" : "no"}">${s.hit[k] ? "✓" : "✗"} ${k === "dataType" ? "data type" : LABEL[k]}</span>`).join("");

/* ---------- papers (Europe PMC) ---------- */
const q = t => `"${t.replace(/"/g, "")}"`;
function orgTerms(F) {
  if (!F.organismName) return []; // no organism: search every species
  const [g, sp] = F.organismName.split(" ");
  const generic = ["patient", "patients", "people", "worm", "worms", "fly", "flies", "frog", "corn"];
  return uniq([F.organismName, sp ? `${g[0]}. ${sp}` : "", ...F.organismCommon.filter(c => !generic.includes(c)).slice(0, 3)]);
}
// Strict search: every field you filled must match (synonyms within a field are OR).
// Loose search: only the main field (condition, else gene, else tissue) must match; it fills the lower tiers.
const MAIN = ["condition", "gene", "tissue"];
function paperQuery(F, strict = true) {
  const fields = MAIN.filter(k => F[k]);
  const use = strict ? fields : fields.slice(0, 1);
  const clauses = use.map(k => `(${termsFor(F, k).slice(0, 20).map(q).join(" OR ")})`);
  if (!clauses.length && F.dataType) clauses.push(`(${termsFor(F, "dataType").slice(0, 5).map(q).join(" OR ")})`);
  const org = orgTerms(F);
  return [org.length ? `(${org.map(q).join(" OR ")})` : "", ...clauses].filter(Boolean).join(" AND ");
}
async function epmc(query) {
  const u = `${EBI}/europepmc/webservices/rest/search?format=json&resultType=core&pageSize=100&query=${encodeURIComponent(query)}`;
  const r = await timed(u);
  if (!r.ok) throw new Error("Europe PMC " + r.status);
  return r.json();
}
/* ---------- query variants + reciprocal rank fusion (no AI) ----------
   Each database is asked several versions of the question, and the answer lists are merged:
   an item scores 1/(60 + its rank) in every list it appears in, and items are sorted by the sum.
   Versions: every field with synonyms; every field as typed (no synonyms); main field only; second field only. */
window.DF_FUSION = true; // set false in the console to compare with the single strict-then-loose search
function variants(F) {
  const filled = MAIN.filter(k => F[k]);
  const sub = (keep, typed) => { const G = { ...F, syn: typed ? {} : F.syn }; for (const k of MAIN) if (!keep.includes(k)) G[k] = ""; return G; };
  const v = [{ name: "all", F: sub(filled) }];
  if (filled.some(k => (F.syn[k] || []).length)) v.push({ name: "typed", F: sub(filled, true) });
  if (filled.length > 1) { v.push({ name: "main", F: sub(filled.slice(0, 1)) }); v.push({ name: "alt", F: sub(filled.slice(1, 2)) }); }
  return v;
}
function fuse(lists, key) {
  const m = new Map();
  lists.forEach(l => l.forEach((it, i) => { const k = key(it); if (!k) return; const e = m.get(k) || { it, rrf: 0 }; e.rrf += 1 / (61 + i); m.set(k, e); }));
  return [...m.values()].sort((a, b) => b.rrf - a.rrf).map(e => Object.assign(e.it, { rrf: e.rrf }));
}
async function fetchPapers(F) {
  if (!window.DF_FUSION) return fetchPapersSingle(F);
  const qs = uniq(variants(F).map(v => paperQuery(v.F, true)));
  const res = await Promise.all(qs.map(q => epmc(q).catch(() => null)));
  const ok = res.filter(Boolean);
  if (!ok.length) throw new Error("Europe PMC failed");
  return { total: Math.max(...ok.map(r => r.hitCount || 0)), strict: res[0] ? res[0].hitCount : 0, query: qs[0], versions: qs.length,
    results: fuse(ok.map(r => r.resultList.result), r => r.id) };
}
async function fetchPapersSingle(F) {
  const strictQ = paperQuery(F, true), looseQ = paperQuery(F, false);
  const a = await epmc(strictQ);
  if (strictQ === looseQ || a.hitCount >= 60) return { total: a.hitCount, strict: a.hitCount, query: strictQ, results: a.resultList.result };
  const b = await epmc(looseQ), seen = new Set(a.resultList.result.map(r => r.id));
  return { total: b.hitCount, strict: a.hitCount, query: looseQ, results: [...a.resultList.result, ...b.resultList.result.filter(r => !seen.has(r.id))] };
}
const strip = s => s ? new DOMParser().parseFromString(s, "text/html").body.textContent : "";
function processPapers(F, raw) {
  const items = raw.results.map(p => {
    const ft = p.fullTextUrlList?.fullTextUrl || [];
    const free = p.isOpenAccess === "Y" || ft.some(f => f.availabilityCode === "OA" || f.availabilityCode === "F");
    const it = {
      title: strip(p.title), abstract: strip(p.abstractText), authors: p.authorString || "", year: p.pubYear || "",
      journal: p.journalInfo?.journal?.title || p.bookOrReportDetails?.publisher || (p.source === "PPR" ? "Preprint" : ""),
      doi: p.doi || "", pmcid: p.pmcid || "", oa: p.isOpenAccess === "Y", free,
      hasData: p.hasTMAccessionNumbers === "Y" || p.hasData === "Y",
      link: `https://europepmc.org/article/${p.source}/${p.id}`
    };
    it.s = score(F, `${it.title} ${it.abstract} ${(p.keywordList?.keyword || []).join(" ")}`);
    return it;
  });
  return { total: raw.total, strict: raw.strict, query: raw.query, open: items.filter(i => i.free), closed: items.filter(i => !i.free) };
}

/* ---------- data (ENA + PRIDE) ---------- */
function classify(r) {
  const src = (r.library_source || "").toUpperCase(), st = r.library_strategy || "";
  if (src.includes("SINGLE CELL")) return "scrnaseq";
  if (src.includes("METAGENOMIC") || st === "AMPLICON") return "metagenome";
  const d = V.dataTypes.find(d => d.strategies.includes(st) && !d.source);
  return d ? d.key : "other";
}
const enaSafe = t => t.toLowerCase().replace(/[^a-z0-9 \-]/g, "").trim();
function enaQuery(F, strict = true) {
  const clause = k => {
    const kw = uniq(termsFor(F, k).map(enaSafe)).filter(t => t.length >= 4 || (k === "gene" && t.length >= 3)).slice(0, 8);
    // ENA wildcards only match within one word, so "crude oil" becomes *crude* AND *oil* in the same field
    const one = (f, t) => { const w = t.split(/[\s-]+/).filter(x => x.length >= 2); return w.length > 1 ? `(${w.map(x => `${f}="*${x}*"`).join(" AND ")})` : `${f}="*${w[0] || t}*"`; };
    return kw.length ? `(${kw.flatMap(t => ["study_title", "experiment_title", "sample_title", "sample_description"].map(f => one(f, t))).join(" OR ")})` : "";
  };
  const fields = MAIN.filter(k => F[k]);
  const parts = [F.taxid ? `tax_tree(${F.taxid})` : "", ...(strict ? fields : fields.slice(0, 1)).map(clause).filter(Boolean)];
  const dt = V.dataTypes.find(d => d.key === F.dataType);
  if (dt && dt.strategies.length && (strict || parts.length === 1)) parts.push(`(${dt.strategies.map(s => `library_strategy="${s}"`).join(" OR ")})`);
  return parts.filter(Boolean).join(" AND ");
}
// every database call gives up after 45 s so a stuck request can't hang the page
const timed = (url, opt = {}) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 45000); return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t)); };
const enaPost = (path, p) => timed(`${EBI}/ena/portal/api/${path}`, { method: "POST", body: new URLSearchParams({ result: "read_run", format: "json", ...p }) }).then(r => r.ok ? r.json() : Promise.reject(r.status));
async function fetchRuns(F) {
  if (F.dataType && !SEQ_TYPES.includes(F.dataType)) return { skipped: true, total: 0, runs: [], query: "" };
  const strictQ = enaQuery(F, true), looseQ = enaQuery(F, false), both = strictQ !== looseQ;
  // extra version with fusion on: the second field alone (the main field alone is the loose search)
  const alt = window.DF_FUSION ? variants(F).find(v => v.name === "alt") : null;
  const altQ = alt ? enaQuery(alt.F, false) : "";
  let [cnt, a, b, c] = await Promise.all([
    enaPost("count", { query: looseQ }).catch(() => null),
    enaPost("search", { query: strictQ, fields: ENA_FIELDS, limit: "2000" }).catch(() => null),
    both ? enaPost("search", { query: looseQ, fields: ENA_FIELDS, limit: "500" }).catch(() => null) : [],
    altQ && altQ !== looseQ && altQ !== strictQ ? enaPost("search", { query: altQ, fields: ENA_FIELDS, limit: "500" }).catch(() => []) : []
  ]);
  // never show "0 studies" silently: if ENA counted runs but sent no list, treat it as a failed answer so the user can retry
  if (a === null && (b === null || !b.length)) throw new Error("ENA search failed");
  const total = cnt ? +(cnt.count ?? cnt[0]?.count ?? 0) : 0;
  if (total > 0 && !(a || []).length && !(b || []).length) throw new Error("ENA counted runs but returned none");
  a = a || []; b = b || [];
  const runs = fuse([a, b, c || []], r => r.run_accession);
  return { query: looseQ, strict: a.length, loose: both, total: cnt ? +(cnt.count ?? cnt[0]?.count ?? runs.length) : runs.length, runs };
}
// Other databases (see sources.js). With "Any data type" all are searched; otherwise only the one for that type.
const SEQ_TYPES = V.dataTypes.filter(d => d.strategies.length || d.key === "scrnaseq" || d.key === "metagenome").map(d => d.key);
async function fetchOther(F) {
  const S = window.DF_SOURCES, want = F.dataType ? [F.dataType] : Object.keys(S);
  const keys = want.filter(k => S[k] && !(S[k].humanOnly && F.taxid && F.taxid !== 9606));
  const fields = MAIN.filter(k => F[k]).map(k => termsFor(F, k));
  const one = k => S[k].run(orgTerms(F), fields, F).then(r => ({ k, ...r }));
  // sources marked multi are asked every version of the question and the lists are fused
  const many = async k => {
    const fl = uniq(variants(F).map(v => JSON.stringify(MAIN.filter(f => v.F[f]).map(f => termsFor(v.F, f))))).map(s => JSON.parse(s));
    const rs = await Promise.all(fl.map(f => S[k].run(orgTerms(F), f, F, { single: true }).catch(() => null)));
    const ok = rs.filter(Boolean);
    if (!ok.length) throw new Error(k + " failed");
    return { k, total: Math.max(...ok.map(r => r.total)), items: fuse(ok.map(r => r.items), i => i.study) };
  };
  const out = await Promise.all(keys.map(k => (window.DF_FUSION && S[k].multi ? many(k) : one(k)).catch(() => ({ k, failed: true, total: 0, items: [] }))));
  return out.map(o => ({ ...o, name: S[o.k].name }));
}
function processData(F, raw) {
  const groups = new Map();
  for (const r of raw.runs) {
    const dk = classify(r), key = r.study_accession + "|" + dk;
    if (!groups.has(key)) groups.set(key, { study: r.study_accession, title: r.study_title, dk, runs: [], text: r.study_title || "" });
    const g = groups.get(key);
    g.runs.push(r);
    g.text += ` ${r.experiment_title} ${r.sample_title} ${r.sample_description} ${r.tissue_type} ${r.cell_type} ${r.dev_stage} ${r.strain}`;
  }
  for (const src of raw.other || []) for (const it of src.items) if (it.study && !groups.has(it.study))
    groups.set(it.study, { study: it.study, title: it.title, dk: it.dk, runs: [], ext: it, srcName: src.name, text: `${it.title} ${it.desc}` });
  const list = [...groups.values()];
  for (const g of list) { g.s = score(F, g.text, F.dataType ? g.dk === F.dataType : undefined); g.rrf = g.ext ? g.ext.rrf || 0 : Math.max(0, ...g.runs.map(r => r.rrf || 0)); }
  if (window.DF_FUSION) list.sort((x, y) => y.rrf - x.rrf);
  return { total: raw.total, strict: raw.strict, loose: raw.loose, query: raw.query, groups: list, other: (raw.other || []).map(o => ({ name: o.name, total: o.total, failed: o.failed })), enaSkipped: raw.skipped };
}

/* ---------- search ---------- */
async function search() {
  const F = readFields();
  if (!F.organism && !F.condition && !F.gene && !F.tissue) { $("#f-condition").focus(); setStatus("Please fill in an organism or at least one of condition, gene or tissue.", true); return; }
  let org = { name: "", taxid: null, common: [] };
  if (F.organism) { setStatus("Looking up the organism…"); org = null; try { org = await resolveOrganism(F.organism); } catch {} }
  if (!org) {
    if (window.SNAPSHOT) return showSnapshot(true);
    setStatus(""); $("#taxhint").textContent = "Couldn't find that organism in the NCBI/ENA taxonomy. Check the spelling."; return;
  }
  Object.assign(F, { organismName: org.name, organismCommon: org.common || [], taxid: org.taxid });
  $("#taxhint").textContent = org.taxid ? `NCBI Taxonomy ${org.taxid}: ${org.name} (includes strains and subspecies)` : "No organism: searching all species.";
  // Papers and data load separately: whichever answers first is shown first, the other tab says it's still searching.
  const run = ++state.run;
  state.fields = F; state.demo = false; state.userTab = false; state.started = Date.now();
  state.papers = { loading: true, total: 0, open: [], closed: [] };
  state.data = { loading: true, total: 0, groups: [] };
  setStatus("");
  renderResults();
  clearInterval(state.ticker);
  state.ticker = setInterval(() => { if (state.papers.loading || state.data.loading) renderResults(); else clearInterval(state.ticker); }, 1000);
  const retry = f => f(F).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => f(F)));
  const arrived = which => { if (!state.userTab && state[which === "papers" ? "data" : "papers"].loading) state.tab = which; renderResults(); };
  const papersP = retry(fetchPapers).then(p => { if (run !== state.run) return; state.papers = processPapers(F, p); arrived("papers"); })
    .catch(() => { if (run !== state.run) return; state.papers = { failed: true, total: 0, open: [], closed: [] }; renderResults(); });
  const dataP = Promise.all([retry(fetchRuns).catch(e => ({ failed: true, total: 0, runs: [], query: "" })), fetchOther(F)]).then(([d, other]) => {
      if (run !== state.run) return;
      if (d.failed && other.every(o => o.failed || !o.items.length)) throw new Error("no data source answered");
      state.data = processData(F, { ...d, other }); state.data.enaFailed = d.failed; arrived("data"); })
    .catch(() => { if (run !== state.run) return; state.data = { failed: true, total: 0, groups: [] }; renderResults(); });
  await Promise.all([papersP, dataP]);
  if (run === state.run && state.papers.failed && state.data.failed && window.SNAPSHOT) showSnapshot(true);
}
function setStatus(t, err) { const s = $("#status"); s.textContent = t; s.className = err ? "status err" : "status"; s.hidden = !t; }

async function readQuestion() {
  const text = $("#question").value.trim();
  if (!text) return;
  state.question = text;
  const F = parseQuestion(text);
  if (F.control) F.syn.control = controlSyn(F);
  if (!F.organism) {
    const o = await organismFromWords(norm(text).replace(/-/g, " ").trim());
    if (o) {
      F.organism = o.name;
      const drop = x => (x || "").toLowerCase().replace(o.found, "").replace(/\s+/g, " ").trim();
      F.condition = drop(F.condition); F.tissue = drop(F.tissue);
      F.unused = (F.unused || []).filter(u => !o.found.split(" ").includes(u));
    }
  }
  renderFields(F);
  // widen condition and tissue with ontology synonyms
  for (const k of ["condition", "tissue"]) {
    if (!F[k]) continue;
    const parts = [F[k], ...(F[k].includes(" ") ? F[k].split(" ").filter(w => w.length >= 4 && !V.generic.includes(w) && !V.filler.includes(w)) : [])];
    const extra = uniq((await Promise.all(parts.slice(0, 4).map(olsSynonyms))).flat());
    if (k === "condition" && extra.length && $("#condhint")) $("#condhint").textContent += ` Found ${extra.length} more in biology ontologies.`;
    const box = $("#s-" + k);
    if (box && extra.length) box.value = uniq([...box.value.split(","), ...extra]).filter(s => s !== F[k].toLowerCase()).join(", ");
  }
}

/* ---------- results ---------- */
const fmtN = n => (+n || 0).toLocaleString("en-US");
const fmtB = b => { b = +b || 0; return b > 1e9 ? (b / 1e9).toFixed(1) + " GB" : b > 1e6 ? (b / 1e6).toFixed(0) + " MB" : b ? (b / 1e3).toFixed(0) + " KB" : ""; };
const fastqs = r => (r.fastq_ftp || "").split(";").filter(Boolean).map(u => "https://" + u);
const runBytes = r => (r.fastq_bytes || "").split(";").reduce((a, b) => a + (+b || 0), 0);

function resultTips(P, D, F) {
  const t = [], filled = MAIN.filter(k => F[k]);
  if (D.failed) D = { failed: true, total: NaN, groups: [] }; // unknown, not zero
  if (P.failed) P = { total: NaN, open: [], closed: [] };
  const nStudies = D.groups.length;
  if (!D.failed && nStudies === 0 && P.total === 0) t.push("Nothing found. Try a broader or different word for the condition, or check the organism name.");
  else {
    if (D.loose && D.strict === 0 && D.total) t.push(`No dataset mentions all of ${filled.map(k => LABEL[k]).join(" + ")}, so the data shown matches your ${LABEL[filled[0]]} only. Try removing the ${filled.slice(1).map(k => LABEL[k]).join(" or ")}.`);
    if (!D.failed && nStudies === 0) t.push("No dataset mentions these words. Study titles are short, so try a simpler or more common term for the condition.");
    if (D.total > 3000 || (P.strict ?? P.total) > 5000) t.push(`That's a lot of results. Narrow it by adding ${["tissue", "gene"].filter(k => !F[k]).concat(F.dataType ? [] : ["a data type"]).join(", ") || "more specific words"}.`);
  }
  return t.length ? `<ul class="tips">${t.map(x => `<li>${x}</li>`).join("")}</ul>` : "";
}
function renderResults() {
  const P = state.papers, D = state.data, F = state.fields;
  const pc = t => P.open.filter(i => i.s.tier === t).length;
  const dc = t => D.groups.filter(g => g.s.tier === t).length;
  $("#results").hidden = false;
  const badge = (X, n) => X.loading ? "searching…" : X.failed ? "no answer" : n;
  $("#tabs").innerHTML = `
    <button role="tab" data-tab="papers" aria-selected="${state.tab === "papers"}">Papers <span>${badge(P, fmtN(P.open.length + P.closed.length))}</span></button>
    <button role="tab" data-tab="data" aria-selected="${state.tab === "data"}">Data <span>${badge(D, fmtN(D.groups.length) + " studies")}</span></button>`;
  const X = state.tab === "papers" ? P : D, name = state.tab === "papers" ? "papers in Europe PMC" : "sequencing data in ENA and PRIDE";
  if (X.loading || X.failed) {
    const secs = Math.round((Date.now() - state.started) / 1000);
    $("#subtabs").innerHTML = "";
    $("#panel").innerHTML = X.loading
      ? `<p class="loading"><span class="spin"></span>Still searching ${name}… ${secs} s so far. This usually takes 5 to 30 seconds.${(state.tab === "papers" ? D : P).loading || (state.tab === "papers" ? D : P).failed ? "" : ` The ${state.tab === "papers" ? "Data" : "Papers"} tab is ready to look at meanwhile.`}</p>`
      : `<p class="loading err">The ${state.tab === "papers" ? "Europe PMC" : "ENA"} database didn't answer this time. The other tab still has results. Click “Search public data” again in a minute to retry.</p>`;
    return;
  }
  const sub = state.tab === "papers"
    ? [...TIERS.map(([k, l]) => [k, l, pc(k)]), ["closed", "Closed access", P.closed.length]]
    : TIERS.map(([k, l]) => [k, l, dc(k)]);
  const cur = state.tab === "papers" ? "ptier" : "dtier";
  $("#subtabs").innerHTML = sub.map(([k, l, n]) => `<button data-tier="${k}" aria-pressed="${state[cur] === k}">${l} <span>${n}</span></button>`).join("");
  $("#panel").innerHTML = (P.loading || D.loading ? "" : resultTips(P, D, F)) + (state.tab === "papers" ? papersHTML(P, F) : dataHTML(D, F));
}

function papersHTML(P, F) {
  const t = state.ptier;
  const list = t === "closed" ? P.closed : P.open.filter(i => i.s.tier === t);
  const note = t === "closed"
    ? `<p class="note">These papers look relevant but are behind a paywall, so the tool can't read their full text. Open them through your library.</p>`
    : `<p class="note">Showing the ${fmtN(P.open.length + P.closed.length)} best matches of ${fmtN(P.total)} papers in Europe PMC. Grouped by how many of your fields appear in the title or abstract.</p>`;
  if (!list.length) return note + `<p class="empty">No papers in this group.</p>`;
  return note + `<ol class="papers">` + list.map(p => {
    const short = p.abstract.length > 320 ? p.abstract.slice(0, 320).replace(/\s\S*$/, "") + "…" : p.abstract;
    return `<li>
      <a class="ptitle" href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.title)}</a>
      <div class="meta">${esc(p.authors.split(", ").slice(0, 3).join(", "))}${p.authors.split(", ").length > 3 ? " et al." : ""} · ${esc(p.journal)} ${esc(p.year)}</div>
      <div class="chips">${chips(F, p.s)}${p.oa ? `<span class="chip tag">Open access</span>` : p.free ? `<span class="chip tag">Free to read</span>` : `<span class="chip tag lock">Paywalled</span>`}${p.hasData ? `<span class="chip tag data">Mentions data accessions</span>` : ""}${t === "closed" ? `<span class="chip tag">${TIERS.find(x => x[0] === p.s.tier)[1]}</span>` : ""}</div>
      ${p.abstract ? (short === p.abstract ? `<p class="abs">${esc(p.abstract)}</p>` : `<details class="abs"><summary>${esc(short)}</summary><p>${esc(p.abstract)}</p></details>`) : `<p class="abs muted">No abstract available.</p>`}
      ${p.doi ? `<div class="meta"><a href="https://doi.org/${esc(p.doi)}" target="_blank" rel="noopener">doi:${esc(p.doi)}</a></div>` : ""}
    </li>`;
  }).join("") + `</ol>`;
}

function dataHTML(D, F) {
  const groups = D.groups.filter(g => g.s.tier === state.dtier);
  const runs = groups.flatMap(g => g.runs);
  const srcs = [D.enaSkipped ? null : D.enaFailed ? "ENA sequencing runs: no answer" : `ENA (all of NCBI SRA) ${fmtN(D.total)} sequencing runs`,
    ...(D.other || []).map(o => o.failed ? `${o.name}: no answer` : `${o.name} ${fmtN(o.total)}`)].filter(Boolean);
  const note = `<p class="note">Searched: ${srcs.map(esc).join(" · ")}. ${fmtN(D.groups.length)} studies shown in total. Each is grouped by how many of your fields its title and description mention.${D.total > D.groups.reduce((a, g) => a + g.runs.length, 0) ? ` Showing ${fmtN(D.groups.reduce((a, g) => a + g.runs.length, 0))} of them: every run that matches all your fields, then others that match your main field. Add detail to narrow it.` : ""}</p>`;
  if (!groups.length) return note + `<p class="empty">No studies in this group.</p>`;
  const order = V.dataTypes.map(d => d.key).sort((a, b) => (b === F.dataType) - (a === F.dataType));
  const tierBar = !runs.length ? "" : `<div class="dl"><span>All ${fmtN(runs.length)} runs in this group, ${fmtB(runs.reduce((a, r) => a + runBytes(r), 0))}:</span>
    <button data-dl="csv" data-scope="tier">Metadata CSV</button><button data-dl="sh" data-scope="tier">Download script</button><button data-dl="txt" data-scope="tier">Link list</button></div>`;
  const present = order.filter(k => groups.some(g => g.dk === k));
  const jump = present.length > 1 ? `<nav class="jump" aria-label="Data types in this group">${present.map(k => `<a href="#dt-${k}">${esc(V.dataTypes.find(d => d.key === k).label)} <b>${groups.filter(g => g.dk === k).length}</b></a>`).join("")}</nav>` : "";
  return note + jump + tierBar + order.map(k => {
    const gs = groups.filter(g => g.dk === k);
    if (!gs.length) return "";
    const d = V.dataTypes.find(d => d.key === k), n = gs.reduce((a, g) => a + g.runs.length, 0);
    const pipe = d.pipeline
      ? `<div class="pipe"><span class="plabel">Suggested pipeline: <a href="${d.pipeline.url}" target="_blank" rel="noopener">${esc(d.pipeline.name)}</a></span><ol>${d.pipeline.steps.map(([s, t]) => `<li><small>${esc(s)}</small>${esc(t)}</li>`).join("")}</ol></div>`
      : `<div class="pipe"><span class="plabel">No standard pipeline is suggested for this data type yet.</span></div>`;
    return `<section class="dtype" id="dt-${k}">
      <header><h3>${esc(d.label)}</h3><span class="count">${gs.length} ${gs.length === 1 ? "study" : "studies"}${n ? `, ${fmtN(n)} runs` : ""}</span>
      ${n ? `<span class="dlmini"><button data-dl="csv" data-scope="${k}">CSV</button><button data-dl="sh" data-scope="${k}">Script</button></span>` : ""}</header>
      ${pipe}
      ${gs.map(g => studyHTML(g, F)).join("")}
    </section>`;
  }).join("");
}
function studyHTML(g, F) {
  if (g.ext) return `<details class="study"><summary><span class="acc">${esc(g.study)}</span> <span class="stitle">${esc(g.title)}</span><span class="chips">${chips(F, g.s)}<span class="chip tag">${esc(g.srcName)}</span></span></summary>
    ${g.ext.desc ? `<p class="abs">${esc(g.ext.desc)}</p>` : ""}<p class="meta"><a href="${esc(g.ext.link)}" target="_blank" rel="noopener">Open ${esc(g.study)} in ${esc(g.srcName)}</a> to see and download its files.</p></details>`;
  const rows = g.runs.map(r => `<tr><td><a href="https://www.ebi.ac.uk/ena/browser/view/${esc(r.run_accession)}" target="_blank" rel="noopener">${esc(r.run_accession)}</a></td>
    <td class="wrap">${esc(r.sample_title || r.experiment_title)}</td><td>${esc((r.library_layout || "").toLowerCase())}</td><td class="num">${fmtN(r.read_count)}</td>
    <td class="files">${fastqs(r).map(u => `<a href="${esc(u)}">${(u.match(/_(\d)\.f(ast)?q/) || [])[1] ? "R" + u.match(/_(\d)\.f(ast)?q/)[1] : "FASTQ"}</a>`).join(" ") || "<span class='muted'>none</span>"} <small>${fmtB(runBytes(r))}</small></td></tr>`).join("");
  return `<details class="study"><summary><span class="acc">${esc(g.study)}</span> <span class="stitle">${esc(g.title)}</span>
    <span class="chips">${chips(F, g.s)}<span class="chip tag">${g.runs.length} ${g.runs.length === 1 ? "run" : "runs"}</span></span></summary>
    <p class="meta"><a href="https://www.ebi.ac.uk/ena/browser/view/${esc(g.study)}" target="_blank" rel="noopener">Study page in ENA</a> · ${esc(g.runs[0]?.instrument_model || "")} · public since ${esc(g.runs[0]?.first_public || "")}</p>
    <div class="scroll"><table><thead><tr><th>Run</th><th>Sample</th><th>Layout</th><th class="num">Reads</th><th>Files</th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

/* ---------- downloads ---------- */
const CSV_COLS = ["run_accession", "study_accession", "data_type", "similarity", "scientific_name", "study_title", "experiment_title", "sample_title", "sample_description", "tissue_type", "cell_type", "dev_stage", "strain", "library_strategy", "library_source", "library_layout", "instrument_model", "read_count", "fastq_bytes", "first_public", "fastq_urls"];
function selectedRuns(scope) {
  return state.data.groups.filter(g => g.s.tier === state.dtier && (scope === "tier" || g.dk === scope))
    .flatMap(g => g.runs.map(r => ({ ...r, data_type: V.dataTypes.find(d => d.key === g.dk).label, similarity: TIERS.find(t => t[0] === g.s.tier)[1], fastq_urls: fastqs(r).join(" ") })));
}
function download(kind, scope) {
  const runs = selectedRuns(scope), stamp = new Date().toISOString().slice(0, 10);
  const head = `Data finder export, ${stamp}\nQuestion: ${$("#sentence").textContent}\nENA query: ${state.data.query}`;
  let text, name, type = "text/plain";
  if (kind === "csv") {
    const cell = v => { v = String(v ?? ""); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    text = [CSV_COLS.join(","), ...runs.map(r => CSV_COLS.map(c => cell(r[c])).join(","))].join("\n");
    name = `metadata_${stamp}.csv`; type = "text/csv";
  } else if (kind === "sh") {
    const urls = runs.flatMap(fastqs), total = runs.reduce((a, r) => a + runBytes(r), 0);
    text = `#!/usr/bin/env bash\n# ${head.replace(/\n/g, "\n# ")}\n# ${urls.length} FASTQ files, about ${fmtB(total)} in total.\n# Run with:  bash download_${stamp}.sh   (needs wget; safe to re-run, it resumes)\nset -e\nmkdir -p fastq && cd fastq\n` + urls.map(u => `wget -c "${u}"`).join("\n") + "\n";
    name = `download_${stamp}.sh`;
  } else {
    text = runs.flatMap(fastqs).join("\n") + "\n"; name = `fastq_links_${stamp}.txt`;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  if (state.demo) setStatus("Downloads are switched off in this preview. They work on the real website.", true);
}

/* ---------- saved example for previews that can't reach the internet ---------- */
function showSnapshot(failed) {
  const S = window.SNAPSHOT;
  $("#question").value = S.question; state.question = S.question;
  renderFields(S.fields);
  const F = { ...S.fields, ...S.org };
  state.fields = F; state.demo = true;
  state.papers = processPapers(F, S.papers);
  state.data = processData(F, S.data);
  $("#taxhint").textContent = `NCBI Taxonomy ${F.taxid}: ${F.organismName}`;
  setStatus(failed ? "This preview can't reach the databases, so it shows a saved result for the first example (captured " + S.captured + "). Live searching works on the real website." : "Saved example from " + S.captured + ". Live searching works on the real website.", failed);
  if (S.data.trimmed) $("#status").textContent += " To keep the preview small it shows only a few runs per study.";
  renderResults();
}

/* ---------- wiring ---------- */
$("#examples").innerHTML = V.examples.map(e => `<button type="button">${esc(e)}</button>`).join("");
$("#examples").addEventListener("click", e => { if (e.target.tagName === "BUTTON") { $("#question").value = e.target.textContent; readQuestion(); window.scrollTo({ top: 0, behavior: "smooth" }); } });
$("#qform").addEventListener("submit", e => { e.preventDefault(); readQuestion(); });
$("#fform").addEventListener("submit", e => { e.preventDefault(); search(); });
$("#tabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state.tab = b.dataset.tab; state.userTab = true; renderResults(); } });
$("#subtabs").addEventListener("click", e => { const b = e.target.closest("button"); if (b) { state[state.tab === "papers" ? "ptier" : "dtier"] = b.dataset.tier; renderResults(); } });
$("#panel").addEventListener("click", e => { const b = e.target.closest("button[data-dl]"); if (b) download(b.dataset.dl, b.dataset.scope); });
if (window.SNAPSHOT) showSnapshot(false);
window.__df2 = { readQuestion, search, state, setQuestion: q => { $("#question").value = q; } };
window.__df = { parseQuestion, controlSyn, paperQuery, enaQuery, score, classify, state };
}
