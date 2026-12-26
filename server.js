'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');

let QRCode = null;
try {
  QRCode = require('qrcode');
} catch {
  // Optional: app works cleanly without qrcode installed
}

const APP_DIR = __dirname;
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const CONFIG_PATH = path.join(APP_DIR, 'config.json');

// Precompute CRC32 lookup table for streaming ZIP downloads
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32Update(crc, buf) {
  let c = crc >>> 0;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return c >>> 0;
}

function toDosDateTime(date) {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);
  return {
    dosTime: (hours << 11) | (minutes << 5) | seconds,
    dosDate: ((year - 1980) << 9) | (month << 5) | day,
  };
}

// Load config.json with safe defaults
function loadConfig() {
  const defaults = {
    port: 3000,
    sharedDir: './files',
    pin: '',
    allowUpload: true,
    allowRename: false,
    allowDelete: false,
    maxUploadGB: 20,
  };
  let fileConfig = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      fileConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (err) {
      console.warn(`[warn] Could not parse config.json: ${err.message}. Using defaults.`);
    }
  }
  const merged = { ...defaults, ...fileConfig };

  // CLI overrides: node server.js [folder] [--port 3000] [--pin 1234]
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--port' && args[i + 1]) {
      merged.port = Number(args[++i]);
    } else if (a === '--pin' && args[i + 1] !== undefined) {
      merged.pin = String(args[++i]);
    } else if (a === '--dir' && args[i + 1]) {
      merged.sharedDir = args[++i];
    } else if (a === '--no-upload') {
      merged.allowUpload = false;
    } else if (a === '--allow-delete') {
      merged.allowDelete = true;
    } else if (a === '--allow-rename') {
      merged.allowRename = true;
    } else if (!a.startsWith('-')) {
      merged.sharedDir = a;
    }
  }

  if (process.env.PORT) merged.port = Number(process.env.PORT);
  if (process.env.SHARED_DIR) merged.sharedDir = process.env.SHARED_DIR;
  if (process.env.PIN !== undefined) merged.pin = String(process.env.PIN);

  merged.port = Number.isInteger(merged.port) && merged.port > 0 && merged.port < 65536 ? merged.port : 3000;
  merged.pin = String(merged.pin || '').trim();
  merged.allowUpload = Boolean(merged.allowUpload);
  merged.allowRename = Boolean(merged.allowRename);
  merged.allowDelete = Boolean(merged.allowDelete);
  merged.maxUploadBytes = Math.max(1, Number(merged.maxUploadGB) || 20) * 1024 * 1024 * 1024;
  return merged;
}

const config = loadConfig();
const SHARED_DIR_RESOLVED = path.resolve(APP_DIR, config.sharedDir);
fs.mkdirSync(SHARED_DIR_RESOLVED, { recursive: true });
const ROOT_REAL = fs.realpathSync(SHARED_DIR_RESOLVED);

const SESSION_SECRET = crypto.randomBytes(32);
const SESSION_COOKIE_NAME = 'phonedrop_session';

const HIDDEN_NAMES = new Set(['.ds_store', 'thumbs.db', 'desktop.ini', '.spotlight-v100', '.trashes']);

const MIME_TYPES = {
  // Video
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.flv': 'video/x-flv',
  '.3gp': 'video/3gpp',
  '.ts': 'video/mp2t',
  '.ogv': 'video/ogg',
  // Image
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.tiff': 'image/tiff',
  // Audio
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.wma': 'audio/x-ms-wma',
  // Docs / Text
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.yml': 'text/plain; charset=utf-8',
  '.yaml': 'text/plain; charset=utf-8',
  '.ini': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.epub': 'application/epub+zip',
  '.rtf': 'application/rtf',
  // Archives & others
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.dmg': 'application/x-apple-diskimage',
  '.iso': 'application/x-iso9660-image',
  '.apk': 'application/vnd.android.package-archive',
};

