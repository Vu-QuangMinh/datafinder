// Offline check of question reading. Run: node tests/parse_test.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const lines = fs.readFileSync(path.join(__dirname, process.argv[2] || 'questions.txt'), 'utf8').split('\n');
const cases = []; let group = '';
for (const l of lines) { if (l.startsWith('## ')) { group = l.slice(3).trim(); continue; } if (!l.trim() || l.startsWith('#')) continue;
  const [q, taxid, dt, cond, tissue, gene, control] = l.split('|').map(s => s.trim()); cases.push({ group, q, taxid, dt, cond, tissue, gene, control }); }
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + path.join(__dirname, '..', 'index.html'));
  const out = await p.evaluate(cases => cases.map(c => {
    const F = __df.parseQuestion(c.q); F.syn.control = __df.controlSyn(F);
    const o = VOCAB.organisms.find(o => o.name === F.organism);
    const has = (exp, got, syn) => exp === '-' ? !got : !!got && [got, ...(syn || [])].some(x => x.toLowerCase().includes(exp.toLowerCase().slice(0, Math.max(4, exp.length - 2))));
    const r = {
      organism: c.taxid === 'none' ? !F.organism : c.taxid === '-' ? true : o ? String(o.taxid) === c.taxid : F.organism ? 'lookup' : false,
      dataType: (c.dt === '-' ? '' : c.dt) === F.dataType,
      condition: has(c.cond, F.condition, F.syn.condition),
      tissue: has(c.tissue, F.tissue, F.syn.tissue),
      gene: c.gene === '-' ? !F.gene : (F.gene || '').toLowerCase() === c.gene.toLowerCase(),
      control: has(c.control, F.control, F.syn.control),
    };
    return { ...c, F: { o: F.organism, d: F.dataType, c: F.condition, t: F.tissue, g: F.gene, k: F.control }, r };
  }), cases);
  await b.close();
  const groups = [...new Set(out.map(o => o.group))], fields = ['organism', 'dataType', 'condition', 'tissue', 'gene', 'control'];
  for (const g of groups) {
    const os = out.filter(o => o.group === g);
    const perfect = os.filter(o => fields.every(f => o.r[f] === true || o.r[f] === 'lookup')).length;
    console.log(`\n${g}: ${perfect}/${os.length} fully right. ` + fields.map(f => `${f} ${os.filter(o => o.r[f] === true || o.r[f] === 'lookup').length}`).join(', '));
  }
  console.log('\nMISSES');
  for (const o of out) { const bad = fields.filter(f => o.r[f] === false); if (bad.length) console.log(`[${o.group}] ${o.q}\n   wrong: ${bad.join(',')}  got ${JSON.stringify(o.F)}`); }
  fs.writeFileSync(path.join(__dirname, (process.argv[2] || 'questions.txt').replace('.txt','_results.json')), JSON.stringify(out, null, 1));
})();
