import { Unzip, UnzipInflate } from 'fflate';

const maxBytes = 32 * 1024 * 1024;
const manifestPath = 'META-INF/container.xml';

function parseXml(bytes: Uint8Array, label: string) {
  const prefix = new TextDecoder().decode(bytes.subarray(0, 256));
  const encoding =
    bytes[0] === 0xfe || bytes[0] === 0
      ? 'utf-16be'
      : bytes[0] === 0xff || bytes[1] === 0
        ? 'utf-16le'
        : (prefix.match(/^<\?xml\s[^?]*encoding=["']([^"']+)/i)?.[1] ??
          'utf-8');
  const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  if (/<!ENTITY\s/i.test(text)) {
    throw new Error('XML entity declarations are unsupported.');
  }
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error(`Malformed XML in ${label}. Check the file and try again.`);
  }
  return doc.documentElement;
}

// Read only the requested entry. Check actual output as it arrives, since
// archive headers can omit or understate the uncompressed size.
function readEntry(bytes: Uint8Array, path: string, limit: number) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let found = false;
  let complete = false;
  const archive = new Unzip((entry) => {
    if (entry.name !== path) return;
    if (found) throw new Error(`Duplicate MXL entry: ${path}`);
    found = true;
    entry.ondata = (error, chunk, final) => {
      if (error) throw error;
      size += chunk.length;
      if (size > limit) throw new Error(`MXL entry is too large: ${path}`);
      chunks.push(chunk);
      complete = final;
    };
    entry.start();
  });
  archive.register(UnzipInflate);
  const step = 8192;
  for (let i = 0; i < bytes.length; i += step) {
    archive.push(bytes.subarray(i, i + step), i + step >= bytes.length);
  }
  if (!complete) throw new Error(`Missing or incomplete MXL entry: ${path}`);
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

function unpackScore(bytes: Uint8Array) {
  const manifest = parseXml(
    readEntry(bytes, manifestPath, 1024 * 1024),
    manifestPath,
  );
  const path = manifest
    .querySelector(':scope > rootfiles > rootfile')
    ?.getAttribute('full-path');
  if (manifest.localName !== 'container' || !path) {
    throw new Error('The MXL manifest does not identify a score.');
  }
  return readEntry(bytes, path, maxBytes);
}

function toPartwise(root: Element) {
  const doc = root.ownerDocument;
  const score = doc.createElement('score-partwise');
  for (const attr of root.attributes)
    score.setAttributeNode(attr.cloneNode() as Attr);
  const parts = new Map<string, Element>();
  for (const child of Array.from(root.children)) {
    if (child.localName !== 'measure') {
      score.append(child);
      continue;
    }
    if (!parts.size) {
      for (const part of score.querySelectorAll('part-list > score-part')) {
        if (!part.id || parts.has(part.id)) {
          throw new Error(
            'Missing or duplicate part ID in the timewise score.',
          );
        }
        const target = doc.createElement('part');
        target.id = part.id;
        parts.set(part.id, target);
        score.append(target);
      }
    }
    const seen = new Set<string>();
    for (const part of child.children) {
      const target = parts.get(part.id);
      if (!target || seen.has(part.id)) {
        throw new Error('Unknown or duplicate part in a timewise measure.');
      }
      seen.add(part.id);
      const measure = child.cloneNode(false) as Element;
      while (part.firstChild) measure.append(part.firstChild);
      target.append(measure);
    }
    if (seen.size !== parts.size) {
      throw new Error(
        `Missing part in timewise measure ${child.getAttribute('number')}.`,
      );
    }
  }
  return score;
}

// Some exporters omit direction-type for playback-only tempo changes.
// OSMD 3 expects one even when there is no printed marking.
function normalizeTempoDirections(score: Element) {
  const doc = score.ownerDocument;
  for (const sound of score.querySelectorAll('direction > sound[tempo]')) {
    const direction = sound.parentElement!;
    if (direction.querySelector(':scope > direction-type')) continue;

    const type = doc.createElement('direction-type');
    const hidden = doc.createElement('other-direction');
    hidden.setAttribute('print-object', 'no');
    type.append(hidden);
    direction.prepend(type);

    // Without this flag OSMD ignores the direction offset for playback.
    const offset = direction.querySelector(':scope > offset');
    if (offset && !offset.hasAttribute('sound')) {
      offset.setAttribute('sound', 'yes');
    }
  }
}

export async function prepareScore(file: Blob) {
  if (file.size > maxBytes) throw new Error('Choose a score under 32 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const compressed = bytes[0] === 0x50 && bytes[1] === 0x4b;
  const root = parseXml(compressed ? unpackScore(bytes) : bytes, 'the score');
  const timewise = root.localName === 'score-timewise';
  if (!timewise && root.localName !== 'score-partwise') {
    throw new Error('Choose a partwise or timewise MusicXML score.');
  }
  const score = timewise ? toPartwise(root) : root;
  normalizeTempoDirections(score);
  const parts = score.querySelectorAll(':scope > part');
  if (!parts.length || !parts[0].querySelector('measure')) {
    throw new Error('The score contains no playable measures.');
  }
  const warnings: string[] = [];
  if (
    parts.length !== score.querySelectorAll('part-list > score-part').length
  ) {
    warnings.push('The number of parts differs from the score’s part list.');
  }
  return {
    xml: new XMLSerializer().serializeToString(score),
    warnings,
    partCount: parts.length,
    measureCount: parts[0].querySelectorAll(':scope > measure').length,
  };
}
