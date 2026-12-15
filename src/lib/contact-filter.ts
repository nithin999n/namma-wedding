/**
 * Finds contact details hidden in free text (About me, occupation, partner notes…). Contact details are
 * shared only through the paid "View contact" feature, so they must not be typed into profile text.
 *
 * Tuned for Indian profiles: "B.Com", "M.Sc.", "ASP.NET", years like "2015-2019" and heights like 5'8"
 * are fine; mobile numbers (also written with spaces, dashes, +91 or Kannada digits, or spelled out),
 * email addresses (also "name at gmail dot com"), web links and social-media handles are not.
 */

export type ContactKind = "phone" | "email" | "link";

const KANNADA_DIGITS = "೦೧೨೩೪೫೬೭೮೯";
const DEVANAGARI_DIGITS = "०१२३४५६७८९";

/** Kannada / Devanagari digits → 0-9, and the full-width "＠" → "@". */
function normalize(text: string): string {
  return text
    .replace(/[೦-೯]/g, (d) => String(KANNADA_DIGITS.indexOf(d)))
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .replace(/＠/g, "@");
}

/** Digits separated only by spaces, dots, dashes, brackets or slashes: 10+ digits is a phone number. */
const DIGIT_RUN = /\+?\d[\d\s().\-/]*\d/g;
const PHONE_MIN_DIGITS = 10;

const NUMBER_WORDS = "zero|oh|one|two|three|four|five|six|seven|eight|nine|double|triple";
/** "nine eight four five…" — seven or more number words in a row. */
const SPELLED_NUMBER = new RegExp(`\\b(?:(?:${NUMBER_WORDS})[\\s,.-]*){7,}`, "i");

/** name@domain.tld, with optional spaces around the @ only ("I work @ Infosys. Love music" is not an email). */
const EMAIL = /[a-z0-9._%+-]+\s?@\s?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/i;
/** "ramesh at gmail dot com", "ramesh(at)yahoo(dot)in", "ramesh [at] outlook.com" (a real dot must touch the next word). */
const EMAIL_SPELLED =
  /[a-z0-9._%+-]+\s*(?:\(at\)|\[at\]|\{at\}|\sat\s)\s*[a-z0-9-]+(?:\.(?=[a-z]{2})|\s*(?:\(dot\)|\[dot\]|\{dot\}|\sdot\s)\s*)[a-z]{2,}\b/i;
const EMAIL_PROVIDER = /\b(?:gmail|yahoo|hotmail|outlook|rediffmail|icloud|protonmail)\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*(?:com|in|co)\b/i;

const URL_SCHEME = /\b(?:https?:\/\/|www\.)/i;
/**
 * name.tld with a common, lower-case top-level domain. Needs 3+ characters before the dot so "B.Com" and
 * "M.Sc.in" pass, and a lower-case ending so a missing space after a full stop ("…family.In my free time") passes.
 */
const DOMAIN = /\b[a-zA-Z0-9][a-zA-Z0-9-]{2,}\.(?:com|in|net|org|co|io|me|info|biz|xyz|app|link|ly|site|online|shop|live|page)\b/;
/** Developer job titles that look like domains. */
const NOT_A_DOMAIN = /\b(?:asp|vb|ado)\.net\b/gi;
const SHORT_LINK = /\b(?:wa\.me|t\.me|bit\.ly|goo\.gl|instagram\.com|fb\.com|facebook\.com)\b/i;
const SOCIAL = "insta(?:gram)?|ig|fb|facebook|snap(?:chat)?|telegram|twitter|whatsapp|youtube";
/**
 * Social media IDs: "insta @ramya_k", "Instagram id: ramya.k". A lone "@Infosys" (as in "Engineer @Infosys")
 * is not flagged.
 */
const HANDLE = new RegExp(
  `\\b(?:${SOCIAL})\\b\\s*(?:id|handle|account|page)?\\s*[:\\-–]?\\s*@[a-z0-9_.]{3,}|\\b(?:${SOCIAL})\\s*(?:id|handle)\\s*(?:is)?\\s*[:\\-–]?\\s*[a-z0-9_.]{3,}`,
  "i",
);

function hasPhone(text: string): boolean {
  for (const m of text.matchAll(DIGIT_RUN)) {
    if (m[0].replace(/\D/g, "").length >= PHONE_MIN_DIGITS) return true;
  }
  return SPELLED_NUMBER.test(text);
}

/** What kinds of contact details the text contains (empty when none). */
export function findContactInfo(input: string | null | undefined): ContactKind[] {
  if (!input) return [];
  const text = normalize(input);
  const found: ContactKind[] = [];
  if (hasPhone(text)) found.push("phone");
  if (EMAIL.test(text) || EMAIL_SPELLED.test(text) || EMAIL_PROVIDER.test(text)) found.push("email");
  const withoutJobTitles = text.replace(NOT_A_DOMAIN, " ");
  if (URL_SCHEME.test(text) || SHORT_LINK.test(text) || DOMAIN.test(withoutJobTitles) || HANDLE.test(text)) found.push("link");
  return found;
}

const NAMES: Record<ContactKind, string> = { phone: "phone numbers", email: "email addresses", link: "links or social media IDs" };

/** The message shown under a field that contains contact details. */
export function contactInfoMessage(kinds: ContactKind[]): string {
  const list = kinds.map((k) => NAMES[k]);
  const what = list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}` : list[0];
  return `Please remove ${what}. Members can see contact details only through Nammawedding's contact feature.`;
}
