// creditsPage.js — parts.html: every part with its maker, its source and the licence.

import '../style.css';
import { keepOffline } from '../ui/keepOffline.js';
import { PARTS, SIZED_CHOICES, SOURCES } from './catalogue.js';

const make = (tag, more, ...children) => {
  const element = Object.assign(document.createElement(tag), more);
  element.append(...children);
  return element;
};
const link = (href, text) => make('a', { href, textContent: text });

document.getElementById('sources').append(...Object.values(SOURCES).map(({ name, link: href, licence, licenceLink }) => (href
  ? make('li', {}, link(href, name), ', licence ', link(licenceLink, licence)) : make('li', {}, `${name}: free to use with this project`))));

const row = (id, name, by, from, product) => make('tr', {},
  make('td', {}, make('img', { src: `./library/${id}.webp`, alt: '', loading: 'lazy', width: 52, height: 52 })),
  make('td', { textContent: name }), make('td', { textContent: by ?? '' }),
  make('td', { textContent: `${SOURCES[from].name}${product ? `, product ${product}` : ''}` }));

document.getElementById('list').append(
  ...PARTS.map((p) => row(p.id, p.name, p.by, p.from, p.product)),
  ...Object.entries(SIZED_CHOICES).map(([kind, { name }]) => row(kind, `${name}, all sizes`, null, 'own')),
);
keepOffline();
