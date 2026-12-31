'use strict';
/* Noyau du site : texte et formules, progression enregistrée, composants, vues, routeur.
   search.js et quiz.js ajoutent leurs vues à SIA.vues et se servent de SIA.ui. */
(() => {
  const S = window.SIA, vues = S.vues = {};
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const COMP = '<span class="comp" title="Rappel hors annales, ou corrigé non officiel">[Complément]</span>';
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;

  /* ---------- texte : paragraphes, listes, gras, code, formules ---------- */
  /* Une ligne « A \qquad B » devient deux formules, pour que B passe dessous quand la place manque. Rien n'est coupé dans une accolade, un \left ou un \begin. */
  function morceaux(t) {
    const l = []; let prof = 0, d = 0;
    for (const m of t.matchAll(/\\(?:begin|left)(?![a-z])|\\(?:end|right)(?![a-z])|\\q?quad(?![a-z])|\\.|[{}]/g)) {
      if (/^(\{|\\begin|\\left)$/.test(m[0])) prof++; else if (/^(\}|\\end|\\right)$/.test(m[0])) prof--;
      else if (!prof && m[0].endsWith('quad')) { l.push(t.slice(d, m.index)); d = m.index + m[0].length; }
    }
    return [...l, t.slice(d)].filter(x => x.trim());
  }
  const rendu = (t, bloc) => katex.renderToString(t.replace(/(\d),(?=\d)/g, '$1{,}'), { displayMode: !!bloc, throwOnError: false, strict: false });
  const tex = (t, bloc) => bloc ? morceaux(t).map(x => rendu(x, true)).join('') : rendu(t);
  function texte(s) {
    const g = [], met = h => `\u0001${g.push(h) - 1}\u0001`;  // formules et code mis de côté pendant la mise en forme
    s = String(s ?? '')
      .replace(/```\w*\n([\s\S]*?)```/g, (_, c) => met(`<pre><code>${esc(c.trimEnd())}</code></pre>`))
      .replace(/`([^`\n]+)`/g, (_, c) => met(`<code>${esc(c)}</code>`))
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => met(`<div class="eq">${tex(t, true)}</div>`))
      .replace(/\$([^$]+)\$([,.;)]*)/g, (_, t, p) => met(tex(p ? `${t}\\mathclose{\\text{${p}}}` : t).replace(/<span class="katex-base">/g, '<i class="co">\u200b</i>$&').replace('<i class="co">\u200b</i>', '')));  // seuls endroits où une formule peut passer à la ligne
    s = esc(s).replace(/ ([%;:?!»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/([\d\u0001]) (?=(?:dB|rad|tr|m|mm|cm|km|s|ms|min|h|N|kN|MPa|Pa|bar|V|A|W|kW|Hz|kHz|kg|g|J|°C)(?![\wÀ-ÿ']))/g, '$1\u00a0').replace(/\u0001\d+\u0001(?:[,.;:)]+|[\u00a0\u202f][^\s\u0001<*]+)/g, '<span class="nb">$&</span>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[Complément\]/g, COMP);
    return s.split(/\n{2,}/).map(b => {
      let h = '', par = [], li = [], o = 'ul';
      const finP = () => { if (par.length) h += `<div class="p">${par.join(' ')}</div>`; par = []; };
      const finL = () => { if (li.length) h += `<${o}>${li.map(x => `<li>${x}</li>`).join('')}</${o}>`; li = []; };
      for (const l of b.split('\n')) {
        const m = l.match(/^\s*(-|\d+\.)\s+(.*)/);
        if (m) { finP(); o = m[1] === '-' ? 'ul' : 'ol'; li.push(m[2]); }
        else if (l.trim()) { finL(); par.push(l.trim()); }
      }
      finP(); finL(); return h;
    }).join('').replace(/\u0001(\d+)\u0001/g, (_, i) => g[i]);
  }
  const ligne = s => texte(s).replace(/^<div class="p">([\s\S]*)<\/div>$/, '$1');
  const puces = a => `<ul>${(a || []).map(x => `<li>${ligne(x)}</li>`).join('')}</ul>`;
  const etapes = a => `<ol>${(a || []).map(x => `<li>${ligne(x)}</li>`).join('')}</ol>`;
  /* La demande d'un énoncé : sa dernière phrase qui interroge ou qui porte un infinitif. Un point ne finit une phrase que devant un espace. */
  const DEMANDE = /\?\s*$|^\s*(?!Quatre )(?:(?:En|Puis|Y) )?[A-Za-zÀ-ÿ]+(?:er|ir|re)[ ,]|^\s*(?:À|Au|Avec|Dans|En|Par|Pour|Sans|Sur) .*, (?:en |puis )?[a-zà-ÿ]+(?:er|ir|re) /;
  function demande(s) {
    const g = [], p = s.replace(/\$\$?[^$]+\$\$?/g, m => `\u0002${g.push(m) - 1}\u0002`).replace(/:\s*\n+/g, ': ').split(/\n\n+/).flatMap(b => b.replace(/\n/g, ' ').match(/(?:[^.?]|[.?](?=\S))+[.?]?/g) || []);
    let i = p.findLastIndex(x => DEMANDE.test(x)); if (i < 0) i = p.length - 1;
    const seule = p[i].length > 26 || p[i].includes('\u0002');  // « Sont-elles respectées ? » ne dit rien sans la phrase d'avant
    return p.slice(seule ? i : Math.max(0, i - 1), i + 1).join(' ').trim().replace(/\u0002(\d+)\u0002/g, (_, i) => g[i].replace(/\$\$/g, '$'));
  }

  /* ---------- progression ---------- */
  const stock = {
    lit(k, d) { try { return JSON.parse(localStorage.getItem('sia.' + k)) ?? d; } catch { return d; } },
    ecrit(k, v) { try { localStorage.setItem('sia.' + k, JSON.stringify(v)); return true; } catch { return false; /* stockage bloqué : la session continue sans mémoire */ } },
    retire(k) { try { localStorage.removeItem('sia.' + k); } catch { /* stockage bloqué */ } },
    compte: () => stock.lit('comptes', []).find(c => c.cle === session),
    ouvre(cle) { session = cle; stock.ecrit('session', cle); charge(); },
  };
  let session = stock.lit('session', ''); if (!stock.compte()) session = '';
  const lit = (k, d) => stock.lit(session ? `u.${session}.${k}` : k, d), ecrit = (k, v) => { stock.ecrit(session ? `u.${session}.${k}` : k, v); S.change?.(); };
  const acquis = {}, coches = {};  // acquis : 1 maîtrisé, -1 à revoir
  function charge() { session = stock.lit('session', session); if (!stock.compte()) session = ''; for (const [o, k] of [[acquis, 'acquis'], [coches, 'coches']]) { Object.keys(o).forEach(x => delete o[x]); Object.assign(o, lit(k, {})); } }
  charge();
  function note(k, v) { if (v) acquis[k] = v; else delete acquis[k]; ecrit('acquis', acquis); avancement(); }
  const compte = p => Object.keys(acquis).filter(k => k.startsWith(p) && acquis[k] === 1).length;
  const boutonAcquis = k => `<button type="button" class="acquis" data-acquis="${k}" aria-pressed="${acquis[k] === 1}">${acquis[k] === 1 ? '✓ Maîtrisé' : 'Marquer comme maîtrisé'}</button>`;

  /* ---------- organisation : 13 thèmes numérotés, rangés en 4 familles ---------- */
  const FAMILLES = [['Système', ['systeme', 'sequentiel', 'numerique'], 'Décrire, commander, programmer.'], ['Mécanique', ['cinematique', 'liaisons', 'statique', 'dynamique', 'energetique', 'rdm'], 'Du paramétrage aux efforts, puis à la puissance.'], ['Asservissements', ['slci', 'correction'], 'Modéliser la boucle, puis la régler.'], ['Énergie', ['electrique', 'fluide'], 'Moteurs, hacheurs, vérins.']];
  const COURT = { systeme: 'Systèmes et SysML', sequentiel: 'Logique et états', numerique: 'Algorithmique', cinematique: 'Cinématique', liaisons: 'Liaisons', statique: 'Statique', dynamique: 'Dynamique', energetique: 'Énergétique', rdm: 'Solides déformables', slci: 'Systèmes asservis', correction: 'Correction', electrique: 'Machines électriques', fluide: 'Hydraulique et pneumatique' };
  const ORDRE = FAMILLES.flatMap(f => f[1]);
  const cleF = f => f.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase();
  const famille = t => FAMILLES.findIndex(f => f[1].includes(t));
  const repere = t => `<span class="rep f${famille(t) + 1}" aria-hidden="true">${ORDRE.indexOf(t) + 1}</span>`;
  const tagT = t => `<span class="tag">${COURT[t]}</span>`;

  /* Références courtes : 4.7 est la 7e formule du thème 4, M4.2 sa 2e méthode. Même ordre que dans les pages. */
  const freq = Object.fromEntries(S.frequences.notion.map(n => [n.id, n.questions]));
  const notionsDe = t => Object.entries(S.notions).filter(([, n]) => n.theme === t).sort(([a], [b]) => (freq[b] || 0) - (freq[a] || 0));
  const NUM = {}; ORDRE.forEach((t, i) => {
    notionsDe(t).flatMap(([k]) => S.formulaire.filter(f => f.notion === k)).forEach((f, j) => { NUM[f.id] = `${i + 1}.${j + 1}`; });
    S.methodes.filter(m => m.theme === t).forEach((m, j) => { NUM[m.id] = `M${i + 1}.${j + 1}`; });
  });
  const num = id => `<span class="n-ref">${NUM[id]}</span>`;

  /* ---------- composants ---------- */
  const parId = l => Object.fromEntries(l.map(x => [x.id, x]));
  const SUJ = parId(S.sujets), FOR = parId(S.formulaire), MET = parId(S.methodes), NOTI = parId(S.frequences.notion);
  S.sujets.forEach(s => { s.q = Object.fromEntries(s.questions.map(q => [q.num, q])); });
  const NIV = { 'Socle indispensable': ['n1', 'Socle'], 'Très fréquent': ['n2', 'Fréquent'], 'Différenciant 18-20': ['n3', '18-20'], 'Pas encore classé': null };
  const badge = n => NIV[n] ? `<span class="niv ${NIV[n][0]}" title="${n}">${NIV[n][1]}</span>` : '';
  const ENC = { formule: 'Formule', hypo: 'Hypothèses obligatoires', methode: 'Méthode', jury: 'Rédaction jury', piege: 'Piège', verif: 'Vérification rapide', reponse: 'Réponse', alerte: 'Attention', cours: "L'essentiel" };
  const encadre = (type, contenu, titre) => `<section class="enc ${type}"><h4>${titre || ENC[type]}</h4><div>${contenu}</div></section>`;
  const nu = (html, type = '') => `<div class="enc nu ${type}"><div>${html}</div></div>`;  // sans étiquette : le titre juste au-dessus dit déjà ce que c'est
  const plus = (titre, html) => `<details class="plus"><summary>${titre}</summary>${html}</details>`;
  const fil = (...l) => `<nav class="fil" aria-label="Fil d'Ariane">${l.map(([h, t]) => `<a href="#/${h}">${t}</a>`).join('')}</nav>`;
  const rangee = (href, debut, titre, desc, fin) => `<a class="rangee" href="#/${href}">${debut}<span class="r-t"><b>${titre}</b>${desc ? `<small>${desc}</small>` : ''}</span><span class="r-f">${fin || ''}</span></a>`;
  const refQ = (id, n) => `<a class="ref" href="#/annales/${id}/${n}">${SUJ[id].q[n] ? SUJ[id].q[n].partie + '/' : ''}Q${n}</a>`;
  const refs = (l, titre) => { const h = l.map(s => `<p><a class="ref-s" href="#/annales/${s.sujet}">${esc(SUJ[s.sujet].titre)} ${SUJ[s.sujet].annee}</a> ${s.questions.map(n => refQ(s.sujet, n)).join(' ')}</p>`).join('');
    return l.length > 2 ? `<details class="src pli"><summary><b>${titre}</b><span>${l.length} sujets, ${pl(l.reduce((n, s) => n + s.questions.length, 0), 'question')}</span></summary><div>${h}</div></details>` : `<div class="src"><b>${titre}</b><div>${h}</div></div>`; };
  const duCours = s => `<div class="src"><b>Source</b><div><p><a class="ref-s" href="#/sources">Cours de PT</a> ${esc(s)}</p></div></div>`;
  const source = it => it.sources?.length ? refs(it.sources, 'Source') : it.cours ? duCours(it.cours) : `<div class="src"><b>Source</b><div><p>${COMP} Rappel de cours, absent des questions déjà analysées.</p></div></div>`;
  const lienF = id => FOR[id] ? `<li><a href="#/cours/${FOR[id].theme}/f-${id}">${num(id)}${ligne(FOR[id].libelle)}</a></li>` : '';
  const lienM = id => MET[id] ? `<li><a href="#/methodes/${id}">${num(id)}${ligne(MET[id].libelle)}</a></li>` : '';
  const figure = d => `<figure class="sch" id="s-${d.id}">${d.svg()}<figcaption><b>${d.titre}</b>${texte(d.legende)}</figcaption></figure>`;

  const varsF = f => `<dl class="vars">${f.variables.map(v => `<div><dt>${tex(v[0])}</dt><dd>${ligne(v[1])}${v[2] ? ` <span class="unite">${ligne(v[2])}</span>` : ''}</dd></div>`).join('')}</dl>${f.formes ? texte(f.formes) : ''}${f.conventions ? texte(f.conventions) : ''}`;
  const suiteF = f => `${encadre('hypo', puces(f.hypotheses))}${plus(f.verif ? 'Piège et vérification' : 'Piège', encadre('piege', texte(f.piege)) + (f.verif ? encadre('verif', texte(f.verif)) : ''))}${source(f)}`;
  const ligneFormule = f => `<details class="carte ligne-f${acquis['f:' + f.id] === 1 ? ' su' : ''}" id="f-${f.id}" data-f="${f.id}"><summary><h3>${num(f.id)}${ligne(f.libelle)}</h3>${badge(f.niveau)}<div class="eq">${tex(f.latex, true)}</div></summary><div class="corps"></div></details>`;
  const carteFormule = f => `<article class="carte formulaire" id="f-${f.id}"><header><h3>${num(f.id)}${ligne(f.libelle)}</h3>${badge(f.niveau)}${boutonAcquis('f:' + f.id)}</header>
    ${nu(`<div class="eq">${tex(f.latex, true)}</div>${varsF(f)}`, 'formule')}
    ${suiteF(f)}</article>`;
  const carteMethode = (m, ouvert) => `<details class="carte" id="${m.id}"${ouvert ? ' open' : ''}><summary><h3>${num(m.id)}${ligne(m.libelle)}</h3>${badge(m.niveau)}</summary><div class="corps">
    ${m.quand ? encadre('cours', texte(m.quand), 'Quand') : ''}${encadre('methode', etapes(m.etapes), 'Étapes')}${encadre('jury', texte(m.redaction))}${m.controle ? encadre('verif', texte(m.controle)) : ''}${source(m)}${boutonAcquis('m:' + m.id)}</div></details>`;
  const cartePiege = p => `<article class="carte" id="${p.id}"><header><h3>${ligne(p.libelle)}</h3></header>
    ${encadre('piege ' + p.gravite, texte(p.erreur), { fatal: 'Piège fatal', majeur: 'Piège majeur', mineur: 'Piège mineur' }[p.gravite])}${encadre('jury', texte(p.parade), 'Le bon réflexe')}${source(p)}</article>`;
  const tableau = t => `<div class="defile"><h3>${esc(t.titre)} ${t.cours ? '' : COMP}</h3><table><thead><tr>${t.colonnes.map(c => `<th>${ligne(c)}</th>`).join('')}</tr></thead><tbody>${t.lignes.map(l => `<tr>${l.map(c => `<td>${ligne(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${t.note ? `<p class="note">${ligne(t.note)}</p>` : ''}${t.cours ? duCours(t.cours) : ''}</div>`;
  const lecon = l => l ? `<details class="carte lecon"><summary><h3>Cours détaillé</h3></summary><div class="corps">${texte(l.texte)}${l.source ? duCours(l.source) : `<div class="src"><b>Source</b><div><p>${COMP} Cours rédigé pour ce site.</p></div></div>`}</div></details>` : '';
  /* Range une liste de cartes sous le titre de leur thème. */
  const parTheme = (l, carte, vide) => ORDRE.map(t => { const x = l.filter(y => y.theme === t); return x.length ? `<section class="groupe"><h2>${repere(t)}<a href="#/cours/${t}">${COURT[t]}</a></h2>${x.map(carte).join('')}</section>` : ''; }).join('') || `<p>${vide}</p>`;

  const carteQuestion = (s, q) => `<details class="carte question${{ 1: ' su', '-1': ' revoir' }[acquis[`q:${s.id}/${q.num}`]] || ''}" id="q${q.num}" data-q="${s.id}/${q.num}"><summary><b class="num"><span class="cache">Question </span>${q.num}</b><span class="dem">${ligne(demande(q.enonce))}</span>${q.alerte ? '<span class="tag alerte" title="Erreur ou doute signalé">⚠<span class="cache"> Erreur ou doute signalé</span></span>' : ''}${q.niveau === 'discriminante' ? '<span class="niv n3" title="Question discriminante">16-20</span>' : ''}</summary><div class="corps"></div></details>`;
  const boutonSujet = k => `<button type="button" class="btn lire" data-lire="${k}">Voir le sujet</button>`;
  const corpsQuestion = (s, q) => `${demande(q.enonce) === q.enonce.trim() ? '' : `<div class="enonce">${texte(q.enonce)}</div>`}${boutonSujet(`${s.id}/${q.num}`)}${encadre('reponse', texte(q.reponse), s.fichier_corrige ? '' : `Réponse ${COMP}`)}${q.alerte ? encadre('alerte', texte(q.alerte)) : ''}
    ${plus('Démarche pas à pas', nu(etapes(q.demarche)))}${plus('Rédaction modèle', nu(texte(q.redaction)))}${plus('Piège et vérification', encadre('piege', texte(q.piege)) + encadre('verif', texte(q.verification)))}
    <div class="src"><b>Source</b><div><p>${esc(s.titre)} ${s.annee}, partie ${q.partie}, question ${q.num}. Sujet p. ${q.page_sujet}${q.page_corrige ? `, corrigé UPSTI p. ${q.page_corrige}` : ', corrigé non officiel'}.</p></div></div>
    ${q.formules.some(f => FOR[f]) || q.methodes.some(m => MET[m]) ? `<div class="src"><b>À revoir</b><ul class="liens">${q.formules.map(lienF).join('')}${q.methodes.map(lienM).join('')}</ul></div>` : ''}
    <div class="suite">${boutonAcquis(`q:${s.id}/${q.num}`)}<span>${s.q[q.num - 1] ? `<a href="#/annales/${s.id}/${q.num - 1}">← Question ${q.num - 1}</a>` : ''}${s.q[+q.num + 1] ? `<a href="#/annales/${s.id}/${+q.num + 1}">Question ${+q.num + 1} →</a>` : ''}</span></div>`;
  function remplir(d) {
    const c = $('.corps', d); if (c.firstChild) return;
    if (d.dataset.f) { const f = FOR[d.dataset.f]; c.innerHTML = `${varsF(f)}${suiteF(f)}<div class="suite">${boutonAcquis('f:' + f.id)}<a href="#/cours/${f.theme}/f-${f.id}">Voir dans le cours</a></div>`; return; }
    const [i, n] = d.dataset.q.split('/'); c.innerHTML = corpsQuestion(SUJ[i], SUJ[i].q[n]);
  }

  /* ---------- filtres communs ---------- */
  const OPT = {
    theme: ['Thème', () => ORDRE.map(t => [t, COURT[t]])], niveau: ['Priorité', () => Object.keys(NIV).filter(n => S.meta.partiel || n !== 'Pas encore classé').map(n => [n, n])],
    type: ['Contenu', () => ['Formule', 'Méthode', 'Piège', 'Notion', 'Question type', "Question d'annale", 'Sujet', 'Schéma', 'Notation'].map(x => [x, x])],
    gravite: ['Gravité', () => [['fatal', 'Fatal'], ['majeur', 'Majeur'], ['mineur', 'Mineur']]], etat: ['Progression', () => [['non', 'Non maîtrisé'], ['revoir', 'À revoir']]],
  };
  const filtres = noms => `<form class="filtres">${noms.map(n => `<label>${OPT[n][0]}<select name="${n}"><option value="">Tout</option>${OPT[n][1]().map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>`).join('')}</form>`;
  const choix = r => Object.fromEntries(new FormData($('.filtres', r)));
  const passe = (x, f) => ['theme', 'niveau', 'type', 'gravite'].every(c => !f[c] || x[c] === f[c]) && (!f.etat || (f.etat === 'non' ? acquis[x.cle] !== 1 : acquis[x.cle] === -1));

  /* ---------- vues ---------- */
  const DUREE = 300;  // 5 h, pages de garde 2020 à 2026
  const nbQ = (s, t) => s.questions.filter(q => q.themes[0] === t).length;
  const jauge = (n, t) => `<span class="jauge" role="img" aria-label="${n} sur ${t}"><i style="width:${100 * n / t}%"></i></span>`;

  vues[''] = () => {
    const dernier = lit('dernier', {}), etendue = f => { const l = S.sujets.map(f); return `${Math.min(...l)} à ${Math.max(...l)}`; };
    const m = S.meta, max = Math.max(...S.sujets.flatMap(s => ORDRE.map(t => nbQ(s, t))));
    const cellule = (s, t) => { const n = nbQ(s, t), r = n / max, x = Math.round(r <= .5 ? 10 + 60 * r : 76 + 24 * r); return `<td>${n ? `<a class="${x >= 60 ? 'inv' : ''}" style="background:color-mix(in srgb, var(--rampe) ${x}%, var(--surface))" href="#/annales/${s.id}/${t}" title="${esc(COURT[t])}, ${s.annee} : ${pl(n, 'question')}">${n}</a>` : '<span>·</span>'}</td>`; };
    const suivi = [['Formules', compte('f:'), S.formulaire.length, 'formules'], ['Méthodes', compte('m:'), S.methodes.length, 'methodes'], ['Questions', compte('q:'), m.questions + S.banque.length, 'entrainement']];
    return `${m.partiel ? `<p class="ruban">Version provisoire : ${m.questions} questions corrigées sur ${m.questions_total}, ${m.relues} relues. <a href="#/sources">En savoir plus</a></p>` : ''}
    <section class="hero">${S.vingt()}<h1>Vise 20 en SI A.</h1><p class="intro">Le cours, les méthodes et les annales de la Banque PT, de ${m.annees[0]} à ${m.annees[1]}.</p>
      <p class="actions"><a class="btn plein" href="#/entrainement">S'entraîner</a>${dernier.h ? `<a class="lien reprendre" href="${esc(dernier.h)}">Reprendre : ${esc(dernier.t)}</a>` : '<a class="lien" href="#/annales">Voir les annales</a>'}</p></section>
    <section class="tuiles">${FAMILLES.map(([f, l, d], k) => `<article class="tuile"><h2><a href="#/famille/${cleF(f)}">${f}.</a></h2><p>${d}</p><ul>${l.map(t => `<li><a class="lien" href="#/cours/${t}">${COURT[t]}</a></li>`).join('')}</ul>${S.forme(k)}</article>`).join('')}</section>
    <section class="bande"><h2>L'épreuve en quatre chiffres.</h2><dl class="chiffres">${[['5 h', "d'épreuve"], [etendue(s => s.total_questions), 'questions'], [`${etendue(s => Math.round(DUREE / s.total_questions))} min`, 'par question'], [etendue(s => s.pages_sujet), "pages d'énoncé"]].map(([a, b]) => `<div><dt>${b}</dt><dd>${a}</dd></div>`).join('')}</dl><p class="note">Sans calculatrice ni document. Source : sujets ${m.annees[0]} à ${m.annees[1]}. Le temps par question est une moyenne.</p></section>
    <section class="bande"><h2>Ce qui tombe, année par année.</h2><p class="intro">Le nombre de questions par thème. Touche une case pour les ouvrir.</p>
    <div class="defile volet"><table class="matrice"><thead><tr><th><span class="cache">Thème</span></th>${S.sujets.map(s => `<th scope="col"><a href="#/annales/${s.id}" aria-label="${s.annee}"><span class="mot">20</span>${s.annee % 100}</a></th>`).join('')}<th scope="col">Total</th></tr></thead>
    ${FAMILLES.map(([f, l]) => `<tbody><tr class="fam"><th colspan="${S.sujets.length + 2}" scope="rowgroup">${f}</th></tr>${l.map(t => `<tr><th scope="row"><a href="#/cours/${t}">${repere(t)}${COURT[t]}</a></th>${S.sujets.map(s => cellule(s, t)).join('')}<td class="tot"><span>${S.sujets.reduce((n, s) => n + nbQ(s, t), 0)}</span></td></tr>`).join('')}</tbody>`).join('')}
    <tfoot><tr><th scope="row">Corrigées</th>${S.sujets.map(s => `<td><span>${s.questions.length}/${s.total_questions}</span></td>`).join('')}<td class="tot"><span>${m.questions}</span></td></tr></tfoot></table></div></section>
    <div class="deux"><section class="volet"><h2>Les plus tombées</h2><ol class="top">${S.frequences.notion.slice(0, 10).map(n => `<li><a href="#/cours/${n.theme}/${n.id}">${esc(n.libelle)}</a><span aria-label="${n.questions} questions">${n.questions}</span></li>`).join('')}</ol></section>
    <section class="volet"><h2>Ta progression</h2>${suivi.map(([l, n, t, h]) => `<a class="suivi" href="#/${h}"><span>${l}</span><span>${n} sur ${t}</span>${jauge(n, t)}</a>`).join('')}<p class="note"><a href="#/profil">Voir le détail dans ton profil</a></p></section></div>`;
  };

  const ligneTheme = t => { const x = S.formulaire.filter(y => y.theme === t), a = x.filter(y => acquis['f:' + y.id] === 1).length; return rangee('cours/' + t, repere(t), COURT[t], COURT[t] === S.themes[t] ? '' : S.themes[t], a ? `${a} sur ${x.length} maîtrisées` : x.length ? pl(x.length, 'formule') : pl(Object.values(S.notions).filter(n => n.theme === t).length, 'notion')); };
  vues.famille = cle => {
    const k = FAMILLES.findIndex(([f]) => cleF(f) === cle); if (k < 0) return vues.introuvable();
    const [f, l, d] = FAMILLES[k];
    return `${fil(['cours', 'Cours'])}<div class="entete">${S.forme(k)}<h1>${f}</h1></div><p class="intro">${d}</p>
      ${l.map(t => `<section class="groupe">${ligneTheme(t)}<ul class="puces">${notionsDe(t).map(([c, n]) => `<li><a href="#/cours/${t}/${c}">${n.libelle}</a></li>`).join('')}</ul></section>`).join('')}`;
  };
  vues.cours = (theme, cible) => {
    if (!theme) return `<h1>Cours</h1><p class="intro">Treize thèmes. Dans chacun : l'essentiel, les formules avec leurs hypothèses et leurs unités, les pièges, et les questions où ça tombe.</p>
      <div class="familles">${FAMILLES.map(([f, l], k) => `<section class="groupe"><h2>${S.forme(k)}${f}</h2>${l.map(ligneTheme).join('')}</section>`).join('')}</div>
      <section class="groupe" style="margin-top:14px"><h2>À garder sous la main</h2>${rangee('schemas', '', 'Schémas', 'Les figures à savoir redessiner', pl(S.schemas.length, 'schéma'))}${rangee('glossaire', '', 'Notations et unités', 'Symboles, conventions, conversions, valeurs sans calculatrice')}</section>`;
    if (!S.themes[theme]) return vues.introuvable();
    const notions = notionsDe(theme), methodes = S.methodes.filter(m => m.theme === theme), nq = S.sujets.map(s => nbQ(s, theme)), pieges = S.pieges.filter(p => p.theme === theme);
    const i = ORDRE.indexOf(theme), voisin = (j, mot) => ORDRE[j] ? rangee('cours/' + ORDRE[j], repere(ORDRE[j]), COURT[ORDRE[j]], mot) : '<span></span>';
    return { cible, html: `${fil(['cours', 'Cours'])}<div class="entete">${S.forme(famille(theme))}<h1>${repere(theme)}${COURT[theme]}</h1></div><div class="intro">${texte(S.cours.themes[theme])}</div>
      <p class="bilan">${pl(S.formulaire.filter(f => f.theme === theme).length, 'formule')}, ${pl(methodes.length, 'méthode')}, ${pl(pieges.length, 'piège')}. Thème principal de ${pl(nq.reduce((a, b) => a + b, 0), 'question')}, dans ${pl(nq.filter(Boolean).length, 'sujet')}.</p>
      <div class="livre"><details class="sommaire"${matchMedia('(min-width: 1001px)').matches ? ' open' : ''}><summary>Dans ce thème</summary><ul>${notions.map(([k, n]) => `<li><a href="#/cours/${theme}/${k}">${n.libelle}</a></li>`).join('')}<li><a href="#/cours/${theme}/recettes">Méthodes du thème</a></li>${pieges.length ? `<li><a href="#/cours/${theme}/pieges">Pièges du thème</a></li>` : ''}</ul></details>
      <div>${notions.map(([k, n]) => { const o = NOTI[k]; return `<section class="notion" id="${k}"><h2>${n.libelle}${o ? badge(o.niveau) : ''}</h2>${encadre('cours', texte(S.cours.notions[k]), `L'essentiel ${COMP}`)}${lecon(S.cours.lecons[k])}${o ? refs(o.sources, 'Tombé dans') : ''}
        ${S.schemas.filter(d => d.notion === k).map(figure).join('')}${S.formulaire.filter(f => f.notion === k).map(carteFormule).join('')}${S.tableaux.filter(t => t.notion === k).map(tableau).join('')}</section>`; }).join('')}
      <section class="notion" id="recettes"><h2>Méthodes du thème</h2><ul class="liens">${methodes.map(m => lienM(m.id)).join('')}</ul></section>
      ${pieges.length ? `<section class="notion" id="pieges"><h2>Pièges du thème</h2>${pieges.map(cartePiege).join('')}</section>` : ''}
      <div class="voisins">${voisin(i - 1, 'Thème précédent')}${voisin(i + 1, 'Thème suivant')}</div></div></div>`,
      apres(r) { const vus = new IntersectionObserver(l => l.filter(e => e.isIntersecting).forEach(e => $$('.sommaire a', r).forEach(a => { if (a.hash.endsWith('/' + e.target.id)) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); })), { rootMargin: '-15% 0px -75%' }); $$('.notion', r).forEach(n => vus.observe(n)); } };
  };

  vues.formules = cible => ({ cible: cible && 'f-' + cible, html: `<h1>Formules</h1><p class="intro">Les ${S.formulaire.length} formules du site. Touche une ligne pour les unités, les hypothèses et le piège.</p>${filtres(['theme', 'niveau', 'etat'])}<div id="liste"></div>`,
    apres(r) { const maj = () => { const c = choix(r), ordre = Object.fromEntries(ORDRE.flatMap(t => notionsDe(t).map(([k]) => k)).map((k, i) => [k, i])); $('#liste', r).innerHTML = parTheme(S.formulaire.filter(f => passe({ ...f, cle: 'f:' + f.id }, c)).sort((a, b) => ordre[a.notion] - ordre[b.notion]), ligneFormule, 'Aucune formule pour ces filtres.'); }; $('.filtres', r).addEventListener('change', maj); maj(); } });
  vues.methodes = cible => ({ cible, html: `<h1>Méthodes</h1><p class="intro">Une recette par type de question : les étapes, la phrase à écrire, le contrôle.</p>${filtres(['theme', 'niveau', 'etat'])}<div id="liste"></div>`,
    apres(r) { const f = $('.filtres', r), maj = () => { const c = choix(r); $('#liste', r).innerHTML = parTheme(S.methodes.filter(m => passe({ ...m, cle: 'm:' + m.id }, c)), m => carteMethode(m, m.id === cible), 'Aucune méthode pour ces filtres.'); }; f.addEventListener('change', maj); maj(); } });

  vues.pieges = () => ({ html: `<h1>Pièges et rédaction</h1><p class="intro">Ce qui sépare une copie moyenne d'une excellente copie.</p>
      <section class="groupe">${encadre('hypo', puces(S.checklists.rendu.filter(x => x.source.startsWith('Page')).map(x => x.texte)) + `<p class="note">Source : ${esc(S.checklists.rendu[0].source)}</p>`, 'Ce que le concours exige')}</section>
      ${filtres(['theme', 'gravite'])}<div id="liste"></div><h2>La phrase qui rapporte les points</h2><div id="phrases" class="groupe"></div>`,
    apres(r) { const maj = () => { const c = choix(r), m = S.methodes.filter(x => !c.theme || x.theme === c.theme);
        $('#liste', r).innerHTML = parTheme(S.pieges.filter(p => passe(p, c)), cartePiege, 'Aucun piège relevé pour ces filtres dans les sujets déjà analysés.');
        $('#phrases', r).innerHTML = ORDRE.map(t => { const x = m.filter(y => y.theme === t); return x.length ? `<details class="carte"><summary>${repere(t)}<h3>${COURT[t]}</h3><span class="tag">${pl(x.length, 'phrase')}</span></summary><div class="corps">${x.map(y => encadre('jury', texte(y.redaction), `<a href="#/methodes/${y.id}">${ligne(y.libelle)}</a>`)).join('')}</div></details>` : ''; }).join(''); };
      $('.filtres', r).addEventListener('change', maj); maj(); } });

  const etatSujet = s => s.etat === 'complet' ? 'Complet' : s.questions.length ? 'En cours' : 'À venir';
  vues.annales = (id, cible) => {
    if (!id) return `<h1>Annales</h1><p class="intro">Choisis une année. Chaque question a sa réponse, sa démarche et sa rédaction modèle.</p><section class="groupe">${[...S.sujets].reverse().map(s => rangee('annales/' + s.id, `<span class="an">${s.annee}</span>`, esc(s.titre), esc(s.systeme) + (s.fichier_corrige ? '' : '. Corrigé non officiel'), ((n) => `${s.questions.length} sur ${s.total_questions}${n ? `<br>${pl(n, 'réussie')}` : ''}`)(compte(`q:${s.id}/`)))).join('')}</section>`;
    const s = SUJ[id]; if (!s) return vues.introuvable();
    const n = {}, theme = S.themes[cible] ? cible : ''; s.questions.forEach(q => q.notions.forEach(k => { n[k] = (n[k] || 0) + 1; }));
    const carte = Object.entries(n).sort((a, b) => b[1] - a[1]), parties = s.parties.length ? s.parties : [...new Set(s.questions.map(q => q.partie))].map(p => ({ id: p, titre: `Partie ${p}` }));
    const parts = ORDRE.map(t => [t, nbQ(s, t)]).filter(x => x[1]);
    const bloc = (t, h) => `<details class="carte"><summary><h3>${t}</h3></summary><div class="corps">${h}</div></details>`;
    return { cible: theme || !cible ? '' : 'q' + cible, html: `${fil(['annales', 'Annales'])}<h1>${esc(s.titre)}</h1><p class="intro">${s.annee}. ${esc(s.systeme)}.</p>
      <p class="bilan">${s.questions.length < s.total_questions ? `${s.questions.length} questions corrigées sur ${s.total_questions}` : `${s.total_questions} questions`} en ${DUREE / 60} h, soit environ ${Math.round(DUREE / s.total_questions)} min chacune. ${s.pages_sujet} pages d'énoncé.${s.fichier_corrige ? ' Réponses reformulées depuis le corrigé UPSTI.' : ''}</p>
      ${parts.length ? `<div class="parts" aria-hidden="true">${parts.map(([t, x]) => `<a tabindex="-1" style="flex:${x}" class="f${famille(t) + 1}" href="#/annales/${id}/${t}" title="${esc(COURT[t])} : ${pl(x, 'question')}"${t === theme ? ' aria-current="true"' : ''}>${ORDRE.indexOf(t) + 1}</a>`).join('')}</div><ul class="puces" style="margin-bottom:2rem">${parts.map(([t, x]) => `<li><a href="#/annales/${id}/${t}"${t === theme ? ' aria-current="true"' : ''}><b>${ORDRE.indexOf(t) + 1}</b>${COURT[t]} × ${x}</a></li>`).join('')}</ul>` : ''}
      ${s.fichier_corrige ? '' : `<p class="avis">${COMP} Il n'existe pas de corrigé dans le dossier de départ : les réponses ont été rédigées par une IA (Claude) et ne sont pas officielles.</p>`}${s.questions.length ? '' : "<p>Ce sujet n'est pas encore analysé.</p>"}
      ${s.questions.length ? '<section class="groupe">' : ''}${s.fonction_globale ? bloc('Le système et ses hypothèses', encadre('cours', texte(s.fonction_globale), 'Fonction globale') + encadre('cours', texte(s.contexte) + puces(s.chaines), 'Description') + encadre('hypo', puces(s.hypotheses), "Hypothèses de l'énoncé")) + bloc('Difficultés et stratégie', texte(s.difficultes) + encadre('jury', puces(s.conseils), 'Conseils')) : ''}
      ${carte.length ? bloc('Notions abordées', `<ul class="puces">${carte.map(([k, x]) => `<li><a href="#/cours/${S.notions[k].theme}/${k}">${S.notions[k].libelle}${x > 1 ? ` × ${x}` : ''}</a></li>`).join('')}</ul>`) : ''}
      ${s.schemas.length ? bloc('Schémas à savoir refaire', s.schemas.map(x => encadre('cours', texte(x.description) + `<p>${x.questions.map(y => refQ(s.id, y)).join(' ')}</p>`, ligne(x.titre))).join('')) : ''}
      ${s.jury.length ? bloc(`Ce que le jury a relevé ${COMP}`, s.jury.map(j => encadre('jury', texte(j.constat + ' ' + j.conseil), j.questions.map(x => 'Q' + x).join(', ') || 'Toute la copie')).join('')) : ''}
      ${s.questions.length ? '</section>' : ''}${theme ? `<p class="avis"><b>${COURT[theme]}</b> seulement. <a href="#/annales/${id}">Tout afficher</a></p>` : ''}
      ${parties.map(p => { const q = s.questions.filter(x => x.partie === p.id && (!theme || x.themes.includes(theme))); return q.length ? `<section class="groupe"><h2>${/^Partie/.test(p.titre) ? '' : `Partie ${p.id}. `}${ligne(p.titre)}${p.duree ? `<span class="tag">${esc(p.duree)}</span>` : ''}</h2>${q.map(x => carteQuestion(s, x)).join('')}</section>` : ''; }).join('')}` };
  };

  vues.checklist = () => { const bloc = (k, t, d) => { const l = S.checklists[k], g = [...new Set(l.map(x => x.groupe))]; return `<h2>${t}<span class="tag" data-compte="${k}"></span></h2><p class="intro">${d}</p>${g.map(x => `<section class="groupe"><h3>${x}</h3>${l.map((y, i) => y.groupe !== x ? '' : `<label class="coche"><input type="checkbox" data-coche="${k}:${i}"${coches[`${k}:${i}`] ? ' checked' : ''}><span class="t">${texte(y.texte)}<small>${y.source === '[Complément]' ? COMP : `Source : ${esc(y.source)}`}</small></span></label>`).join('')}</section>`).join('')}`; };
    return { html: `<h1>Jour J</h1>${bloc('rendu', 'Avant de rendre la copie', 'Les dix dernières minutes, dans cet ordre.')}${bloc('revisions', 'Révisions finales', 'À valider dans les semaines qui précèdent le concours.')}<p style="text-align:center"><button type="button" class="btn" data-raz>Tout décocher</button></p>`, apres: compteCoches }; };
  function compteCoches() { $$('[data-compte]').forEach(e => { const c = $$(`[data-coche^="${e.dataset.compte}:"]`); e.textContent = `${c.filter(x => x.checked).length} sur ${c.length}`; }); }

  vues.schemas = cible => ({ cible: cible && 's-' + cible, html: `${fil(['cours', 'Cours'])}<h1>Schémas</h1><p class="intro">Les figures à savoir redessiner de mémoire. Les courbes sont calculées.</p>${S.schemas.map(figure).join('')}` });
  const table = (tete, l) => `<div class="defile"><table><thead><tr>${tete.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(x => `<tr>${x.map(y => `<td>${y}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  vues.glossaire = () => { const g = S.glossaire;
    return `${fil(['cours', 'Cours'])}<h1>Notations et unités</h1><p class="intro">${COMP} Les notations communes à tout le site.</p><h2>Conventions</h2><section class="groupe">${g.conventions.map(([a, b]) => encadre('cours', texte(b), ligne(a))).join('')}</section><h2>Notations</h2>${table(['Symbole', 'Sens', 'Unité', 'Thème'], g.notations.map(n => [tex(n[1]), ligne(n[2]), ligne(n[3]), COURT[n[0]] || '']))}<h2>Conversions</h2>${table(['Grandeur', 'De', 'Vers', 'Opération', 'Exemple'], g.conversions.map(c => [ligne(c[0]), ligne(c[1]), ligne(c[2]), tex(c[3]), ligne(c[4])]))}<h2>Valeurs à connaître sans calculatrice</h2>${table(['Sujet', 'Valeurs'], g.valeurs.map(v => [ligne(v[0]), ligne(v[1])]))}`; };
  vues.sources = () => `<h1>Sources et fiabilité</h1><p class="intro">D'où vient chaque élément, et jusqu'où lui faire confiance.</p>
    <h2>Lire une référence</h2><section class="groupe">${encadre('cours', '<p>La question 30 de la partie IV. Touche la référence pour ouvrir la question. Les pages du sujet et du corrigé sont données en bas de chaque question.</p>', 'IV/Q30')}${encadre('cours', '<p>Une formule : thème 4, formule 7. Une méthode porte un M devant : M4.2. Ces numéros marchent aussi dans la recherche.</p>', '4.7')}${encadre('cours', "<p>Rappel ajouté hors annales, ou réponse sans corrigé officiel.</p>", COMP)}${encadre('cours', "<p>Erreur ou doute relevé dans l'énoncé ou le corrigé. L'explication est dans la question.</p>", '⚠')}${encadre('cours', `<p>Socle : tombé dans au moins ${S.meta.partiel ? S.meta.sujets : 4} sujets sur ${S.meta.sujets}. Fréquent : ${S.meta.partiel ? '1 sujet' : '2 ou 3 sujets'}. 18-20 : question difficile, qui départage.${S.meta.partiel ? ` Calcul provisoire, sur ${S.meta.sujets} sujets complets.` : ''}</p>`, 'Priorités')}</section>
    <h2>Les documents</h2>${table(['Année', 'Sujet', 'Énoncé', 'Corrigé', 'Fiche'], [...S.sujets].reverse().map(s => [s.annee, `<a href="#/annales/${s.id}">${esc(s.titre)}</a>`, `Banque PT, ${s.pages_sujet} pages`, s.fichier_corrige ? `UPSTI, ${s.pages_corrige} pages` : 'Aucun, réponses non officielles', `${etatSujet(s)}, ${s.questions.length} sur ${s.total_questions}`]))}
    ${encadre('cours', `<p>Les blocs « Cours détaillé » marqués <b>Cours de PT</b> reformulent quatre documents de C. Bellier (PTET), « Analyser et modéliser les mécanismes » (séquence 2), « Dimensionner et concevoir les guidages » (séquence 3), « Poutres droites » (séquence 4), sous licence <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.fr">CC BY-NC-SA</a>, et le cours de dynamique. Ces blocs suivent la même licence. Des démonstrations et des exemples ont été ajoutés ; ceux qui ne viennent pas du cours portent ${COMP}.</p>`, 'Les cours')}
    <h2>À savoir</h2><section class="groupe">${puces([...(S.meta.partiel ? [`${S.meta.relues} questions sur ${S.meta.questions_total} ont été refaites et contrôlées par un second lecteur. La relecture continue.`] : []), 'Les fiches sont rédigées par une IA (Claude) à partir des documents ci-dessus. Vérifie dans le corrigé en cas de doute.', 'Les énoncés et les corrigés sont reformulés. Le lecteur montre des extraits des sujets de la Banque PT ; les corrigés de l\'UPSTI ne sont pas reproduits.', "Ce site n'est affilié ni à la Banque PT ni à l'UPSTI."])}</section>`;
  vues.introuvable = () => '<h1>Page introuvable</h1><p>Ce lien ne mène à rien. <a href="#/">Revenir à l\'accueil</a>.</p>';

  /* ---------- routeur et événements ---------- */
  const MENU = [['cours', 'Cours'], ['formules', 'Formules'], ['methodes', 'Méthodes'], ['pieges', 'Pièges'], ['annales', 'Annales'], ['entrainement', "S'entraîner"], ['checklist', 'Jour J']], PARENT = { famille: 'cours', schemas: 'cours', glossaire: 'cours' };
  const nav = $('#nav'), main = $('#contenu'), TITRE = document.title;
  function avancement() { const e = $('.avance'); if (e) { const n = compte('f:'); e.textContent = `${n} ${n > 1 ? 'formules maîtrisées' : 'formule maîtrisée'} sur ${S.formulaire.length}`; } }
  function route() {
    if (location.hash && !location.hash.startsWith('#/')) return;
    const [nom = '', ...args] = decodeURIComponent(location.hash.slice(2)).split('/'), v = (Object.hasOwn(vues, nom) ? vues[nom] : vues.introuvable)(...args), r = typeof v === 'string' ? { html: v } : v;
    nav.innerHTML = MENU.map(([k, l]) => `<a href="#/${k}"${k === (PARENT[nom] || nom) ? ' aria-current="page"' : ''}>${l}</a>`).join('');
    const moi = stock.compte(), pr = $('#profil'); pr.innerHTML = moi ? `<b>${esc([...moi.nom][0].toUpperCase())}</b>` : PERSONNE; pr.setAttribute('aria-label', moi ? `Profil de ${moi.nom}` : 'Ton profil, se connecter'); pr.toggleAttribute('aria-current', nom === 'profil');
    S.lecteur.ferme(); avancement(); main.innerHTML = r.html; main.dataset.vue = nom || 'accueil'; r.apres?.(main);
    document.title = nom ? `${($('h1', main)?.textContent || '').replace(/^\d+/, '')} | SI A Banque PT` : TITRE;
    if ((nom === 'cours' && S.themes[args[0]]) || (nom === 'annales' && SUJ[args[0]])) ecrit('dernier', { h: location.hash, t: document.title.split(' | ')[0] });
    const c = r.cible && document.getElementById(r.cible);
    if (c) { if (c.tagName === 'DETAILS') { c.open = true; if (c.dataset.q || c.dataset.f) remplir(c); if (c.dataset.q) S.lecteur.auto(c.dataset.q); } c.classList.add('cible'); c.scrollIntoView(); } else scrollTo(0, 0);
    if (nom !== 'recherche') { $('#q').value = ''; main.focus({ preventScroll: true }); }
  }
  /* L'avancée vient de changer ailleurs : autre appareil ou autre onglet. */
  function rafraichir() {
    charge(); avancement();
    if (/^(accueil|profil)$/.test(main.dataset.vue) && !document.activeElement?.closest('form')) { const y = scrollY; route(); scrollTo(0, y); return; }
    $$('[data-acquis]', main).forEach(b => { b.outerHTML = boutonAcquis(b.dataset.acquis); }); $$('[data-coche]').forEach(c => { c.checked = !!coches[c.dataset.coche]; }); compteCoches();
  }
  const PERSONNE = '<svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true"><circle cx="10" cy="6.6" r="3.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.4 17.2c.7-3.4 3.3-5 6.6-5s5.9 1.6 6.6 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const LUNE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>', SOLEIL = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const mode = t => { document.documentElement.dataset.theme = t; $('#theme').innerHTML = t === 'dark' ? SOLEIL : LUNE; };

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-acquis]');
    if (a) { const k = a.dataset.acquis; note(k, acquis[k] === 1 ? 0 : 1); const d = a.closest('[data-q], [data-f]'); a.outerHTML = boutonAcquis(k); if (d) { d.classList.remove('revoir'); d.classList.toggle('su', acquis[k] === 1); } $(`[data-acquis="${k}"]`)?.focus(); }
    else if (e.target.closest('#theme')) { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; mode(t); try { localStorage.setItem('sia.theme', t); } catch { /* stockage bloqué */ } }
    else if (e.target.closest('[data-raz]')) { Object.keys(coches).forEach(k => delete coches[k]); ecrit('coches', coches); $$('[data-coche]').forEach(c => { c.checked = false; }); compteCoches(); }
  });
  document.addEventListener('change', e => { const k = e.target.dataset?.coche; if (k) { if (e.target.checked) coches[k] = 1; else delete coches[k]; ecrit('coches', coches); compteCoches(); } });
  document.addEventListener('toggle', e => { if (e.target.open && (e.target.dataset?.q || e.target.dataset?.f)) remplir(e.target); }, true);
  document.addEventListener('submit', e => e.preventDefault());
  document.addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); } });

  S.ui = { $, $$, esc, tex, texte, ligne, puces, etapes, demande, acquis, note, encadre, badge, source, filtres, choix, passe, boutonSujet, SUJ, COMP, COURT, NUM, num, pl, coches, stock, jauge, rangee, repere, lienF, lienM, route, rafraichir, ORDRE };
  addEventListener('hashchange', route);
  addEventListener('DOMContentLoaded', () => { mode(document.documentElement.dataset.theme); $('.maj').textContent = new Date(S.meta.maj + 'T12:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); route(); });
})();
