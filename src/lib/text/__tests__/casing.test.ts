import { describe, it, expect } from "vitest";
import { toTitleCase, toSentenceCase, isShouting, fixShouting, isCommonWord, KNOWN_ACRONYMS } from "../casing";
import { COMMON_WORDS_RAW } from "../common-words";

describe("common-words list", () => {
  it("is a compact space-separated list under 80 KB", () => {
    expect(COMMON_WORDS_RAW.length).toBeLessThan(80_000);
    expect(COMMON_WORDS_RAW.split(" ").length).toBeGreaterThan(8000);
  });
  it.each(["effects", "learning", "networks", "studies", "warming", "analysis", "children", "climate", "methylation", "regression"])(
    "%s is common", (w) => expect(isCommonWord(w)).toBe(true));
  it.each(["Shakespeare", "Kenya", "English", "January", "Monday", "Bayesian", "Wales", "China", "Christian", "Chinese", "Alzheimer's", "Darwinian", "Edwards", "Hitler"])(
    "%s is not common", (w) => expect(isCommonWord(w)).toBe(false));
});

describe("toTitleCase — APA 7", () => {
  const apa = (s: string) => toTitleCase(s, "apa");
  it.each([
    ["a study of learning through play with children from rural areas", "A Study of Learning Through Play With Children From Rural Areas"],
    ["the lord of the rings: the fellowship of the ring", "The Lord of the Rings: The Fellowship of the Ring"],
    ["deep learning for self-driving cars", "Deep Learning for Self-Driving Cars"],
    ["anti-inflammatory effects of long-term aspirin use", "Anti-Inflammatory Effects of Long-Term Aspirin Use"],
    ["covid-19 vaccine hesitancy among health care workers", "Covid-19 Vaccine Hesitancy Among Health Care Workers"],
    ["what is it and how is it used", "What Is It and How Is It Used"],
    ["going up the river: a journey into the heart of darkness", "Going up the River: A Journey Into the Heart of Darkness"],
    ["mindfulness — a new approach to stress", "Mindfulness — A New Approach to Stress"],
    ["is it worth it? a cost analysis", "Is It Worth It? A Cost Analysis"],
    ["the effect of so-called nudges on behavior", "The Effect of So-Called Nudges on Behavior"],
    ["based on evidence: notes about the field", "Based on Evidence: Notes About the Field"],
    ["one but not the other", "One but Not the Other"],
    ["a review of studies per country via survey data", "A Review of Studies per Country via Survey Data"],
  ])("%s", (input, expected) => expect(apa(input)).toBe(expected));
});

describe("toTitleCase — Chicago", () => {
  const chi = (s: string) => toTitleCase(s, "chicago");
  it.each([
    ["a study of learning through play with children from rural areas", "A Study of Learning through Play with Children from Rural Areas"],
    ["the war against terror and the politics of fear", "The War against Terror and the Politics of Fear"],
    ["what are you looking at", "What Are You Looking At"],
    ["a life worth fighting for", "A Life Worth Fighting For"],
    ["the man who knew too much: a biography", "The Man Who Knew Too Much: A Biography"],
    ["anti-inflammatory drugs and pre-existing conditions", "Anti-inflammatory Drugs and Pre-existing Conditions"],
    ["self-sustaining systems", "Self-Sustaining Systems"],
    ["between the world and me", "Between the World and Me"],
    ["so you want to talk about race", "So You Want to Talk about Race"],
    ["if it bleeds, it leads", "If It Bleeds, It Leads"],
    ["as the world turns", "As the World Turns"],
    ["up-to-date methods for data cleaning", "Up-to-Date Methods for Data Cleaning"],
  ])("%s", (input, expected) => expect(chi(input)).toBe(expected));

  it("defaults to Chicago", () => expect(toTitleCase("travels with charley")).toBe("Travels with Charley"));
});

describe("toTitleCase — MLA", () => {
  const mla = (s: string) => toTitleCase(s, "mla");
  it.each([
    ["the sun also rises", "The Sun Also Rises"],
    ["slow and steady, yet effective", "Slow and Steady, yet Effective"],
    ["learning to read in a world without books", "Learning to Read in a World without Books"],
    ["of mice and men", "Of Mice and Men"],
    ["so long and thanks for all the fish", "So Long and Thanks for All the Fish"],
  ])("%s", (input, expected) => expect(mla(input)).toBe(expected));
});

