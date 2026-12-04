/**
 * Which fields the editor shows for each kind of source, with friendly labels.
 * Field sets follow what APA 7, MLA 9 and Chicago 18 need for each type.
 */
import type { CslType } from "./types";

type FieldKind = "text" | "long" | "date" | "number";
export type FieldDef = { key: string; label: string; kind?: FieldKind; hint?: string };

export type TypeDef = {
  /** Unique key for the picker (several keys can share one CSL type, e.g. Report and Press release). */
  key: string;
  type: CslType;
  /** Values set when this kind is picked, e.g. { genre: "Press release" }. */
  preset?: Record<string, string>;
  label: string;
  /** Contributor roles offered, first is the default. */
  roles: string[];
  fields: FieldDef[];
};

const f = (key: string, label: string, kind: FieldKind = "text", hint?: string): FieldDef => ({ key, label, kind, hint });

const TITLE = f("title", "Title");
const ISSUED = f("issued", "Published", "date", "YYYY-MM-DD, YYYY-MM, or YYYY");
const ACCESSED = f("accessed", "Accessed", "date");
const URL = f("URL", "URL");
const DOI = f("DOI", "DOI");
const PUBLISHER = f("publisher", "Publisher");
const PLACE = f("publisher-place", "Place of publication");
const PAGES = f("page", "Pages", "text", "e.g. 12-19");

export const ROLE_LABELS: Record<string, string> = {
  author: "Author",
  editor: "Editor",
  translator: "Translator",
  director: "Director",
  "container-author": "Book author",
  "collection-editor": "Series editor",
  composer: "Composer",
  interviewer: "Interviewer",
  recipient: "Recipient",
  "reviewed-author": "Reviewed author",
  performer: "Performer",
  producer: "Producer",
};

