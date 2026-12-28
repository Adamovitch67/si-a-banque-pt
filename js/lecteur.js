'use strict';
/* Lecteur du sujet : pour une question, les seuls passages utiles des pages d'origine (data/extraits.js, images dans sujets/).
   À droite de la page sur ordinateur, en plein écran sur téléphone. */
(() => {
  const S = window.SIA, { $, $$, esc, SUJ } = S.ui, PARTIES = { c: 'Contexte', q: 'La question', f: 'Figures et données', r: 'Document réponse' };
  const petit = matchMedia('(max-width: 1000px)'), L = document.createElement('dialog'); let cle = '', zoom = 1;
  L.id = 'lecteur'; L.setAttribute('aria-labelledby', 'lecteur-titre'); document.body.append(L);

  /* Une zone [genre, page, haut, bas, gauche, droite] en millièmes : la page entière est posée derrière une fenêtre à la taille de la zone. */
  function fenetre(id, [genre, page, h, b, g, d], entiere) {
    const r = page.endsWith('r') ? 1 / S.extraits[id].ratio : S.extraits[id].ratio, large = entiere ? 100 : Math.min(100, (d - g) / (page.endsWith('r') ? 4 : 9.2));
    if (entiere) [h, b, g, d] = [0, 1000, 0, 1000];
    return `<div class="zone" style="width:${large}%;aspect-ratio:${(d - g) * r}/${b - h}"><img loading="lazy" alt="Page ${parseInt(page)} du sujet${entiere ? '' : ', extrait'}" src="sujets/${id}/${page}.jpg" style="width:${1e5 / (d - g)}%;aspect-ratio:${r};left:${-100 * g / (d - g)}%;top:${-100 * h / (b - h)}%"></div>`;
  }
  /* La question cliquée reste sous les yeux quand la colonne de texte change de largeur. */
  function sansSaut(f) { const e = document.getElementById('q' + cle.split('/')[1]), y = e?.getBoundingClientRect().top; f(); if (e) scrollBy({ top: e.getBoundingClientRect().top - y, behavior: 'instant' }); }
  const boutons = () => $$('[data-lire]').forEach(b => { b.hidden = L.open && !petit.matches && b.dataset.lire === cle; });

  function montre(k) {
    const [id, n] = k.split('/'), zones = S.extraits[id]?.q[n]; if (!zones) return ferme();
    cle = k; let avant = '';
    L.innerHTML = `<header><h2 id="lecteur-titre">Question ${n}<span>${esc(SUJ[id].titre)} ${SUJ[id].annee}</span></h2><button type="button" data-zoom="-0.5" aria-label="Réduire">−</button><button type="button" data-zoom="0.5" aria-label="Agrandir">+</button><button type="button" data-ferme aria-label="Fermer le sujet">×</button></header>
      <div class="pages" tabindex="0" role="region" aria-label="Extraits du sujet"><div style="width:${zoom * 100}%">${zones.map((z, i) => { const t = z[0] === avant ? '' : `<h3>${PARTIES[avant = z[0]]}</h3>`; return `${t}<figure class="${z[0]}">${fenetre(id, z)}<button type="button" data-entiere="${i}" aria-pressed="false">Page ${parseInt(z[1])} entière</button></figure>`; }).join('')}</div></div>`;
    if (!L.open) { if (petit.matches) L.showModal(); else sansSaut(() => { L.open = true; document.documentElement.classList.add('lecture'); }); }  // pas de show() : le clavier reste sur la question
    boutons();
  }
  function ferme() { if (!L.open) return; L.close(); sansSaut(() => document.documentElement.classList.remove('lecture')); boutons(); }

  L.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('ferme' in b.dataset) { const k = cle; ferme(); if (document.activeElement === document.body) $(`[data-lire="${k}"]`)?.focus({ preventScroll: true }); }
    else if (b.dataset.zoom) { const p = $('.pages', L), z = Math.min(3, Math.max(1, zoom + +b.dataset.zoom)); p.firstChild.style.width = `${z * 100}%`; p.scrollTop *= z / zoom; zoom = z; }
    else { const [id, n] = cle.split('/'), z = S.extraits[id].q[n][b.dataset.entiere], tout = b.getAttribute('aria-pressed') === 'false'; b.setAttribute('aria-pressed', tout); b.textContent = tout ? "Revenir à l'extrait" : `Page ${parseInt(z[1])} entière`; b.previousElementSibling.outerHTML = fenetre(id, z, tout); b.parentElement.scrollIntoView({ block: 'nearest' }); }
  });
  document.addEventListener('click', e => { const b = e.target.closest('[data-lire]'); if (b) montre(b.dataset.lire); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') ferme(); });
  document.addEventListener('toggle', e => { const k = e.target.dataset?.q; if (!k || petit.matches) return; if (e.target.open) { if (k !== cle || !L.open) montre(k); } else if (k === cle) ferme(); }, true);

  S.lecteur = { montre, ferme, suit: k => { if (L.open) { if (k) montre(k); else ferme(); } }, auto: k => { if (!petit.matches) montre(k); } };
})();
