// Machine translation of a bouquet's description and composition (button «Перевести» in the card).
//
// POST JSON { listing_id, lang: 'ru' | 'ky' | 'en' } -> { description, composition }
// The texts are read from the database, never taken from the client, and every result is cached in
// listing_translations, so the cost is bounded by the number of listings × languages.
// Model: Claude Haiku 5.5 (owner's choice 2026-12-22).
// Secrets: ANTHROPIC_API_KEY (set by the owner in Supabase → Edge Functions → Secrets). Deploy with "Verify JWT" OFF:
// guests browse the catalog without signing in.
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const LANGS = { ru: 'Russian', ky: 'Kyrgyz', en: 'English' } as const;
type Lang = keyof typeof LANGS;
const MODEL = 'claude-haiku-5-5';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function serviceKey(): string | undefined {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return keys.default ?? Object.values(keys)[0];
  } catch {
    return undefined;
  }
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

const SYSTEM =
  'You translate texts written by flower shops in Bishkek for a flower marketplace app. ' +
  'Translate each field into the target language. Keep the meaning, tone, emoji, numbers, prices and line breaks. ' +
  'Flower names should be the usual names in the target language. Do not add or explain anything. ' +
  'If a field is already in the target language, return it unchanged. An empty field stays empty.';

const SCHEMA = {
  type: 'object',
  properties: { description: { type: 'string' }, composition: { type: 'string' } },
  required: ['description', 'composition'],
  additionalProperties: false,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);

  let body: { listing_id?: string; lang?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  const id = body.listing_id;
  const lang = body.lang as Lang;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id) || !(lang in LANGS)) return json({ error: 'bad_request' }, 400);

  const key = serviceKey();
  if (!key) return json({ error: 'config' }, 500);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });

  const { data: listing } = await db.from('listings').select('description, composition').eq('id', id).maybeSingle();
  if (!listing) return json({ error: 'not_found' }, 404);
  const description = (listing.description ?? '').slice(0, 4000);
  const composition = (listing.composition ?? '').slice(0, 1000);
  if (!description.trim() && !composition.trim()) return json({ description: '', composition: '' });

  const hash = await sha256(`${description}\u0000${composition}`);
  const { data: cached } = await db
    .from('listing_translations')
    .select('description, composition, src_hash')
    .eq('listing_id', id)
    .eq('lang', lang)
    .maybeSingle();
  if (cached && cached.src_hash === hash) {
    return json({ description: cached.description ?? '', composition: cached.composition ?? '' });
  }

  if (!Deno.env.get('ANTHROPIC_API_KEY')) return json({ error: 'config' }, 500);
  const client = new Anthropic();
  let out: { description: string; composition: string };
  try {
    const res = await client.messages.create({
      model: MODEL,
      max_tokens: 8000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Target language: ${LANGS[lang]}.\n\n${JSON.stringify({ description, composition })}`,
        },
      ],
    });
    if (res.stop_reason !== 'end_turn') return json({ error: 'model', reason: res.stop_reason }, 502);
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    out = JSON.parse(text);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'busy' }, 503);
    if (e instanceof Anthropic.APIError) return json({ error: 'model', status: e.status }, 502);
    return json({ error: 'model' }, 502);
  }

  await db.from('listing_translations').upsert({
    listing_id: id,
    lang,
    src_hash: hash,
    description: out.description,
    composition: out.composition,
    created_at: new Date().toISOString(),
  });
  return json(out);
});
