import type { GifCategory, GifItem } from '../types/gif.ts';
import { CATEGORY_TO_SEARCH_TERM } from './gifProviders.ts';

export const TASTE_STORAGE_KEY = 'gifworld:tasteProfile';

const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FEATURE_KEYS = 220;
const MAX_TRANSITION_SEEDS = 80;
const MAX_IMPRESSION_KEYS = 320;

const STOP_WORDS = new Set([
  'gif',
  'gifs',
  'by',
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'you',
  'your',
  'are',
  'was',
  'were',
  'not',
  'out',
  'all',
  'into',
  'when',
  'what',
  'how',
  'who',
  'bir',
  've',
  'ile',
  'icin',
  'için',
  'bu',
  'su',
  'şu',
  'da',
  'de',
  'mi',
  'mı',
  'veya',
  'gibi',
  'kadar',
  'giphy',
  'tenor',
  'gifworld',
  'reaction',
  'viral',
  'trending',
  'sticker',
  'meme',
]);

const SEMANTIC_CLUSTERS: Record<string, string[]> = {
  'concept:feline': ['kedi', 'cat', 'cats', 'kitty', 'kitten', 'meow', 'miyav', 'neko', 'pussycat'],
  'concept:canine': ['kopek', 'köpek', 'dog', 'dogs', 'puppy', 'doggo', 'pupper', 'woof', 'hav'],
  'concept:dance': ['dans', 'dance', 'dancing', 'disco', 'party', 'parti', 'groove', 'vibe', 'boogie'],
  'concept:laugh': ['komik', 'komedi', 'funny', 'laugh', 'lol', 'haha', 'lmao', 'gülme', 'gulme', 'happy', 'smile'],
  'concept:retro': ['retro', '80s', '90s', 'synth', 'synthwave', 'vaporwave', 'vhs', 'vintage', 'arcade', 'crt'],
  'concept:neon': ['neon', 'cyberpunk', 'cyber', 'glow', 'laser', 'led', 'lazer', 'futuristic', 'sci-fi', 'scifi'],
  'concept:cosmos': ['uzay', 'space', 'galaxy', 'galaksi', 'cosmos', 'planet', 'gezegen', 'astronaut', 'moon', 'ay', 'stars', 'yıldız'],
  'concept:gaming': ['oyun', 'game', 'gaming', 'pixel', 'gamer', 'controller', 'rpg', 'console', 'esports'],
  'concept:cinema': ['sinema', 'movie', 'cinema', 'film', 'scene', 'sahne', 'actor', 'hollywood', 'dramatic'],
  'concept:anime': ['anime', 'manga', 'otaku', 'kawaii', 'edgerunners', 'chibi', 'senpai'],
  'concept:nature': ['doga', 'doğa', 'nature', 'ocean', 'okyanus', 'sea', 'deniz', 'rain', 'yagmur', 'yağmur', 'forest', 'orman', 'sunset', 'cloud'],
  'concept:art': ['sanat', 'art', 'digital', 'soyut', 'abstract', '3d', 'render', 'sculpture', 'surreal', 'minimal'],
  'concept:loop': ['loop', 'döngü', 'dongu', 'infinite', 'endless', 'seamless', 'hypnotic', 'trippy'],
  'concept:shock': ['omg', 'wtf', 'shock', 'surprised', 'sasirdim', 'şaşırdım', 'what', 'mindblown'],
  'concept:chill': ['chill', 'relax', 'cozy', 'sleep', 'uyku', 'tired', 'yorgun', 'coffee', 'kahve', 'night', 'gece'],
  'concept:love': ['love', 'ask', 'aşk', 'heart', 'kalp', 'cute', 'sevimli', 'hug', 'sarılma'],
};

const TOKEN_TO_CONCEPTS = new Map<string, string[]>();
for (const [concept, words] of Object.entries(SEMANTIC_CLUSTERS)) {
  for (const w of words) {
    const existing = TOKEN_TO_CONCEPTS.get(w) ?? [];
    existing.push(concept);
    TOKEN_TO_CONCEPTS.set(w, existing);
  }
}

export interface UserTasteProfile {
  version: number;
  tagWeights: Record<string, number>;
  categoryWeights: Record<string, number>;
  creatorWeights: Record<string, number>;
  transitionMatrix: Record<string, Record<string, number>>;
  impressions: Record<string, number>;
  aspectRatioSum: number;
  aspectRatioCount: number;
  totalInteractions: number;
  lastUpdatedAt: number;
}

export type TasteSignalType =
  | 'open'
  | 'related_click'
  | 'like'
  | 'unlike'
  | 'favorite'
  | 'unfavorite'
  | 'share'
  | 'dwell';

