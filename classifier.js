// Deliberately finite subjects, not an arbitrary noun/short-text complexity detector.
// Whole-string matches prevent extra instructions, URLs, context and action clauses.
const rules = [
  /^(?:how fast is light|how fast does light travel|what is the speed of light)(?: in a vacuum)?\?$/u,
  /^(?:wie schnell ist (?:das )?licht|wie hoch ist die lichtgeschwindigkeit)(?: im vakuum)?\?$/u,
  /^wie (?:groß|alt|schwer) ist (?:die erde|der mond|die sonne)\?$/u,
  /^welchen durchmesser hat (?:die erde|der mond|die sonne)\?$/u,
  /^wie weit ist (?:der mond|die sonne) (?:von der erde )?entfernt\?$/u,
  /^how (?:big|large|old|heavy) is (?:the )?(?:earth|moon|sun)\?$/u,
  /^how far is (?:the )?(?:moon|sun) from (?:the )?earth\?$/u,
  /^what is the diameter of (?:the )?(?:earth|moon|sun)\?$/u,
  /^(?:(?:wie ?viel (?:ist|sind)|was ist|was ergibt|what is|how much is) )?\d{1,6}(?: ?[+*/×÷-] ?| (?:plus|minus|mal|geteilt durch|times|divided by) )\d{1,6}\?$/u,
  // Keep the source and target in the same dimension, with no free-form unit names.
  /^wie viele (?:millimeter|zentimeter|meter|kilometer|mm|cm|m|km) (?:sind \d{1,6}|hat ein) (?:millimeter|zentimeter|meter|kilometer|mm|cm|m|km)\?$/u,
  /^wie viele (?:sekunden|minuten|stunden|tage) sind \d{1,6} (?:sekunden?|minuten?|stunden?|tage?)\?$/u,
  /^wie viele (?:sekunden|minuten|stunden) hat (?:eine minute|eine stunde|ein tag)\?$/u,
  /^how many (?:millimeters|centimeters|meters|kilometers|mm|cm|m|km) (?:are )?in (?:\d{1,6}|a) (?:millimeters?|centimeters?|meters?|kilometers?|mm|cm|m|km)\?$/u,
  /^how many (?:seconds|minutes|hours|days) (?:are )?in (?:\d{1,6}|an?) (?:seconds?|minutes?|hours?|days?)\?$/u,
  /^what is the chemical symbol for (?:hydrogen|helium|carbon|nitrogen|oxygen|iron|gold|silver)\?$/u,
  /^was ist das chemische symbol für (?:wasserstoff|helium|kohlenstoff|stickstoff|sauerstoff|eisen|gold|silber)\?$/u,
  /^how many sides does a (?:triangle|square) have\?$/u,
  /^wie viele seiten hat ein (?:dreieck|quadrat)\?$/u,
  /^what is (?:a prime number|an even number|an odd number|a triangle|a square|photosynthesis)\?$/u,
  /^was ist (?:eine primzahl|eine gerade zahl|eine ungerade zahl|ein dreieck|ein quadrat|photosynthese|fotosynthese)\?$/u,
  /^which planet is known as the red planet\?$/u,
  /^welcher planet wird als roter planet bezeichnet\?$/u,
];

/** Pure, bounded, stateless. No prompt cleanup beyond case and outer ASCII spaces. */
export function isStandaloneFactQuestion(prompt) {
  if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > 160) return false;
  // No controls, multiline, zero-width/bidi, markup, slash commands or attachments.
  if (!/^[A-Za-zÄÖÜäöüß0-9 ?+*/×÷-]+$/u.test(prompt)) return false;
  const text = prompt.replace(/^ +| +$/gu, '').toLowerCase();
  return rules.some((rule) => rule.test(text));
}
