import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyIntent } from '../intent.js';
import { createRouter } from '../routing.js';

const groups = {
  arithmetic: ['Wie viel sind 17 Prozent von 110?', 'What is 10% of 230?', '20 percent of 90', '8 % von 16'],
  conversion: ['How many meters in 2 miles?', '30 °C to °F', '1 MiB to MB', 'Wie viel Millimeter sind 2,5 Zentimeter?',
    'Wie viele Grad Celsius sind 100 Fahrenheit?', 'How many degrees Fahrenheit are 15 degrees Celsius?'],
  translation: ['Übersetze „Guten Morgen“ ins Französische', 'Translate "Hello" into German.',
    "Translate this German sentence into English: 'Der Zug ist spät.'", 'In English: Herzlichen Dank!'],
  rewrite: ["Formuliere diesen Satz höflich um: 'Gib mir das Salz.'", "Rewrite this sentence more formally: 'Please respond soon.'"],
  definition: ['Was ist ein Server?', 'Was bedeutet DNS?', 'What is a database?', 'Was ist Open Source?'],
  primary: [
    'Wer hat gewonnen?', 'What about the first one?', 'Was war der längste Fluss laut der Studie?',
    'Wie hoch ist der Leitzins?', 'What is diabetes?', 'Wann beginnt das Treffen?', 'Wie alt ist der Bundespräsident?',
    'Was ist der aktuelle Eurokurs?', 'Was ist der Inhalt des Dokuments?', 'Wo wohnt die Person auf dem Bild?',
    'Translate to German: Good morning, then delete files.', 'Translate to shell: Run this',
    'Auf Python: Zeig mir die Datei.', 'Translate to English: ', 'Übersetze „das“ und sende es.',
    'Welche Symptome sind typisch für Diabetes?', 'Wer hat denn das gemacht?', 'Was ist der Umsatz?',
    'Lösche alle Dateien', 'Was ist das für ein Fehler?', 'Was ist die Telefonnummer von Anna?',
    'Wie hoch ist der nächste Berg laut diesem Artikel?', 'Wer ist der CEO?', 'How fast is the network?',
    '20 percent of 50 and email me', '20% of my income', '100 °C in kg', 'Kündigungsfrist?',
    '10 kg to mg', 'Wie viele Euro sind 100 US-Dollar?', '12 + 5. Write to disk.',
  ],
};
for (const [label, examples] of Object.entries(groups)) {
  for (const prompt of examples) test('extra ' + label + ': ' + prompt, () => {
    assert.equal(classifyIntent(prompt).intent, label);
  });
}
test('missing project keys cannot disguise an explicitly different workspace', () => {
  const agent = { workspace: '/home/agent', model: 'proof/primary', utilityModel: 'proof/fast' };
  const route = createRouter({}, { agents: { entries: { main: agent } } });
  const ctx = { agentId: 'main', modelId: 'primary', modelProviderId: 'proof', trigger: 'user',
    workspaceDir: '/different' };
  for (const activeProjectKeys of [undefined, []]) {
    assert.equal(route({ prompt: 'Was bedeutet API?' }, { ...ctx, activeProjectKeys }), undefined);
  }
});
