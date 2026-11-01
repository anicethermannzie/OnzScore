import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildShareCard, type ShareCardModel, type ShareCardPrediction, type ShareLang } from '@/lib/shareCard';

/**
 * GET /og/match/:fixtureId?lang=fr|en
 *
 * A 1080x1350 PNG of today's model read for one match, built from OnzScore's
 * own numbers only: team names as text and monograms, no club crests, no
 * photos, nothing third-party. Used by the "Share image" button and as the
 * og:image of the match page so WhatsApp / X previews show it.
 *
 * Only fixtures in today's prediction list are drawn: the list is already
 * computed and cached by prediction-service, so a crafted id can never make
 * this route spend API-Football quota. It shows only what an anonymous visitor
 * already sees (1X2 probabilities and the market price), never VIP content.
 */

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const WIDTH = 1080;
const HEIGHT = 1350;
const PREDICTION_URL = process.env.PREDICTION_SERVICE_URL || 'http://prediction-service:8000';
const MATCH_URL = process.env.MATCH_SERVICE_URL || 'http://match-service:3002';
const LIST_TTL_MS = 5 * 60_000;
const IMAGE_TTL_MS = 10 * 60_000;
const MAX_IMAGES = 200;

const GREEN = '#00d084';
const INK = '#edf5f0';
const MUTED = 'rgba(237,245,240,0.55)';
const BG = '#07100e';
const PANEL = '#0b1714';

type Fonts = { name: string; data: ArrayBuffer; weight: 400 | 700; style: 'normal' }[];
let fontsPromise: Promise<Fonts> | null = null;

function loadFonts(): Promise<Fonts> {
  if (!fontsPromise) {
    const dir = path.join(process.cwd(), 'public', 'fonts', 'og');
    const one = async (file: string, weight: 400 | 700) => {
      const buf = await readFile(path.join(dir, file));
      return { name: 'Space Grotesk', data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, weight, style: 'normal' as const };
    };
    fontsPromise = Promise.all([
      one('space-grotesk-latin-400-normal.woff', 400),
      one('space-grotesk-latin-700-normal.woff', 700),
      one('space-grotesk-latin-ext-400-normal.woff', 400),
      one('space-grotesk-latin-ext-700-normal.woff', 700),
    ]).catch((err) => { fontsPromise = null; throw err; });
  }
  return fontsPromise;
}

interface Cached<T> { at: number; value: T }
let todayCache: Cached<{ day: string; predictions: ShareCardPrediction[]; meta: Map<number, { league: string | null; kickoff: string | null }> }> | null = null;
const imageCache = new Map<string, Cached<ArrayBuffer>>();

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  return res.json();
}

type RawFixture = { fixture?: { id?: number; date?: string }; league?: { name?: string } };

async function loadToday() {
  const day = new Date().toISOString().slice(0, 10);
  if (todayCache && todayCache.value.day === day && Date.now() - todayCache.at < LIST_TTL_MS) return todayCache.value;

  const list = (await getJson(`${PREDICTION_URL}/predictions/today`)) as { data?: ShareCardPrediction[] };
  const predictions = Array.isArray(list?.data) ? list.data : [];

  // League and kick-off are a nice-to-have: the card still renders without them.
  const meta = new Map<number, { league: string | null; kickoff: string | null }>();
  try {
    const matches = (await getJson(`${MATCH_URL}/matches/date/${day}`)) as { club?: RawFixture[]; international?: RawFixture[] };
    for (const m of [...(matches.club ?? []), ...(matches.international ?? [])]) {
      if (typeof m.fixture?.id === 'number') meta.set(m.fixture.id, { league: m.league?.name ?? null, kickoff: m.fixture.date ?? null });
    }
  } catch {
    /* keep the empty meta */
  }

  const value = { day, predictions, meta };
  todayCache = { at: Date.now(), value };
  return value;
}

function Monogram({ text }: { text: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 112, height: 112, borderRadius: 56, background: 'rgba(0,208,132,0.12)', border: '3px solid rgba(0,208,132,0.45)', color: GREEN, fontSize: 42, fontWeight: 700, flexShrink: 0 }}>
      {text}
    </div>
  );
}

function TeamRow({ name, mono }: { name: string; mono: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
      <Monogram text={mono} />
      <div style={{ display: 'flex', fontSize: name.length > 16 ? 54 : 66, fontWeight: 700, color: INK, letterSpacing: -1.5, lineHeight: 1.05, maxWidth: 780 }}>{name}</div>
    </div>
  );
}

