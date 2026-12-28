'use strict';
/* Entraînement : questions à révélation progressive et cartes mémoire, avec suivi enregistré. */
(() => {
  const S = window.SIA, { $, $$, esc, tex, texte, ligne, puces, etapes, acquis, note, encadre, badge, source, filtres, choix, passe, boutonSujet, SUJ, COMP, COURT } = S.ui;
  const MODES = { types: 'Questions types', annales: 'Annales', cartes: 'Cartes mémoire' };
  const ref = (s, n) => `<div class="src"><b>Source</b><div><p>${esc(s.titre)} ${s.annee} <a class="ref" href="#/annales/${s.id}/${n}">${s.q[n].partie}/Q${n}</a></p></div></div>`;
  let mode = 'types', file = [], pos = 0, vu = 0;

  /* Une fiche : { cle, theme, niveau, recto, pas: [[bouton, html], ...] } ; le HTML n'est construit qu'à l'affichage. */
  const PAQUETS = {
    types: () => S.banque.map(b => ({ cle: 'q:' + b.id, theme: b.theme, niveau: b.niveau, titre: b.titre, sujet: `${b.sujet}/${b.question}`,
      recto: () => texte(b.contexte) + encadre('reponse', texte(b.demande), 'Question') + ref(SUJ[b.sujet], b.question),
      pas: [['Indice', () => encadre('verif', texte(b.indice), 'Indice')], ['Méthode', () => encadre('methode', etapes(b.methode))],
        ['Rédaction modèle', () => encadre('jury', texte(b.redaction), 'Rédaction modèle 20/20') + encadre('reponse', texte(b.reponse)) + encadre('verif', texte(b.verification))]] })),
    annales: () => S.sujets.flatMap(s => s.questions.map(q => ({ cle: `q:${s.id}/${q.num}`, theme: q.themes[0], niveau: q.niveau === 'discriminante' ? 'Différenciant 18-20' : 'Très fréquent', titre: `${s.titre} ${s.annee}, question ${q.num}`, sujet: `${s.id}/${q.num}`,
      recto: () => texte(q.enonce) + ref(s, q.num),
      pas: [['Indice', () => encadre('verif', ligne(q.demarche[0]), 'Indice : par quoi commencer')], ['Méthode', () => encadre('methode', etapes(q.demarche))],
        ['Rédaction modèle', () => encadre('reponse', texte(q.reponse), s.fichier_corrige ? '' : `Réponse ${COMP}`) + encadre('jury', texte(q.redaction)) + encadre('piege', texte(q.piege)) + encadre('verif', texte(q.verification)) + (q.alerte ? encadre('alerte', texte(q.alerte)) : '')]] }))),
    cartes: () => [
      ...S.formulaire.map(f => ({ cle: 'f:' + f.id, theme: f.theme, niveau: f.niveau, titre: f.libelle, recto: () => '<p>Écris la formule, ses hypothèses et les unités.</p>',
        pas: [['Voir la réponse', () => encadre('formule', `<div class="eq">${tex(f.latex, true)}</div>`) + encadre('hypo', puces(f.hypotheses)) + encadre('piege', texte(f.piege)) + source(f)]] })),
      ...S.methodes.map(m => ({ cle: 'm:' + m.id, theme: m.theme, niveau: m.niveau, titre: m.libelle, recto: () => (m.quand ? texte(m.quand) : '') + '<p>Énonce les étapes dans l\'ordre.</p>',
        pas: [['Voir la réponse', () => encadre('methode', etapes(m.etapes)) + encadre('jury', texte(m.redaction)) + source(m)]] }))],
  };

  function dessiner(r) {
    const z = $('#carte', r), x = file[pos];
    if (!x) { S.lecteur.ferme(); z.innerHTML = '<p>Rien à travailler avec ces filtres. Élargis-les, ou bravo.</p>'; return; }
    const e = acquis[x.cle];
    z.innerHTML = `<p class="tag">${pos + 1} sur ${file.length}${e === 1 ? ', déjà maîtrisé' : e === -1 ? ', à revoir' : ''}</p><article class="carte"><header><h3>${ligne(x.titre)}</h3><span class="tag">${COURT[x.theme]}</span>${mode === 'annales' && x.niveau === 'Très fréquent' ? '' : badge(x.niveau)}</header>${x.recto()}${x.sujet ? boutonSujet(x.sujet) : ''}${x.pas.slice(0, vu).map(p => p[1]()).join('')}
      <div class="rang">${vu < x.pas.length ? `<button type="button" class="btn plein" data-pas>${x.pas[vu][0]}</button>` : `<button type="button" class="btn plein" data-note="1">Je savais faire</button><button type="button" class="btn" data-note="-1">À revoir</button>`}</div></article>
      <div class="rang"><button type="button" class="btn" data-va="-1"${pos ? '' : ' disabled'}>Précédente</button><button type="button" class="btn" data-va="1"${pos < file.length - 1 ? '' : ' disabled'}>Suivante</button><button type="button" class="btn" data-mele>Mélanger</button></div>`;
    S.lecteur.suit(x.sujet);
  }

  S.vues.entrainement = () => ({ html: `<h1>S'entraîner</h1><p class="intro">Cherche d'abord sur une feuille, puis révèle l'indice, la méthode et la rédaction.</p><div class="onglets">${Object.entries(MODES).map(([k, l]) => `<button type="button" class="btn" data-mode="${k}" aria-pressed="${k === mode}">${l}</button>`).join('')}</div>${filtres(['theme', 'niveau', 'etat'])}<div id="carte"></div>`,
    apres(r) {
      const refaire = () => { const f = choix(r); file = PAQUETS[mode]().filter(x => passe(x, f)); pos = vu = 0; dessiner(r); };
      const va = d => { pos = Math.max(0, Math.min(file.length - 1, pos + d)); vu = 0; dessiner(r); $('#carte', r).scrollIntoView({ block: 'nearest' }); };
      $('.filtres', r).addEventListener('change', refaire);
      $('.onglets', r).addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (!b) return; mode = b.dataset.mode; $$('[data-mode]', r).forEach(x => x.setAttribute('aria-pressed', x === b)); refaire(); });
      $('#carte', r).addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if ('pas' in b.dataset) { vu++; dessiner(r); $('#carte .btn.plein', r)?.focus({ preventScroll: true }); }
        else if (b.dataset.note) { note(file[pos].cle, +b.dataset.note); va(1); }
        else if (b.dataset.va) va(+b.dataset.va);
        else if ('mele' in b.dataset) { for (let i = file.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [file[i], file[j]] = [file[j], file[i]]; } pos = vu = 0; dessiner(r); }
      });
      refaire();
    } });
})();
