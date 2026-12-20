// Online access to every Magic card via the free Scryfall API (used by the Deck Builder).
(function () {
  const API = 'https://api.scryfall.com';
  let last = 0;
  async function throttle() { const wait = Math.max(0, last + 110 - Date.now()); if (wait) await new Promise(r => setTimeout(r, wait)); last = Date.now(); }
  function slim(c) {
    const face = c.card_faces && !c.oracle_text ? c.card_faces[0] : c;
    const img = c.image_uris || (c.card_faces && c.card_faces[0].image_uris) || {};
    return {
      n: c.name.includes(' // ') && c.layout !== 'split' ? face.name : c.name,
      mc: face.mana_cost || c.mana_cost || '', cmc: c.cmc || 0, t: face.type_line || c.type_line || '', o: face.oracle_text || c.oracle_text || '',
      p: face.power, tg: face.toughness, l: face.loyalty, c: face.colors || c.colors || [], ci: c.color_identity || [], k: c.keywords || [],
      img: img.normal || '', art: img.art_crop || '', r: c.rarity, set: c.set, edh: c.edhrec_rank || null,
      leg: { standard: c.legalities && c.legalities.standard, commander: c.legalities && c.legalities.commander }
    };
  }
  async function search(q, page = 1) {
    await throttle();
    const res = await fetch(`${API}/cards/search?order=edhrec&unique=cards&page=${page}&q=${encodeURIComponent(q + ' game:paper -is:digital')}`, { headers: { Accept: 'application/json' } });
    if (res.status === 404) return { cards: [], more: false, total: 0 };
    if (!res.ok) throw new Error('Scryfall error ' + res.status);
    const j = await res.json();
    return { cards: (j.data || []).map(slim), more: j.has_more, total: j.total_cards };
  }
  async function named(name) {
    await throttle();
    const res = await fetch(`${API}/cards/named?fuzzy=${encodeURIComponent(name)}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return slim(await res.json());
  }
  async function collection(names) {
    const out = []; const missing = [];
    for (let i = 0; i < names.length; i += 75) {
      await throttle();
      const res = await fetch(`${API}/cards/collection`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ identifiers: names.slice(i, i + 75).map(name => ({ name })) }) });
      if (!res.ok) throw new Error('Scryfall error ' + res.status);
      const j = await res.json();
      (j.data || []).forEach(c => out.push(slim(c)));
      (j.not_found || []).forEach(n => missing.push(n.name));
    }
    return { cards: out, missing };
  }
  window.Scryfall = { search, named, collection, slim };
})();