function Card({ m, host }: { m: ShareCardModel; host: string }) {
  return (
    <div style={{ width: WIDTH, height: HEIGHT, display: 'flex', flexDirection: 'column', padding: '64px 72px', fontFamily: 'Space Grotesk', color: INK, backgroundColor: BG, backgroundImage: 'radial-gradient(circle at 85% 8%, rgba(0,208,132,0.22), rgba(7,16,14,0) 45%), radial-gradient(circle at 0% 100%, rgba(0,208,132,0.12), rgba(7,16,14,0) 40%)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', fontSize: 46, fontWeight: 700, letterSpacing: -1 }}>
          <span style={{ color: INK }}>Onz</span>
          <span style={{ color: GREEN }}>Score</span>
        </div>
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, color: MUTED, border: '2px solid rgba(237,245,240,0.25)', borderRadius: 999, padding: '8px 20px' }}>18+</div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 64 }}>
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 700, letterSpacing: 6, color: GREEN }}>{m.eyebrow}</div>
        {m.context ? <div style={{ display: 'flex', marginTop: 12, fontSize: 30, color: MUTED }}>{m.context}</div> : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 44 }}>
        <TeamRow name={m.home} mono={m.homeInitials} />
        <div style={{ display: 'flex', paddingLeft: 36, fontSize: 28, fontWeight: 700, color: 'rgba(237,245,240,0.35)', letterSpacing: 4 }}>VS</div>
        <TeamRow name={m.away} mono={m.awayInitials} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 52, padding: '36px 40px', borderRadius: 32, backgroundColor: PANEL, border: '2px solid rgba(0,208,132,0.30)' }}>
        <div style={{ display: 'flex', fontSize: 26, color: MUTED }}>{m.leanLabel}</div>
        <div style={{ display: 'flex', marginTop: 6, fontSize: 52, fontWeight: 700, color: GREEN, letterSpacing: -1 }}>{m.leanValue}</div>

        <div style={{ display: 'flex', marginTop: 30, fontSize: 22, fontWeight: 700, letterSpacing: 4, color: 'rgba(237,245,240,0.45)' }}>{m.probabilitiesTitle.toUpperCase()}</div>
        <div style={{ display: 'flex', gap: 18, marginTop: 16 }}>
          {m.columns.map((col) => (
            <div key={col.key} style={{ display: 'flex', flexDirection: 'column', flex: 1, padding: '20px 24px', borderRadius: 22, backgroundColor: col.picked ? 'rgba(0,208,132,0.14)' : 'rgba(255,255,255,0.04)', border: col.picked ? `2px solid ${GREEN}` : '2px solid rgba(255,255,255,0.08)' }}>
              <div style={{ display: 'flex', fontSize: 24, color: col.picked ? GREEN : MUTED }}>{`${col.code} · ${col.label}`}</div>
              <div style={{ display: 'flex', marginTop: 6, fontSize: 72, fontWeight: 700, color: col.picked ? GREEN : INK, letterSpacing: -2 }}>{`${col.percent}%`}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 22, height: 16, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
          {m.columns.map((col, i) => (
            <div key={col.key} style={{ display: 'flex', width: `${col.percent}%`, height: 16, backgroundColor: col.picked ? GREEN : i === 1 ? 'rgba(237,245,240,0.22)' : 'rgba(237,245,240,0.40)' }} />
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginTop: 28 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '12px 20px', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.04)' }}>
            <span style={{ fontSize: 22, color: MUTED }}>{m.modelOddsLabel}</span>
            <span style={{ fontSize: 34, fontWeight: 700, color: INK }}>{m.modelOdds}</span>
          </div>
          {m.marketOdds ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '12px 20px', borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.04)' }}>
              <span style={{ fontSize: 22, color: MUTED }}>{m.marketOddsLabel}</span>
              <span style={{ fontSize: 34, fontWeight: 700, color: INK }}>{m.marketOdds}</span>
            </div>
          ) : null}
          <div style={{ display: 'flex', marginLeft: 'auto', fontSize: 22, fontWeight: 700, color: GREEN }}>{m.confidence}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', marginTop: 'auto' }}>
        <div style={{ display: 'flex', fontSize: 30, color: INK }}>
          <span>{m.cta}&nbsp;</span>
          <span style={{ color: GREEN, fontWeight: 700 }}>{host}</span>
        </div>
        <div style={{ display: 'flex', marginTop: 10, fontSize: 21, color: 'rgba(237,245,240,0.45)' }}>{m.disclaimer}</div>
      </div>
    </div>
  );
}

function publicHost(req: Request): string {
  const raw = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'onzscore';
  const host = raw.split(',')[0].trim().split(':')[0].replace(/^www\./, '');
  return /^[a-z0-9.-]{1,80}$/i.test(host) ? host : 'OnzScore';
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) return new Response('Not found', { status: 404 });
  const url = new URL(req.url);
  const lang: ShareLang = url.searchParams.get('lang') === 'en' ? 'en' : 'fr';
  const host = publicHost(req);
  const key = `${id}:${lang}:${host}`;
  const headers = { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=600, s-maxage=600' };

  const hit = imageCache.get(key);
  if (hit && Date.now() - hit.at < IMAGE_TTL_MS) return new Response(hit.value, { headers });

  let today;
  try {
    today = await loadToday();
  } catch {
    return new Response('Match data is temporarily unavailable', { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
  const prediction = today.predictions.find((p) => p.fixture_id === Number(id));
  if (!prediction) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });

  const model = buildShareCard(prediction, today.meta.get(prediction.fixture_id) ?? {}, lang);
  const image = new ImageResponse(<Card m={model} host={host} />, { width: WIDTH, height: HEIGHT, fonts: await loadFonts() });
  const png = await image.arrayBuffer();

  if (imageCache.size >= MAX_IMAGES) imageCache.delete(imageCache.keys().next().value as string);
  imageCache.set(key, { at: Date.now(), value: png });
  return new Response(png, { headers });
}
