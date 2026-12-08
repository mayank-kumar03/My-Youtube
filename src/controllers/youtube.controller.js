import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

// The API key stays on the server. The frontend only talks to these routes,
// and results are cached so the YouTube daily quota (10,000 units) lasts.
//   videos.list  = 1 unit per call
//   search.list  = 100 units per call  (cached for 30 minutes per query)

const API = "https://www.googleapis.com/youtube/v3";
const HOUR = 60 * 60 * 1000;

// popular-video categories we sample "random" videos from
const CATEGORIES = {
  10: "Music",
  17: "Sports",
  20: "Gaming",
  24: "Entertainment",
  26: "How-to & style",
  28: "Science & tech",
};

// ---------- tiny in-memory cache ----------
const cache = new Map();
const MAX_CACHE = 300;

const cached = async (key, ttl, loader) => {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await loader();
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
  cache.set(key, { value, expires: Date.now() + ttl });
  return value;
};

// ---------- helpers ----------
const ytFetch = async (path, params) => {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) {
    throw new ApiError(
      503,
      "YouTube is not set up on the server. Add YOUTUBE_API_KEY to the backend environment."
    );
  }
  const url = new URL(API + path);
  Object.entries({ ...params, key }).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });

  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new ApiError(502, "Could not reach YouTube. Try again in a moment.");
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = json?.error?.errors?.[0]?.reason;
    if (reason === "quotaExceeded") {
      throw new ApiError(
        503,
        "Today's YouTube quota is used up. Try again tomorrow."
      );
    }
    if (reason === "keyInvalid" || res.status === 400) {
      throw new ApiError(
        502,
        json?.error?.message || "YouTube rejected the request."
      );
    }
    const err = new ApiError(
      res.status === 404 ? 404 : 502,
      json?.error?.message || "YouTube request failed"
    );
    err.reason = reason;
    throw err;
  }
  return json;
};

// "PT1H2M10S" -> 3730
const parseDuration = (iso = "") => {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [, d = 0, h = 0, min = 0, s = 0] = m.map((x) => Number(x) || 0);
  return d * 86400 + h * 3600 + min * 60 + s;
};

const pickThumb = (t = {}) =>
  (t.maxres || t.standard || t.high || t.medium || t.default || {}).url || "";

// one shape for every YouTube video we send to the frontend
const normalize = (item) => ({
  id: typeof item.id === "string" ? item.id : item.id?.videoId,
  source: "youtube",
  title: item.snippet?.title || "",
  description: item.snippet?.description || "",
  channelTitle: item.snippet?.channelTitle || "",
  channelId: item.snippet?.channelId || "",
  categoryId: item.snippet?.categoryId || null,
  thumbnail: pickThumb(item.snippet?.thumbnails),
  publishedAt: item.snippet?.publishedAt || null,
  duration: parseDuration(item.contentDetails?.duration),
  views: Number(item.statistics?.viewCount || 0),
  likes: Number(item.statistics?.likeCount || 0),
  embeddable: item.status ? item.status.embeddable !== false : true,
});

const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const cleanRegion = (r) => {
  const region = String(r || process.env.YOUTUBE_REGION || "IN").toUpperCase();
  return /^[A-Z]{2}$/.test(region) ? region : "IN";
};

// pool of popular videos for a region, refreshed every hour (about 7 units)
const getPool = (region) =>
  cached(`pool:${region}`, HOUR, async () => {
    const requests = [undefined, ...Object.keys(CATEGORIES)].map((categoryId) =>
      ytFetch("/videos", {
        part: "snippet,statistics,contentDetails,status",
        chart: "mostPopular",
        regionCode: region,
        videoCategoryId: categoryId,
        maxResults: 50,
      })
    );
    const results = await Promise.allSettled(requests);
    const ok = results.filter((r) => r.status === "fulfilled");
    if (!ok.length) throw results[0].reason;

    const seen = new Set();
    const pool = [];
    ok.forEach((r) =>
      r.value.items?.forEach((item) => {
        const v = normalize(item);
        if (v.id && v.embeddable && !seen.has(v.id)) {
          seen.add(v.id);
          pool.push(v);
        }
      })
    );
    return pool;
  });

