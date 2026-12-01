# Data Finder

Ask a biology question and see the papers and public sequencing data that already exist for it, before generating new data.

It is a static website: the visitor's browser asks public databases directly. No server, no accounts, no AI, no cost per search.

- Papers: Europe PMC
- Sequencing runs: ENA (mirrors NCBI SRA and DDBJ)
- Proteomics: PRIDE
- Synonyms: EBI Ontology Lookup Service (EFO, UBERON, CL, MONDO)
- Organisms: NCBI Taxonomy via ENA

Files: `index.html` (page and styles), `app.js` (search and display), `vocab.js` (word lists for reading questions; add words here).

Hosted free with GitHub Pages.
