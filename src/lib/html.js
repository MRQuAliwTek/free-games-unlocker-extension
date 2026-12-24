// Reads single things out of the text of a page: a service worker has no DOM.

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s) {
  return String(s || '').replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

// The opening tags with this name: tags(html, 'input') -> ['<input name="a">', …]
export const tags = (html, name) => String(html || '').match(new RegExp(`<${name}\\b(?:"[^"]*"|'[^']*'|[^>"'])*>`, 'gi')) || [];

export function attribute(tag, name) {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag || '');
  return m ? decodeEntities(m[1] ?? m[2]) : null;
}

const classes = (tag) => (attribute(tag, 'class') || '').split(/\s+/);

// The first opening tag, of any element, that has this class.
export const tagOfClass = (html, name) => tags(html, '[a-z][\\w-]*').find((tag) => classes(tag).includes(name)) || null;

// The page from that tag on, or '' when there is none.
export function fromClass(html, name) {
  const tag = tagOfClass(html, name);
  return tag ? html.slice(html.indexOf(tag)) : '';
}

// The text right after an opening tag.
export function textAfter(html, tag) {
  const at = tag ? html.indexOf(tag) : -1;
  return at < 0 ? '' : decodeEntities((/^[^<]*/.exec(html.slice(at + tag.length)) || [''])[0]).trim();
}

// The fields of the forms in a piece of a page: { name: value }
export const fieldsOf = (html) =>
  Object.fromEntries(
    tags(html, 'input')
      .filter((tag) => attribute(tag, 'name'))
      .map((tag) => [attribute(tag, 'name'), attribute(tag, 'value') || '']),
  );