// ---------- controllers ----------

// GET /youtube/categories
const getCategories = asyncHandler(async (req, res) => {
  const list = Object.entries(CATEGORIES).map(([id, name]) => ({ id, name }));
  return res.status(200).json(new ApiResponse(200, list, "YouTube categories"));
});

// GET /youtube/random?count=12&category=10&region=IN
const getRandomVideos = asyncHandler(async (req, res) => {
  const count = Math.min(Math.max(parseInt(req.query.count) || 12, 1), 24);
  const region = cleanRegion(req.query.region);
  const { category } = req.query;

  let pool = await getPool(region);
  if (category) {
    if (!CATEGORIES[category]) throw new ApiError(400, "Unknown category");
    pool = pool.filter((v) => v.categoryId === String(category));
  }

  return res
    .status(200)
    .json(
      new ApiResponse(
        200,
        shuffle(pool).slice(0, count),
        "Random YouTube videos"
      )
    );
});

// search costs 100 units, so each visitor gets a limited number per hour
const searchHits = new Map();
const SEARCH_LIMIT = Number(process.env.YOUTUBE_SEARCH_LIMIT_PER_HOUR) || 30;
const allowSearch = (ip) => {
  const now = Date.now();
  const hits = (searchHits.get(ip) || []).filter((t) => now - t < HOUR);
  if (hits.length >= SEARCH_LIMIT) return false;
  hits.push(now);
  searchHits.set(ip, hits);
  if (searchHits.size > 5000) searchHits.delete(searchHits.keys().next().value);
  return true;
};

// GET /youtube/search?q=cats&pageToken=...
const searchVideos = asyncHandler(async (req, res) => {
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 80);
  const pageToken = String(req.query.pageToken || "").slice(0, 100);
  if (!q) throw new ApiError(400, "Search text is required");

  const cacheKey = `search:${q.toLowerCase()}:${pageToken}`;
  const isCached = cache.get(cacheKey)?.expires > Date.now();
  if (!isCached && !allowSearch(req.ip)) {
    throw new ApiError(
      429,
      "Too many YouTube searches. Wait a while and try again."
    );
  }

  const data = await cached(cacheKey, HOUR / 2, async () => {
    const search = await ytFetch("/search", {
      part: "snippet",
      type: "video",
      q,
      maxResults: 12,
      safeSearch: "moderate",
      videoEmbeddable: "true",
      pageToken,
    });
    const ids = (search.items || []).map((i) => i.id?.videoId).filter(Boolean);
    if (!ids.length) return { items: [], nextPageToken: null };

    // second call (1 unit) for duration + view counts
    const details = await ytFetch("/videos", {
      part: "snippet,statistics,contentDetails,status",
      id: ids.join(","),
    });
    const byId = new Map(
      (details.items || []).map((i) => [i.id, normalize(i)])
    );
    return {
      items: ids.map((id) => byId.get(id)).filter(Boolean),
      nextPageToken: search.nextPageToken || null,
    };
  });

  return res
    .status(200)
    .json(new ApiResponse(200, data, "YouTube search results"));
});

// GET /youtube/videos/:id
const getYoutubeVideo = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!/^[\w-]{11}$/.test(id))
    throw new ApiError(400, "Invalid YouTube video id");

  const video = await cached(`video:${id}`, HOUR, async () => {
    const r = await ytFetch("/videos", {
      part: "snippet,statistics,contentDetails,status",
      id,
    });
    return r.items?.[0] ? normalize(r.items[0]) : null;
  });

  if (!video)
    throw new ApiError(404, "This YouTube video doesn't exist or is private");
  return res.status(200).json(new ApiResponse(200, video, "YouTube video"));
});

export {
  getCategories,
  getRandomVideos,
  searchVideos,
  getYoutubeVideo,
  parseDuration,
};
