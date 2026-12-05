export const norm = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/[\s\-_:·.,!?'"“”‘’()\[\]<>《》〈〉/]+/g, '');