export interface SparseVector {
  weights: Map<string, number>;
  concepts: string[];
  rawTokens: string[];
  norm: number;
}

export function createEmptyTasteProfile(now = Date.now()): UserTasteProfile {
  return {
    version: 1,
    tagWeights: {},
    categoryWeights: {},
    creatorWeights: {},
    transitionMatrix: {},
    impressions: {},
    aspectRatioSum: 0,
    aspectRatioCount: 0,
    totalInteractions: 0,
    lastUpdatedAt: now,
  };
}

export function tokenizeText(raw: string): string[] {
  if (!raw) return [];
  const cleaned = raw
    .toLocaleLowerCase('tr-TR')
    .replace(/[#@.,!?:;"'()\[\]{}\/\\|+-]+/g, ' ')
    .trim();

  if (!cleaned) return [];
  const tokens: string[] = [];
  for (const part of cleaned.split(/\s+/)) {
    if (part.length < 2 || STOP_WORDS.has(part)) continue;
    tokens.push(part);
    const ascii = part
      .replace(/ğ/g, 'g')
      .replace(/ü/g, 'u')
      .replace(/ş/g, 's')
      .replace(/ı/g, 'i')
      .replace(/ö/g, 'o')
      .replace(/ç/g, 'c');
    if (ascii !== part && ascii.length >= 2 && !STOP_WORDS.has(ascii)) {
      tokens.push(ascii);
    }
  }
  return Array.from(new Set(tokens));
}

export function extractGifFeatures(gif: GifItem): SparseVector {
  const weights = new Map<string, number>();
  const conceptsSet = new Set<string>();
  const rawTokensSet = new Set<string>();

  const addWeight = (key: string, amount: number) => {
    weights.set(key, (weights.get(key) ?? 0) + amount);
  };

  for (const tag of gif.tags) {
    const tokens = tokenizeText(tag);
    for (const tok of tokens) {
      rawTokensSet.add(tok);
      addWeight(`tok:${tok}`, 1.8);
      const concepts = TOKEN_TO_CONCEPTS.get(tok);
      if (concepts) {
        for (const c of concepts) {
          conceptsSet.add(c);
          addWeight(c, 1.5);
        }
      }
    }
  }

  const titleTokens = tokenizeText(gif.title);
  for (let i = 0; i < titleTokens.length; i++) {
    const tok = titleTokens[i];
    rawTokensSet.add(tok);
    addWeight(`tok:${tok}`, 1.35);
    const concepts = TOKEN_TO_CONCEPTS.get(tok);
    if (concepts) {
      for (const c of concepts) {
        conceptsSet.add(c);
        addWeight(c, 1.25);
      }
    }
    if (i + 1 < titleTokens.length) {
      const bigram = `bi:${tok}_${titleTokens[i + 1]}`;
      addWeight(bigram, 1.75);
    }
  }

  const catTokens = tokenizeText(gif.category);
  for (const tok of catTokens) {
    const concepts = TOKEN_TO_CONCEPTS.get(tok);
    if (concepts) {
      for (const c of concepts) {
        conceptsSet.add(c);
        addWeight(c, 0.85);
      }
    }
  }
  const catWeight = gif.isTrending && gif.category === 'Sanat' ? 0.25 : 0.75;
  addWeight(`cat:${gif.category}`, catWeight);

  if (gif.creatorHandle && !['@giphy', '@tenor', '@gifworld'].includes(gif.creatorHandle.toLowerCase())) {
    addWeight(`creator:${gif.creatorHandle.toLowerCase()}`, 0.9);
  }

  let sumSq = 0;
  for (const val of weights.values()) {
    sumSq += val * val;
  }

  return {
    weights,
    concepts: Array.from(conceptsSet),
    rawTokens: Array.from(rawTokensSet),
    norm: Math.sqrt(sumSq) || 1,
  };
}

function pruneRecord(
  record: Record<string, number>,
  maxKeys: number
): Record<string, number> {
  const entries = Object.entries(record).filter(([, v]) => Math.abs(v) > 0.04);
  if (entries.length <= maxKeys) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  return Object.fromEntries(entries.slice(0, maxKeys));
}

function applyDecay(
  record: Record<string, number>,
  factor: number
): Record<string, number> {
  if (factor >= 0.995) return { ...record };
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(record)) {
    const decayed = v * factor;
    if (Math.abs(decayed) > 0.03) {
      next[k] = decayed;
    }
  }
  return next;
}

export function computeSignalStrength(
  signal: TasteSignalType,
  dwellMs = 0
): number {
  switch (signal) {
    case 'open':
      return 0.75;
    case 'related_click':
      return 1.65;
    case 'like':
      return 3.0;
    case 'unlike':
      return -2.4;
    case 'favorite':
      return 4.0;
    case 'unfavorite':
      return -2.8;
    case 'share':
      return 3.2;
    case 'dwell': {
      if (dwellMs < 750) return -0.45;
      if (dwellMs < 1800) return 0.15;
      const cappedSec = Math.min(dwellMs, 24000) / 1000;
      return Math.min(2.3, Math.log1p(cappedSec - 1) * 0.78);
    }
    default:
      return 0;
  }
}

export function recordTasteSignal(
  profile: UserTasteProfile,
  params: {
    gif: GifItem;
    signal: TasteSignalType;
    dwellMs?: number;
    fromGif?: GifItem | null;
    now?: number;
  }
): UserTasteProfile {
  const now = params.now ?? Date.now();
  const delta = computeSignalStrength(params.signal, params.dwellMs);
  if (delta === 0) return profile;

  const elapsed = Math.max(0, now - (profile.lastUpdatedAt || now));
  const decayFactor = Math.pow(0.5, elapsed / HALF_LIFE_MS);

  const tagWeights = applyDecay(profile.tagWeights, decayFactor);
  const categoryWeights = applyDecay(profile.categoryWeights, decayFactor);
  const creatorWeights = applyDecay(profile.creatorWeights, decayFactor);
  const transitionMatrix: Record<string, Record<string, number>> = {};

  for (const [seedKey, edges] of Object.entries(profile.transitionMatrix)) {
    const decayedEdges = applyDecay(edges, decayFactor);
    if (Object.keys(decayedEdges).length > 0) {
      transitionMatrix[seedKey] = decayedEdges;
    }
  }

  const features = extractGifFeatures(params.gif);
  for (const [key, featVal] of features.weights.entries()) {
    if (key.startsWith('cat:') || key.startsWith('creator:')) continue;
    const normalizedStep = (featVal / features.norm) * delta;
    tagWeights[key] = Math.max(-8, Math.min(25, (tagWeights[key] ?? 0) + normalizedStep));
  }

  categoryWeights[params.gif.category] = Math.max(
    -6,
    Math.min(25, (categoryWeights[params.gif.category] ?? 0) + delta * 0.85)
  );

  const handle = params.gif.creatorHandle?.toLowerCase();
  if (handle && !['@giphy', '@tenor', '@gifworld'].includes(handle)) {
    creatorWeights[handle] = Math.max(
      -5,
      Math.min(18, (creatorWeights[handle] ?? 0) + delta * 0.65)
    );
  }

  // Learn rabbit-hole Markov transitions when jumping from one GIF to a related GIF
  if (params.signal === 'related_click' && params.fromGif && params.fromGif.id !== params.gif.id) {
    const fromFeatures = extractGifFeatures(params.fromGif);
    const seedKeys = [
      ...fromFeatures.concepts.slice(0, 3),
      ...fromFeatures.rawTokens.slice(0, 3).map((t) => `tok:${t}`),
      `cat:${params.fromGif.category}`,
    ];
    const targetKeys = [
      ...features.concepts.slice(0, 3),
      ...features.rawTokens.slice(0, 3).map((t) => `tok:${t}`),
      `cat:${params.gif.category}`,
    ];

    for (const sk of seedKeys) {
      const row = transitionMatrix[sk] ? { ...transitionMatrix[sk] } : {};
      for (const tk of targetKeys) {
        if (sk === tk) continue;
        row[tk] = Math.min(16, (row[tk] ?? 0) + 1.0);
      }
      transitionMatrix[sk] = pruneRecord(row, 20);
    }
  }

  let aspectRatioSum = profile.aspectRatioSum;
  let aspectRatioCount = profile.aspectRatioCount;
  if (delta > 0.5 && params.gif.width > 0 && params.gif.height > 0) {
    const logRatio = Math.log(params.gif.width / params.gif.height);
    aspectRatioSum += logRatio * Math.min(delta, 3);
    aspectRatioCount += Math.min(delta, 3);
  }

  // Bounded pruning of Markov matrix
  const sortedSeeds = Object.entries(transitionMatrix)
    .sort((a, b) => {
      const sumA = Object.values(a[1]).reduce((s, v) => s + v, 0);
      const sumB = Object.values(b[1]).reduce((s, v) => s + v, 0);
      return sumB - sumA;
    })
    .slice(0, MAX_TRANSITION_SEEDS);

  return {
    version: 1,
    tagWeights: pruneRecord(tagWeights, MAX_FEATURE_KEYS),
    categoryWeights: pruneRecord(categoryWeights, 20),
    creatorWeights: pruneRecord(creatorWeights, 80),
    transitionMatrix: Object.fromEntries(sortedSeeds),
    impressions: profile.impressions,
    aspectRatioSum,
    aspectRatioCount,
    totalInteractions: profile.totalInteractions + 1,
    lastUpdatedAt: now,
  };
}

export function recordImpressions(
  profile: UserTasteProfile,
  shownIds: string[]
): UserTasteProfile {
  if (shownIds.length === 0) return profile;
  const nextImpressions = { ...profile.impressions };
  for (const id of shownIds) {
    nextImpressions[id] = Math.min(20, (nextImpressions[id] ?? 0) + 1);
  }
  return {
    ...profile,
    impressions: pruneRecord(nextImpressions, MAX_IMPRESSION_KEYS),
  };
}

function buildIdfMap(vectors: SparseVector[]): Map<string, number> {
  const df = new Map<string, number>();
  const totalDocs = Math.max(1, vectors.length);
  for (const vec of vectors) {
    for (const key of vec.weights.keys()) {
      df.set(key, (df.get(key) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [key, count] of df.entries()) {
    idf.set(key, Math.log(1 + totalDocs / (1 + count)) + 0.5);
  }
  return idf;
}

function idfCosineSimilarity(
  a: SparseVector,
  b: SparseVector,
  idf: Map<string, number>
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [key, valA] of a.weights.entries()) {
    const w = idf.get(key) ?? 1;
    const weightedA = valA * w;
    normA += weightedA * weightedA;
    const valB = b.weights.get(key);
    if (valB !== undefined) {
      dot += weightedA * (valB * w);
    }
  }

  for (const [key, valB] of b.weights.entries()) {
    const w = idf.get(key) ?? 1;
    const weightedB = valB * w;
    normB += weightedB * weightedB;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function computePersonalTasteAlignment(
  candVec: SparseVector,
  cand: GifItem,
  profile: UserTasteProfile
): number {
  let dot = 0;
  let profileNormSq = 0;

  for (const v of Object.values(profile.tagWeights)) {
    profileNormSq += v * v;
  }
  const profileNorm = Math.sqrt(profileNormSq) || 1;

  for (const [key, val] of candVec.weights.entries()) {
    const learned = profile.tagWeights[key];
    if (learned) {
      dot += (val / candVec.norm) * (learned / profileNorm);
    }
  }

  const catWeight = (profile.categoryWeights[cand.category] ?? 0) / 12;
  const handle = cand.creatorHandle?.toLowerCase();
  const creatorWeight = handle ? (profile.creatorWeights[handle] ?? 0) / 10 : 0;

  // Squash cleanly to [-0.45, 1.0]
  return Math.tanh(dot * 1.65 + catWeight * 0.45 + creatorWeight * 0.35);
}

function computeMarkovBridgeScore(
  seedVec: SparseVector,
  seedCategory: GifCategory,
  candVec: SparseVector,
  candCategory: GifCategory,
  profile: UserTasteProfile
): number {
  const seedKeys = [
    ...seedVec.concepts,
    ...seedVec.rawTokens.slice(0, 4).map((t) => `tok:${t}`),
    `cat:${seedCategory}`,
  ];
  const candKeys = new Set<string>([
    ...candVec.concepts,
    ...candVec.rawTokens.slice(0, 4).map((t) => `tok:${t}`),
    `cat:${candCategory}`,
  ]);

  let score = 0;
  for (const sk of seedKeys) {
    const row = profile.transitionMatrix[sk];
    if (!row) continue;
    for (const [tk, weight] of Object.entries(row)) {
      if (candKeys.has(tk)) {
        score += weight;
      }
    }
  }
  return Math.tanh(score / 5);
}

export interface RankSimilarOptions {
  seedGif: GifItem;
  candidates: GifItem[];
  profile: UserTasteProfile;
  recentTrailIds?: string[];
  likedIds?: Set<string>;
  favoriteIds?: Set<string>;
  limit?: number;
}

export interface RankedCandidate {
  gif: GifItem;
  score: number;
  contentSim: number;
  personalTaste: number;
}

/**
 * Ranks related GIFs using IDF-weighted semantic similarity, Markov concept
 * transitions, on-device taste alignment, aspect-ratio harmony, exposure
 * fatigue suppression, and MMR diversity + serendipity bridge injection.
 */
export function rankSimilarGifs({
  seedGif,
  candidates,
  profile,
  recentTrailIds = [],
  likedIds = new Set<string>(),
  favoriteIds = new Set<string>(),
  limit = 24,
}: RankSimilarOptions): GifItem[] {
  const recentSet = new Set(recentTrailIds);
  const uniqueMap = new Map<string, GifItem>();
  for (const item of candidates) {
    if (item && item.id && item.id !== seedGif.id && !uniqueMap.has(item.id)) {
      uniqueMap.set(item.id, item);
    }
  }

  const pool = Array.from(uniqueMap.values());
  if (pool.length === 0) return [];

  const seedVec = extractGifFeatures(seedGif);
  const candVecs = pool.map((g) => extractGifFeatures(g));
  const idf = buildIdfMap([seedVec, ...candVecs]);

  const seedRatio =
    seedGif.width > 0 && seedGif.height > 0 ? seedGif.width / seedGif.height : 1;
  const userMeanLogRatio =
    profile.aspectRatioCount > 1
      ? profile.aspectRatioSum / profile.aspectRatioCount
      : Math.log(seedRatio);

  const scored: RankedCandidate[] = pool.map((gif, idx) => {
    const candVec = candVecs[idx];
    const contentSim = idfCosineSimilarity(seedVec, candVec, idf);
    const personalTaste = computePersonalTasteAlignment(candVec, gif, profile);
    const markovBridge = computeMarkovBridgeScore(
      seedVec,
      seedGif.category,
      candVec,
      gif.category,
      profile
    );

    const candRatio = gif.width > 0 && gif.height > 0 ? gif.width / gif.height : 1;
    const diffSeed = Math.log(candRatio) - Math.log(seedRatio);
    const diffUser = Math.log(candRatio) - userMeanLogRatio;
    const aspectHarmony =
      0.65 * Math.exp(-(diffSeed * diffSeed) / 0.7) +
      0.35 * Math.exp(-(diffUser * diffUser) / 0.9);

    const popularityBoost = Math.min(1, Math.log10(Math.max(10, gif.likes)) / 4.2);

    // Avoid bouncing right back to recently viewed trail items or already-saved items
    let noveltyMultiplier = 1;
    if (recentSet.has(gif.id)) {
      noveltyMultiplier *= 0.14;
    }
    const impressionCount = profile.impressions[gif.id] ?? 0;
    if (impressionCount > 0 && !likedIds.has(gif.id) && !favoriteIds.has(gif.id)) {
      noveltyMultiplier *= 1 / (1 + 0.22 * impressionCount);
    }

    const baseRelevance =
      contentSim * 0.48 +
      personalTaste * 0.24 +
      markovBridge * 0.14 +
      aspectHarmony * 0.08 +
      popularityBoost * 0.06;

    return {
      gif,
      score: Math.max(0.001, baseRelevance) * noveltyMultiplier,
      contentSim,
      personalTaste,
    };
  });

  // Sort descending before MMR greedy selection
  scored.sort((a, b) => b.score - a.score);

  const selected: RankedCandidate[] = [];
  const selectedVecs: SparseVector[] = [];
  const vecById = new Map<string, SparseVector>();
  pool.forEach((g, idx) => vecById.set(g.id, candVecs[idx]));

  const remaining = [...scored];
  const targetCount = Math.min(limit, remaining.length);

  while (selected.length < targetCount && remaining.length > 0) {
    const slotIndex = selected.length;
    const isSerendipitySlot = slotIndex > 2 && slotIndex % 5 === 4;
    const lastSource = selected[selected.length - 1]?.gif.source;

    let bestIdx = 0;
    let bestObjective = -Infinity;

    // Evaluate top candidate window for fast, deterministic MMR selection
    const scanLimit = Math.min(remaining.length, 48);
    for (let i = 0; i < scanLimit; i++) {
      const cand = remaining[i];
      const candVec = vecById.get(cand.gif.id)!;

      let maxRedundancy = 0;
      for (const sv of selectedVecs.slice(-6)) {
        const sim = idfCosineSimilarity(candVec, sv, idf);
        if (sim > maxRedundancy) maxRedundancy = sim;
      }

      const sourceBalanceBonus =
        lastSource && cand.gif.source && cand.gif.source !== lastSource ? 0.035 : 0;

      let objective: number;
      if (isSerendipitySlot) {
        // Serendipity slot favors subtle concept bridges + strong personal taste + fresh concepts
        const isSweetSpotBridge = cand.contentSim >= 0.08 && cand.contentSim <= 0.45 ? 0.14 : 0;
        objective =
          cand.score * 0.58 +
          Math.max(0, cand.personalTaste) * 0.34 +
          isSweetSpotBridge +
          sourceBalanceBonus -
          maxRedundancy * 0.42;
      } else {
        objective = cand.score - maxRedundancy * 0.24 + sourceBalanceBonus;
      }

      if (objective > bestObjective) {
        bestObjective = objective;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    selected.push(picked);
    selectedVecs.push(vecById.get(picked.gif.id)!);
  }

  return selected.map((entry) => entry.gif);
}

/**
 * Picks 2 distinct live search queries for a GIF so the backend fetches fresh
 * GIPHY + Tenor results matching both its primary subject and a taste-bridge pivot.
 */
export function buildRelatedSearchQueries(
  seedGif: GifItem,
  profile: UserTasteProfile
): string[] {
  const vec = extractGifFeatures(seedGif);
  const titleTokens = tokenizeText(seedGif.title).filter(
    (t) => t.length >= 3 && !STOP_WORDS.has(t)
  );
  const allTokens = vec.rawTokens.filter(
    (t) => t.length >= 3 && !STOP_WORDS.has(t) && t !== 'sanat'
  );

  // Prefer multi-word subject phrase from the title or the longest distinctive tokens
  const rankedTokens = [...new Set([...titleTokens, ...allTokens])].sort(
    (a, b) => b.length - a.length
  );

  const primaryTokens =
    titleTokens.length >= 2
      ? titleTokens.slice(-2)
      : rankedTokens.slice(0, 2);

  const primaryQuery =
    primaryTokens.join(' ').trim() ||
    CATEGORY_TO_SEARCH_TERM[seedGif.category] ||
    'trending';

  // Secondary bridge query: combine strongest subject token with either learned Markov bridge or semantic concept word
  const anchorToken = rankedTokens[0] || primaryTokens[0] || '';
  let bridgeToken = '';

  for (const concept of vec.concepts) {
    const row = profile.transitionMatrix[concept];
    if (!row) continue;
    const bestTransition = Object.entries(row).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (bestTransition?.startsWith('tok:')) {
      const tok = bestTransition.slice(4);
      if (tok !== anchorToken && tok !== 'sanat') {
        bridgeToken = tok;
        break;
      }
    }
    if (bestTransition?.startsWith('concept:')) {
      const clusterWord = SEMANTIC_CLUSTERS[bestTransition]?.[1];
      if (clusterWord && clusterWord !== anchorToken) {
        bridgeToken = clusterWord;
        break;
      }
    }
  }

  if (!bridgeToken) {
    const topPersonalEntry = Object.entries(profile.tagWeights)
      .filter(
        ([k, v]) =>
          k.startsWith('tok:') &&
          v > 0.8 &&
          k.slice(4) !== 'sanat' &&
          !primaryTokens.includes(k.slice(4))
      )
      .sort((a, b) => b[1] - a[1])[0];
    if (topPersonalEntry) {
      bridgeToken = topPersonalEntry[0].slice(4);
    }
  }

  if (!bridgeToken && vec.concepts[0]) {
    const conceptAlias = SEMANTIC_CLUSTERS[vec.concepts[0]]?.find(
      (w) => w !== anchorToken && !primaryTokens.includes(w)
    );
    if (conceptAlias) bridgeToken = conceptAlias;
  }

  const secondaryQuery = bridgeToken
    ? `${anchorToken} ${bridgeToken}`.trim()
    : rankedTokens.length >= 3
      ? `${rankedTokens[0]} ${rankedTokens[2]}`
      : `${primaryQuery} reaction`;

  if (secondaryQuery.toLowerCase() === primaryQuery.toLowerCase()) {
    return [primaryQuery, `${primaryQuery} aesthetic`];
  }
  return [primaryQuery, secondaryQuery];
}

/**
 * Trains the on-device taste profile gently from user search queries.
 */
export function recordSearchSignal(
  profile: UserTasteProfile,
  query: string,
  now = Date.now()
): UserTasteProfile {
  const tokens = tokenizeText(query).filter(
    (t) => t.length >= 2 && !STOP_WORDS.has(t) && t !== 'sanat'
  );
  if (tokens.length === 0) return profile;

  const elapsed = Math.max(0, now - (profile.lastUpdatedAt || now));
  const decayFactor = Math.pow(0.5, elapsed / HALF_LIFE_MS);
  const tagWeights = applyDecay(profile.tagWeights, decayFactor);

  for (const tok of tokens.slice(0, 4)) {
    const key = `tok:${tok}`;
    tagWeights[key] = Math.max(-8, Math.min(25, (tagWeights[key] ?? 0) + 0.95));
    const concepts = TOKEN_TO_CONCEPTS.get(tok);
    if (concepts) {
      for (const c of concepts) {
        tagWeights[c] = Math.max(-8, Math.min(25, (tagWeights[c] ?? 0) + 0.75));
      }
    }
  }

  return {
    ...profile,
    tagWeights: pruneRecord(tagWeights, MAX_FEATURE_KEYS),
    totalInteractions: profile.totalInteractions + 1,
    lastUpdatedAt: now,
  };
}

export interface PersonalizedFeedQuery {
  category: GifCategory;
  q?: string;
  offset: number;
}

const COLD_START_EXPLORATION: Array<{ category: GifCategory; q?: string }> = [
  { category: 'Trend' },
  { category: 'Tümü', q: 'aesthetic loop' },
  { category: 'Tümü', q: 'cyberpunk neon' },
  { category: 'Tümü', q: 'funny cat' },
  { category: 'Retro' },
  { category: 'Uzay' },
];

/**
 * Generates YouTube-style continuous home feed queries from the user's on-device
 * taste clusters, Markov concept transitions, and controlled novelty/serendipity.
 */
export function buildPersonalizedFeedQueries(
  profile: UserTasteProfile,
  page: number
): PersonalizedFeedQuery[] {
  const safePage = Math.max(0, Math.floor(page));

  const topTokens = Object.entries(profile.tagWeights)
    .filter(([k, v]) => k.startsWith('tok:') && v > 0.45 && k.slice(4) !== 'sanat')
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k.slice(4))
    .slice(0, 8);

  const topConcepts = Object.entries(profile.tagWeights)
    .filter(([k, v]) => k.startsWith('concept:') && v > 0.5)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k)
    .slice(0, 6);

  const topCategories = Object.entries(profile.categoryWeights)
    .filter(([k, v]) => k !== 'Trend' && k !== 'Sana Özel' && k !== 'Tümü' && v > 0.5)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => k as GifCategory);

  if (topTokens.length === 0 && topConcepts.length === 0 && topCategories.length === 0) {
    const a = COLD_START_EXPLORATION[(safePage * 2) % COLD_START_EXPLORATION.length];
    const b = COLD_START_EXPLORATION[(safePage * 2 + 1) % COLD_START_EXPLORATION.length];
    const offset = Math.floor((safePage * 2) / COLD_START_EXPLORATION.length) * 24;
    return [
      { ...a, offset },
      { ...b, offset },
    ];
  }

  const learnedStreams: Array<{ category: GifCategory; q?: string }> = [];

  for (let i = 0; i < Math.min(4, topTokens.length); i++) {
    const t1 = topTokens[i];
    const t2 = topTokens[(i + 1) % topTokens.length];
    const q = t2 && t2 !== t1 && i % 2 === 1 ? `${t1} ${t2}` : t1;
    learnedStreams.push({ category: 'Tümü', q });
  }

  for (const concept of topConcepts) {
    const row = profile.transitionMatrix[concept];
    if (row) {
      const nextTarget = Object.entries(row).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (nextTarget?.startsWith('tok:')) {
        const seedWord = SEMANTIC_CLUSTERS[concept]?.[1] || '';
        learnedStreams.push({
          category: 'Tümü',
          q: `${seedWord} ${nextTarget.slice(4)}`.trim(),
        });
      }
    }
    const conceptWord = SEMANTIC_CLUSTERS[concept]?.[1];
    if (conceptWord) {
      learnedStreams.push({ category: 'Tümü', q: conceptWord });
    }
  }

  for (const cat of topCategories.slice(0, 2)) {
    learnedStreams.push({ category: cat });
  }

  // Deduplicate query stream while keeping priority order
  const uniqueStreams: Array<{ category: GifCategory; q?: string }> = [];
  const seenKey = new Set<string>();
  for (const s of learnedStreams) {
    const key = `${s.category}::${(s.q || '').toLowerCase()}`;
    if (!seenKey.has(key)) {
      seenKey.add(key);
      uniqueStreams.push(s);
    }
  }

  const primary = uniqueStreams[safePage % uniqueStreams.length];
  const primaryOffset = Math.floor(safePage / uniqueStreams.length) * 24;

  // Alternate secondary slot between another high-affinity cluster, fresh Trend, and serendipity
  let secondary: { category: GifCategory; q?: string };
  let secondaryOffset = 0;
  if (safePage % 3 === 1) {
    secondary = { category: 'Trend' };
    secondaryOffset = Math.floor(safePage / 3) * 24;
  } else if (uniqueStreams.length > 1) {
    const altIdx = (safePage + 1) % uniqueStreams.length;
    secondary = uniqueStreams[altIdx];
    secondaryOffset = Math.floor((safePage + 1) / uniqueStreams.length) * 24;
  } else {
    secondary = COLD_START_EXPLORATION[safePage % COLD_START_EXPLORATION.length];
    secondaryOffset = Math.floor(safePage / COLD_START_EXPLORATION.length) * 24;
  }

  if (
    primary.category === secondary.category &&
    (primary.q || '') === (secondary.q || '')
  ) {
    return [
      { ...primary, offset: primaryOffset },
      { category: 'Trend', offset: Math.floor(safePage / 2) * 24 },
    ];
  }

  return [
    { ...primary, offset: primaryOffset },
    { ...secondary, offset: secondaryOffset },
  ];
}

export interface RankPersonalizedOptions {
  candidates: GifItem[];
  profile: UserTasteProfile;
  likedIds?: Set<string>;
  favoriteIds?: Set<string>;
  excludeIds?: Set<string>;
  limit?: number;
}

/**
 * Ranks a personalized YouTube-style discovery feed using personal taste vector,
 * aspect-ratio affinity, exposure fatigue suppression, MMR diversity, and 1:1 provider balance.
 */
export function rankPersonalizedFeed({
  candidates,
  profile,
  likedIds = new Set<string>(),
  favoriteIds = new Set<string>(),
  excludeIds = new Set<string>(),
  limit = 24,
}: RankPersonalizedOptions): GifItem[] {
  const uniqueMap = new Map<string, GifItem>();
  for (const item of candidates) {
    if (item && item.id && !excludeIds.has(item.id) && !uniqueMap.has(item.id)) {
      uniqueMap.set(item.id, item);
    }
  }

  const pool = Array.from(uniqueMap.values());
  if (pool.length === 0) return [];

  const candVecs = pool.map((g) => extractGifFeatures(g));
  const idf = buildIdfMap(candVecs);
  const userMeanLogRatio =
    profile.aspectRatioCount > 1
      ? profile.aspectRatioSum / profile.aspectRatioCount
      : 0;

  const scored: RankedCandidate[] = pool.map((gif, idx) => {
    const candVec = candVecs[idx];
    const personalTaste = computePersonalTasteAlignment(candVec, gif, profile);

    const candRatio = gif.width > 0 && gif.height > 0 ? gif.width / gif.height : 1;
    const diffUser = Math.log(candRatio) - userMeanLogRatio;
    const aspectAffinity =
      profile.aspectRatioCount > 1 ? Math.exp(-(diffUser * diffUser) / 0.9) : 0.5;

    const popularityBoost = Math.min(1, Math.log10(Math.max(10, gif.likes)) / 4.2);

    let noveltyMultiplier = 1;
    if (likedIds.has(gif.id) || favoriteIds.has(gif.id)) {
      noveltyMultiplier *= 0.45;
    }
    const impressionCount = profile.impressions[gif.id] ?? 0;
    if (impressionCount > 0) {
      noveltyMultiplier *= 1 / (1 + 0.25 * impressionCount);
    }

    const baseScore =
      Math.max(0, personalTaste + 0.25) * 0.62 +
      popularityBoost * 0.22 +
      aspectAffinity * 0.16;

    return {
      gif,
      score: Math.max(0.001, baseScore) * noveltyMultiplier,
      contentSim: 0,
      personalTaste,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const selected: RankedCandidate[] = [];
  const selectedVecs: SparseVector[] = [];
  const vecById = new Map<string, SparseVector>();
  pool.forEach((g, idx) => vecById.set(g.id, candVecs[idx]));

  const remaining = [...scored];
  const targetCount = Math.min(limit, remaining.length);

  while (selected.length < targetCount && remaining.length > 0) {
    const lastSource = selected[selected.length - 1]?.gif.source;
    let bestIdx = 0;
    let bestObjective = -Infinity;
    const scanLimit = Math.min(remaining.length, 48);

    for (let i = 0; i < scanLimit; i++) {
      const cand = remaining[i];
      const candVec = vecById.get(cand.gif.id)!;

      let maxRedundancy = 0;
      for (const sv of selectedVecs.slice(-6)) {
        const sim = idfCosineSimilarity(candVec, sv, idf);
        if (sim > maxRedundancy) maxRedundancy = sim;
      }

      const sourceBalanceBonus =
        lastSource && cand.gif.source && cand.gif.source !== lastSource ? 0.04 : 0;

      const objective = cand.score - maxRedundancy * 0.26 + sourceBalanceBonus;
      if (objective > bestObjective) {
        bestObjective = objective;
        bestIdx = i;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    selected.push(picked);
    selectedVecs.push(vecById.get(picked.gif.id)!);
  }

  return selected.map((entry) => entry.gif);
}
