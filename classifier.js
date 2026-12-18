import { classifyIntent } from './intent.js';

// A connector which doesn't attest to a user turn only gets self-contained
// concept, measurement and classification questions. No topic/question list.
// Project routing still requires an explicit user trigger in routing.js.
export function isStandaloneFactQuestion(prompt, task = classifyIntent(prompt)) {
  if (typeof prompt !== 'string' || prompt.length > 160 || !prompt.trim().endsWith('?')) return false;
  if (task.intent === 'arithmetic' || task.intent === 'conversion' || task.intent === 'definition') return true;
  if (task.intent !== 'fact') return false;
  const text = prompt.trim().toLowerCase();
  return /^(?:wie (?:viel|groß|alt|schwer|weit|schnell|hoch|lang|tief|breit)|how (?:many|much|fast|far|tall|long|old|big|heavy|deep|wide|high)|welchen|which )/u.test(text) ||
    / (?:symbol|durchmesser|diameter|bezeichnet|genannt|called|known|speed|size|weight|length|height|area)(?: |\?)/u.test(text);
}
