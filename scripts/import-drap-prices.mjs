#!/usr/bin/env node
/**
 * Official DRAP Medicine Price Importer for KJ Pharmacy POS
 *
 * Modes:
 *   node scripts/import-drap-prices.mjs --live [--limit 2] [--out drap-normalized.csv] [--upsert-supabase]
 *   node scripts/import-drap-prices.mjs --csv <input.csv> [--out drap-normalized.csv] [--upsert-supabase]
 *
 * Notes:
 * - Preserves leading zeros on DRAP registration numbers.
 * - Cleans PKR price strings ("Rs 3,257.96" -> "3257.96").
 * - Never prints or logs Supabase keys.
 */
import fs from 'node:fs';
import path from 'node:path';

const CSV_HEADER = [
  'brand_name',
  'generic_salt',
  'drap_reg_no',
  'manufacturer',
  'license_no',
  'category',
  'dosage_form',
  'pack_size',
  'barcode',
  'reference_mrp',
  'trade_price',
  'gst_rate',
  'schedule_type',
  'effective_from',
].join(',');

function parseArgs(argv) {
  const args = {
    live: false,
    csv: null,
    limit: null,
    out: 'data/drap-normalized.csv',
    upsertSupabase: false,
    delayMs: 800,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--live') args.live = true;
    else if (a === '--csv') args.csv = argv[++i] ?? null;
    else if (a === '--limit') args.limit = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--out') args.out = argv[++i] ?? args.out;
    else if (a === '--upsert-supabase') args.upsertSupabase = true;
    else if (a === '--delay') args.delayMs = Math.max(100, Number(argv[++i]) || 800);
  }
  return args;
}