const EXT_CATEGORIES = {
  video: new Set(['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.wmv', '.flv', '.3gp', '.ts', '.ogv']),
  image: new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.heif', '.avif', '.bmp', '.svg', '.ico', '.tiff']),
  audio: new Set(['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus', '.wma']),
  doc: new Set(['.pdf', '.txt', '.md', '.log', '.csv', '.json', '.xml', '.yml', '.yaml', '.ini', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.epub', '.rtf', '.pages', '.numbers', '.key']),
};

const TEXT_PREVIEW_EXTS = new Set(['.txt', '.md', '.log', '.csv', '.json', '.xml', '.yml', '.yaml', '.ini']);

function getCategory(ext) {
  const lower = ext.toLowerCase();
  for (const [cat, set] of Object.entries(EXT_CATEGORIES)) {
    if (set.has(lower)) return cat;
  }
  return 'other';
}

function getMimeType(ext) {
  return MIME_TYPES[ext.toLowerCase()] || 'application/octet-stream';
}

function isHiddenName(name) {
  if (!name) return true;
  if (name.startsWith('.') || name.startsWith('~$')) return true;
  return HIDDEN_NAMES.has(name.toLowerCase());
}

function isLoopback(req) {
  const addr = req.socket.remoteAddress || '';
  return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
}

function getDiskSpace() {
  try {
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(ROOT_REAL);
      return {
        freeBytes: Number(s.bavail) * Number(s.bsize),
        totalBytes: Number(s.blocks) * Number(s.bsize),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function getLanIPs() {
  const ifaces = os.networkInterfaces();
  const candidates = [];
  const virtualRe = /vethernet|wsl|docker|vmware|virtualbox|hyper-v|loopback|tailscale|zerotier/i;

  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    for (const info of addrs) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;

      let priority = 3;
      if (virtualRe.test(name)) priority = 9;
      else if (/wi-?fi|wlan|wireless/i.test(name)) priority = 1;
      else if (/ethernet|eth|en\d/i.test(name)) priority = 2;

      const rangeScore = info.address.startsWith('192.168.')
        ? 1
        : info.address.startsWith('10.')
          ? 2
          : /^172\.(1[6-9]|2\d|3[0-1])\./.test(info.address)
            ? 3
            : 4;

      candidates.push({ name, address: info.address, priority, rangeScore });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority || a.rangeScore - b.rangeScore);
  return candidates;
}

function getLanUrls() {
  return getLanIPs().map((c) => ({
    interface: c.name,
    ip: c.address,
    url: `http://${c.address}:${config.port}`,
  }));
}

function getMdnsUrl() {
  const host = os.hostname();
  if (!host || /[^a-zA-Z0-9-]/.test(host)) return null;
  return `http://${host.toLowerCase()}.local:${config.port}`;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(data));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

function sendText(res, status, text) {
  const body = Buffer.from(text);
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function makeSessionToken(pin) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(`pin:${pin}`).digest('hex');
}

function isAuthenticated(req) {
  if (!config.pin) return true;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return false;
  const expected = makeSessionToken(config.pin);
  if (token.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
}

function isInsideRoot(targetPath) {
  const rel = path.relative(ROOT_REAL, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveSafePath(relInput, { mustExist = true, verifyReal = true } = {}) {
  if (typeof relInput !== 'string' || relInput.includes('\0')) {
    return null;
  }
  const normalized = relInput.replace(/\\/g, '/').replace(/^\/+/, '');
  const segments = normalized ? normalized.split('/').filter(Boolean) : [];
  for (const seg of segments) {
    if (seg === '.' || seg === '..') return null;
    if (isHiddenName(seg)) return null;
  }
  const candidate = path.resolve(ROOT_REAL, ...segments);
  if (!isInsideRoot(candidate)) return null;

  if (verifyReal) {
    if (!fs.existsSync(candidate)) {
      return mustExist ? null : { absPath: candidate, relPath: segments.join('/') };
    }
    const real = fs.realpathSync(candidate);
    if (!isInsideRoot(real)) return null;
    return { absPath: real, relPath: segments.join('/') };
  }
  return { absPath: candidate, relPath: segments.join('/') };
}

function toPosixRelative(absPath) {
  const rel = path.relative(ROOT_REAL, absPath);
  if (!rel) return '';
  return rel.split(path.sep).join('/');
}

function buildContentDisposition(type, filename) {
  const fallback = filename
    .replace(/[\r\n"]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .trim() || 'download';
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()
  );
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function sanitizeName(raw, fallbackPrefix = 'item') {
  let name = path.basename(String(raw || '').replace(/\\/g, '/')).trim();
  name = name.replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '');
  if (!name || isHiddenName(name) || name === '.' || name === '..') {
    name = `${fallbackPrefix}_${Date.now()}`;
  }
  const base = path.basename(name, path.extname(name)).toUpperCase();
  const reserved = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/;
  if (reserved.test(base)) {
    name = `_${name}`;
  }
  return name.slice(0, 200);
}

async function getUniqueFilePath(dirAbs, filename) {
  const ext = path.extname(filename);
  const stem = path.basename(filename, ext);
  let candidate = path.join(dirAbs, filename);
  let counter = 1;
  while (true) {
    try {
      await fsp.access(candidate);
      candidate = path.join(dirAbs, `${stem} (${counter})${ext}`);
      counter++;
    } catch {
      return candidate;
    }
  }
}

async function countVisibleEntries(dirAbs) {
  try {
    const entries = await fsp.readdir(dirAbs);
    let count = 0;
    for (const name of entries) {
      if (!isHiddenName(name)) count++;
    }
    return count;
  } catch {
    return 0;
  }
}

// ---------- Server-Sent Events (Live Folder Sync) ----------
const sseClients = new Set();
let watchTimer = null;

function broadcastChange(reason = 'change') {
  const payload = `event: change\ndata: ${JSON.stringify({ reason, ts: Date.now() })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function scheduleBroadcast(reason) {
  clearTimeout(watchTimer);
  watchTimer = setTimeout(() => broadcastChange(reason), 350);
}

let fsWatcher = null;
function startFolderWatcher() {
  try {
    fsWatcher = fs.watch(ROOT_REAL, { recursive: true }, (_eventType, filename) => {
      if (filename) {
        const base = path.basename(filename.toString());
        if (base.startsWith('.uploading-') || isHiddenName(base)) return;
      }
      scheduleBroadcast('fs');
    });
    fsWatcher.on('error', () => {
      // Non-fatal; manual refresh still works
    });
  } catch {
    // Some filesystems do not support recursive watch
  }
}

setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25_000).unref();

// ---------- Directory Listing ----------
async function listDirectory(dirAbs, { search = '', typeFilter = 'all', sort = 'newest' }) {
  const items = [];
  const counts = { all: 0, video: 0, image: 0, audio: 0, doc: 0, other: 0 };
  const stats = { totalFiles: 0, totalFolders: 0, totalSize: 0 };
  const q = search.trim().toLowerCase();
  const maxEntries = 5000;

  async function scan(currentDir, recursive, depth) {
    if (items.length >= maxEntries || depth > 8) return;
    let dirents;
    try {
      dirents = await fsp.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const statTasks = dirents.map(async (entry) => {
      if (isHiddenName(entry.name)) return null;
      const fullPath = path.join(currentDir, entry.name);
      let realPath;
      let st;
      try {
        realPath = await fsp.realpath(fullPath);
        if (!isInsideRoot(realPath)) return null;
        st = await fsp.stat(realPath);
      } catch {
        return null;
      }
      return { name: entry.name, fullPath: realPath, isDir: st.isDirectory(), st };
    });

    const resolved = (await Promise.all(statTasks)).filter(Boolean);

    for (const entry of resolved) {
      if (items.length >= maxEntries) break;
      const relPath = toPosixRelative(entry.fullPath);

      if (entry.isDir) {
        if ((!q && typeFilter === 'all') || (q && entry.name.toLowerCase().includes(q) && typeFilter === 'all')) {
          stats.totalFolders++;
          const itemCount = await countVisibleEntries(entry.fullPath);
          items.push({
            name: entry.name,
            path: relPath,
            isDir: true,
            size: 0,
            itemCount,
            mtime: entry.st.mtimeMs,
            category: 'folder',
            ext: '',
            mime: '',
          });
        }
        if (recursive) {
          await scan(entry.fullPath, true, depth + 1);
        }
        continue;
      }

      const ext = path.extname(entry.name).toLowerCase();
      const category = getCategory(ext);
      const matchesQuery = !q || entry.name.toLowerCase().includes(q) || relPath.toLowerCase().includes(q);

      if (matchesQuery) {
        counts.all++;
        if (counts[category] !== undefined) counts[category]++;
        stats.totalFiles++;
        stats.totalSize += entry.st.size;
      }

      if (typeFilter !== 'all' && category !== typeFilter) continue;
      if (!matchesQuery) continue;

      items.push({
        name: entry.name,
        path: relPath,
        isDir: false,
        size: entry.st.size,
        mtime: entry.st.mtimeMs,
        category,
        ext,
        mime: getMimeType(ext),
        textPreview: TEXT_PREVIEW_EXTS.has(ext) && entry.st.size <= 512 * 1024,
      });
    }
  }

  // Always scan recursively when searching or filtering by category; otherwise current folder only
  const isRecursive = Boolean(q) || typeFilter !== 'all';
  await scan(dirAbs, isRecursive, 0);

  const cmpName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  items.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    switch (sort) {
      case 'oldest':
        return a.mtime - b.mtime || cmpName(a, b);
      case 'name':
        return cmpName(a, b);
      case 'name-desc':
        return cmpName(b, a);
      case 'size':
        return b.size - a.size || cmpName(a, b);
      case 'size-asc':
        return a.size - b.size || cmpName(a, b);
      default: // newest
        return b.mtime - a.mtime || cmpName(a, b);
    }
  });

  return { items, stats, counts, truncated: items.length >= maxEntries };
}

// ---------- Range Streaming ----------
function parseRangeHeader(rangeHeader, fileSize) {
  if (!rangeHeader || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice(6).split(',')[0].trim();
  const dash = spec.indexOf('-');
  if (dash === -1) return null;

  const startStr = spec.slice(0, dash).trim();
  const endStr = spec.slice(dash + 1).trim();

  let start;
  let end;
  if (startStr === '') {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid';
    start = Math.max(0, fileSize - suffix);
    end = fileSize - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? fileSize - 1 : Number(endStr);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= fileSize) {
      return 'invalid';
    }
    end = Math.min(end, fileSize - 1);
  }
  return { start, end };
}

async function serveMediaFile(req, res, encodedRelPath, asDownload) {
  let decoded;
  try {
    decoded = decodeURIComponent(encodedRelPath);
  } catch {
    return sendText(res, 400, 'Invalid URL encoding');
  }

  const resolved = resolveSafePath(decoded, { mustExist: true, verifyReal: true });
  if (!resolved) {
    return sendText(res, 404, 'File not found');
  }

  let st;
  try {
    st = await fsp.stat(resolved.absPath);
  } catch {
    return sendText(res, 404, 'File not found');
  }

  if (!st.isFile()) {
    return sendText(res, 400, 'Not a file');
  }

  const filename = path.basename(resolved.absPath);
  const ext = path.extname(filename).toLowerCase();
  const mime = asDownload && (ext === '.html' || ext === '.svg' || ext === '.js' || ext === '.xml')
    ? 'application/octet-stream'
    : getMimeType(ext);
  const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;

  const commonHeaders = {
    'Accept-Ranges': 'bytes',
    'ETag': etag,
    'Last-Modified': st.mtime.toUTCString(),
    'Cache-Control': 'private, max-age=0, must-revalidate',
    'X-Content-Type-Options': 'nosniff',
    'Content-Type': mime,
    'Content-Disposition': buildContentDisposition(asDownload ? 'attachment' : 'inline', filename),
  };

  if (req.headers['if-none-match'] === etag && !req.headers.range) {
    res.writeHead(304, { ETag: etag });
    res.end();
    return;
  }

  if (st.size === 0) {
    res.writeHead(200, { ...commonHeaders, 'Content-Length': 0 });
    res.end();
    return;
  }

  const range = parseRangeHeader(req.headers.range, st.size);
  if (range === 'invalid') {
    res.writeHead(416, {
      'Content-Range': `bytes */${st.size}`,
      'Accept-Ranges': 'bytes',
    });
    res.end();
    return;
  }

  let start = 0;
  let end = st.size - 1;
  let statusCode = 200;

  if (range) {
    start = range.start;
    end = range.end;
    statusCode = 206;
    commonHeaders['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }

  commonHeaders['Content-Length'] = end - start + 1;
  res.writeHead(statusCode, commonHeaders);

  if (req.method === 'HEAD') {
    res.end();
    return;
  }

  const stream = fs.createReadStream(resolved.absPath, { start, end });
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  req.on('close', () => {
    stream.destroy();
  });
  stream.pipe(res);
}

// ---------- Safe Text Preview ----------
async function serveTextPreview(req, res, encodedRelPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(encodedRelPath);
  } catch {
    return sendJson(res, 400, { error: 'Invalid URL encoding' });
  }
  const resolved = resolveSafePath(decoded, { mustExist: true, verifyReal: true });
  if (!resolved) return sendJson(res, 404, { error: 'File not found' });

  let st;
  try {
    st = await fsp.stat(resolved.absPath);
  } catch {
    return sendJson(res, 404, { error: 'File not found' });
  }
  if (!st.isFile()) return sendJson(res, 400, { error: 'Not a file' });

  const ext = path.extname(resolved.absPath).toLowerCase();
  if (!TEXT_PREVIEW_EXTS.has(ext)) {
    return sendJson(res, 415, { error: 'Preview not available for this file type' });
  }
  const MAX_BYTES = 512 * 1024;
  if (st.size > MAX_BYTES) {
    return sendJson(res, 413, { error: 'File is too large for inline text preview (> 512 KB)' });
  }

  const content = await fsp.readFile(resolved.absPath, 'utf8');
  return sendJson(res, 200, { name: path.basename(resolved.absPath), size: st.size, content });
}

// ---------- Zero-Dependency Streaming ZIP (STORE + UTF-8 + CRC32) ----------
async function collectZipEntries(relPaths) {
  const MAX_FILES = 500;
  const MAX_TOTAL_BYTES = 0xffffffff - 1024 * 1024; // stay safely under 4 GiB classic ZIP limit
  const entries = [];
  const usedNames = new Set();
  let totalBytes = 0;

  function uniqueEntryName(rawName) {
    const clean = rawName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!usedNames.has(clean)) {
      usedNames.add(clean);
      return clean;
    }
    const dir = path.posix.dirname(clean);
    const base = path.posix.basename(clean);
    const ext = path.posix.extname(base);
    const stem = path.posix.basename(base, ext);
    let i = 1;
    while (true) {
      const candidate = dir === '.' ? `${stem} (${i})${ext}` : `${dir}/${stem} (${i})${ext}`;
      if (!usedNames.has(candidate)) {
        usedNames.add(candidate);
        return candidate;
      }
      i++;
    }
  }

  async function walk(absPath, zipName) {
    if (entries.length >= MAX_FILES) {
      throw new Error('ZIP_LIMIT_FILES');
    }
    const st = await fsp.stat(absPath);
    if (st.isDirectory()) {
      const children = await fsp.readdir(absPath, { withFileTypes: true });
      for (const ch of children) {
        if (isHiddenName(ch.name)) continue;
        const childFull = path.join(absPath, ch.name);
        let realChild;
        try {
          realChild = await fsp.realpath(childFull);
        } catch {
          continue;
        }
        if (!isInsideRoot(realChild)) continue;
        await walk(realChild, zipName ? `${zipName}/${ch.name}` : ch.name);
      }
      return;
    }
    if (!st.isFile()) return;
    totalBytes += st.size;
    if (totalBytes > MAX_TOTAL_BYTES) {
      throw new Error('ZIP_LIMIT_SIZE');
    }
    entries.push({
      absPath,
      name: uniqueEntryName(zipName),
      size: st.size,
      mtime: st.mtime,
    });
  }

  for (const rel of relPaths) {
    const resolved = resolveSafePath(rel, { mustExist: true, verifyReal: true });
    if (!resolved) continue;
    const baseName = path.basename(resolved.absPath);
    if (resolved.absPath === ROOT_REAL) {
      await walk(ROOT_REAL, '');
    } else {
      await walk(resolved.absPath, baseName);
    }
  }

  return entries;
}

async function streamZipResponse(req, res, entries, zipFilename) {
  res.writeHead(200, {
    'Content-Type': 'application/zip',
    'Content-Disposition': buildContentDisposition('attachment', zipFilename),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  function writeChunk(buf) {
    return new Promise((resolve, reject) => {
      if (clientClosed) {
        reject(new Error('CLIENT_CLOSED'));
        return;
      }
      const ok = res.write(buf);
      if (ok) resolve();
      else res.once('drain', resolve);
    });
  }

  const centralHeaders = [];
  let offset = 0;

  try {
    for (const entry of entries) {
      if (clientClosed) break;
      const nameBuf = Buffer.from(entry.name, 'utf8');
      const { dosTime, dosDate } = toDosDateTime(entry.mtime);
      const localOffset = offset;

      // Local file header (30 bytes + name)
      const localHeader = Buffer.alloc(30);
      localHeader.writeUInt32LE(0x04034b50, 0);
      localHeader.writeUInt16LE(20, 4);      // version needed
      localHeader.writeUInt16LE(0x0808, 6);  // bit 3 data descriptor + bit 11 UTF-8
      localHeader.writeUInt16LE(0, 8);       // STORE (no compression)
      localHeader.writeUInt16LE(dosTime, 10);
      localHeader.writeUInt16LE(dosDate, 12);
      localHeader.writeUInt32LE(0, 14);      // crc32 (in descriptor)
      localHeader.writeUInt32LE(0, 18);      // compressed size
      localHeader.writeUInt32LE(0, 22);      // uncompressed size
      localHeader.writeUInt16LE(nameBuf.length, 26);
      localHeader.writeUInt16LE(0, 28);      // extra len

      await writeChunk(localHeader);
      await writeChunk(nameBuf);
      offset += localHeader.length + nameBuf.length;

      // Stream raw bytes while computing CRC32
      let crc = 0xffffffff;
      let bytesWritten = 0;
      const stream = fs.createReadStream(entry.absPath);
      for await (const chunk of stream) {
        if (clientClosed) {
          stream.destroy();
          throw new Error('CLIENT_CLOSED');
        }
        crc = crc32Update(crc, chunk);
        bytesWritten += chunk.length;
        await writeChunk(chunk);
      }
      crc = (crc ^ 0xffffffff) >>> 0;
      offset += bytesWritten;

      // Data descriptor (16 bytes)
      const desc = Buffer.alloc(16);
      desc.writeUInt32LE(0x08074b50, 0);
      desc.writeUInt32LE(crc, 4);
      desc.writeUInt32LE(bytesWritten, 8);
      desc.writeUInt32LE(bytesWritten, 12);
      await writeChunk(desc);
      offset += desc.length;

      // Central directory header (46 bytes + name)
      const cd = Buffer.alloc(46);
      cd.writeUInt32LE(0x02014b50, 0);
      cd.writeUInt16LE(20, 4);     // version made by
      cd.writeUInt16LE(20, 6);     // version needed
      cd.writeUInt16LE(0x0808, 8); // UTF-8 + data descriptor
      cd.writeUInt16LE(0, 10);     // STORE
      cd.writeUInt16LE(dosTime, 12);
      cd.writeUInt16LE(dosDate, 14);
      cd.writeUInt32LE(crc, 16);
      cd.writeUInt32LE(bytesWritten, 20);
      cd.writeUInt32LE(bytesWritten, 24);
      cd.writeUInt16LE(nameBuf.length, 28);
      cd.writeUInt16LE(0, 30);     // extra
      cd.writeUInt16LE(0, 32);     // comment
      cd.writeUInt16LE(0, 34);     // disk start
      cd.writeUInt16LE(0, 36);     // internal attrs
      cd.writeUInt32LE(0, 38);     // external attrs
      cd.writeUInt32LE(localOffset, 42);
      centralHeaders.push(cd, nameBuf);
    }

    if (clientClosed) return;

    const cdStart = offset;
    let cdSize = 0;
    for (const part of centralHeaders) {
      await writeChunk(part);
      cdSize += part.length;
    }

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdSize, 12);
    eocd.writeUInt32LE(cdStart, 16);
    eocd.writeUInt16LE(0, 20);
    await writeChunk(eocd);
    res.end();
  } catch (err) {
    if (err?.message !== 'CLIENT_CLOSED') {
      res.destroy();
    }
  }
}

async function handleZipRequest(req, res, relPaths, suggestedName) {
  if (!relPaths.length) {
    return sendJson(res, 400, { error: 'No files or folders selected' });
  }
  let entries;
  try {
    entries = await collectZipEntries(relPaths);
  } catch (err) {
    if (err?.message === 'ZIP_LIMIT_FILES') {
      return sendJson(res, 400, { error: 'Too many files for a single ZIP (max 500)' });
    }
    if (err?.message === 'ZIP_LIMIT_SIZE') {
      return sendJson(res, 400, { error: 'Selection exceeds 4 GB ZIP limit. Download large videos individually.' });
    }
    return sendJson(res, 500, { error: 'Failed to prepare ZIP download' });
  }
  if (!entries.length) {
    return sendJson(res, 404, { error: 'No files found to download' });
  }
  const safeZip = sanitizeName(suggestedName || 'PhoneDrop-files', 'PhoneDrop-files').replace(/\.zip$/i, '') + '.zip';
  await streamZipResponse(req, res, entries, safeZip);
}

// ---------- Upload ----------
async function handleUpload(req, res, urlObj) {
  if (!config.allowUpload) {
    return sendJson(res, 403, { error: 'Uploads are disabled in config.json' });
  }

  const dirParam = urlObj.searchParams.get('dir') || '';
  const rawFilename = urlObj.searchParams.get('filename') || req.headers['x-filename'] || '';
  if (!rawFilename) {
    return sendJson(res, 400, { error: 'Missing filename' });
  }

  const resolvedDir = resolveSafePath(dirParam, { mustExist: true, verifyReal: true });
  if (!resolvedDir) {
    return sendJson(res, 400, { error: 'Invalid destination folder' });
  }

  let dirStat;
  try {
    dirStat = await fsp.stat(resolvedDir.absPath);
  } catch {
    return sendJson(res, 404, { error: 'Destination folder not found' });
  }
  if (!dirStat.isDirectory()) {
    return sendJson(res, 400, { error: 'Destination is not a folder' });
  }

  const contentLength = Number(req.headers['content-length'] || 0);
  if (contentLength > config.maxUploadBytes) {
    return sendJson(res, 413, { error: `File exceeds max upload limit (${config.maxUploadGB} GB)` });
  }

  const safeName = sanitizeName(rawFilename, 'upload');
  const tempPath = path.join(resolvedDir.absPath, `.uploading-${crypto.randomBytes(8).toString('hex')}`);
  let writtenBytes = 0;

  try {
    const outStream = fs.createWriteStream(tempPath, { flags: 'wx' });
    const limiter = new Transform({
      transform(chunk, _enc, cb) {
        writtenBytes += chunk.length;
        if (writtenBytes > config.maxUploadBytes) {
          cb(new Error('FILE_TOO_LARGE'));
          return;
        }
        cb(null, chunk);
      },
    });

    await pipeline(req, limiter, outStream);

    const finalPath = await getUniqueFilePath(resolvedDir.absPath, safeName);
    await fsp.rename(tempPath, finalPath);
    scheduleBroadcast('upload');

    return sendJson(res, 201, {
      ok: true,
      name: path.basename(finalPath),
      path: toPosixRelative(finalPath),
      size: writtenBytes,
    });
  } catch (err) {
    try {
      await fsp.unlink(tempPath);
    } catch {
      // ignore cleanup errors
    }
    if (err && err.message === 'FILE_TOO_LARGE') {
      return sendJson(res, 413, { error: `File exceeds max upload limit (${config.maxUploadGB} GB)` });
    }
    return sendJson(res, 500, { error: 'Upload interrupted or failed' });
  }
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function serveStatic(req, res, pathname) {
  const staticMap = {
    '/': 'index.html',
    '/index.html': 'index.html',
    '/styles.css': 'styles.css',
    '/app.js': 'app.js',
    '/manifest.json': 'manifest.json',
    '/icon.svg': 'icon.svg',
  };
  const fileName = staticMap[pathname];
  if (!fileName) return false;

  const filePath = path.join(PUBLIC_DIR, fileName);
  try {
    const data = await fsp.readFile(filePath);
    const ext = path.extname(fileName);
    const headers = {
      'Content-Type': ext === '.json' ? 'application/manifest+json; charset=utf-8' : getMimeType(ext),
      'Content-Length': data.length,
      'Cache-Control': (fileName === 'index.html' || fileName === 'manifest.json') ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else res.end(data);
    return true;
  } catch {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `localhost:${config.port}`;
    const urlObj = new URL(req.url || '/', `http://${host}`);
    const pathname = urlObj.pathname;

    // Public auth & info endpoints
    if (pathname === '/api/info' && req.method === 'GET') {
      const authed = isAuthenticated(req);
      const local = isLoopback(req);
      const lanUrls = getLanUrls();
      const mdnsUrl = getMdnsUrl();
      const disk = (authed || local) ? getDiskSpace() : null;
      return sendJson(res, 200, {
        authRequired: Boolean(config.pin),
        authenticated: authed,
        allowUpload: config.allowUpload,
        allowRename: config.allowRename,
        allowDelete: config.allowDelete,
        maxUploadGB: config.maxUploadGB,
        hasQr: Boolean(QRCode),
        isLocal: local,
        canOpenFolder: local && process.platform === 'win32',
        folderName: path.basename(ROOT_REAL) || ROOT_REAL,
        localPath: local ? ROOT_REAL : undefined,
        diskFreeBytes: disk ? disk.freeBytes : undefined,
        diskTotalBytes: disk ? disk.totalBytes : undefined,
        lanUrls: authed || local ? lanUrls : [],
        mdnsUrl: authed || local ? mdnsUrl : undefined,
        primaryUrl: (authed || local) && lanUrls[0] ? lanUrls[0].url : undefined,
      });
    }

    if (pathname === '/api/auth' && req.method === 'POST') {
      if (!config.pin) {
        return sendJson(res, 200, { ok: true });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid request' });
      }
      const submitted = String(body.pin || '').trim();
      const a = Buffer.from(submitted);
      const b = Buffer.from(config.pin);
      const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!valid) {
        return sendJson(res, 401, { error: 'Incorrect PIN' });
      }
      const token = makeSessionToken(config.pin);
      return sendJson(
        res,
        200,
        { ok: true },
        {
          'Set-Cookie': `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
        }
      );
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      return sendJson(
        res,
        200,
        { ok: true },
        {
          'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
        }
      );
    }

    // Static assets (always accessible so PIN screen renders)
    if (req.method === 'GET' || req.method === 'HEAD') {
      const served = await serveStatic(req, res, pathname);
      if (served) return;
    }

    // Require auth for all protected routes
    if (!isAuthenticated(req)) {
      return sendJson(res, 401, { error: 'Authentication required' });
    }

    // Live updates stream (SSE)
    if (pathname === '/api/events' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write(`event: connected\ndata: {"ok":true}\n\n`);
      sseClients.add(res);
      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    // Host PC convenience: open shared folder in Windows Explorer (loopback only)
    if (pathname === '/api/open-folder' && req.method === 'POST') {
      if (!isLoopback(req)) {
        return sendJson(res, 403, { error: 'Only available on the host PC' });
      }
      if (req.headers['sec-fetch-site'] === 'cross-site') {
        return sendJson(res, 403, { error: 'Cross-site request blocked' });
      }
      if (process.platform === 'win32') {
        const child = spawn('explorer.exe', [ROOT_REAL], { detached: true, stdio: 'ignore' });
        child.unref();
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 400, { error: 'Only supported on Windows' });
    }

    if (pathname === '/api/qr' && req.method === 'GET') {
      if (!QRCode) {
        return sendText(res, 404, 'QR generator unavailable');
      }
      const lanUrls = getLanUrls();
      const requested = urlObj.searchParams.get('url');
      const allowed = lanUrls.map((u) => u.url);
      const mdns = getMdnsUrl();
      if (mdns) allowed.push(mdns);
      const targetUrl = requested && allowed.includes(requested)
        ? requested
        : allowed[0] || `http://localhost:${config.port}`;
      const svg = await QRCode.toString(targetUrl, {
        type: 'svg',
        margin: 1,
        width: 240,
        color: { dark: '#0b0f19', light: '#ffffff' },
      });
      const buf = Buffer.from(svg, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Content-Length': buf.length,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buf);
      return;
    }

    if (pathname === '/api/files' && req.method === 'GET') {
      const dirParam = urlObj.searchParams.get('dir') || '';
      const sort = urlObj.searchParams.get('sort') || 'newest';
      const search = urlObj.searchParams.get('q') || '';
      const typeFilter = urlObj.searchParams.get('type') || 'all';

      const resolved = resolveSafePath(dirParam, { mustExist: true, verifyReal: true });
      if (!resolved) {
        return sendJson(res, 404, { error: 'Folder not found' });
      }
      let st;
      try {
        st = await fsp.stat(resolved.absPath);
      } catch {
        return sendJson(res, 404, { error: 'Folder not found' });
      }
      if (!st.isDirectory()) {
        return sendJson(res, 400, { error: 'Not a folder' });
      }

      const result = await listDirectory(resolved.absPath, { search, typeFilter, sort });
      return sendJson(res, 200, {
        dir: resolved.relPath,
        ...result,
      });
    }

    // Create new subfolder
    if (pathname === '/api/mkdir' && req.method === 'POST') {
      if (!config.allowUpload) {
        return sendJson(res, 403, { error: 'Creating folders is disabled in config.json' });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
      const parent = resolveSafePath(String(body.dir || ''), { mustExist: true, verifyReal: true });
      if (!parent) return sendJson(res, 400, { error: 'Invalid parent folder' });
      const folderName = sanitizeName(body.name, 'New Folder');
      const target = path.join(parent.absPath, folderName);
      if (!isInsideRoot(target)) return sendJson(res, 400, { error: 'Invalid folder name' });
      try {
        await fsp.mkdir(target);
        scheduleBroadcast('mkdir');
        return sendJson(res, 201, { ok: true, name: folderName, path: toPosixRelative(target) });
      } catch (err) {
        if (err && err.code === 'EEXIST') {
          return sendJson(res, 409, { error: 'A folder or file with that name already exists' });
        }
        return sendJson(res, 500, { error: 'Could not create folder' });
      }
    }

    // Optional rename (off by default in config.json)
    if (pathname === '/api/rename' && req.method === 'POST') {
      if (!config.allowRename) {
        return sendJson(res, 403, { error: 'Renaming is disabled in config.json' });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
      const target = resolveSafePath(String(body.path || ''), { mustExist: true, verifyReal: true });
      if (!target || target.absPath === ROOT_REAL) {
        return sendJson(res, 400, { error: 'Invalid target' });
      }
      const newName = sanitizeName(body.newName, 'renamed');
      const dest = path.join(path.dirname(target.absPath), newName);
      if (!isInsideRoot(dest)) return sendJson(res, 400, { error: 'Invalid destination name' });
      try {
        await fsp.access(dest);
        return sendJson(res, 409, { error: 'Name already exists' });
      } catch {
        // ok, does not exist
      }
      await fsp.rename(target.absPath, dest);
      scheduleBroadcast('rename');
      return sendJson(res, 200, { ok: true, name: newName, path: toPosixRelative(dest) });
    }

    // Optional delete (off by default in config.json)
    if (pathname === '/api/delete' && req.method === 'POST') {
      if (!config.allowDelete) {
        return sendJson(res, 403, { error: 'Deleting is disabled in config.json' });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
      const target = resolveSafePath(String(body.path || ''), { mustExist: true, verifyReal: true });
      if (!target || target.absPath === ROOT_REAL) {
        return sendJson(res, 400, { error: 'Invalid target' });
      }
      await fsp.rm(target.absPath, { recursive: true, force: true });
      scheduleBroadcast('delete');
      return sendJson(res, 200, { ok: true });
    }

    // Text preview
    if (pathname.startsWith('/api/text/') && req.method === 'GET') {
      return await serveTextPreview(req, res, pathname.slice('/api/text/'.length));
    }

    // Streaming ZIP downloads
    if (pathname === '/api/zip' && req.method === 'GET') {
      const pathsParam = urlObj.searchParams.getAll('path');
      const nameParam = urlObj.searchParams.get('name') || 'PhoneDrop-selected';
      return await handleZipRequest(req, res, pathsParam, nameParam);
    }

    if (pathname.startsWith('/download-zip/') && req.method === 'GET') {
      let decoded;
      try {
        decoded = decodeURIComponent(pathname.slice('/download-zip/'.length));
      } catch {
        return sendText(res, 400, 'Invalid URL encoding');
      }
      const base = decoded ? path.basename(decoded) : (path.basename(ROOT_REAL) || 'PhoneDrop');
      return await handleZipRequest(req, res, [decoded], base);
    }

    if (pathname.startsWith('/stream/') && (req.method === 'GET' || req.method === 'HEAD')) {
      return await serveMediaFile(req, res, pathname.slice('/stream/'.length), false);
    }

    if (pathname.startsWith('/download/') && (req.method === 'GET' || req.method === 'HEAD')) {
      return await serveMediaFile(req, res, pathname.slice('/download/'.length), true);
    }

    if (pathname === '/upload' && req.method === 'POST') {
      return await handleUpload(req, res, urlObj);
    }

    return sendText(res, 404, 'Not found');
  } catch (err) {
    console.error('[error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error' });
    } else {
      res.end();
    }
  }
});

server.requestTimeout = 0;
server.headersTimeout = 60_000;
server.keepAliveTimeout = 65_000;

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n[error] Port ${config.port} is already in use.`);
    console.error(`        Close the other PhoneDrop window, or run: node server.js --port ${config.port + 1}\n`);
  } else {
    console.error('\n[error] Server failed to start:', err.message, '\n');
  }
  process.exit(1);
});

server.listen(config.port, '0.0.0.0', async () => {
  startFolderWatcher();
  const lanUrls = getLanUrls();
  const mdns = getMdnsUrl();
  const primary = lanUrls[0]?.url || `http://localhost:${config.port}`;

  console.log('');
  console.log('====================================================');
  console.log('  PhoneDrop v2 is running (100% local, zero DB)');
  console.log('====================================================');
  console.log(`  Shared folder : ${ROOT_REAL}`);
  console.log(`  On this PC    : http://localhost:${config.port}`);
  if (lanUrls.length > 0) {
    lanUrls.forEach((u, i) => {
      console.log(`  On iPhone${i === 0 ? '     ' : ' (alt)'}: ${u.url}  (${u.interface})`);
    });
  } else {
    console.log('  On iPhone     : Connect this PC to Wi-Fi and restart');
  }
  if (mdns) {
    console.log(`  Friendly link : ${mdns}`);
  }
  console.log(`  Live sync     : ON (auto-updates when files change)`);
  console.log(`  PIN lock      : ${config.pin ? 'ENABLED' : 'Off (edit config.json to enable)'}`);
  console.log(`  Uploads       : ${config.allowUpload ? 'Enabled' : 'Disabled'}`);
  console.log(`  Rename/Delete : Rename=${config.allowRename ? 'ON' : 'off'}, Delete=${config.allowDelete ? 'ON' : 'off'}`);
  console.log('----------------------------------------------------');
  console.log('  Drop any videos/files into the shared folder above.');
  console.log('  They appear LIVE on your iPhone — zero database!');
  console.log('====================================================');

  if (QRCode && lanUrls.length > 0) {
    try {
      const ascii = await QRCode.toString(primary, { type: 'terminal', small: true });
      console.log('\n  Scan this QR code with your iPhone Camera:\n');
      console.log(ascii.split('\n').map((l) => '  ' + l).join('\n'));
    } catch {
      // ignore terminal QR error
    }
  }
  console.log('\n  Press Ctrl+C to stop.\n');
});
