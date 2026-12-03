/**
 * Golden cases transcribed from the official style manuals' published
 * examples. Expected strings mark italics with *asterisks*.
 *
 * Sources:
 * - APA: apastyle.apa.org/style-grammar-guidelines/references/examples/*
 *   (journal-article, book, edited-book-chapter, newspaper-article,
 *   magazine-article, youtube, report-individual-authors,
 *   published-/unpublished-dissertation pages; fetched 2026-12).
 * - MLA 9: style.mla.org/works-cited/citations-by-format/ (fetched 2026-12);
 *   two-author / et al. / chapter entries from the MLA Handbook 9 patterns as
 *   reproduced by Purdue OWL.
 * - Chicago 18: CMOS Quick Guide (chicagomanualofstyle.org/tools_citationguide)
 *   — now paywalled; examples are the long-standing Quick Guide examples in
 *   their 18th-edition form (no place of publication).
 * - IEEE: IEEE Reference Guide v3.28.2025 (ieeeauthorcenter.ieee.org, fetched 2026-12).
 * - AMA 11: AMA Manual of Style 11th ed. §3.11 examples.
 * - Harvard: Cite Them Right examples as reproduced by the UCD Library
 *   Harvard guide (libguides.ucd.ie/harvardstyle, fetched 2026-12).
 */
import type { CslItem } from "../../types";

export type GoldenCase = {
  style: string;
  name: string;
  item: CslItem;
  /** Reference-list / bibliography entry. */
  bib?: string;
  /** Parenthetical in-text citation (locator optional). */
  cite?: string;
  locator?: string;
  narrative?: string;
  /** Full first note (note styles). */
  note?: string;
  /** Shortened subsequent note. */
  short?: string;
  /**
   * The official CSL style deviates from the manual and we do not patch it
   * (documented in KNOWN_DEVIATIONS.md): assert the current output instead so
   * changes are noticed.
   */
  knownDeviation?: { bib: string; note: string };
  /** Treat "-" and "–" as equal (sources that print hyphens in page ranges). */
  dashInsensitive?: boolean;
};

const d = (y: number, m?: number, day?: number) => ({ "date-parts": [[y, m, day].filter((x): x is number => x !== undefined)] });

