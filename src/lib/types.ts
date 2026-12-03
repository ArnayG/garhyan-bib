/**
 * Shared types. Every citation is stored as CSL-JSON (the data model of the
 * Citation Style Language, https://docs.citationstyles.org/en/stable/specification.html
 * and https://github.com/citation-style-language/schema), so any of the
 * 10,000+ CSL styles can render it.
 */

/** CSL item types (CSL 1.0.2). */
export type CslType =
  | "article" | "article-journal" | "article-magazine" | "article-newspaper"
  | "bill" | "book" | "broadcast" | "chapter" | "classic" | "collection"
  | "dataset" | "document" | "entry" | "entry-dictionary" | "entry-encyclopedia"
  | "event" | "figure" | "graphic" | "hearing" | "interview" | "legal_case"
  | "legislation" | "manuscript" | "map" | "motion_picture" | "musical_score"
  | "pamphlet" | "paper-conference" | "patent" | "performance" | "periodical"
  | "personal_communication" | "post" | "post-weblog" | "regulation" | "report"
  | "review" | "review-book" | "software" | "song" | "speech" | "standard"
  | "thesis" | "treaty" | "webpage";

export type CslName = {
  family?: string;
  given?: string;
  /** "van", "de", "von" kept with the family name when sorting (e.g. "van Gogh"). */
  "non-dropping-particle"?: string;
  /** Particle dropped when sorting (e.g. "Ludwig van Beethoven" → "Beethoven, Ludwig van"). */
  "dropping-particle"?: string;
  suffix?: string;
  /** Organization or single-field name ("World Health Organization", "Plato"). */
  literal?: string;
};

export type CslDate = {
  /** [[year, month?, day?]] or two entries for a range. */
  "date-parts"?: (number | string)[][];
  season?: number | string;
  circa?: boolean | number | string;
  literal?: string;
  raw?: string;
};

/** A CSL-JSON item. Only the commonly used variables are typed; others pass through. */
export type CslItem = {
  id: string;
  type: CslType;
  title?: string;
  "title-short"?: string;
  "container-title"?: string;
  "container-title-short"?: string;
  "collection-title"?: string;
  "collection-number"?: string | number;
  author?: CslName[];
  editor?: CslName[];
  translator?: CslName[];
  director?: CslName[];
  "container-author"?: CslName[];
  "collection-editor"?: CslName[];
  composer?: CslName[];
  interviewer?: CslName[];
  recipient?: CslName[];
  "reviewed-author"?: CslName[];
  performer?: CslName[];
  producer?: CslName[];
  issued?: CslDate;
  accessed?: CslDate;
  "original-date"?: CslDate;
  "event-date"?: CslDate;
  submitted?: CslDate;
  publisher?: string;
  "publisher-place"?: string;
  "original-publisher"?: string;
  "event-title"?: string;
  "event-place"?: string;
  edition?: string | number;
  volume?: string | number;
  issue?: string | number;
  page?: string;
  "number-of-pages"?: string | number;
  "number-of-volumes"?: string | number;
  number?: string | number;
  medium?: string;
  genre?: string;
  dimensions?: string;
  section?: string;
  source?: string;
  archive?: string;
  archive_location?: string;
  "archive-place"?: string;
  authority?: string;
  references?: string;
  status?: string;
  version?: string;
  language?: string;
  abstract?: string;
  note?: string;
  annote?: string;
  keyword?: string;
  URL?: string;
  DOI?: string;
  ISBN?: string;
  ISSN?: string;
  PMID?: string;
  PMCID?: string;
  [key: string]: unknown;
};

/** One entry in a bibliography, as stored in the browser. */
export type Source = {
  id: string;
  csl: CslItem;
  addedAt: number;
  updatedAt: number;
  /** How it was added, for display only. */
  origin?: IdentifierKind | "manual" | "import";
};

export type Project = {
  id: string;
  name: string;
  styleId: string;
  locale: string;
  sources: Source[];
  createdAt: number;
  updatedAt: number;
  /** Folder path such as "School/History". Absent when the project isn't in a folder. */
  folder?: string;
  /** Optional emoji shown before the project's name. */
  emoji?: string;
};

export type IdentifierKind = "doi" | "isbn" | "pmid" | "pmcid" | "arxiv" | "url" | "issn" | "search";

export type Identifier = { kind: IdentifierKind; value: string };

/** Response of GET /api/lookup?q=... */
export type LookupResponse = {
  /** What the query was detected as. */
  kind: IdentifierKind;
  /** For identifiers: usually one item. For "search": ranked candidates, best first. */
  items: CslItem[];
  /** Where each item came from, parallel to items (e.g. "Crossref", "Open Library", "Page metadata"). */
  providers?: string[];
  /** Human-readable problems (e.g. "Couldn't read that page; fill in the fields by hand"). */
  warnings?: string[];
  error?: string;
};
