// Candidates must be verified as original public posts before calling this helper.
// Treat IDs as strings: Number loses precision for X status IDs.
const permalink = /^https:\/\/x\.com\/afjk01\/status\/([1-9]\d{17,19})$/;

export function selectedLinks(section) {
  const cards = [...section.matchAll(/<article class="selected-post">([\s\S]*?)<\/article>/g)];
  if (cards.length !== 4) throw new Error('Expected four cards');
  const links = cards.map(([, card]) => {
    const hrefs = [...card.matchAll(/href="([^"]*)"/g)].map(match => match[1]);
    if (hrefs.length !== 2 || hrefs[0] !== hrefs[1] || !permalink.test(hrefs[0])) {
      throw new Error('Invalid or mismatched post links');
    }
    return hrefs[0];
  });
  if (new Set(links).size !== 4) throw new Error('Duplicate post');
  return links;
}

export function refreshPosts(html, candidates) {
  const section = html.match(/<section id="posts">[\s\S]*?<\/section>/)?.[0];
  if (!section) throw new Error('Missing posts section');
  const current = selectedLinks(section);
  const id = url => BigInt(permalink.exec(url)[1]);
  const newestFirst = (a, b) => id(a) > id(b) ? -1 : id(a) < id(b) ? 1 : 0;
  const latest = [...current].sort(newestFirst)[0];
  const fresh = candidates.filter(url => typeof url === 'string' &&
    permalink.test(url) && id(url) > id(latest));
  if (!fresh.length) return html;
  const next = [...new Set([...fresh, ...current])].sort(newestFirst).slice(0, 4);
  // Keep captions with their original URL when a card moves.
  const labels = new Map();
  const labelPattern = /<span data-ja>[^<]*<\/span>\s*<span data-en>[^<]*<\/span>/;
  for (const [card] of section.matchAll(/<article class="selected-post">[\s\S]*?<\/article>/g)) {
    const url = card.match(/href="([^"]+)"/)[1];
    const pair = card.match(labelPattern)?.[0];
    if (!pair) throw new Error('Missing bilingual labels');
    if (!pair.includes('Open post ')) labels.set(url, pair);
  }
  let slot = 0;
  const updated = section.replace(/<article class="selected-post">[\s\S]*?<\/article>/g,
    card => {
      const index = slot++;
      const number = String(index + 1).padStart(2, '0');
      const pair = labels.get(next[index]) ??
        `<span data-ja>投稿 ${number} を X で開く</span>\n          <span data-en>Open post ${number} on X</span>`;
      return card.replaceAll(current[index], next[index]).replace(labelPattern, () => pair);
    });
  selectedLinks(updated);
  return html.replace(section, () => updated);
}
