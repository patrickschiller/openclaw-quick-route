// Deliberately finite subjects, not an arbitrary noun/short-text complexity detector.
// Whole-string matches prevent extra instructions, URLs, context and action clauses.
const rules = [
  /^(?:how fast is light|what is the speed of light|wie schnell ist licht|wie schnell ist das licht)\?$/u,
  /^what is the chemical symbol for (?:hydrogen|helium|carbon|nitrogen|oxygen|iron|gold|silver)\?$/u,
  /^was ist das chemische symbol für (?:wasserstoff|helium|kohlenstoff|stickstoff|sauerstoff|eisen|gold|silber)\?$/u,
  /^how many (?:sides does a triangle have|sides does a square have|minutes are in an hour|seconds are in a minute)\?$/u,
  /^wie viele (?:seiten hat ein dreieck|seiten hat ein quadrat|minuten hat eine stunde|sekunden hat eine minute)\?$/u,
  /^what is (?:a prime number|an even number|an odd number|a triangle|a square|photosynthesis)\?$/u,
  /^was ist (?:eine primzahl|eine gerade zahl|eine ungerade zahl|ein dreieck|ein quadrat|photosynthese|fotosynthese)\?$/u,
  /^which planet is known as the red planet\?$/u,
  /^welcher planet wird als roter planet bezeichnet\?$/u,
];

/** Pure, bounded, stateless. No prompt cleanup beyond case and outer ASCII spaces. */
export function isStandaloneFactQuestion(prompt) {
  if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > 160) return false;
  // No controls, multiline, zero-width/bidi, markup, slash commands or attachments.
  if (!/^[A-Za-zÄÖÜäöüß ?]+$/u.test(prompt)) return false;
  const text = prompt.replace(/^ +| +$/gu, '').toLowerCase();
  return rules.some((rule) => rule.test(text));
}
