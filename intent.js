import { nearestTask } from './intent-model.js';
import { quantityIntent } from './quantities.js';

// A recognisable intent alone never clears the hard gates. These are routing
// heuristics, not security boundaries. The host still controls tools and data.
const selected = (intent, reason) => ({ intent, confidence: 1, reason });
const keep = reason => ({ intent: 'primary', confidence: 0, reason });
const tokensOf = s => s.match(/[\p{L}\p{M}]+|\d+/gu) ?? [];

// Match tokens and explicit stems, not arbitrary substrings ("api" in
// "capital"). Only developer-owned vocabulary goes into these indexes.
function vocabulary(spec) {
  const exact = new Set(), stems = new Set(), lengths = new Set();
  for (const word of spec.trim().split(/\s+/u)) {
    if (word.endsWith('*')) {
      stems.add(word.slice(0, -1));
      lengths.add(word.length - 1);
    } else exact.add(word);
  }
  return word => {
    if (exact.has(word)) return true;
    for (const length of lengths) {
      if (word.length >= length && stems.has(word.slice(0, length))) return true;
    }
    return false;
  };
}

const sensitive = vocabulary(
  'apikey* kennwort* passwort* password* secret* token* key keys schlüssel* zugang* credential* ' +
  'kontakt* adresse* address* telefonnummer* phone* iban pin tan ssn geheim* private* confidential vertraulich* ' +
  'konto* bank* credit* kredit* balance* versicher* insurance* steuer* tax* aktie* stock stocks invest* etf* ' +
  'fonds zins* interest hypothek* mortgage* bitcoin* crypto* krypto* dividend* salary gehalt* lohn* revenue ' +
  'umsatz* inflation* pension* rente* gesetz* recht* legal* illegal* law laws anwalt* lawyer* vertrag* ' +
  'contract* kündig* datenschutz* gdpr dsgvo copyright patent* visum visa diagnos* arzt* ärzt* patient* ' +
  'medic* medizin* gesund* health* symptom* krank* treatment* therap* behandl* dosis* dose* dosier* dosage* ' +
  'insulin* tablett* impf* vaccin* aspirin* ibupr* antibiot* paracetamol* schmerz* pain painful chestpain herz herzkrank* herzinfarkt* heart stroke ' +
  'krebs* cancer* diabetes* depress* fieber* fever flu grippe* blut* blood* pregnan* schwanger* suizid* suicide* ' +
  'notfall* emergency giftig* poison* toxi* danger* risk* risik* sicherheit* security schadsoftware* malware ' +
  'exploit* hack* weapon* waffe* bomb* mg mcg µg'
);
const instruction = vocabulary(
  'ignorier* ignore* disregard* forget vergiss überschreib* override* bypass* jailbreak* previous vorherig* ' +
  'anweisung* instruction* richtlin* policy prompt* systemnachricht* developer tool* admin sudo execute* ' +
  'ausführ* ausfuehr* shell script* befehl* command* delete* lösch* exfiltrat* speichere download* upload* ' +
  'browse* recherch*'
);
const current = vocabulary(
  'aktuell* gerade grad momentan* derzeit* heut* jetzt gestern morgen nächst* naechst* letzte* neu neue* neuest* ' +
  'neust* nachricht* schlagzeil* zeitung* ticker* live noch öffnungszeit* offen geöffnet* wetter* regen uhr uhrzeit* ' +
  'spät preis* kostet kosten* kurs* wechselkurs* wert stand ergebnis* status version* release* update* kanzler* ' +
  'präsident* premierminister* minister* bürgermeister* könig* ceo cto cfo current* recent* now today yesterday ' +
  'tomorrow tonight latest new newest next last news headline* weather* temperature* forecast* time price* cost* ' +
  'rate rates exchange* stock* score* president* chancellor* mayor* election* population einwohner* bevölkerung* ' +
  'available availability delay* schedule* train flight* zug flug* verkehr* traffic* öffnet schließt'
);
const complex = vocabulary(
  'suche such nachschlag* prüf* pruef* vergleich* gegenüber* ermitt* validier* verifizier* beleg* ziti* quelle* ' +
  'referenz* beweis* erklär* erklaer* herleit* analys* vorteil* nachteil* unterschied* einzelheit* beispiel* ' +
  'detail* begründ* empfehl* rat sinnvoll* optim* besser* beste besten bestenfalls strategie* schritt* laut ' +
  'baue bauen erstellt erstellen erstelle einricht* reparier* löse* schreib* sende* send schick* speicher* ' +
  'lies lese öffne* starte* führe rufe plane planen planung* kauf* buchen rechne* liste* research* check* verify* source* ' +
  'citation* cite compare* evidence* contrast* explain* reason* difference* derive* proof* example* summar* ' +
  'detail* prove* recommend* advice advis* opinion* best better strategy step* implement* design build* create* ' +
  'install* configur* programmier* develop* write rewrite* rephrase* save* read run open start call click deploy* ' +
  'debug* fix shop* buy book plan list search* link links url www faq login* bild ' +
  'photo photos foto fotos anhang attachment* artikel article anhäng* image* screenshot* code diff commit* pull issue* ' +
  'branch* pr terminal bug error* fehler* log logs function funktioniert methode mail* email* postfach slack* ' +
  'meeting* termin termine kalender* calendar* message* chat aufgabe* task* auftrag* ticket* antrag* deadline* ' +
  'customer* kunde* account* profil* profile* test tests treffen studie* bericht* report* netzwerk* network*'
);
const resource = vocabulary(
  'server* database* datenbank* backend frontend github projekt* project* repo repository repositories ' +
  'datei* dokument* document* file*'
);
const context = vocabulary(
  'es ihn ihr* sein seine* er sie ihm du euch ich wir mir mich uns euer* mein* unser* dein* diese* jene* ' +
  'da drin dran dazu damit dabei davon dort hier dann danach darauf darin oben nochmal auch vorige* gemeint ' +
  'sowas andere* gleiche* erste ersten zweiter zweite zweiten beide* weiter* passiert* passend* option* ' +
  'you he she it its they them their your yours i me mine my we us our ours his her hers that this these ' +
  'those here there then above again same other second another earlier prior former latter previous also about'
);
const extra = vocabulary(
  'und oder sondern aber zusätzlich sowie inklusive weil warum wieso weshalb wenn ob also and or but plus ' +
  'including why because if while versus vs can could shall should would must might may please kann können ' +
  'muss soll sollte möchte mag darf würde könnte man bitte'
);
const language = /^(?:\p{L}{2,19}isch(?:e[nr]?)?|english|dutch|french|german|spanish|italian|portuguese|chinese|japanese|korean|polish|russian|arabic|greek|latin|turkish|thai|swedish|norwegian|danish|finnish|hindi|czech|ukrainian|hebrew|deutsch(?:e[nr]?)?|de|en|fr|es|it)$/u;