describe("toTitleCase — preservation", () => {
  it.each([
    ["Using the iPhone and eBay in NASA research", "Using the iPhone and eBay in NASA Research"],
    ["typesetting with LaTeX at McDonald's", "Typesetting with LaTeX at McDonald's"],
    ["the 3D structure of SARS-CoV-2 spike protein", "The 3D Structure of SARS-CoV-2 Spike Protein"],
    ["a guide to www.example.com and help@example.org", "A Guide to www.example.com and help@example.org"],
    ["the U.S. economy in the 1990s", "The U.S. Economy in the 1990s"],
    ['the "war on drugs" revisited', 'The "War on Drugs" Revisited'],
    ["(re)thinking the archive", "(Re)thinking the Archive"],
    ["The Already Titled Title", "The Already Titled Title"],
    ["Studies In The Field Of Medicine", "Studies in the Field of Medicine"],
    ["what I learned from the <i>titanic</i>", "What I Learned from the <i>Titanic</i>"],
    ['notes on <span class="nocase">pH</span> and the <span class="nocase">de facto</span> standard', 'Notes on <span class="nocase">pH</span> and the <span class="nocase">de facto</span> Standard'],
  ])("%s", (input, expected) => expect(toTitleCase(input, "chicago")).toBe(expected));

  it("handles empty input", () => expect(toTitleCase("")).toBe(""));
});

describe("toSentenceCase", () => {
  it.each([
    ["The Effects of Climate Change on Crop Yields in Kenya: A Systematic Review", "The effects of climate change on crop yields in Kenya: A systematic review"],
    ["Deep Learning For Self-Driving Cars In The United States", "Deep learning for self-driving cars in the United States"],
    ["The Role Of Harvard University In Shaping American Higher Education", "The role of Harvard University in shaping American higher education"],
    ["Alzheimer's Disease And Bayesian Networks: What Have We Learned?", "Alzheimer's disease and Bayesian networks: What have we learned?"],
    ["Using Python and the iPhone to Measure DNA Methylation", "Using Python and the iPhone to measure DNA methylation"],
    ["Shakespeare's Plays and the Politics of Desire", "Shakespeare's plays and the politics of desire"],
    ["A Comparison of English and Chinese Learners in January", "A comparison of English and Chinese learners in January"],
    ["Long-Term Outcomes of COVID-19 Patients in South Korea", "Long-term outcomes of COVID-19 patients in South Korea"],
    ["Economic Growth in Sub-Saharan Africa", "Economic growth in sub-Saharan Africa"],
    ["Migration from the Middle East to Western Europe", "Migration from the Middle East to Western Europe"],
    ["Research at the University of Michigan", "Research at the University of Michigan"],
    ["Inside the Massachusetts Institute of Technology", "Inside the Massachusetts Institute of Technology"],
    ["Why Do Students Drop Out? Evidence From Texas", "Why do students drop out? Evidence from Texas"],
    ["Mindfulness — A New Approach", "Mindfulness — A new approach"],
    ["What I Learned From Running", "What I learned from running"],
    ["The New York Times and the Making of Modern Journalism", "The New York Times and the making of modern journalism"],
    ["Attention Is All You Need", "Attention is all you need"],
    ["BERT: Pre-Training of Deep Bidirectional Transformers for Language Understanding", "BERT: Pre-training of deep bidirectional transformers for language understanding"],
    ["Marxist Theory and the Victorian Novel", "Marxist theory and the Victorian novel"],
    ["The Gaussian Process Approach to Machine Learning", "The Gaussian process approach to machine learning"],
    ["World War II and the U.S. Economy", "World War II and the U.S. economy"],
    ["Notes on the Mississippi River Delta", "Notes on the Mississippi River delta"],
    ["A Study. Part Two", "A study. Part two"],
    ["Effects of vs. Causes of Disease", "Effects of vs. causes of disease"],
  ])("%s", (input, expected) => expect(toSentenceCase(input)).toBe(expected));

  it("leaves lowercase input mostly alone but capitalizes first word and known proper nouns", () => {
    expect(toSentenceCase("a history of english literature in america")).toBe("A history of English literature in America");
  });
  it("converts ALL CAPS, keeping acronyms and known proper nouns", () => {
    expect(toSentenceCase("COVID-19 VACCINE HESITANCY AMONG HEALTH CARE WORKERS IN THE USA AND CANADA"))
      .toBe("COVID-19 vaccine hesitancy among health care workers in the USA and Canada");
    expect(toSentenceCase("THE ROLE OF MRNA IN HIV: A REVIEW")).toBe("The role of mRNA in HIV: A review");
  });
  it("keeps nocase spans", () => {
    expect(toSentenceCase('Measuring <span class="nocase">The Times</span> Index')).toBe('Measuring <span class="nocase">The Times</span> index');
  });
  it("handles empty input", () => expect(toSentenceCase("")).toBe(""));
});

