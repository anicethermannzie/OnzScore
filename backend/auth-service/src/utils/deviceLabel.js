'use strict';

/**
 * A short, human label for a browser, from its User-Agent: "iPhone · Safari".
 * Only this label is stored, never the raw header (it can be long and is a fingerprint).
 * Returns null when nothing recognisable is in the header; the client then says "unknown device".
 */
function deviceLabel(userAgent) {
  const ua = String(userAgent || '').slice(0, 400);
  if (!ua) return null;

  const system =
    /iPhone/.test(ua) ? 'iPhone'
      : /iPad/.test(ua) ? 'iPad'
        : /Android/.test(ua) ? 'Android'
          : /Windows/.test(ua) ? 'Windows'
            : /Macintosh|Mac OS X/.test(ua) ? 'Mac'
              : /CrOS/.test(ua) ? 'Chromebook'
                : /Linux/.test(ua) ? 'Linux'
                  : null;

  // Order matters: Edge, Opera and Samsung Internet all also say "Chrome", Chrome also says "Safari".
  const browser =
    /Edg(e|A|iOS)?\//.test(ua) ? 'Edge'
      : /OPR\/|Opera/.test(ua) ? 'Opera'
        : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
          : /Firefox\/|FxiOS/.test(ua) ? 'Firefox'
            : /Chrome\/|CriOS/.test(ua) ? 'Chrome'
              : /Safari\//.test(ua) ? 'Safari'
                : null;

  const label = [system, browser].filter(Boolean).join(' · ');
  return label || null;
}

module.exports = { deviceLabel };