export const CASES: GoldenCase[] = [
  // ------------------------------------------------------------------ APA 7
  {
    style: "apa", name: "journal article with DOI (Grady et al.)",
    item: { id: "grady", type: "article-journal", title: "Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States", author: [{ family: "Grady", given: "Jessica S." }, { family: "Her", given: "Malina" }, { family: "Moreno", given: "Geena" }, { family: "Perez", given: "Catherine" }, { family: "Yelinek", given: "Jillian" }], "container-title": "Psychology of Popular Media Culture", volume: 8, issue: 3, page: "207-217", issued: d(2019), DOI: "https://doi.org/10.1037/ppm0000185" },
    bib: "Grady, J. S., Her, M., Moreno, G., Perez, C., & Yelinek, J. (2019). Emotions in storybooks: A comparison of storybooks that represent ethnic and racial groups in the United States. *Psychology of Popular Media Culture*, *8*(3), 207–217. https://doi.org/10.1037/ppm0000185",
    cite: "(Grady et al., 2019)", narrative: "Grady et al. (2019)",
  },
  {
    style: "apa", name: "journal article, two authors, British spelling (Pope & Wall)",
    item: { id: "pope", type: "article-journal", title: "Is the goal intrinsic or extrinsic? Examining self-determination theory researchers’ and the general publics’ perceptions of exercise goals", author: [{ family: "Pope", given: "J. Paige" }, { family: "Wall", given: "Hannah" }], "container-title": "Canadian Journal of Behavioural Science/Revue canadienne des sciences du comportement", volume: "57", issue: "3", page: "239–248", issued: d(2025), DOI: "10.1037/cbs0000411" },
    bib: "Pope, J. P., & Wall, H. (2025). Is the goal intrinsic or extrinsic? Examining self-determination theory researchers’ and the general publics’ perceptions of exercise goals. *Canadian Journal of Behavioural Science/Revue canadienne des sciences du comportement*, *57*(3), 239–248. https://doi.org/10.1037/cbs0000411",
    cite: "(Pope & Wall, 2025)", narrative: "Pope and Wall (2025)",
  },
  {
    style: "apa", name: "journal article with article number (Jerrentrup et al.)",
    item: { id: "jerrentrup", type: "article-journal", title: "Teaching medicine with the help of “Dr. House.”", author: [{ family: "Jerrentrup", given: "Andreas" }, { family: "Mueller", given: "Tobias" }, { family: "Glowalla", given: "Ulrich" }, { family: "Herder", given: "Meike" }, { family: "Henrichs", given: "Nadine" }, { family: "Neubauer", given: "Andreas" }, { family: "Schaefer", given: "Juergen R." }], "container-title": "PLoS ONE", volume: 13, issue: 3, number: "e0193972", issued: d(2018), DOI: "10.1371/journal.pone.0193972" },
    bib: "Jerrentrup, A., Mueller, T., Glowalla, U., Herder, M., Henrichs, N., Neubauer, A., & Schaefer, J. R. (2018). Teaching medicine with the help of “Dr. House.” *PLoS ONE*, *13*(3), Article e0193972. https://doi.org/10.1371/journal.pone.0193972",
    cite: "(Jerrentrup et al., 2018)",
  },
  {
    style: "apa", name: "journal article, missing issue, article number (Bosco et al.)",
    item: { id: "bosco", type: "article-journal", title: "Environmental physiology and diving medicine", author: [{ family: "Bosco", given: "Gerardo" }, { family: "Rizzato", given: "Alex" }, { family: "Moon", given: "Richard E." }, { family: "Camporesi", given: "Enrico M." }], "container-title": "Frontiers in Psychology", volume: 9, number: "72", issued: d(2018), DOI: "10.3389/fpsyg.2018.00072" },
    bib: "Bosco, G., Rizzato, A., Moon, R. E., & Camporesi, E. M. (2018). Environmental physiology and diving medicine. *Frontiers in Psychology*, *9*, Article 72. https://doi.org/10.3389/fpsyg.2018.00072",
  },
  {
    style: "apa", name: "journal article, missing pages, URL (Butler)",
    item: { id: "butler", type: "article-journal", title: "Where access meets multimodality: The case of ASL music videos", author: [{ family: "Butler", given: "Janine" }], "container-title": "Kairos: A Journal of Rhetoric, Technology, and Pedagogy", volume: 21, issue: 1, issued: d(2017), URL: "https://technorhetoric.net/21.1/topoi/butler/index.html" },
    bib: "Butler, J. (2017). Where access meets multimodality: The case of ASL music videos. *Kairos: A Journal of Rhetoric, Technology, and Pedagogy*, *21*(1). https://technorhetoric.net/21.1/topoi/butler/index.html",
    cite: "(Butler, 2017)", narrative: "Butler (2017)",
  },
  {
    style: "apa", name: "authored book with edition and DOI (Jackson)",
    item: { id: "jackson", type: "book", title: "The psychology of prejudice: From attitudes to social action", author: [{ family: "Jackson", given: "Lynne M." }], edition: "2", publisher: "American Psychological Association", issued: d(2019), DOI: "10.1037/0000168-000" },
    bib: "Jackson, L. M. (2019). *The psychology of prejudice: From attitudes to social action* (2nd ed.). American Psychological Association. https://doi.org/10.1037/0000168-000",
    cite: "(Jackson, 2019)",
  },
  {
    style: "apa", name: "authored book (Sapolsky)",
    item: { id: "sapolsky", type: "book", title: "Behave: The biology of humans at our best and worst", author: [{ family: "Sapolsky", given: "Robert M." }], publisher: "Penguin Books", "publisher-place": "New York", issued: d(2017) },
    bib: "Sapolsky, R. M. (2017). *Behave: The biology of humans at our best and worst*. Penguin Books.",
    cite: "(Sapolsky, 2017, p. 42)", locator: "42", narrative: "Sapolsky (2017, p. 42)",
  },
  {
    style: "apa", name: "edited book, one editor (Kesharwani)",
    item: { id: "kesharwani", type: "book", title: "Nanotechnology based approaches for tuberculosis treatment", editor: [{ family: "Kesharwani", given: "Prashant" }], publisher: "Academic Press", issued: d(2020) },
    bib: "Kesharwani, P. (Ed.). (2020). *Nanotechnology based approaches for tuberculosis treatment*. Academic Press.",
    cite: "(Kesharwani, 2020)",
  },
  {
    style: "apa", name: "edited book, five editors, DOI (Torino et al.)",
    item: { id: "torino", type: "book", title: "Microaggression theory: Influence and implications", editor: [{ family: "Torino", given: "Gina C." }, { family: "Rivera", given: "David P." }, { family: "Capodilupo", given: "Christina M." }, { family: "Nadal", given: "Kevin L." }, { family: "Sue", given: "Derald Wing" }], publisher: "John Wiley & Sons", issued: d(2019), DOI: "10.1002/9781119466642" },
    bib: "Torino, G. C., Rivera, D. P., Capodilupo, C. M., Nadal, K. L., & Sue, D. W. (Eds.). (2019). *Microaggression theory: Influence and implications*. John Wiley & Sons. https://doi.org/10.1002/9781119466642",
    cite: "(Torino et al., 2019)",
  },
  {
    style: "apa", name: "chapter in an edited book with DOI (Aron et al.)",
    item: { id: "aron", type: "chapter", title: "Culinary arts: Talent and their development", author: [{ family: "Aron", given: "Laurence" }, { family: "Botella", given: "Marion" }, { family: "Lubart", given: "Todd" }], editor: [{ family: "Subotnik", given: "Rena F." }, { family: "Olszewski-Kubilius", given: "Paula" }, { family: "Worrell", given: "Frank C." }], "container-title": "The psychology of high performance: Developing human potential into domain-specific talent", page: "345-359", publisher: "American Psychological Association", issued: d(2019), DOI: "10.1037/0000120-016" },
    bib: "Aron, L., Botella, M., & Lubart, T. (2019). Culinary arts: Talent and their development. In R. F. Subotnik, P. Olszewski-Kubilius, & F. C. Worrell (Eds.), *The psychology of high performance: Developing human potential into domain-specific talent* (pp. 345–359). American Psychological Association. https://doi.org/10.1037/0000120-016",
    cite: "(Aron et al., 2019)",
  },
  {
    style: "apa", name: "chapter in an edited book with edition (Dillard)",
    item: { id: "dillard", type: "chapter", title: "Currents in the study of persuasion", author: [{ family: "Dillard", given: "James Price" }], editor: [{ family: "Oliver", given: "Mary Beth" }, { family: "Raney", given: "Arthur A." }, { family: "Bryant", given: "Jennings" }], "container-title": "Media effects: Advances in theory and research", edition: "4", page: "115-129", publisher: "Routledge", issued: d(2020) },
    bib: "Dillard, J. P. (2020). Currents in the study of persuasion. In M. B. Oliver, A. A. Raney, & J. Bryant (Eds.), *Media effects: Advances in theory and research* (4th ed., pp. 115–129). Routledge.",
    cite: "(Dillard, 2020)",
  },
  {
    style: "apa", name: "online newspaper article (Carey)",
    item: { id: "carey", type: "article-newspaper", title: "Can we get better at forgetting?", author: [{ family: "Carey", given: "Benedict" }], "container-title": "The New York Times", issued: d(2019, 3, 22), URL: "https://www.nytimes.com/2019/03/22/health/memory-forgetting-psychology.html" },
    bib: "Carey, B. (2019, March 22). Can we get better at forgetting? *The New York Times*. https://www.nytimes.com/2019/03/22/health/memory-forgetting-psychology.html",
    cite: "(Carey, 2019)", narrative: "Carey (2019)",
  },
  {
    style: "apa", name: "print newspaper article with pages (Harlan)",
    item: { id: "harlan", type: "article-newspaper", title: "North Korea vows to restart shuttered nuclear reactor that can make bomb-grade plutonium", author: [{ family: "Harlan", given: "Chico" }], "container-title": "The Washington Post", page: "A1, A4", issued: d(2013, 4, 2) },
    bib: "Harlan, C. (2013, April 2). North Korea vows to restart shuttered nuclear reactor that can make bomb-grade plutonium. *The Washington Post*, A1, A4.",
  },
  {
    style: "apa", name: "magazine article with volume, issue, DOI (Schaefer & Shapiro)",
    item: { id: "schaefer", type: "article-magazine", title: "New middle chapter in the story of human evolution", author: [{ family: "Schaefer", given: "Nathan K." }, { family: "Shapiro", given: "Beth" }], "container-title": "Science", volume: 365, issue: 6457, page: "981-982", issued: d(2019, 9, 6), DOI: "10.1126/science.aay3550" },
    bib: "Schaefer, N. K., & Shapiro, B. (2019, September 6). New middle chapter in the story of human evolution. *Science*, *365*(6457), 981–982. https://doi.org/10.1126/science.aay3550",
    cite: "(Schaefer & Shapiro, 2019)", narrative: "Schaefer and Shapiro (2019)",
  },
  {
    style: "apa", name: "YouTube video (Harvard University)",
    item: { id: "harvardyt", type: "motion_picture", title: "Soft robotic gripper for jellyfish", author: [{ literal: "Harvard University" }], genre: "Video", publisher: "YouTube", issued: d(2019, 8, 28), URL: "https://www.youtube.com/watch?v=guRoWTYfxMs" },
    bib: "Harvard University. (2019, August 28). *Soft robotic gripper for jellyfish* [Video]. YouTube. https://www.youtube.com/watch?v=guRoWTYfxMs",
    cite: "(Harvard University, 2019)", narrative: "Harvard University (2019)",
  },
  {
    style: "apa", name: "report with individual authors (Baral et al.)",
    item: { id: "baral", type: "report", title: "Does money grow on trees? Restoration financing in Southeast Asia", author: [{ family: "Baral", given: "Pratima" }, { family: "Larsen", given: "Maria" }, { family: "Archer", given: "Martin" }], publisher: "Atlantic Council", issued: d(2019), URL: "https://www.atlanticcouncil.org/in-depth-research-reports/report/does-money-grow-on-trees-restoring-financing-in-southeast-asia/" },
    bib: "Baral, P., Larsen, M., & Archer, M. (2019). *Does money grow on trees? Restoration financing in Southeast Asia*. Atlantic Council. https://www.atlanticcouncil.org/in-depth-research-reports/report/does-money-grow-on-trees-restoring-financing-in-southeast-asia/",
    cite: "(Baral et al., 2019)",
  },
  {
    style: "apa", name: "report with report number (Stuster et al.)",
    item: { id: "stuster", type: "report", title: "Human exploration of Mars: Preliminary lists of crew tasks", author: [{ family: "Stuster", given: "Jack" }, { family: "Adolf", given: "Jurine" }, { family: "Byrne", given: "Vicky" }, { family: "Greene", given: "Maya" }], number: "NASA/CR-2018-220043", publisher: "National Aeronautics and Space Administration", issued: d(2018), URL: "https://ntrs.nasa.gov/archive/nasa/casi.ntrs.nasa.gov/20190001401.pdf" },
    bib: "Stuster, J., Adolf, J., Byrne, V., & Greene, M. (2018). *Human exploration of Mars: Preliminary lists of crew tasks* (Report No. NASA/CR-2018-220043). National Aeronautics and Space Administration. https://ntrs.nasa.gov/archive/nasa/casi.ntrs.nasa.gov/20190001401.pdf",
  },
  {
    style: "apa", name: "unpublished doctoral dissertation (Harris)",
    item: { id: "harrisdiss", type: "thesis", title: "Instructional leadership perceptions and practices of elementary school leaders", author: [{ family: "Harris", given: "Lisa" }], genre: "Unpublished doctoral dissertation", publisher: "University of Virginia", issued: d(2014) },
    bib: "Harris, L. (2014). *Instructional leadership perceptions and practices of elementary school leaders* [Unpublished doctoral dissertation]. University of Virginia.",
    cite: "(Harris, 2014)",
  },
  {
    style: "apa", name: "published dissertation from a database (Kabir)",
    item: { id: "kabir", type: "thesis", title: "Factors influencing customer satisfaction at a fast food hamburger chain: The relationship between customer satisfaction and customer loyalty", author: [{ family: "Kabir", given: "Jahangir M." }], genre: "Doctoral dissertation", publisher: "Wilmington University", number: "10169573", archive: "ProQuest Dissertations & Theses Global", issued: d(2016) },
    bib: "Kabir, J. M. (2016). *Factors influencing customer satisfaction at a fast food hamburger chain: The relationship between customer satisfaction and customer loyalty* (Publication No. 10169573) [Doctoral dissertation, Wilmington University]. ProQuest Dissertations & Theses Global.",
  },

  {
    style: "apa", name: "webpage on a news website (Bologna)",
    item: { id: "bologna", type: "webpage", title: "Why some people with anxiety love watching horror movies", author: [{ family: "Bologna", given: "Caroline" }], "container-title": "HuffPost", issued: d(2019, 10, 31), URL: "https://www.huffpost.com/entry/anxiety-love-watching-horror-movies_l_5d277587e4b02a5a5d57b59e" },
    bib: "Bologna, C. (2019, October 31). *Why some people with anxiety love watching horror movies*. HuffPost. https://www.huffpost.com/entry/anxiety-love-watching-horror-movies_l_5d277587e4b02a5a5d57b59e",
    cite: "(Bologna, 2019)",
  },
  {
    style: "apa", name: "webpage, group author = site name (CDC)",
    item: { id: "cdc", type: "webpage", title: "People at high risk of developing flu–related complications", author: [{ literal: "Centers for Disease Control and Prevention" }], "container-title": "Centers for Disease Control and Prevention", issued: d(2018, 1, 23), URL: "https://www.cdc.gov/flu/about/disease/high_risk.htm" },
    bib: "Centers for Disease Control and Prevention. (2018, January 23). *People at high risk of developing flu–related complications*. https://www.cdc.gov/flu/about/disease/high_risk.htm",
    cite: "(Centers for Disease Control and Prevention, 2018)",
  },
  {
    style: "apa", name: "webpage designed to change, no date, retrieval date (Census Bureau)",
    item: { id: "census", type: "webpage", title: "U.S. and world population clock", author: [{ literal: "U.S. Census Bureau" }], "container-title": "U.S. Department of Commerce", accessed: d(2019, 7, 3), URL: "https://www.census.gov/popclock/" },
    bib: "U.S. Census Bureau. (n.d.). *U.S. and world population clock*. U.S. Department of Commerce. Retrieved July 3, 2019, from https://www.census.gov/popclock/",
    cite: "(U.S. Census Bureau, n.d.)",
  },

  // ------------------------------------------------------------------ MLA 9
  {
    style: "modern-language-association", name: "book by one author (Mantel)",
    item: { id: "mantel", type: "book", title: "Wolf Hall", author: [{ family: "Mantel", given: "Hilary" }], publisher: "Picador", issued: d(2010) },
    bib: "Mantel, Hilary. *Wolf Hall*. Picador, 2010.",
    cite: "(Mantel 23)", locator: "23", narrative: "Mantel (23)",
  },
  {
    style: "modern-language-association", name: "edited book (Sánchez Prado)",
    item: { id: "sanchez", type: "book", title: "Mexican Literature in Theory", editor: [{ family: "Sánchez Prado", given: "Ignacio M." }], publisher: "Bloomsbury", issued: d(2018) },
    bib: "Sánchez Prado, Ignacio M., editor. *Mexican Literature in Theory*. Bloomsbury, 2018.",
  },
  {
    style: "modern-language-association", name: "article on a website (Deresiewicz)",
    item: { id: "deresiewicz", type: "article-magazine", title: "The Death of the Artist—and the Birth of the Creative Entrepreneur", author: [{ family: "Deresiewicz", given: "William" }], "container-title": "The Atlantic", issued: d(2014, 12, 28), URL: "https://www.theatlantic.com/magazine/archive/2015/01/the-death-of-the-artist-and-the-birth-of-the-creative-entrepreneur/383497/" },
    bib: "Deresiewicz, William. “The Death of the Artist—and the Birth of the Creative Entrepreneur.” *The Atlantic*, 28 Dec. 2014, www.theatlantic.com/magazine/archive/2015/01/the-death-of-the-artist-and-the-birth-of-the-creative-entrepreneur/383497/.",
  },
  {
    style: "modern-language-association", name: "journal article in a database (Goldman)",
    item: { id: "goldman", type: "article-journal", title: "Questions of Transport: Reading Primo Levi Reading Dante", author: [{ family: "Goldman", given: "Anne" }], "container-title": "The Georgia Review", volume: 64, issue: 1, page: "69-88", issued: { "date-parts": [[2010]], season: 1 }, source: "JSTOR", URL: "https://www.jstor.org/stable/41403188" },
    bib: "Goldman, Anne. “Questions of Transport: Reading Primo Levi Reading Dante.” *The Georgia Review*, vol. 64, no. 1, spring 2010, pp. 69-88. *JSTOR*, www.jstor.org/stable/41403188.",
    dashInsensitive: true,
  },
  {
    style: "modern-language-association", name: "book by two authors (Gillespie & Lerner)",
    item: { id: "gillespie", type: "book", title: "The Allyn and Bacon Guide to Peer Tutoring", author: [{ family: "Gillespie", given: "Paula" }, { family: "Lerner", given: "Neal" }], publisher: "Allyn and Bacon", issued: d(2000) },
    bib: "Gillespie, Paula, and Neal Lerner. *The Allyn and Bacon Guide to Peer Tutoring*. Allyn and Bacon, 2000.",
    cite: "(Gillespie and Lerner 12)", locator: "12",
  },
  {
    style: "modern-language-association", name: "book by three or more authors (Wysocki et al.)",
    item: { id: "wysocki", type: "book", title: "Writing New Media: Theory and Applications for Expanding the Teaching of Composition", author: [{ family: "Wysocki", given: "Anne Frances" }, { family: "Johnson-Eilola", given: "Johndan" }, { family: "Selfe", given: "Cynthia L." }, { family: "Sirc", given: "Geoffrey" }], publisher: "Utah State UP", issued: d(2004) },
    bib: "Wysocki, Anne Frances, et al. *Writing New Media: Theory and Applications for Expanding the Teaching of Composition*. Utah State UP, 2004.",
    cite: "(Wysocki et al. 5)", locator: "5",
  },
  {
    style: "modern-language-association", name: "work in an edited collection (Harris)",
    item: { id: "harrismla", type: "chapter", title: "Talk to Me: Engaging Reluctant Writers", author: [{ family: "Harris", given: "Muriel" }], "container-title": "A Tutor’s Guide: Helping Writers One to One", editor: [{ family: "Rafoth", given: "Ben" }], publisher: "Heinemann", issued: d(2000), page: "24-34" },
    bib: "Harris, Muriel. “Talk to Me: Engaging Reluctant Writers.” *A Tutor’s Guide: Helping Writers One to One*, edited by Ben Rafoth, Heinemann, 2000, pp. 24-34.",
    dashInsensitive: true,
  },

  // ------------------------------------------------------------------ Chicago 18 notes-bibliography
  {
    style: "chicago-notes-bibliography", name: "book, one author (Smith)",
    item: { id: "smith", type: "book", title: "Swing Time", author: [{ family: "Smith", given: "Zadie" }], publisher: "Penguin Press", "publisher-place": "New York", issued: d(2016) },
    note: "Zadie Smith, *Swing Time* (Penguin Press, 2016), 315–16.", locator: "315-16",
    short: "Smith, *Swing Time*, 315–16.",
    bib: "Smith, Zadie. *Swing Time*. Penguin Press, 2016.",
  },
  {
    style: "chicago-notes-bibliography", name: "book, two authors (Grazer & Fishman)",
    item: { id: "grazer", type: "book", title: "A Curious Mind: The Secret to a Bigger Life", author: [{ family: "Grazer", given: "Brian" }, { family: "Fishman", given: "Charles" }], publisher: "Simon & Schuster", issued: d(2015) },
    note: "Brian Grazer and Charles Fishman, *A Curious Mind: The Secret to a Bigger Life* (Simon & Schuster, 2015), 188.", locator: "188",
    short: "Grazer and Fishman, *Curious Mind*, 188.",
    bib: "Grazer, Brian, and Charles Fishman. *A Curious Mind: The Secret to a Bigger Life*. Simon & Schuster, 2015.",
  },
  {
    style: "chicago-notes-bibliography", name: "journal article (Satterfield)",
    item: { id: "satterfield", type: "article-journal", title: "Livy and the <i>Pax Deum</i>", "title-short": "Livy", author: [{ family: "Satterfield", given: "Susan" }], "container-title": "Classical Philology", volume: 111, issue: 2, page: "165-176", issued: d(2016) },
    note: "Susan Satterfield, “Livy and the *Pax Deum*,” *Classical Philology* 111, no. 2 (2016): 170.", locator: "170",
    short: "Satterfield, “Livy,” 170.",
    bib: "Satterfield, Susan. “Livy and the *Pax Deum*.” *Classical Philology* 111, no. 2 (2016): 165–76.",
  },

  {
    style: "chicago-notes-bibliography", name: "chapter in an edited book (Thoreau)",
    item: { id: "thoreau", type: "chapter", title: "Walking", author: [{ family: "Thoreau", given: "Henry David" }], editor: [{ family: "D’Agata", given: "John" }], "container-title": "The Making of the American Essay", page: "167-95", publisher: "Graywolf Press", issued: d(2016) },
    note: "Henry David Thoreau, “Walking,” in *The Making of the American Essay*, ed. John D’Agata (Graywolf Press, 2016), 177–78.", locator: "177-78",
    short: "Thoreau, “Walking,” 177–78.",
    bib: "Thoreau, Henry David. “Walking.” In *The Making of the American Essay*, edited by John D’Agata. Graywolf Press, 2016.",
  },
  {
    style: "chicago-notes-bibliography", name: "magazine article (Mead)",
    item: { id: "mead", type: "article-magazine", title: "The Prophet of Dystopia", author: [{ family: "Mead", given: "Rebecca" }], "container-title": "New Yorker", issued: d(2017, 4, 17), page: "38-47" },
    note: "Rebecca Mead, “The Prophet of Dystopia,” *New Yorker*, April 17, 2017, 43.", locator: "43",
    short: "Mead, “Prophet of Dystopia,” 43.",
    bib: "Mead, Rebecca. “The Prophet of Dystopia.” *New Yorker*, April 17, 2017.",
  },

  // ------------------------------------------------------------------ Chicago 18 author-date
  {
    style: "chicago-author-date", name: "book, one author (Smith)",
    item: { id: "smith", type: "book", title: "Swing Time", author: [{ family: "Smith", given: "Zadie" }], publisher: "Penguin Press", issued: d(2016) },
    bib: "Smith, Zadie. 2016. *Swing Time*. Penguin Press.",
    cite: "(Smith 2016, 315–16)", locator: "315-16", narrative: "Smith (2016, 315–16)",
  },
  {
    style: "chicago-author-date", name: "book, two authors (Grazer & Fishman)",
    item: { id: "grazer", type: "book", title: "A Curious Mind: The Secret to a Bigger Life", author: [{ family: "Grazer", given: "Brian" }, { family: "Fishman", given: "Charles" }], publisher: "Simon & Schuster", issued: d(2015) },
    bib: "Grazer, Brian, and Charles Fishman. 2015. *A Curious Mind: The Secret to a Bigger Life*. Simon & Schuster.",
    cite: "(Grazer and Fishman 2015, 188)", locator: "188",
  },

  {
    style: "chicago-author-date", name: "journal article with DOI (Satterfield)",
    item: { id: "satterfield", type: "article-journal", title: "Livy and the <i>Pax Deum</i>", author: [{ family: "Satterfield", given: "Susan" }], "container-title": "Classical Philology", volume: 111, issue: 2, page: "165-176", issued: d(2016), DOI: "10.1086/685645" },
    bib: "Satterfield, Susan. 2016. “Livy and the *Pax Deum*.” *Classical Philology* 111 (2): 165–76. https://doi.org/10.1086/685645.",
    cite: "(Satterfield 2016, 170)", locator: "170",
  },
  {
    style: "chicago-author-date", name: "magazine article (Mead)",
    item: { id: "mead", type: "article-magazine", title: "The Prophet of Dystopia", author: [{ family: "Mead", given: "Rebecca" }], "container-title": "New Yorker", issued: d(2017, 4, 17) },
    bib: "Mead, Rebecca. 2017. “The Prophet of Dystopia.” *New Yorker*, April 17.",
    cite: "(Mead 2017)",
  },

  // ------------------------------------------------------------------ IEEE
  {
    style: "ieee", name: "book (Klaus & Horn)",
    item: { id: "klaus", type: "book", title: "Robot Vision", author: [{ family: "Klaus", given: "B." }, { family: "Horn", given: "P." }], publisher: "MIT Press", "publisher-place": "Cambridge, MA, USA", issued: d(1986) },
    bib: "[1] B. Klaus and P. Horn, *Robot Vision*. Cambridge, MA, USA: MIT Press, 1986.",
    cite: "[1]",
  },
  {
    style: "ieee", name: "chapter in an edited book (Stein)",
    item: { id: "stein", type: "chapter", title: "Random patterns", author: [{ family: "Stein", given: "L." }], editor: [{ family: "Brake", given: "J. S." }], "container-title": "Computers and You", publisher: "Wiley", "publisher-place": "New York, NY, USA", page: "55-70", issued: d(1994) },
    bib: "[1] L. Stein, “Random patterns,” in *Computers and You*, J. S. Brake, Ed., New York, NY, USA: Wiley, 1994, pp. 55–70.",
  },
  {
    style: "ieee", name: "periodical with DOI (Chiampi & Zilberti)",
    item: { id: "chiampi", type: "article-journal", title: "Induction of electric field in human bodies moving near MRI: An efficient BEM computational procedure", author: [{ family: "Chiampi", given: "M. M." }, { family: "Zilberti", given: "L. L." }], "container-title": "IEEE Transactions on Biomedical Engineering", "container-title-short": "IEEE Trans. Biomed. Eng.", volume: 58, issue: 10, page: "2787-2793", issued: d(2011, 10), DOI: "10.1109/TBME.2011.2158315" },
    bib: "[1] M. M. Chiampi and L. L. Zilberti, “Induction of electric field in human bodies moving near MRI: An efficient BEM computational procedure,” *IEEE Trans. Biomed. Eng.*, vol. 58, no. 10, pp. 2787–2793, Oct. 2011, doi: 10.1109/TBME.2011.2158315.",
    cite: "[1, p. 2790]", locator: "2790",
  },
  {
    style: "ieee", name: "periodical with article number (Fardel et al.)",
    item: { id: "fardel", type: "article-journal", title: "Fabrication of organic light emitting diode pixels by laser-assisted forward transfer", author: [{ family: "Fardel", given: "R." }, { family: "Nagel", given: "M." }, { family: "Nuesch", given: "F." }, { family: "Lippert", given: "T." }, { family: "Wokaun", given: "A." }], "container-title": "Applied Physics Letters", "container-title-short": "Appl. Phys. Lett.", volume: 91, issue: 6, number: "061103", issued: d(2007, 8) },
    bib: "[1] R. Fardel, M. Nagel, F. Nuesch, T. Lippert, and A. Wokaun, “Fabrication of organic light emitting diode pixels by laser-assisted forward transfer,” *Appl. Phys. Lett.*, vol. 91, no. 6, Aug. 2007, Art. no. 061103.",
  },
  {
    style: "ieee", name: "conference proceedings with DOI (Veruggio)",
    item: { id: "veruggio", type: "paper-conference", title: "The EURON roboethics roadmap", author: [{ family: "Veruggio", given: "G." }], "container-title": "Proc. Humanoids ’06: 6th IEEE-RAS Int. Conf. Humanoid Robots", page: "612-617", issued: d(2006), DOI: "10.1109/ICHR.2006.321337" },
    bib: "[1] G. Veruggio, “The EURON roboethics roadmap,” in *Proc. Humanoids ’06: 6th IEEE-RAS Int. Conf. Humanoid Robots*, 2006, pp. 612–617, doi: 10.1109/ICHR.2006.321337.",
  },
  {
    style: "ieee", name: "Ph.D. dissertation (Williams)",
    item: { id: "williams", type: "thesis", title: "Narrow-band analyzer", author: [{ family: "Williams", given: "J. O." }], genre: "Ph.D. dissertation", publisher: "Dept. Elect. Eng., Harvard Univ.", "publisher-place": "Cambridge, MA, USA", issued: d(1993) },
    bib: "[1] J. O. Williams, “Narrow-band analyzer,” Ph.D. dissertation, Dept. Elect. Eng., Harvard Univ., Cambridge, MA, USA, 1993.",
  },
  {
    style: "ieee", name: "technical report (Reber et al.)",
    item: { id: "reber", type: "report", title: "Oxygen absorption in the Earth’s atmosphere", author: [{ family: "Reber", given: "E. E." }, { family: "Michell", given: "R. L." }, { family: "Carter", given: "C. J." }], publisher: "Aerospace Corp.", "publisher-place": "Los Angeles, CA, USA", genre: "Tech. Rep.", number: "TR-0200 (4230-46)-3", issued: d(1988, 11) },
    bib: "[1] E. E. Reber, R. L. Michell, and C. J. Carter, “Oxygen absorption in the Earth’s atmosphere,” Aerospace Corp., Los Angeles, CA, USA, Tech. Rep. TR-0200 (4230-46)-3, Nov. 1988.",
  },

  // ------------------------------------------------------------------ AMA 11
  {
    style: "american-medical-association", name: "journal article with DOI (Hu & Reuben)",
    item: { id: "hu", type: "article-journal", title: "Effects of managed care on the length of time that elderly patients spend with physicians during ambulatory visits", author: [{ family: "Hu", given: "Peifeng" }, { family: "Reuben", given: "David B." }], "container-title": "Medical Care", "container-title-short": "Med Care", volume: 40, issue: 7, page: "606-613", issued: d(2002), DOI: "10.1097/00005650-200207000-00007" },
    bib: "1. Hu P, Reuben DB. Effects of managed care on the length of time that elderly patients spend with physicians during ambulatory visits. *Med Care*. 2002;40(7):606-613. doi:10.1097/00005650-200207000-00007",
    cite: "<sup>1</sup>",
  },
  {
    style: "american-medical-association", name: "journal article, more than 6 authors (et al)",
    item: { id: "ama7", type: "article-journal", title: "Outcomes of a multicomponent intervention", author: [{ family: "Lee", given: "Ann" }, { family: "Brown", given: "Bo" }, { family: "Chen", given: "Cy" }, { family: "Diaz", given: "Di" }, { family: "Evans", given: "Ed" }, { family: "Ford", given: "Fay" }, { family: "Gray", given: "Gil" }], "container-title": "JAMA", volume: 320, issue: 4, page: "350-358", issued: d(2018), DOI: "10.1001/jama.2018.0001" },
    bib: "1. Lee A, Brown B, Chen C, et al. Outcomes of a multicomponent intervention. *JAMA*. 2018;320(4):350-358. doi:10.1001/jama.2018.0001",
  },
  {
    style: "american-medical-association", name: "book with edition",
    item: { id: "amabook", type: "book", title: "Pathologic Basis of Disease", author: [{ family: "Kumar", given: "Vinay" }, { family: "Abbas", given: "Abul K." }, { family: "Aster", given: "Jon C." }], edition: "10", publisher: "Elsevier", issued: d(2020) },
    bib: "1. Kumar V, Abbas AK, Aster JC. *Pathologic Basis of Disease*. 10th ed. Elsevier; 2020.",
  },

  // ------------------------------------------------------------------ Harvard (Cite Them Right)
  {
    style: "harvard-cite-them-right", name: "journal article (Lopez & Rodriguez)",
    item: { id: "lopez", type: "article-journal", title: "The Spanish model", author: [{ family: "Lopez", given: "Isidro" }, { family: "Rodriguez", given: "Emmanuel" }], "container-title": "New Left Review", volume: 69, issue: "May/June", page: "5-28", issued: d(2011) },
    bib: "Lopez, I. and Rodriguez, E. (2011) ‘The Spanish model’, *New Left Review*, 69(May/June), pp. 5–28.",
    cite: "(Lopez and Rodriguez, 2011)",
  },
  {
    style: "harvard-cite-them-right", name: "chapter in an edited book (Murphy)",
    item: { id: "murphy", type: "chapter", title: "Understanding globalism through a rural locale", author: [{ family: "Murphy", given: "A." }], editor: [{ family: "O’Riordan", given: "T." }], "container-title": "Globalism, localism and identity", publisher: "Earthscan", "publisher-place": "London", page: "100-110", issued: d(2001) },
    bib: "Murphy, A. (2001) ‘Understanding globalism through a rural locale’, in O’Riordan, T. (ed.) *Globalism, localism and identity*. London: Earthscan, pp. 100–110.",
    knownDeviation: {
      bib: "Murphy, A. (2001) ‘Understanding globalism through a rural locale’, in T. O’Riordan (ed.) *Globalism, localism and identity*. London: Earthscan, pp. 100–110.",
      note: "CSL harvard-cite-them-right (12th ed.) prints chapter editors initials-first; the UCD guide's CTR example inverts them.",
    },
    cite: "(Murphy, 2001, p. 102)", locator: "102",
  },
];
