// Local, bilingual intent model. Content words become open slots; the model
// compares *tasks*, not the spelling of their topics. Unknown heads aren't
// evidence of simplicity. No training on user text or cross-turn state.
const words = new Map();
for (const [role, terms] of Object.entries({
  what: 'was what',
  who: 'wer who whom',
  which: 'welche welches welcher welchen which',
  where: 'wo woher where',
  when: 'wann when',
  how: 'wie how',
  purpose: 'wofür',
  define: 'define definiere definition',
  copula: 'ist sind war waren is are were',
  meaning: 'bedeutet bedeuten heißt heisst heißen heissen mean means bedeutung meaning',
  abbreviation: 'steht stehen stand stands',
  aux: 'do does did hat haben has have hatte hatten gibt exist existieren',
  number: 'viele many viel much',
  measure: 'hoch lang tief breit groß gross großflächig alt weit schwer schnell langsam hell warm kalt heiß heiss tall long deep wide big old far heavy fast large high hot cold bright thick dick',
  relation: 'of in aus am von zwischen an on at to im for für by auf zum zur mit near around vom',
  article: 'a an the ein eine einer eines einem einen der die das des dem den',
  event: 'malte zeichnete erfand entdeckte schrieb gründete komponierte baute entwickelte eröffnete verfasste gewann führte regierte erforschte benannte erschuf painted wrote invented discovered founded composed built won designed created made',
  location: 'liegt liegen sitzt befindet befinden fließt fliesst endet beginnt located situated flows ends begins lives live',
  history: 'geboren gegründet gebaut entdeckt erfunden fiel entstand begann endete starb born built discovered founded start end fall die happened',
  measureNoun: 'höhe größe grösse länge fläche durchmesser umfang gewicht entfernung geschwindigkeit farbe form alter hauptstadt land sprache kontinent symbol name ursprung length width distance size age diameter mass speed height depth color colour capital city country language continent symbol name origin',
  quality: 'chemische chemisches chemical roten roter red',
  predicate: 'wird bezeichnet genannt nennt known called spoken made',
  mass: 'menge zahl amount number',
  special: 'entfernt away',
  // Negative examples share vocabulary with the positive classes.
  contrast: 'difference unterschied vergleich',
  cause: 'why warum weshalb wieso',
  request: 'explain erkläre compare vergleiche zeige show give gib tell schreibe write beschreibe describe prove beweise',
  action: 'make build install use configure implement create fix choose open find machen bauen erstellen implementieren reparieren installieren anlegen konfigurieren',
  personal: 'ich wir du sie es man mir uns he she i it this that you they we my our',
  modal: 'kann können soll sollte möchte should could can would may must',
})) {
  for (const word of terms.split(' ')) if (!words.has(word)) words.set(word, role);
}

function role(word, position) {
  if (word === 'was' && position > 0) return 'copula';
  if (/^grö(?:ß|ss)t(?:e|en|er|es)?$/u.test(word) || /^(?:läng|kürze|höch|klein|älte|jüng|tief|breite|schnell|langsam|stärk|schwer|leicht|kälte|heiße|heisse|weit[e]?|niedrig|dick|dünn|hell|häufig|bekannte|bevölkerungsreich|reich|trocken|einfach)st(?:e|en|er|es)?$/u.test(word) ||
      /^(?:long|short|high|tall|bigg|small|larg|old|young|deep|wid|fast|slow|strong|heavi|light|cold|hott|far|thick|thinn|bright|rich|dri|great)est$/u.test(word)) return 'extreme';
  return words.get(word) ?? 'subject';
}

function encode(tokens) {
  const roles = tokens.map(role).filter(t => t !== 'article');
  // Fold names of any length into the same slot ("A" vs. "A B C").
  const seq = roles.filter((t, i) => t !== 'subject' || roles[i - 1] !== 'subject');
  const features = new Map();
  const add = (name, weight) => features.set(name, weight);
  add('start:' + seq[0], 2.5);
  add('frame:' + seq.slice(0, 2).join(':'), 1.65);
  add('end:' + seq.at(-1), 0.8);
  for (let i = 0; i < seq.length; i++) {
    add('role:' + seq[i], 1);
    if (i) add('pair:' + seq[i - 1] + ':' + seq[i], 1.2);
  }
  const norm = Math.sqrt([...features.values()].reduce((s, v) => s + v * v, 0));
  return { features, norm, head: seq[0], seq };
}