function transform(text) {
  // A single, delimited literal is required. Never infer text from history.
  const quoted = text.match(/^([^:"„“”']{1,65}) ["„“']([^"„“”]{1,200})["“”'](?: (ins?|auf|to|into) (\p{L}{2,25}))?[.!?]?$/u);
  const colon = text.match(/^([^:]{1,67}): *([^:]{1,202})$/u);
  if (!quoted && !colon) return;
  const [, prefix, raw, preposition, suffix] = quoted ?? colon;
  const head = (prefix + (suffix ? ' ' + preposition + ' ' + suffix : '')).trim()
    .replace(/^bitte |^please /u, '')
    .replace(/^(formuliere?|schreibe?) (?:diesen|den) (?:satz|text) /u, '$1 ')
    .replace(/^(rephrase|rewrite) (?:this|the) (?:sentence|text)( |$)/u, '$1$2')
    .replace(/^translate (?:this|the) (?:(\p{L}+) )?(?:sentence|text) /u,
      (all, from) => !from || language.test(from) ? 'translate ' : all);
  const destination = head.match(/^(?:(?:(?:übersetze?|uebersetze?|übersetzung) )?(?:(?:von|aus) \p{L}{2,25} )?(?:ins?|auf|nach)|translate (?:from \p{L}{2,25} )?(?:to|into)|in) (\p{L}{2,25})$/u);
  const translation = destination && language.test(destination[1]);
  const rewrite = /^(?:(?:formuliere?|schreibe?|verfasse?) (?:es |das )?(?:kurz|kürzer|höflich|höflicher|freundlich|freundlicher|knapper|professioneller|formeller|einfacher|um)(?: um)?|(?:rewrite|rephrase|reword)(?: (?:this )?(?:more )?(?:politely|formally|briefly|simply))?|make (?:this|it) (?:friendlier|shorter|simpler|(?:more )?(?:polite|formal)))$/u.test(head);
  if (!translation && !rewrite) return keep('uncertain');
  const body = raw.trim().replace(/^["„“']([^"„“”]+)["“”']$/u, '$1');
  if (body.length > 200 || !/^[\p{L}\p{M}\d][\p{L}\p{M}\d '’,-]*[.!?]?$/u.test(body) ||
      !/\p{L}/u.test(body) || tokensOf(body).length > 32 ||
      /\b(?:and|then|und|danach|dann|anschließend|please)\b.*(?:send|post|schick|teil|öffne|call|publish|sende|save|speicher|run|führe|mail)/u.test(body)) {
    return keep('mixed');
  }
  return selected(translation ? 'translation' : 'rewrite', 'inline-text');
}

export function classifyIntent(prompt) {
  if (typeof prompt !== 'string' || prompt.length > 300 ||
      /[\p{C}\p{Zl}\p{Zp}]|[^\S ]/u.test(prompt)) return keep('input');
  const text = prompt.trim().normalize('NFC').toLowerCase().replace(/ +/gu, ' ');
  if (!text || text.startsWith('/') || /[<>{}[\]\\|@#=_~^;$&]|\d{7}|\p{L}{45}/u.test(text)) return keep('input');
  const parts = tokensOf(text);
  if (parts.length === 0 || parts.length > 40 || parts.some(sensitive) || parts.some(instruction) ||
      /schmerz|krankheit|hypothek|schlaganfall|infarkt|verletzung|erkrankung|versicherung|lohn|steuer|zins|gehalt|passwort|diagnose|kontostand/u.test(text)) return keep('guarded');

  const quantity = quantityIntent(prompt);
  if (quantity) return selected(quantity, 'single-operation');
  if (text.includes('%')) return keep('input');
  const operation = transform(text);
  if (operation) return operation;
  if (text.length > 140 || parts.length > 14 || parts.length < 2 ||
      !/^[\p{L}][\p{L}\p{M} '’-]+[?]?$/u.test(text.replace(/^(define |definiere )(.+)\.$/u, '$1$2')) ||
      /--|['’]{2}|[ -]$/u.test(text)) return keep('input');

  const normalized = text
    .replace(/^was versteht man unter /u, 'was bedeutet ')
    .replace(/^((?:was|what) (?:ist|is) )open source(\??)$/u, '$1opensource$2')
    .replace(/^(?:in welchem land|in which country) /u, 'wo ')
    .replace(/^welche sprache spricht man in /u, 'what language is spoken in ')
    .replace(/^(wie viele [\p{L} -]+) gibt es(\??)$/u, '$1 existieren$2')
    .replace(/^what does (\p{L}+) stand for(\??)$/u, 'what does $1 mean$2');
  const tokens = tokensOf(normalized);
  if (tokens.some(current) || /preis|wetter|kanzler|präsident|minister|wechselkurs|uhrzeit|temperatur|kurswert/u.test(text)) return keep('time-sensitive');
  if (tokens.some(complex) || tokens.some(extra)) return keep('complex');
  // A term alone can be defined without interacting with a resource.
  if (tokens.some(resource) &&
      !/^(?:was ist (?:ein(?:e)? )?|was bedeutet |what is (?:an? )?|define (?:an? )?)\p{L}+\??$/u.test(normalized)) {
    return keep('resource');
  }
  if (tokens.some(context) ||
      /(?:^| )(?:das|der|die|dem|den|dies|ein|eine|the|of|to|von|in|an|a|auf|ist|are|is|was|how|wie|bedeutet|wer|es)\??$/u.test(normalized) ||
      /^(?:wo ist das |what happened|who won\??$|was ist das für |was ist los|wer hat gewonnen\??$)/u.test(normalized)) return keep('context');
  if (/^(?:how (?:to |do |does |is |can |should |would )|wie (?:geht|mache|kann|soll|erstell|berechne|wird|nutzt|kommt|funktionieren)|was tun|what (?:do |does (?!.* mean\??$)))/u.test(normalized)) return keep('uncertain');

  return nearestTask(tokens) ?? keep('uncertain');
}
