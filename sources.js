// Non-sequencing sources. Each returns a list of studies { study, title, desc, link, dk, source }.
// All are free public APIs that answer browsers directly (checked 2026-12-01).
window.DF_SOURCES = (() => {
  const EBI = "https://www.ebi.ac.uk";
  const get = async (url, opt) => {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 45000);
    try { const r = await fetch(url, { ...opt, signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    finally { clearTimeout(t); }
  };
  const qt = t => /\s|-/.test(t) ? `"${t.replace(/"/g, "")}"` : t.replace(/[^\w.]/g, "");
  const orClause = terms => terms.length ? `(${terms.slice(0, 12).map(qt).join(" OR ")})` : "";
  // strict: organism AND every filled field; loose: organism AND main field only
  const boolQuery = (orgTerms, fieldTerms, strict) => {
    const parts = [orClause(orgTerms), ...(strict ? fieldTerms : fieldTerms.slice(0, 1)).map(orClause)].filter(Boolean);
    return parts.join(" AND ");
  };
  const clip = s => { s = String(s || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(); return s.length > 400 ? s.slice(0, 400).replace(/\s\S*$/, "") + "…" : s; };

  // EBI Search covers PRIDE, MetaboLights, PDBe and BioStudies (incl. BioImage Archive / EMPIAR) with one API
  const ebiSearch = (domain, dk, link, extra = "") => async (org, fields, F, opt) => {
    const run = async strict => {
      const q = boolQuery(org, fields, strict) + extra;
      const j = await get(`${EBI}/ebisearch/ws/rest/${domain}?query=${encodeURIComponent(q)}&format=json&size=100&fields=name,description`);
      return { total: j.hitCount || 0, items: (j.entries || []).map(e => ({ study: e.acc || e.id, title: clip(e.fields?.name?.[0]), desc: clip(e.fields?.description?.[0]), link: link(e.acc || e.id), dk, source: domain })) };
    };
    return strictThenLoose(run, fields, opt);
  };
  // opt.single: run only the version given (the page asks several versions itself and fuses them)
  async function strictThenLoose(run, fields, opt) {
    const a = await run(true);
    if (opt && opt.single) return a;
    if (fields.length < 2 || a.items.length >= 20) return a;
    const b = await run(false).catch(() => ({ total: a.total, items: [] }));
    const seen = new Set(a.items.map(i => i.study));
    return { total: Math.max(a.total, b.total), items: [...a.items, ...b.items.filter(i => !seen.has(i.study))] };
  }

  const S = {
    proteomics: { name: "PRIDE", multi: true, run: ebiSearch("pride", "proteomics", a => `https://www.ebi.ac.uk/pride/archive/projects/${a}`) },
    metabolomics: { name: "MetaboLights", multi: true, run: ebiSearch("metabolights", "metabolomics", a => `https://www.ebi.ac.uk/metabolights/${a}`) },
    structure: { name: "PDBe (Protein Data Bank)", multi: true, run: ebiSearch("pdbe", "structure", a => `https://www.ebi.ac.uk/pdbe/entry/pdb/${a}`) },
    imaging: { name: "BioImage Archive / EMPIAR", multi: true, run: ebiSearch("biostudies", "imaging", a => `https://www.ebi.ac.uk/biostudies/studies/${a}`, " AND collection:BioImages") },

    // NCBI GEO series measured on microarrays (array data is not in ENA)
    array: { name: "NCBI GEO", run: async (org, fields, F) => {
      const run = async strict => {
        const f = (strict ? fields : fields.slice(0, 1)).map(t => `(${t.slice(0, 10).map(x => `"${x}"`).join(" OR ")})`);
        const term = [F.organismName ? `"${F.organismName}"[Organism]` : "", `gse[ETYP]`, `"expression profiling by array"[DataSet Type]`, ...f].filter(Boolean).join(" AND ");
        const s = await get(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=gds&retmode=json&retmax=100&term=${encodeURIComponent(term)}`);
        const ids = s.esearchresult?.idlist || [];
        if (!ids.length) return { total: +s.esearchresult?.count || 0, items: [] };
        const d = await get(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=gds&retmode=json&id=${ids.join(",")}`);
        return { total: +s.esearchresult.count, items: ids.map(id => d.result?.[id]).filter(Boolean).map(r => ({
          study: r.accession, title: clip(r.title), desc: clip(`${r.n_samples} samples. ${r.summary}`), link: `https://www.ncbi.nlm.nih.gov/geo/query/acc.cgi?acc=${r.accession}`, dk: "array", source: "geo" })) };
      };
      return strictThenLoose(run, fields);
    } },

    // human studies only
    // uses only the words you typed (not the synonym lists), because trial records match synonyms too loosely
    clinical: { name: "ClinicalTrials.gov", humanOnly: true, run: async (org, _fields, F) => {
      // each typed word must appear (so "metformin aging" finds trials mentioning both, not the exact phrase)
      const fields = ["condition", "gene", "tissue"].filter(k => F[k]).map(k => String(F[k]).replace(/["()]/g, " ").split(/\s+/).filter(w => w.length > 2));
      const run = async strict => {
        const term = (strict ? fields : fields.slice(0, 1)).map(ws => ws.join(" AND ")).filter(Boolean).join(" AND ");
        // try the exact phrase first ("long covid"); fall back to every word when the phrase finds little
        const phrase = (strict ? fields : fields.slice(0, 1)).map(ws => ws.length > 1 ? `"${ws.join(" ")}"` : ws[0]).filter(Boolean).join(" AND ");
        if (phrase !== term) { const p = await get(`https://clinicaltrials.gov/api/v2/studies?pageSize=100&countTotal=true&query.term=${encodeURIComponent(phrase)}`).catch(() => null);
          if (p && (p.totalCount || 0) >= 10) return toItems(p); }
        if (!term) return { total: 0, items: [] };
        return toItems(await get(`https://clinicaltrials.gov/api/v2/studies?pageSize=100&countTotal=true&query.term=${encodeURIComponent(term)}`));
      };
      const toItems = j => ({ total: j.totalCount || 0, items: (j.studies || []).map(st => { const p = st.protocolSection || {}, id = p.identificationModule || {};
          return { study: id.nctId, title: clip(id.briefTitle), desc: clip(`${p.statusModule?.overallStatus || ""}. ${p.descriptionModule?.briefSummary || ""}`), link: `https://clinicaltrials.gov/study/${id.nctId}`, dk: "clinical", source: "clinicaltrials" }; }) });
      return strictThenLoose(run, fields);
    } },

    // DataCite indexes Zenodo, Figshare, Dryad and most university repositories
    datasets: { name: "DataCite (Zenodo, Figshare, Dryad…)", multi: true, run: async (org, fields, F, opt) => {
      const run = async strict => {
        const q = boolQuery(org, fields, strict);
        const j = await get(`https://api.datacite.org/dois?resource-type-id=dataset&page[size]=100&query=${encodeURIComponent(q)}`);
        return { total: j.meta?.total || 0, items: (j.data || []).map(d => { const a = d.attributes || {};
          return { study: a.doi, title: clip(a.titles?.[0]?.title), desc: clip(`${a.publisher || ""} ${a.publicationYear || ""}. ${(a.descriptions || [])[0]?.description || ""}`), link: `https://doi.org/${a.doi}`, dk: "datasets", source: "datacite" }; }) };
      };
      return strictThenLoose(run, fields, opt);
    } }
  };
  return S;
})();