function cleanPrice(raw) {
  if (!raw) return 0;
  const cleaned = String(raw)
    .replace(/rs\.?|pkr|\/-|,/gi, '')
    .replace(/[^\d.]/g, '')
    .trim();
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function cleanText(raw) {
  return String(raw ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanRegNo(raw) {
  return cleanText(raw).replace(/^'+/, '');
}

function inferDosageForm(text) {
  const s = text.toLowerCase();
  if (s.includes('syrup') || s.includes('syp')) return 'Syrup';
  if (s.includes('suspension') || s.includes('susp')) return 'Suspension';
  if (s.includes('injection') || s.includes('inj') || s.includes('vial')) return 'Injection';
  if (s.includes('capsule') || s.includes('cap')) return 'Capsule';
  if (s.includes('drop')) return 'Drops';
  if (s.includes('cream') || s.includes('ointment') || s.includes('gel')) return 'Topical';
  return 'Tablet';
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeRow(raw) {
  const brand = cleanText(raw.brand_name);
  if (!brand) return null;
  const mrp = cleanPrice(raw.price_pkr ?? raw.reference_mrp);
  const category = cleanText(raw.category) || 'GENERAL';
  const packSize = cleanText(raw.pack_size) || '10x10';
  const effective = cleanText(raw.effective_from);
  return {
    brand_name: brand,
    generic_salt: cleanText(raw.generic_salt ?? raw.composition),
    drap_reg_no: cleanRegNo(raw.drap_reg_no ?? raw.reg_number),
    manufacturer: cleanText(raw.manufacturer) || 'Unknown',
    license_no: cleanRegNo(raw.license_no),
    category,
    dosage_form: inferDosageForm(`${brand} ${category}`),
    pack_size: packSize,
    barcode: '',
    reference_mrp: mrp.toFixed(2),
    trade_price: (mrp * 0.85).toFixed(2),
    gst_rate: '0',
    schedule_type: /controlled|narcotic|psychotropic/i.test(category) ? 'SCHEDULE_G' : 'STANDARD',
    effective_from: /^\d{4}-\d{2}-\d{2}$/.test(effective) ? effective : '',
  };
}

function parseDrapDate(raw) {
  const s = cleanText(raw);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = Date.parse(s);
  if (Number.isNaN(parsed)) return '';
  return new Date(parsed).toISOString().slice(0, 10);
}

function splitManufacturerAndLicense(raw) {
  const s = cleanText(raw);
  const m = s.match(/^(.*?)\s+((?:DML|DSL)\s*:\s*\S+.*)$/i);
  if (!m) return { manufacturer: s, license_no: '' };
  return { manufacturer: m[1].trim(), license_no: m[2].trim() };
}

function parseHtmlTableRows(html) {
  const rows = [];
  const tbodyMatch = html.match(/<tbody[\s\S]*?<\/tbody>/i);
  const scope = tbodyMatch ? tbodyMatch[0] : html;
  const trMatches = scope.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  for (const tr of trMatches) {
    const tdRawMatches = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    const tdMatches = tdRawMatches.map((cell) => cleanText(cell));
    if (tdMatches.length < 6) continue;

    // DRAP live table layout (7 columns):
    // [0] Brand + Composition, [1] Reg No, [2] Manufacturer + DML/DSL, [3] Category, [4] Pack Size, [5] Price PKR, [6] Effective Date
    const brandHtml = tdRawMatches[0] ?? '';
    const brandParts = brandHtml
      .split(/<br\s*\/?>|<\/div>|<\/p>/i)
      .map((p) => cleanText(p))
      .filter(Boolean);
    const brandName = brandParts[0] ?? tdMatches[0];
    const composition = brandParts.slice(1).join(' ');

    const mfr = splitManufacturerAndLicense(tdMatches[2] ?? '');

    const norm = normalizeRow({
      brand_name: brandName,
      composition,
      reg_number: tdMatches[1] ?? '',
      manufacturer: mfr.manufacturer,
      license_no: mfr.license_no,
      category: tdMatches[3] ?? 'GENERAL',
      pack_size: tdMatches[4] ?? '10x10',
      price_pkr: tdMatches[5] ?? '0',
      effective_from: parseDrapDate(tdMatches[6] ?? ''),
    });
    if (norm) rows.push(norm);
  }
  return rows;
}

async function fetchLivePages(limit, delayMs) {
  const allRows = [];
  let page = 1;
  const maxPages = limit ?? 500;

  while (page <= maxPages) {
    const url = `https://e.dra.gov.pk/public/price?page=${page}`;
    console.log(`[DRAP] Fetching page ${page}: ${url}`);
    const res = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; KJPharmacyPOS-Importer/1.0)',
        accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} on page ${page}`);
    }
    const html = await res.text();
    const pageRows = parseHtmlTableRows(html);
    if (pageRows.length === 0) {
      console.log(`[DRAP] No more rows found on page ${page}. Stopping.`);
      break;
    }
    allRows.push(...pageRows);
    console.log(`[DRAP] Page ${page}: parsed ${pageRows.length} rows (total: ${allRows.length})`);
    if (page < maxPages) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    page += 1;
  }
  return allRows;
}

function loadCsvRows(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);
  const rows = [];
  let headerMap = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const cells = splitCsvLine(line);
    if (!headerMap) {
      headerMap = {};
      cells.forEach((h, idx) => {
        headerMap[h.toLowerCase().replace(/[^a-z0-9]+/g, '_')] = idx;
      });
      continue;
    }
    const get = (keys, fallbackIdx) => {
      for (const k of keys) {
        if (headerMap[k] !== undefined) return cells[headerMap[k]] ?? '';
      }
      return fallbackIdx !== undefined ? (cells[fallbackIdx] ?? '') : '';
    };
    const norm = normalizeRow({
      brand_name: get(['brand_name', 'brand', 'product_name'], 0),
      composition: get(['generic_salt', 'composition', 'generic_name'], 1),
      reg_number: get(['drap_reg_no', 'reg_number', 'reg_no'], 2),
      manufacturer: get(['manufacturer', 'company'], 3),
      license_no: get(['license_no', 'dml_no'], 4),
      category: get(['category'], 5),
      pack_size: get(['pack_size', 'pack'], 6),
      price_pkr: get(['price_pkr', 'reference_mrp', 'mrp', 'price'], 7),
      effective_from: get(['effective_from', 'date'], 8),
    });
    if (norm) rows.push(norm);
  }
  return rows;
}

function readEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const map = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    map[key] = val;
  }
  return map;
}

async function upsertToSupabase(rows) {
  const env = readEnvLocal();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }
  const chunkSize = 500;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize).map((r) => ({
      ...r,
      reference_mrp: Number(r.reference_mrp),
      trade_price: Number(r.trade_price),
      gst_rate: Number(r.gst_rate),
      effective_from: r.effective_from || null,
      barcode: r.barcode || null,
      drap_reg_no: r.drap_reg_no || null,
    }));
    const res = await fetch(`${url}/rest/v1/master_medicines?on_conflict=drap_reg_no,pack_size`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        authorization: `Bearer ${serviceKey}`,
        'content-type': 'application/json',
        prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(chunk),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Supabase upsert failed at offset ${i}: HTTP ${res.status} — ${body.slice(0, 200)}`);
    }
    console.log(`[Supabase] Upserted chunk ${Math.floor(i / chunkSize) + 1} (${Math.min(i + chunkSize, rows.length)} / ${rows.length})`);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.live && !args.csv) {
    console.error('Usage: node scripts/import-drap-prices.mjs (--live [--limit N] | --csv <file>) [--out <file>] [--upsert-supabase]');
    process.exit(1);
  }

  const rows = args.live
    ? await fetchLivePages(args.limit, args.delayMs)
    : loadCsvRows(args.csv);

  const outPath = path.resolve(process.cwd(), args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const csvLines = [CSV_HEADER];
  for (const r of rows) {
    csvLines.push(
      [
        r.brand_name,
        r.generic_salt,
        r.drap_reg_no,
        r.manufacturer,
        r.license_no,
        r.category,
        r.dosage_form,
        r.pack_size,
        r.barcode,
        r.reference_mrp,
        r.trade_price,
        r.gst_rate,
        r.schedule_type,
        r.effective_from,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  fs.writeFileSync(outPath, csvLines.join('\n'), 'utf8');
  console.log(`[DRAP] Wrote ${rows.length} normalized row(s) to ${args.out}`);

  if (args.upsertSupabase && rows.length > 0) {
    await upsertToSupabase(rows);
  }
}

main().catch((err) => {
  console.error('[DRAP Importer Error]', err.message);
  process.exit(1);
});
