import assert from 'node:assert/strict';
import test from 'node:test';
import { quantityIntent } from '../quantities.js';

test('recognizes complete arithmetic without evaluating it', () => {
  for (const input of [
    '1+2', 'Was ist 123456 minus 5?', 'Wie viel ist 2 mal 4?',
    'How much is 12 divided by 3?', 'Was ergibt 4 geteilt durch 2?',
    '2 × -3', '-8÷+2', '8 * 4', '8 / 4', 'What is 4 times 9?', '9-1',
  ]) assert.equal(quantityIntent(input), 'arithmetic', input);
});

test('recognizes conversions within one supported dimension', () => {
  for (const input of [
    'Wie viele Meter sind 3 Kilometer?', 'Wie viele Zentimeter hat ein Meter?',
    'Wie viele Sekunden hat eine Stunde?', 'Wie viele Minuten sind 1 Stunde?',
    'Wie viele Sekunden hat eine Minute?', 'How many seconds are in a day?',
    'How many minutes are in 2 hours?', 'How many minutes are in an hour?',
    '3 km in m', 'Convert 4 km to meters.', '2.5 in to cm', '3 feet in m',
    '2 kg in g', '1 l in ml', '1 gallon to liters', '1 MiB to MB', '8 b to B',
  ]) assert.equal(quantityIntent(input), 'conversion', input);
});

test('rejects invalid, ambiguous and extended requests', () => {
  for (const input of [
    '', null, 3, '1 / 0', '1 ÷ -00', '2 divided by +000', '2 geteilt durch 0',
    '1+2+3', 'What does 1+2?', 'Wie viel isd 1+2?', '1000000+2', '1.2 + 3', 'What is 1+2 and why?', '1+2??',
    '1+2\n', '1\t+2', '3 km\u0000 in m', '3 km in m\u2028', '3 km in m\u200b',
    '1 month to days', '1 year to days', '1 mg to g', '1 kg to m', '1 USD to EUR',
    '1 oz to ml', '1 cup to ml', '1 m to U', 'Dose: 1 kg to g', '1 kg to g for a dose',
    '1 km to m and cm', '1 km to m??', '1 ' + ' '.repeat(160) + 'km to m',
  ]) assert.equal(quantityIntent(input), undefined, String(input));
});
