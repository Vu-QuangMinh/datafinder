// Word lists used to read a question without any AI.
// Everything here is plain data: add a line to teach the tool a new word.
window.VOCAB = {
  organisms: [
    { name: "Caenorhabditis elegans", taxid: 6239, syn: ["c. elegans", "c.elegans", "c elegans", "caenorhabditis", "worm", "worms", "nematode"] },
    { name: "Homo sapiens", taxid: 9606, syn: ["human", "humans", "patient", "patients", "people"] },
    { name: "Mus musculus", taxid: 10090, syn: ["mouse", "mice", "murine"] },
    { name: "Rattus norvegicus", taxid: 10116, syn: ["rat", "rats"] },
    { name: "Danio rerio", taxid: 7955, syn: ["zebrafish", "zebra fish"] },
    { name: "Drosophila melanogaster", taxid: 7227, syn: ["drosophila", "fruit fly", "fruit flies", "fly", "flies", "d. melanogaster"] },
    { name: "Saccharomyces cerevisiae", taxid: 4932, syn: ["yeast", "budding yeast", "s. cerevisiae"] },
    { name: "Schizosaccharomyces pombe", taxid: 4896, syn: ["fission yeast", "s. pombe", "pombe"] },
    { name: "Arabidopsis thaliana", taxid: 3702, syn: ["arabidopsis", "thale cress", "a. thaliana"] },
    { name: "Oryza sativa", taxid: 4530, syn: ["rice"] },
    { name: "Zea mays", taxid: 4577, syn: ["maize", "corn"] },
    { name: "Escherichia coli", taxid: 562, syn: ["e. coli", "e.coli", "ecoli"] },
    { name: "Bacillus subtilis", taxid: 1423, syn: ["b. subtilis"] },
    { name: "Pseudomonas aeruginosa", taxid: 287, syn: ["p. aeruginosa", "pseudomonas"] },
    { name: "Mycobacterium tuberculosis", taxid: 1773, syn: ["m. tuberculosis", "tuberculosis bacteria"] },
    { name: "Gallus gallus", taxid: 9031, syn: ["chicken", "chick"] },
    { name: "Sus scrofa", taxid: 9823, syn: ["pig", "pigs", "swine", "porcine"] },
    { name: "Bos taurus", taxid: 9913, syn: ["cow", "cattle", "bovine"] },
    { name: "Xenopus laevis", taxid: 8355, syn: ["xenopus", "frog", "african clawed frog"] }
  ],

  // strategies = ENA library_strategy values; source = ENA library_source rule
  dataTypes: [
    { key: "rnaseq", label: "Bulk RNA-seq", syn: ["rna-seq", "rnaseq", "rna seq", "transcriptome", "transcriptomic", "transcriptomics", "gene expression", "expression"],
      strategies: ["RNA-Seq"], notSource: "SINGLE CELL",
      pipeline: { name: "nf-core/rnaseq", url: "https://nf-co.re/rnaseq", steps: [["Quality check", "FastQC"], ["Trimming", "fastp"], ["Alignment", "STAR (or Salmon for quick counts)"], ["Quantification", "featureCounts / Salmon"], ["Statistics", "DESeq2"]] } },
    { key: "scrnaseq", label: "Single-cell RNA-seq", syn: ["scrna-seq", "scrnaseq", "single cell", "single-cell", "snrna-seq", "single nucleus", "single-nucleus"],
      strategies: ["RNA-Seq"], source: "SINGLE CELL",
      pipeline: { name: "nf-core/scrnaseq", url: "https://nf-co.re/scrnaseq", steps: [["Quality check", "FastQC"], ["Alignment + counting", "STARsolo or Cell Ranger"], ["Cell filtering", "Scanpy / Seurat QC"], ["Clustering", "Scanpy / Seurat"], ["Statistics", "Pseudobulk DESeq2"]] } },
    { key: "smallrna", label: "Small RNA / miRNA-seq", syn: ["mirna", "mirna-seq", "small rna", "microrna", "ncrna", "smrna", "pirna", "sirna"],
      strategies: ["miRNA-Seq", "ncRNA-Seq"],
      pipeline: { name: "nf-core/smrnaseq", url: "https://nf-co.re/smrnaseq", steps: [["Quality check", "FastQC"], ["Adapter trimming", "fastp"], ["Alignment", "Bowtie (miRBase / genome)"], ["Quantification", "mirtop / edgeR"], ["Statistics", "DESeq2 / edgeR"]] } },
    { key: "chip", label: "ChIP-seq / CUT&RUN", syn: ["chip-seq", "chipseq", "chip seq", "histone", "binding site", "binding sites", "cut&run", "cut and run", "cutandrun"],
      strategies: ["ChIP-Seq", "ChIP"],
      pipeline: { name: "nf-core/chipseq", url: "https://nf-co.re/chipseq", steps: [["Quality check", "FastQC"], ["Trimming", "Trim Galore"], ["Alignment", "BWA-MEM"], ["Peak calling", "MACS2"], ["Differential binding", "DiffBind / DESeq2"]] } },
    { key: "atac", label: "ATAC-seq / chromatin accessibility", syn: ["atac", "atac-seq", "atacseq", "chromatin accessibility", "open chromatin", "dnase-seq", "mnase-seq"],
      strategies: ["ATAC-seq", "DNase-Hypersensitivity", "MNase-Seq", "FAIRE-seq"],
      pipeline: { name: "nf-core/atacseq", url: "https://nf-co.re/atacseq", steps: [["Quality check", "FastQC"], ["Trimming", "Trim Galore"], ["Alignment", "BWA-MEM"], ["Peak calling", "MACS2"], ["Differential accessibility", "DESeq2"]] } },
    { key: "wgs", label: "Whole genome / exome (variants)", syn: ["wgs", "whole genome", "genome sequencing", "variant", "variants", "snp", "snps", "mutations", "resequencing", "exome", "wxs"],
      strategies: ["WGS", "WXS", "WCS", "Targeted-Capture"], notSource: "METAGENOMIC",
      pipeline: { name: "nf-core/sarek", url: "https://nf-co.re/sarek", steps: [["Quality check", "FastQC"], ["Trimming", "fastp"], ["Alignment", "BWA-MEM"], ["Post-alignment", "GATK MarkDuplicates + BQSR"], ["Variant calling", "GATK HaplotypeCaller"], ["Annotation", "VEP / snpEff"]] } },
    { key: "methyl", label: "DNA methylation", syn: ["methylation", "bisulfite", "wgbs", "rrbs", "methylome", "5mc"],
      strategies: ["Bisulfite-Seq", "MeDIP-Seq", "MBD-Seq", "MRE-Seq"],
      pipeline: { name: "nf-core/methylseq", url: "https://nf-co.re/methylseq", steps: [["Quality check", "FastQC"], ["Trimming", "Trim Galore"], ["Alignment", "Bismark"], ["Methylation calling", "Bismark extractor"], ["Statistics", "methylKit / DSS"]] } },
    { key: "metagenome", label: "Metagenomics / microbiome", syn: ["metagenome", "metagenomic", "metagenomics", "microbiome", "16s", "amplicon", "metabarcoding", "microbiota"],
      strategies: ["AMPLICON"], source: "METAGENOMIC",
      pipeline: { name: "nf-core/ampliseq or nf-core/mag", url: "https://nf-co.re/ampliseq", steps: [["Quality check", "FastQC"], ["Trimming", "Cutadapt"], ["Denoising / assembly", "DADA2 (amplicon) or MEGAHIT (shotgun)"], ["Taxonomy", "SILVA classifier / Kraken2"], ["Statistics", "phyloseq / ANCOM"]] } },
    { key: "hic", label: "Hi-C / 3D genome", syn: ["hi-c", "hic", "3d genome", "chromatin conformation"],
      strategies: ["Hi-C", "ChIA-PET", "Tethered Chromatin Conformation Capture"],
      pipeline: { name: "nf-core/hic", url: "https://nf-co.re/hic", steps: [["Quality check", "FastQC"], ["Alignment", "Bowtie2"], ["Contact maps", "HiC-Pro / cooler"], ["Domains and loops", "TADbit / HiCExplorer"]] } },
    { key: "proteomics", label: "Proteomics (mass spec)", syn: ["proteomics", "proteome", "proteomic", "mass spec", "mass spectrometry", "protein abundance"],
      strategies: [],
      pipeline: { name: "nf-core/quantms", url: "https://nf-co.re/quantms", steps: [["File conversion", "ThermoRawFileParser"], ["Peptide search", "Comet / MSGF+"], ["Rescoring", "Percolator"], ["Quantification", "proteomicsLFQ"], ["Statistics", "MSstats"]] } },
    { key: "other", label: "Other sequencing", syn: [], strategies: [],
      pipeline: null }
  ],

  // Each group is one idea; typing any word in a group searches the whole group.
  conditions: [
    ["anaerobic", "anoxia", "anoxic", "hypoxia", "hypoxic", "low oxygen", "oxygen deprivation", "oxygen deprived"],
    ["heat shock", "heat stress", "thermal stress", "high temperature", "hyperthermia", "heat"],
    ["cold shock", "cold stress", "low temperature", "hypothermia", "cold"],
    ["starvation", "starved", "fasting", "fasted", "food deprivation", "dietary restriction", "caloric restriction", "calorie restriction"],
    ["oxidative stress", "hydrogen peroxide", "h2o2", "paraquat", "reactive oxygen species"],
    ["aging", "ageing", "aged", "old age", "lifespan", "longevity", "senescence"],
    ["infection", "infected", "pathogen", "bacterial infection", "viral infection"],
    ["drought", "water deficit", "dehydration", "osmotic stress"],
    ["salt stress", "salinity", "high salt"],
    ["cancer", "tumor", "tumour", "carcinoma", "neoplasm"],
    ["knockout", "mutant", "deletion", "knockdown", "rnai", "crispr", "loss of function"],
    ["diabetes", "diabetic", "hyperglycemia", "high glucose"],
    ["high fat diet", "high-fat diet", "obesity", "obese"],
    ["inflammation", "inflammatory", "lps", "lipopolysaccharide"],
    ["exercise", "training", "physical activity"],
    ["alcohol", "ethanol"],
    ["dauer", "diapause"],
    ["crude oil", "oil", "oil spill", "oil contaminated", "oil-contaminated", "oil exposure", "petroleum", "polycyclic aromatic hydrocarbons", "polycyclic aromatic hydrocarbon", "pah", "pahs", "water accommodated fraction", "water-accommodated fraction", "waf", "deepwater horizon", "dispersant", "corexit"],
    ["heavy metal", "heavy metals", "cadmium", "arsenic", "mercury", "copper exposure", "zinc exposure", "lead exposure", "chromium", "nickel"],
    ["pesticide", "pesticides", "herbicide", "insecticide", "atrazine", "chlorpyrifos", "glyphosate", "imidacloprid", "neonicotinoid"],
    ["microplastic", "microplastics", "nanoplastic", "nanoplastics", "polystyrene"],
    ["endocrine disruptor", "endocrine disrupting", "bisphenol a", "bpa", "estradiol", "ethinylestradiol", "phthalate", "phthalates"],
    ["pollution", "pollutant", "pollutants", "contaminated", "contamination", "toxicant", "toxicity", "ecotoxicology", "xenobiotic"],
    ["traumatic brain injury", "tbi", "brain injury", "concussion"],
    ["spinal cord injury", "sci"],
    ["stroke", "ischemia", "ischaemia", "reperfusion"],
    ["nicotine", "cigarette smoke", "smoking", "tobacco"],
    ["radiation", "irradiation", "ionizing radiation", "uv", "ultraviolet", "x-ray"],
    ["drug", "drug treatment", "chemotherapy", "cisplatin", "doxorubicin", "metformin", "rapamycin"]
  ],

  // words too common to search on their own
  generic: ["water", "media", "medium", "cells", "tissue", "levels", "level", "group", "groups", "model", "models", "condition", "conditions", "different", "various", "high", "low"],

  // words ignored when working out the condition from what's left of a question
  filler: ["what", "which", "is", "are", "was", "were", "there", "exist", "exists", "existing", "available", "any", "all", "data", "dataset", "datasets",
    "for", "in", "of", "on", "at", "to", "from", "by", "with", "under", "the", "a", "an", "and", "or", "do", "does", "have", "has", "been", "find", "show", "me",
    "exposed", "exposure", "treated", "treatment", "fed", "after", "during", "following", "upon", "when", "how", "affect", "affects", "effect", "effects", "response", "responses", "versus", "vs",
    "samples", "sample", "studies", "study", "experiments", "sequencing", "seq", "public", "publicly", "can", "i", "get", "about", "known", "please", "condition", "conditions"],

  controls: ["control", "controls", "wild type", "wild-type", "wildtype", "untreated", "mock", "vehicle", "baseline", "healthy", "normal"],
  // extra control words that belong with a condition group (matched by the group's first word)
  controlFor: { anaerobic: ["normoxia", "normoxic", "aerobic"], "heat shock": ["20c", "20 c", "room temperature"], starvation: ["fed", "well-fed", "ad libitum"] },

  tissues: [
    ["whole organism", "whole worm", "whole animal", "whole body"],
    ["liver", "hepatic", "hepatocyte", "hepatocytes"], ["brain", "cerebral"], ["neuron", "neurons", "neuronal", "nervous system"],
    ["hippocampus"], ["cortex", "cortical"], ["heart", "cardiac", "cardiomyocyte", "cardiomyocytes"], ["kidney", "renal"], ["lung", "pulmonary"],
    ["muscle", "skeletal muscle", "body wall muscle"], ["intestine", "intestinal", "gut", "colon"], ["blood", "pbmc", "pbmcs"],
    ["t cell", "t cells", "t-cell", "lymphocyte", "lymphocytes"], ["b cell", "b cells"], ["macrophage", "macrophages"],
    ["stem cell", "stem cells"], ["fibroblast", "fibroblasts"], ["skin", "epidermis", "hypodermis"], ["adipose", "fat tissue", "adipocyte"],
    ["pancreas", "islet", "islets", "beta cell"], ["spleen"], ["bone marrow"], ["retina", "retinal"], ["ovary", "ovarian"], ["testis", "testes"],
    ["germline", "gonad", "germ cells"], ["oocyte", "oocytes"], ["embryo", "embryos", "embryonic"], ["larva", "larvae", "larval"],
    ["pharynx", "pharyngeal"], ["head"], ["wing", "wing disc"], ["root", "roots"], ["leaf", "leaves"], ["shoot"], ["seed", "seeds"], ["flower", "flowers"]
  ],

  // words that are never a gene name
  notGenes: ["RNA", "DNA", "WGS", "ATAC", "CHIP", "SNP", "SNPS", "PBMC", "LPS", "USA", "WT", "CRISPR", "RNAI", "H2O2", "WGBS", "RRBS"],

  examples: [
    "What data exist for C. elegans under anaerobic versus control?",
    "What RNA-seq exists for HIF1A in liver of mouse under hypoxia compared to normoxia?",
    "What single-cell RNA-seq exists in brain of zebrafish under heat stress compared to control?",
    "What ChIP-seq exists in Arabidopsis under drought versus well-watered?",
    "What RNA-seq data is available for zebrafish in oil contaminated water?"
  ]
};
