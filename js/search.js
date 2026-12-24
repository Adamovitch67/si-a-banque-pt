'use strict';
/* Recherche instantanée sur tout le contenu, avec filtres combinables. */
(() => {
  const S = window.SIA, { $, ligne, demande, badge, COURT, filtres, choix, passe, SUJ, NUM, num, pl } = S.ui;
  const plat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const annees = it => (it.sources || []).map(s => `${SUJ[s.sujet].annee} ${SUJ[s.sujet].titre}`).join(' ');
  let index, montre = 40;

  function construire() {
    const L = [], a = (type, titre, corps, theme, niveau, href, cle) => L.push({ id: cle?.slice(2), type, titre, theme, niveau, href, cle, t: plat(titre), c: plat([titre, corps, S.themes[theme] || ''].flat(3).join(' ')) });
    S.formulaire.forEach(f => a('Formule', f.libelle, [NUM[f.id], f.latex, f.variables, f.hypotheses, f.piege, annees(f)], f.theme, f.niveau, `#/cours/${f.theme}/f-${f.id}`, 'f:' + f.id));
    S.methodes.forEach(m => a('Méthode', m.libelle, [NUM[m.id], m.quand || '', m.etapes, m.redaction, annees(m)], m.theme, m.niveau, `#/methodes/${m.id}`, 'm:' + m.id));
    S.pieges.forEach(p => a('Piège', p.libelle, [p.erreur, p.parade, annees(p)], p.theme, p.niveau, `#/cours/${p.theme}/${p.id}`));
    const freq = Object.fromEntries(S.frequences.notion.map(n => [n.id, n]));
    Object.entries(S.notions).forEach(([k, n]) => a('Notion', n.libelle, [S.cours.notions[k], S.cours.lecons[k]?.texte || '', freq[k] ? annees(freq[k]) : ''], n.theme, freq[k]?.niveau, `#/cours/${n.theme}/${k}`));
    S.banque.forEach(b => a('Question type', b.titre, [b.contexte, b.demande, SUJ[b.sujet].titre, SUJ[b.sujet].annee], b.theme, b.niveau, `#/annales/${b.sujet}/${b.question}`, 'q:' + b.id));
    S.sujets.forEach(s => { a('Sujet', `${s.titre} ${s.annee}`, [s.systeme, s.contexte || ''], '', undefined, `#/annales/${s.id}`);
      s.questions.forEach(q => a("Question d'annale", demande(q.enonce), [q.enonce, q.reponse, s.titre, s.annee, 'q' + q.num], q.themes[0], q.niveau === 'discriminante' ? 'Différenciant 18-20' : undefined, `#/annales/${s.id}/${q.num}`)); });
    S.schemas.forEach(d => a('Schéma', d.titre, d.legende, d.theme, undefined, `#/schemas/${d.id}`));
    S.glossaire.notations.forEach(n => a('Notation', `$${n[1]}$ : ${n[2]}`, n[3], n[0], undefined, '#/glossaire'));
    return L;
  }

  /* Surligne les mots cherchés, sans tenir compte des accents ; les formules sont laissées intactes. */
  function surligne(z, mots) {
    const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT, n => n.parentElement.closest('.katex, small, button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT), file = [];
    while (w.nextNode()) file.push(w.currentNode);
    for (const n of file) {
      const t = n.data.split('').map(c => plat(c)[0] || c).join(''), [i, m] = mots.map(x => [t.indexOf(x), x]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0] || b[1].length - a[1].length)[0] || [];
      if (!m) continue;
      const r = n.splitText(i); file.push(r.splitText(m.length)); const k = document.createElement('mark'); r.replaceWith(k); k.append(r);
    }
  }

  function afficher() {
    const r = $('#contenu'), z = $('#resultats', r); if (!z) return;
    index ||= construire();
    const mots = plat($('#q').value).split(/\s+/).filter(Boolean), f = choix(r);
    const l = index.filter(x => passe(x, f) && mots.every(m => x.c.includes(m)))
      .map(x => [mots.filter(m => x.t.includes(m)).length * 2 + (['Formule', 'Notion', 'Méthode', 'Sujet'].includes(x.type) ? 1 : 0), x]).sort((a, b) => b[0] - a[0]);
    $('#total', r).textContent = `${pl(l.length, 'résultat')}${mots.length ? '' : '. Tape un mot, ou choisis un filtre.'}`;
    z.innerHTML = l.slice(0, montre).map(([, x]) => `<li><a href="${x.href}">${NUM[x.id] ? num(x.id) : ''}${ligne(x.titre)}<small>${x.type}${x.theme ? ', ' + COURT[x.theme] : ''} ${x.niveau ? badge(x.niveau) : ''}</small></a></li>`).join('') + (l.length > montre ? '<li><button type="button" class="btn" id="plus" style="margin:.8rem 0">Afficher la suite</button></li>' : '');
    surligne(z, mots);
  }

  S.vues.recherche = () => ({ html: `<h1>Recherche</h1>${filtres(['type', 'theme', 'niveau'])}<p class="intro" id="total" aria-live="polite"></p><ul class="resultats" id="resultats"></ul>`,
    apres(r) { montre = 40; $('.filtres', r).addEventListener('change', () => { montre = 40; afficher(); }); $('#resultats', r).addEventListener('click', e => { if (e.target.id === 'plus') { montre += 60; afficher(); } }); afficher(); } });

  $('#q').addEventListener('input', () => { montre = 40; if (location.hash !== '#/recherche') location.hash = '#/recherche'; else afficher(); });
  $('#q').closest('form').addEventListener('submit', () => { location.hash = '#/recherche'; });
})();