export const TYPES: TypeDef[] = [
  {
    key: "webpage", type: "webpage", label: "Website", roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Website name"), PUBLISHER, ISSUED, ACCESSED, URL],
  },
  {
    key: "article-journal", type: "article-journal", label: "Journal article", roles: ["author", "editor", "translator"],
    fields: [TITLE, f("container-title", "Journal"), f("volume", "Volume"), f("issue", "Issue"), PAGES, f("number", "Article number"), ISSUED, DOI, URL, f("ISSN", "ISSN"), f("PMID", "PMID")],
  },
  {
    key: "book", type: "book", label: "Book", roles: ["author", "editor", "translator"],
    fields: [TITLE, f("edition", "Edition"), f("volume", "Volume"), f("collection-title", "Series"), PUBLISHER, PLACE, ISSUED, f("original-date", "Originally published", "date"), f("number-of-pages", "Number of pages"), f("ISBN", "ISBN"), DOI, URL],
  },
  {
    key: "chapter", type: "chapter", label: "Book chapter", roles: ["author", "editor", "container-author", "translator"],
    fields: [TITLE, f("container-title", "Book title"), f("edition", "Edition"), PAGES, PUBLISHER, PLACE, ISSUED, f("ISBN", "ISBN"), DOI, URL],
  },
  {
    key: "article-newspaper", type: "article-newspaper", label: "Newspaper article", roles: ["author"],
    fields: [TITLE, f("container-title", "Newspaper"), f("section", "Section"), PAGES, ISSUED, ACCESSED, URL],
  },
  {
    key: "article-magazine", type: "article-magazine", label: "Magazine article", roles: ["author"],
    fields: [TITLE, f("container-title", "Magazine"), f("volume", "Volume"), f("issue", "Issue"), PAGES, ISSUED, ACCESSED, URL],
  },
  {
    key: "motion_picture", type: "motion_picture", label: "Video or film", roles: ["author", "director", "producer", "performer"],
    fields: [TITLE, f("container-title", "Platform or channel site", "text", "e.g. YouTube"), f("medium", "Format", "text", "e.g. Video, Film"), f("dimensions", "Running time"), PUBLISHER, PLACE, ISSUED, ACCESSED, URL],
  },
  {
    key: "post-weblog", type: "post-weblog", label: "Blog post", roles: ["author"],
    fields: [TITLE, f("container-title", "Blog name"), ISSUED, ACCESSED, URL],
  },
  {
    key: "post", type: "post", label: "Social media post", roles: ["author"],
    fields: [TITLE, f("container-title", "Platform", "text", "e.g. X, Instagram"), f("genre", "Post type", "text", "e.g. Tweet, Photograph"), ISSUED, ACCESSED, URL],
  },
  {
    key: "report", type: "report", label: "Report", roles: ["author", "editor"],
    fields: [TITLE, f("number", "Report number"), f("genre", "Report type"), f("collection-title", "Series"), PUBLISHER, PLACE, ISSUED, DOI, URL],
  },
  {
    key: "thesis", type: "thesis", label: "Thesis or dissertation", roles: ["author"],
    fields: [TITLE, f("genre", "Type", "text", "e.g. Doctoral dissertation, Master's thesis"), f("publisher", "University"), PLACE, f("number", "Publication number"), f("archive", "Database or archive"), ISSUED, DOI, URL],
  },
  {
    key: "paper-conference", type: "paper-conference", label: "Conference paper", roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Proceedings title"), f("event-title", "Conference name"), f("event-place", "Conference location"), f("event-date", "Conference date", "date"), PAGES, PUBLISHER, PLACE, ISSUED, DOI, URL],
  },
  {
    key: "entry-encyclopedia", type: "entry-encyclopedia", label: "Encyclopedia entry", roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Encyclopedia"), f("edition", "Edition"), f("volume", "Volume"), PAGES, PUBLISHER, PLACE, ISSUED, ACCESSED, URL],
  },
  {
    key: "entry-dictionary", type: "entry-dictionary", label: "Dictionary entry", roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Dictionary"), f("edition", "Edition"), PUBLISHER, ISSUED, ACCESSED, URL],
  },
  {
    key: "article", type: "article", label: "Preprint (arXiv, bioRxiv)", roles: ["author"],
    fields: [TITLE, f("publisher", "Repository", "text", "e.g. arXiv, bioRxiv"), f("number", "Identifier", "text", "e.g. arXiv:1706.03762"), f("genre", "Type", "text", "e.g. Preprint"), ISSUED, DOI, URL],
  },
  {
    key: "dataset", type: "dataset", label: "Dataset", roles: ["author"],
    fields: [TITLE, f("version", "Version"), f("medium", "Format", "text", "e.g. Data set"), PUBLISHER, ISSUED, DOI, URL],
  },
  {
    key: "software", type: "software", label: "Software", roles: ["author"],
    fields: [TITLE, f("version", "Version"), f("medium", "Format", "text", "e.g. Computer software, App"), PUBLISHER, ISSUED, DOI, URL],
  },
  {
    key: "broadcast", type: "broadcast", label: "Podcast or TV episode", roles: ["author", "director", "producer", "performer"],
    fields: [TITLE, f("container-title", "Show"), f("number", "Episode number"), f("medium", "Format", "text", "e.g. Audio podcast episode"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "song", type: "song", label: "Song or album", roles: ["author", "composer", "performer"],
    fields: [TITLE, f("container-title", "Album"), f("medium", "Format", "text", "e.g. Song, Album"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "graphic", type: "graphic", label: "Image or artwork", roles: ["author"],
    fields: [TITLE, f("medium", "Medium", "text", "e.g. Oil on canvas, Photograph"), f("dimensions", "Dimensions"), f("archive", "Museum or collection"), f("archive-place", "Location"), ISSUED, URL],
  },
  {
    key: "interview", type: "interview", label: "Interview", roles: ["author", "interviewer"],
    fields: [TITLE, f("container-title", "Published in"), f("medium", "Format"), ISSUED, URL],
  },
  {
    key: "speech", type: "speech", label: "Speech or lecture", roles: ["author"],
    fields: [TITLE, f("genre", "Type", "text", "e.g. Lecture, Keynote address"), f("event-title", "Event"), f("event-place", "Location"), ISSUED, URL],
  },
  {
    key: "personal_communication", type: "personal_communication", label: "Personal communication", roles: ["author", "recipient"],
    fields: [TITLE, f("genre", "Type", "text", "e.g. Email, Letter"), ISSUED],
  },
  {
    key: "legal_case", type: "legal_case", label: "Court case", roles: ["author"],
    fields: [f("title", "Case name"), f("container-title", "Reporter"), f("volume", "Volume"), f("page", "First page"), f("authority", "Court"), ISSUED, URL],
  },
  {
    key: "legislation", type: "legislation", label: "Law or statute", roles: ["author"],
    fields: [f("title", "Name of act"), f("container-title", "Code"), f("section", "Section"), f("number", "Public law number"), ISSUED, URL],
  },
  {
    key: "patent", type: "patent", label: "Patent", roles: ["author"],
    fields: [TITLE, f("number", "Patent number"), f("authority", "Issuing office"), ISSUED, URL],
  },
  {
    key: "map", type: "map", label: "Map", roles: ["author"],
    fields: [TITLE, f("genre", "Type", "text", "e.g. Map"), f("edition", "Edition"), f("scale", "Scale"), PUBLISHER, PLACE, ISSUED, URL],
  },
  {
    key: "standard", type: "standard", label: "Standard", roles: ["author"],
    fields: [TITLE, f("number", "Standard number"), PUBLISHER, ISSUED, DOI, URL],
  },
  {
    key: "manuscript", type: "manuscript", label: "Manuscript or archival", roles: ["author"],
    fields: [TITLE, f("genre", "Type"), f("archive", "Archive"), f("archive_location", "Location in archive"), f("archive-place", "Archive location"), ISSUED, URL],
  },
  {
    key: "review-book", type: "review-book", label: "Book review", roles: ["author", "reviewed-author"],
    fields: [TITLE, f("reviewed-title", "Reviewed book"), f("container-title", "Published in"), f("volume", "Volume"), f("issue", "Issue"), PAGES, ISSUED, DOI, URL],
  },
  {
    key: "press-release", type: "report", label: "Press release", preset: { genre: "Press release" }, roles: ["author"],
    fields: [TITLE, PUBLISHER, PLACE, ISSUED, URL],
  },
  {
    key: "government", type: "report", label: "Government publication", roles: ["author", "editor"],
    fields: [TITLE, f("number", "Report or document number"), f("authority", "Agency"), PUBLISHER, PLACE, ISSUED, URL],
  },
  {
    key: "tv-episode", type: "broadcast", label: "TV or radio broadcast", preset: { medium: "TV series episode" }, roles: ["author", "director", "producer", "performer"],
    fields: [TITLE, f("container-title", "Series"), f("number", "Season and episode", "text", "e.g. Season 2, Episode 5"), f("medium", "Format"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "presentation", type: "speech", label: "Presentation or slides", preset: { genre: "Presentation slides" }, roles: ["author"],
    fields: [TITLE, f("genre", "Type"), f("event-title", "Event"), f("event-place", "Location"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "email", type: "personal_communication", label: "Email", preset: { genre: "Email" }, roles: ["author", "recipient"],
    fields: [TITLE, f("genre", "Type"), ISSUED],
  },
  {
    key: "textbook", type: "book", label: "Textbook or e-book", roles: ["author", "editor"],
    fields: [TITLE, f("edition", "Edition"), f("medium", "Format", "text", "e.g. Kindle, E-book"), PUBLISHER, PLACE, ISSUED, f("ISBN", "ISBN"), DOI, URL],
  },
  {
    key: "edited-book", type: "book", label: "Edited book or anthology", roles: ["editor", "author", "translator"],
    fields: [TITLE, f("edition", "Edition"), f("volume", "Volume"), PUBLISHER, PLACE, ISSUED, f("ISBN", "ISBN"), DOI, URL],
  },
  {
    key: "review", type: "review", label: "Review (film, product, article)", roles: ["author", "reviewed-author"],
    fields: [TITLE, f("reviewed-title", "Title of work reviewed"), f("container-title", "Published in"), ISSUED, URL],
  },
  {
    key: "performance", type: "performance", label: "Live performance or play", roles: ["author", "director", "performer"],
    fields: [TITLE, f("genre", "Type"), f("event-place", "Venue"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "musical_score", type: "musical_score", label: "Musical score", roles: ["composer", "editor"],
    fields: [TITLE, f("edition", "Edition"), PUBLISHER, PLACE, ISSUED, URL],
  },
  {
    key: "pamphlet", type: "pamphlet", label: "Pamphlet or brochure", roles: ["author"],
    fields: [TITLE, PUBLISHER, PLACE, ISSUED, URL],
  },
  {
    key: "periodical", type: "periodical", label: "Entire journal or magazine issue", roles: ["editor"],
    fields: [TITLE, f("volume", "Volume"), f("issue", "Issue"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "classic", type: "classic", label: "Classical or religious work", roles: ["author", "translator", "editor"],
    fields: [TITLE, f("version", "Version or translation", "text", "e.g. King James Version"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "figure", type: "figure", label: "Figure, chart or table", roles: ["author"],
    fields: [TITLE, f("container-title", "Published in"), f("number", "Figure number"), PUBLISHER, ISSUED, URL],
  },
  {
    key: "event", type: "event", label: "Event", roles: ["author"],
    fields: [TITLE, f("event-place", "Location"), f("event-date", "Event date", "date"), PUBLISHER, URL],
  },
  {
    key: "collection", type: "collection", label: "Archival collection", roles: ["author", "editor"],
    fields: [TITLE, f("archive", "Archive"), f("archive-place", "Archive location"), ISSUED, URL],
  },
  {
    key: "hearing", type: "hearing", label: "Congressional hearing", roles: ["author"],
    fields: [TITLE, f("authority", "Committee"), f("number", "Number"), f("genre", "Type"), ISSUED, URL],
  },
  {
    key: "bill", type: "bill", label: "Bill or resolution", roles: ["author"],
    fields: [TITLE, f("number", "Bill number"), f("authority", "Legislative body"), f("chapter-number", "Session"), ISSUED, URL],
  },
  {
    key: "regulation", type: "regulation", label: "Regulation", roles: ["author"],
    fields: [TITLE, f("container-title", "Code"), f("volume", "Volume or title number"), f("section", "Section"), ISSUED, URL],
  },
  {
    key: "treaty", type: "treaty", label: "Treaty", roles: ["author"],
    fields: [TITLE, f("container-title", "Treaty series"), f("volume", "Volume"), PAGES, ISSUED, URL],
  },
  {
    key: "entry", type: "entry", label: "Reference entry", roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Reference work"), PUBLISHER, ISSUED, ACCESSED, URL],
  },
  {
    key: "ai-chat", type: "software", label: "AI chat (ChatGPT, Claude, Gemini)", preset: { genre: "Large language model" }, roles: ["author"],
    fields: [
      f("title", "AI tool", "text", "e.g. ChatGPT, Claude, Gemini"),
      f("version", "Model or version", "text", "e.g. GPT-5, Claude Opus 5.5, Mar 14 version"),
      f("note", "Prompt", "long", "The prompt you used. MLA and Chicago include it"),
      f("genre", "Description"),
      f("issued", "Date of the chat", "date", "YYYY-MM-DD"),
      f("URL", "URL", "text", "Link to the tool, or a shared link to the chat"),
    ],
  },
  {
    key: "reddit", type: "post", label: "Reddit post or comment", preset: { "container-title": "Reddit" }, roles: ["author"],
    fields: [TITLE, f("container-title", "Platform"), f("genre", "Post type", "text", "e.g. Online forum post, Comment"), ISSUED, ACCESSED, URL],
  },
  {
    key: "tiktok", type: "motion_picture", label: "TikTok video", preset: { publisher: "TikTok", genre: "Video" }, roles: ["author"],
    fields: [f("title", "Caption", "text", "The first words of the caption, if the video has no title"), f("publisher", "Platform"), f("genre", "Format"), ISSUED, ACCESSED, URL],
  },
  {
    key: "ted-talk", type: "motion_picture", label: "TED talk", preset: { publisher: "TED Conferences", genre: "Video" }, roles: ["author", "director"],
    fields: [TITLE, f("publisher", "Publisher"), f("genre", "Format"), ISSUED, ACCESSED, URL],
  },
  {
    key: "manual", type: "report", label: "Manual or documentation", preset: { genre: "Manual" }, roles: ["author", "editor"],
    fields: [TITLE, f("version", "Version"), f("edition", "Edition"), f("genre", "Type"), PUBLISHER, PLACE, ISSUED, ACCESSED, URL],
  },
  {
    key: "letter", type: "personal_communication", label: "Letter", preset: { genre: "Letter" }, roles: ["author", "recipient"],
    fields: [TITLE, f("genre", "Type"), f("archive", "Archive or collection"), ISSUED],
  },
  {
    key: "document", type: "document", label: "Other document", roles: ["author", "editor"],
    fields: [TITLE, f("genre", "Type"), PUBLISHER, PLACE, ISSUED, URL],
  },
];

/** Special kind: a citation pasted already formatted (MyBib's "Pre-formatted"). */
export const PREFORMATTED_KEY = "preformatted";

export const TYPE_BY_KEY = new Map(TYPES.map((t) => [t.key, t]));

/** Picker definitions sharing each CSL type, in TYPES order. */
const TYPES_BY_CSL = new Map<string, TypeDef[]>();
for (const t of TYPES) TYPES_BY_CSL.set(t.type, [...(TYPES_BY_CSL.get(t.type) ?? []), t]);

type ItemLike = { type: string; [k: string]: unknown };

/** True when the item holds every value of the definition's preset (always true without one). */
export function presetMatches(def: TypeDef, item: ItemLike): boolean {
  return !def.preset || Object.entries(def.preset).every(([k, v]) => item[k] === v);
}

/** The editor definition for an item: prefers a preset whose values match (e.g. genre "Press release"). */
export function typeDefFor(item: ItemLike): TypeDef {
  const matches = TYPES_BY_CSL.get(item.type) ?? [];
  const preset = matches.find((t) => t.preset && presetMatches(t, item));
  return preset ?? matches.find((t) => t.key === t.type) ?? matches[0] ?? typeDef(item.type);
}

export function typeDef(type: string): TypeDef {
  return TYPE_BY_KEY.get(type) ?? {
    key: type,
    type: type as CslType,
    label: type.replace(/[-_]/g, " "),
    roles: ["author", "editor"],
    fields: [TITLE, f("container-title", "Container"), PUBLISHER, ISSUED, URL],
  };
}

/** The editor's "Common" source types, most common first (like MyBib). */
export const COMMON_KEYS = ["webpage", "article-journal", "book", "chapter", "article-newspaper", "motion_picture", "article-magazine", "report", "thesis", "post-weblog"];

/** Groups for the "More" source picker. Keys missing here land in the last group. */
export const TYPE_GROUPS: { label: string; keys: string[] }[] = [
  { label: "Online", keys: ["webpage", "post-weblog", "post", "reddit", "tiktok", "ai-chat", "software", "dataset", "email"] },
  { label: "Articles and papers", keys: ["article-journal", "article-newspaper", "article-magazine", "paper-conference", "article", "thesis", "report", "press-release", "review", "review-book", "periodical", "figure"] },
  { label: "Books and reference", keys: ["book", "chapter", "edited-book", "textbook", "entry-encyclopedia", "entry-dictionary", "entry", "classic", "manual", "pamphlet", "musical_score", "map", "standard", "patent"] },
  { label: "Film, audio and events", keys: ["motion_picture", "ted-talk", "broadcast", "tv-episode", "song", "graphic", "interview", "speech", "presentation", "performance", "event"] },
  { label: "Legal and government", keys: ["legal_case", "legislation", "bill", "hearing", "regulation", "treaty", "government"] },
  { label: "Archives and other", keys: ["manuscript", "collection", "letter", "personal_communication", "document"] },
];

/** Extra words people search the picker with. */
export const TYPE_ALIASES: Record<string, string> = {
  webpage: "website site web page online article url link",
  "post-weblog": "blog substack medium",
  post: "social tweet x twitter instagram facebook threads bluesky linkedin mastodon",
  reddit: "subreddit forum thread comment",
  tiktok: "short video reel",
  "ai-chat": "chatgpt openai claude anthropic gemini copilot llm artificial intelligence prompt generative",
  software: "app code github program computer",
  dataset: "data spreadsheet",
  email: "e-mail message",
  "article-journal": "journal academic scholarly paper peer reviewed research study database",
  "article-newspaper": "news newspaper nyt times",
  "article-magazine": "magazine",
  "paper-conference": "proceedings conference",
  article: "arxiv biorxiv medrxiv ssrn working paper",
  thesis: "dissertation phd masters",
  report: "white paper technical",
  "press-release": "press release announcement",
  review: "critique",
  periodical: "issue journal magazine whole",
  figure: "chart graph table diagram",
  book: "novel monograph",
  chapter: "section anthology",
  "edited-book": "anthology collection editor",
  textbook: "ebook kindle e-book",
  "entry-encyclopedia": "encyclopedia britannica wikipedia",
  "entry-dictionary": "dictionary definition merriam oxford",
  classic: "bible quran torah religious scripture ancient",
  manual: "documentation docs guide handbook instructions",
  pamphlet: "brochure leaflet flyer",
  musical_score: "sheet music",
  standard: "iso ieee ansi",
  motion_picture: "movie film video youtube vimeo dvd documentary",
  "ted-talk": "ted tedx talk",
  broadcast: "podcast radio episode",
  "tv-episode": "television tv show series",
  song: "music album track spotify",
  graphic: "art artwork painting photo photograph image illustration",
  interview: "interview",
  speech: "lecture talk address keynote",
  presentation: "slides powerpoint deck",
  performance: "play theater theatre concert dance",
  event: "exhibition conference",
  legal_case: "court case lawsuit supreme",
  legislation: "law statute act",
  bill: "resolution congress",
  hearing: "congressional testimony",
  regulation: "rule cfr federal register",
  treaty: "agreement convention",
  government: "agency federal state publication",
  manuscript: "archive archival unpublished",
  collection: "archive papers",
  letter: "correspondence",
  personal_communication: "conversation personal",
};

/** Every CSL name variable the editor reads and writes. */
export const NAME_ROLES = Object.keys(ROLE_LABELS);
