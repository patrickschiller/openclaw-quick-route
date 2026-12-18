const arithmetic = /^(?:(?:how much is|what is|was ist|wie ?viel ist|wie ?viel sind|was ergibt|rechne|calculate) )?([+-]?[0-9]{1,6}) *(divided by|geteilt durch|plus|minus|mal|times|[+*/×÷-]) *([+-]?[0-9]{1,6})$/i;

const percentage = /^(?:(?:what is|was (?:ist|sind)|wie ?viel (?:ist|sind)) )?\d{1,5}(?:[.,]\d{1,3})? *(?:percent|prozent|%) (?:of|von) \d{1,6}(?:[.,]\d{1,3})?\??$/iu;
const dimensions = new Map();
for (const [dimension, aliases] of Object.entries({
  length: 'mm millimeter millimeters millimetre millimetres cm centimeter centimeters centimetre centimetres zentimeter m meter meters metre metres km kilometer kilometers kilometre kilometres in inch inches zoll ft foot feet fuß fuss yd yard yards mi mile miles meile meilen',
  time: 'ms millisecond milliseconds millisekunde millisekunden s sec second seconds sekunde sekunden min minute minutes minuten h hr hour hours stunde stunden d day days tag tage tagen wk week weeks woche wochen',
  mass: 'kg kilogram kilograms kilogramm g gram grams gramm lb lbs pound pounds pfund oz ounce ounces unze unzen',
  volume: 'ml milliliter milliliters millilitre millilitres l liter liters litre litres gallon gallons quart quarts pint pints',
  temperature: 'celsius fahrenheit kelvin',
  data: 'byte bytes bit bits kilobyte kilobytes megabyte megabytes gigabyte gigabytes terabyte terabytes kibibyte kibibytes mebibyte mebibytes gibibyte gibibytes tebibyte tebibytes kilobit kilobits megabit megabits gigabit gigabits terabit terabits',
})) {
  for (const alias of aliases.split(' ')) dimensions.set(alias, dimension);
}

// Case-sensitive data symbols distinguish bytes from bits and avoid collisions.
for (const alias of 'B kB KB MB GB TB KiB MiB GiB TiB b kb Mb Gb Tb Kib Mib Gib Tib'.split(' ')) {
  dimensions.set(alias, 'data');
}
const dataSymbols = /^(?:[bB]|[kKMGT]i?[bB])$/;
const unit = '([a-zß]{1,24})';
const amount = '[0-9]{1,6}(?:[.,][0-9]{1,6})?';
const compact = new RegExp(`^(?:convert )?${amount} *${unit} (?:in|to|into) ${unit}$`, 'i');
const german = new RegExp(`^wie viele? ${unit} (?:sind|ist|hat|haben|stecken in|passen in) (?:${amount}|ein|eine|einem|einer) ${unit}$`, 'i');
const english = new RegExp(`^how many ${unit} (?:are in|is in|are there in|in|are) (?:${amount}|a|an|one) ${unit}$`, 'i');

function dimensionOf(unitName) {
  return dimensions.get(dataSymbols.test(unitName) ? unitName : unitName.toLowerCase());
}

export function quantityIntent(text) {
  // Bound work before normalization and reject control and line separators outright.
  if (typeof text !== 'string' || text.length > 160 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(text)) return undefined;
  const input = text.trim().replace(/ +/g, ' ');
  if (percentage.test(input)) return 'arithmetic';
  const calculation = arithmetic.exec(input.replace(/\?$/, '').trimEnd());
  if (calculation) {
    const [, , operator, right] = calculation;
    if (/^(?:\/|÷|divided by|geteilt durch)$/i.test(operator) && /^[+-]?0+$/.test(right)) return undefined;
    return 'arithmetic';
  }

  const query = input.replace(/[?.]$/, '').trimEnd()
    .replace(/\b(?:grad|degrees?) (celsius|fahrenheit)\b/giu, '$1')
    .replace(/° *(c|f)\b/giu, (_, unit) => unit.toLowerCase() === 'c' ? ' celsius' : ' fahrenheit')
    .replace(/ +/g, ' ');
  const conversion = compact.exec(query) ?? german.exec(query) ?? english.exec(query);
  if (conversion) {
    const dimension = dimensionOf(conversion[1]);
    if (dimension && dimension === dimensionOf(conversion[2])) return 'conversion';
  }
  return undefined;
}