describe("isShouting", () => {
  it.each([
    ["THE EFFECTS OF CLIMATE CHANGE", true],
    ["INTRODUCTION", true],
    ["COVID-19 AND THE ECONOMY", true],
    ["NASA", false],
    ["COVID-19", false],
    ["The Effects of Climate Change", false],
    ["DNA and RNA", false],
    ["", false],
    ["THE pH OF SEAWATER IN THE ARCTIC", true],
  ])("%s → %s", (s, v) => expect(isShouting(s)).toBe(v));
});

describe("fixShouting (real Crossref-style ALL CAPS titles)", () => {
  it.each([
    ["THE STRUCTURE OF SCIENTIFIC REVOLUTIONS", "The Structure of Scientific Revolutions"],
    ["A MATHEMATICAL THEORY OF COMMUNICATION", "A Mathematical Theory of Communication"],
    ["ON THE ELECTRODYNAMICS OF MOVING BODIES", "On the Electrodynamics of Moving Bodies"],
    ["EFFECTS OF EXERCISE ON DEPRESSION IN THE UK AND USA", "Effects of Exercise on Depression in the UK and USA"],
    ["CRISPR-CAS9 GENOME EDITING IN HUMAN CELLS", "CRISPR-Cas9 Genome Editing in Human Cells"],
    ["THE ROLE OF MRNA AND SIRNA IN CANCER", "The Role of mRNA and siRNA in Cancer"],
    ["CHANGES IN THE 1990S AND THE 21ST CENTURY", "Changes in the 1990s and the 21st Century"],
    ["HENRY VIII AND THE ENGLISH REFORMATION", "Henry VIII and the English Reformation"],
    ["HIV/AIDS PREVENTION IN SUB-SAHARAN AFRICA", "HIV/AIDS Prevention in Sub-Saharan Africa"],
    ["WHAT I LEARNED ABOUT THE U.S. ECONOMY", "What I Learned about the U.S. Economy"],
    ["SARS-COV-2 INFECTION IN CHILDREN", "SARS-CoV-2 Infection in Children"],
  ])("%s", (input, expected) => expect(fixShouting(input)).toBe(expected));

  it("respects the rule set", () => {
    expect(fixShouting("LEARNING THROUGH PLAY WITH CHILDREN", "apa")).toBe("Learning Through Play With Children");
    expect(fixShouting("LEARNING THROUGH PLAY WITH CHILDREN", "chicago")).toBe("Learning through Play with Children");
  });
  it("leaves non-shouting text alone", () => {
    expect(fixShouting("Already fine")).toBe("Already fine");
    expect(fixShouting("NASA")).toBe("NASA");
  });
  it("exposes known acronyms", () => {
    expect(KNOWN_ACRONYMS.get("MRNA")).toBe("mRNA");
    expect(KNOWN_ACRONYMS.has("DNA")).toBe(true);
  });
});

describe("more real-world titles", () => {
  it.each([
    ["Biden Signs Executive Order on Climate in Washington", "Biden signs executive order on climate in Washington"],
    ["How the Federal Reserve Fights Inflation", "How the Federal Reserve fights inflation"],
    ["Already in sentence case: Nothing to do", "Already in sentence case: Nothing to do"],
    ['Review: "The Great Gatsby" Revisited', 'Review: "The great Gatsby" revisited'],
    ["Machine Learning in iOS Apps With Core ML", "Machine learning in iOS apps with core ML"],
    ["Ten Years of the European Union's Climate Policy", "Ten years of the European Union's climate policy"],
  ])("sentence: %s", (input, expected) => expect(toSentenceCase(input)).toBe(expected));

  it.each([
    ["how the federal reserve fights inflation", "How the Federal Reserve Fights Inflation"],
    ["the case for and against nuclear power", "The Case for and against Nuclear Power"],
    ["a farewell to arms", "A Farewell to Arms"],
    ["to kill a mockingbird", "To Kill a Mockingbird"],
    ["e-learning and m-health in low-income countries", "E-Learning and M-Health in Low-Income Countries"],
  ])("chicago: %s", (input, expected) => expect(toTitleCase(input, "chicago")).toBe(expected));
});
