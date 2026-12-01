const axios = require('axios');

const CANONICAL = {
  sku: 'string',
  name: 'string',
  quantity: 'integer',
  unitPrice: 'integer'
};

function getOllamaConfig() {
  const rawUrl = process.env.OLLAMA_URL || process.env.OLLAMA_BASE_URL || 'http://host.docker.internal:11434';
  const baseUrl = rawUrl.replace(/\/+$/, '');
  const model = process.env.OLLAMA_MODEL || 'llama3.2:3b';
  return { baseUrl, model };
}

function parseAiJson(rawContent) {
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw new Error('AI tra ve noi dung rong');
  }
  const cleaned = rawContent
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1 || last < first) {
    throw new Error('Khong tim thay JSON object hop le');
  }
  return JSON.parse(cleaned.slice(first, last + 1));
}

function normalizeIntegerCandidate(val) {
  if (typeof val === 'number') {
    return Number.isInteger(val) ? val : NaN;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    // Ho tro dinh dang so Viet Nam (vd: "1.250.000") hoac chuoi so thuan ("2", "890000")
    const normalized = trimmed.replace(/\./g, '').replace(/,/g, '');
    if (!/^\d+$/.test(normalized)) return NaN;
    return Number(normalized);
  }
  return NaN;
}

function validateCanonical(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { valid: false, thieu: Object.keys(CANONICAL), saiKieu: [] };
  }

  const thieu = [];
  const saiKieu = [];
  const cleanOutput = {};

  for (const [key, expectedType] of Object.entries(CANONICAL)) {
    const val = rawObj[key];

    if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
      thieu.push(key);
      continue;
    }

    if (expectedType === 'string') {
      if (typeof val !== 'string') {
        saiKieu.push({ field: key, expected: 'string', actual: typeof val, value: val });
        continue;
      }
      cleanOutput[key] = val.trim();
    } else if (expectedType === 'integer') {
      const parsedNum = normalizeIntegerCandidate(val);
      if (parsedNum === null) {
        thieu.push(key);
        continue;
      }
      if (!Number.isInteger(parsedNum) || parsedNum <= 0) {
        saiKieu.push({
          field: key,
          expected: 'integer (> 0)',
          actual: Number.isNaN(parsedNum) ? typeof val : `number (${parsedNum})`,
          value: val
        });
        continue;
      }
      cleanOutput[key] = parsedNum;
    }
  }

  return {
    valid: thieu.length === 0 && saiKieu.length === 0,
    thieu,
    saiKieu,
    cleanOutput
  };
}

async function mapPosToCanonical(legacy) {
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy) || Object.keys(legacy).length === 0) {
    const err = new Error('Du lieu dau vao phai la JSON object khong rong');
    err.code = 'INVALID_INPUT';
    err.status = 400;
    throw err;
  }

  const { baseUrl, model } = getOllamaConfig();
  const startedAt = Date.now();

  let rawAiContent;
  try {
    const { data } = await axios.post(`${baseUrl}/api/chat`, {
      model,
      format: 'json',
      stream: false,
      options: { temperature: 0 },
      messages: [
        {
          role: 'system',
          content:
            'Ban la cong cu chuyen doi du lieu POS sang Canonical Data Model JSON: ' +
            '{"sku": string, "name": string, "quantity": integer, "unitPrice": integer}. ' +
            'Quy tac bat buoc: ' +
            '1) Chi tra ve JSON thuan, khong giai thich. ' +
            '2) Chuyen chuoi so Viet Nam co dau cham hang nghin (vd "1.250.000") thanh so nguyen 1250000. ' +
            '3) TUYET DOI KHONG tu bia ra sku, quantity, unitPrice neu du lieu goc bi thieu (de null hoac bo qua truong do). ' +
            '4) Neu du lieu goc khong co ten san pham, dien "name": "Unknown".'
        },
        {
          role: 'user',
          content: `Du lieu POS cu: ${JSON.stringify(legacy)}`
        }
      ]
    }, { timeout: 60000 });

    rawAiContent = data?.message?.content;
  } catch (cause) {
    const err = new Error('Khong goi duoc dich vu AI');
    err.code = 'AI_UNAVAILABLE';
    err.status = 503;
    err.details = { reason: cause.message, ollamaUrl: baseUrl, model };
    throw err;
  }

  let parsedJson;
  try {
    parsedJson = parseAiJson(rawAiContent);
  } catch (parseErr) {
    const err = new Error('AI tra ve khong phai JSON hop le');
    err.code = 'AI_INVALID_OUTPUT';
    err.status = 422;
    err.details = { parseError: parseErr.message, raw: rawAiContent };
    throw err;
  }

  const check = validateCanonical(parsedJson);
  if (!check.valid) {
    const reasons = [];
    if (check.thieu.length) reasons.push(`thieu truong: ${check.thieu.join(', ')}`);
    if (check.saiKieu.length) {
      reasons.push(`sai kieu: ${check.saiKieu.map(x => `${x.field} (can ${x.expected}, nhan ${x.actual})`).join('; ')}`);
    }

    const err = new Error(`AI tra ve du lieu khong hop le (${reasons.join(' | ')})`);
    err.code = 'AI_INVALID_OUTPUT';
    err.status = 422;
    err.details = { thieu: check.thieu, saiKieu: check.saiKieu, raw: parsedJson };
    throw err;
  }

  return {
    input: legacy,
    output: check.cleanOutput,
    model,
    durationMs: Date.now() - startedAt
  };
}

module.exports = { mapPosToCanonical };