// Compare written quantities without converting units or inferring physical equivalence.
const aliases = new Map([
  ['℃', '°C'], ['℉', '°F'], ['摄氏度', '°C'], ['華氏度', '°F'], ['华氏度', '°F'],
  ['毫开尔文', 'mK'], ['毫開爾文', 'mK'], ['开尔文', 'K'], ['開爾文', 'K'],
  ['毫伏特', 'mV'], ['毫伏', 'mV'], ['伏特', 'V'], ['伏', 'V'],
  ['毫秒', 'ms'], ['秒钟', 's'], ['秒鐘', 's'], ['秒', 's'], ['分钟', 'min'], ['分鐘', 'min'],
  ['欧姆', 'Ω'], ['歐姆', 'Ω'], ['毫安', 'mA'], ['安培', 'A'], ['％', '%'],
  ['kelvin', 'K'], ['kelvins', 'K'], ['volts', 'V'], ['volt', 'V'],
  ['minutes', 'min'], ['minute', 'min'], ['seconds', 's'], ['second', 's'], ['ohms', 'Ω']
]);
const quantity = /(?<![\d.A-Za-z_])([+−-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+−-]?\d+)?)\s*(°\s*[CF]|[℃℉%％]|(?:毫开尔文|毫開爾文|开尔文|開爾文|摄氏度|華氏度|华氏度|毫伏特|毫伏|伏特|伏|毫秒|秒钟|秒鐘|秒|分钟|分鐘|欧姆|歐姆|毫安|安培)|[Kk]elvins?|[Vv]olts?|[Mm]inutes?|[Ss]econds?|[Oo]hms|mol|min|[fpnuµμmkMGT]?(?:Hz|Pa|eV|Ω|[AKVWJNLmsg]))(?![A-Za-zµμ])/gu;

function writtenQuantities(text) {
  const values = new Map();
  for (const match of String(text || '').matchAll(quantity)) {
    const unit = match[2].replace(/\s+/g, '').replace(/[µμ]/g, 'u');
    const canonical = aliases.get(unit) || aliases.get(unit.toLowerCase()) || unit;
    const key = Number(match[1].replace('−', '-')) + ' ' + canonical;
    if (!values.has(key)) values.set(key, match[0].trim());
  }
  return values;
}

export function compareExplanationMeasurements(source, explanation) {
  const original = writtenQuantities(source);
  if (!original.size) return null;
  const explained = writtenQuantities(explanation);
  const missing = [...original].filter(([key]) => !explained.has(key)).map(([, label]) => label);
  const added = [...explained].filter(([key]) => !original.has(key)).map(([, label]) => label);
  return missing.length || added.length ? { missing, added } : null;
}
