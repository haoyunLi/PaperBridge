const test = require('node:test');
const assert = require('node:assert/strict');
const modulePromise = import('../src/explanationMeasurements.mjs');

test('the inspector distinguishes changed units, omitted conditions and added measurements', async () => {
  const { compareExplanationMeasurements: compare } = await modulePromise;
  assert.deepEqual(compare('The mean at 300 K was 1.25 V.', '在300摄氏度测得1.25伏特。'),
    { missing: ['300 K'], added: ['300摄氏度'] });
  assert.deepEqual(compare('Held at 300 mK for 12 min, measured at 25 °C.', '在300 mK保持12分钟。电阻为0 Ω。'),
    { missing: ['25 °C'], added: ['0 Ω'] });
  assert.equal(compare('At 300 K and 1.25 V.', '在300开尔文下，电压为1.25伏特。'), null);
  assert.equal(compare('At 300 K and 1.25 V.', 'At 300 Kelvin and 1.25 volts.'), null);
  assert.equal(compare('The voltage was −2.5 mV.', '结果为-2.5毫伏。'), null);
  assert.equal(compare('A 1 µm gap at 25 °C.', 'A 1 μm gap at 25℃.'), null);
  assert.equal(compare('See Chapter 2 for details.', 'See also Chapter 3.'), null);
  assert.equal(compare('At 25 °C, then at 25 °C.', '25 °C.'), null);
});