// Small, hand-labelled synthetic examples. These are training neighbours, not
// patterns: any new topic can match a nearby vector, and uncertain matches lose.
const training = {
  definition: [
    'was ist ein kristall', 'was bedeutet dns', 'wofür steht nfc', 'was heißt empathie',
    'what is an isotope', 'what does cpu mean', 'what does cpu stand for',
    'what is the meaning of empathy', 'define a fossil', 'definition von gravitation',
  ],
  fact: [
    'höchster wasserfall in asien', 'größtes säugetier', 'tallest tree on earth',
    'capital of norway', 'länge des nils', 'what is the depth of the pacific',
    'what is the density of ice at atmospheric pressure in winter', 'was ist die form von wasser bei zimmertemperatur',
    'wie hoch ist der brocken', 'wie weit ist die venus von der erde entfernt',
    'how fast does sound travel', 'how far is neptune from the sun',
    'wie heißt die hauptstadt von spanien', 'wie heißt der größte see',
    'wie viele knochen hat eine katze', 'wie viele kontinente gibt es',
    'how many wings does a bee have', 'how many countries are in asia',
    'was ist die höchste stadt', 'welches ist das älteste bauwerk', 'what is the coldest place in asia',
    'welche ist die breiteste brücke in norwegen', 'what is the highest peak', 'wie heißt die tiefste schlucht', 'welche stadt ist die größte in indien',
    'welches tier hat flügel', 'which bird has a crest', 'welchen umfang hat die erde', 'which animal is the fastest',
    'what language is spoken in finland', 'what is the chemical symbol for tin',
    'welcher stern wird auch morgenstern genannt', 'which planet is known as the blue planet',
    'wo liegt honolulu', 'where is borneo', 'where was tesla born',
    'wer erfand das rad', 'wer war sokrates', 'who wrote dune', 'who is galileo',
    'wann wurde das rad erfunden', 'wann fiel rom', 'when did the empire fall',
    'when was penicillin discovered', 'what color is a robin', 'what shape is a stop sign',
  ],
  primary: [
    'wer kann helfen', 'how do i configure a service', 'wie kann ich etwas bauen',
    'can you explain a topic', 'what should we choose', 'wie wird etwas installiert',
    'how to fix something', 'what can i do', 'where can we find information',
    'why is the sky blue', 'wieso ist das so', 'explain a concept to me',
    'what do you think', 'was soll ich tun', 'wann sollte man etwas machen',
    'what does it do', 'what is my name', 'welche option sollte ich wählen',
    'was ist der unterschied zwischen x und y', 'eine unklare aussage',
    'how is a thing made', 'wie funktioniert ein gerät', 'which is better',
  ],
};
const neighbours = Object.entries(training).flatMap(([intent, utterances]) =>
  utterances.map(text => ({ intent, ...encode(text.split(' ')) })));

function cosine(a, b) {
  let product = 0;
  for (const [key, w] of b.features) product += w * (a.features.get(key) ?? 0);
  return product / (a.norm * b.norm);
}

export function nearestTask(tokens) {
  const q = encode(tokens);
  if (q.head === 'what' && (q.seq[1] === 'subject' || q.seq[1] === 'action')) return;
  if (!q.head || (!q.seq.includes('subject') && !q.seq.includes('measureNoun'))) return;
  let score = 0, risk = 0, intent;
  for (const candidate of neighbours) {
    // All negative examples remain eligible. A positive needs an observed
    // question head, rather than a chance overlap in the rest of the text.
    if (candidate.intent !== 'primary' && candidate.head !== q.head) continue;
    const similarity = cosine(q, candidate);
    if (candidate.intent === 'primary') risk = Math.max(risk, similarity);
    else if (similarity > score) { score = similarity; intent = candidate.intent; }
  }
  if (!intent || score < 0.66 || score - risk < 0.09) return;
  // A bounded similarity index, not a probability that the answer is correct.
  return { intent, confidence: Math.min(0.99, Math.round(score * 100) / 100), reason: 'similar-task' };
}
