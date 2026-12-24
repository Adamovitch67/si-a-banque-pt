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
  const tex = (t, bloc) => katex.renderToString(t.replace(/(\d),(?=\d)/g, '$1{,}'), { displayMode: !!bloc, throwOnError: false, strict: false });
  function texte(s) {
    const g = [], met = h => `\u0001${g.push(h) - 1}\u0001`;  // formules et code mis de côté pendant la mise en forme
    s = String(s ?? '')
      .replace(/```\w*\n([\s\S]*?)```/g, (_, c) => met(`<pre><code>${esc(c.trimEnd())}</code></pre>`))
      .replace(/`([^`\n]+)`/g, (_, c) => met(`<code>${esc(c)}</code>`))
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => met(`<div class="eq">${tex(t, true)}</div>`))
      .replace(/\$([^$]+)\$/g, (_, t) => met(tex(t)));
    s = esc(s).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\[Complément\]/g, COMP);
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
  /* La demande d'un énoncé : sa dernière phrase, sans couper une formule. */
  function demande(s) {
    const g = [], p = s.replace(/\$\$?[^$]+\$\$?/g, m => `\u0002${g.push(m) - 1}\u0002`).replace(/\n+/g, ' ').match(/[^.?]+[.?]?/g) || [s];
    return (p.filter(x => x.trim().length > 24).pop() || p[p.length - 1]).trim().replace(/\u0002(\d+)\u0002/g, (_, i) => g[i].replace(/\$\$/g, '$'));
  }

  /* ---------- progression ---------- */
  const lit = (k, d) => { try { return JSON.parse(localStorage.getItem('sia.' + k)) ?? d; } catch { return d; } };
  const ecrit = (k, v) => { try { localStorage.setItem('sia.' + k, JSON.stringify(v)); } catch { /* stockage bloqué : la session continue sans mémoire */ } };
  const acquis = lit('acquis', {}), coches = lit('coches', {});  // acquis : 1 maîtrisé, -1 à revoir
  function note(k, v) { if (v) acquis[k] = v; else delete acquis[k]; ecrit('acquis', acquis); avancement(); }
  const compte = p => Object.keys(acquis).filter(k => k.startsWith(p) && acquis[k] === 1).length;
  const boutonAcquis = k => `<button type="button" class="acquis" data-acquis="${k}" aria-pressed="${acquis[k] === 1}">${acquis[k] === 1 ? '✓ Maîtrisé' : 'Marquer comme maîtrisé'}</button>`;

  /* ---------- composants ---------- */
  const parId = l => Object.fromEntries(l.map(x => [x.id, x]));
  const SUJ = parId(S.sujets), FOR = parId(S.formulaire), MET = parId(S.methodes), NOTI = parId(S.frequences.notion);
  S.sujets.forEach(s => { s.q = Object.fromEntries(s.questions.map(q => [q.num, q])); });
  const NIV = { 'Socle indispensable': ['n1', 'Socle'], 'Très fréquent': ['n2', 'Fréquent'], 'Différenciant 18-20': ['n3', '18-20'], 'Pas encore classé': ['n0', 'À classer'] };
  const badge = n => `<span class="niv ${NIV[n][0]}" title="${n}">${NIV[n][1]}</span>`;
  const ENC = { formule: 'Formule', hypo: 'Hypothèses obligatoires', methode: 'Méthode', jury: 'Rédaction jury (points bonus)', piege: 'Piège', verif: 'Vérification rapide', reponse: 'Réponse', alerte: 'Attention', cours: "L'essentiel" };
  const encadre = (type, contenu, titre) => `<section class="enc ${type}"><h4>${titre || ENC[type]}</h4>${contenu}</section>`;
  const refQ = (id, n) => `<a href="#/annales/${id}/${n}">${SUJ[id].q[n] ? SUJ[id].q[n].partie + '/' : ''}Q${n}</a>`;
  const source = it => it.sources?.length
    ? `<p class="src">[Source : ${it.sources.map(s => `${esc(SUJ[s.sujet].titre)} ${SUJ[s.sujet].annee}, ${s.questions.map(n => refQ(s.sujet, n)).join(', ')}`).join(' ; ')}]</p>`
    : `<p class="src">${COMP} Rappel de cours, absent des questions déjà analysées.</p>`;
  const lienF = id => FOR[id] ? `<li><a href="#/cours/${FOR[id].theme}/f-${id}">${ligne(FOR[id].libelle)}</a></li>` : '';
  const lienM = id => MET[id] ? `<li><a href="#/methodes/${id}">${ligne(MET[id].libelle)}</a></li>` : '';
  const figure = d => `<figure class="sch" id="s-${d.id}">${d.svg()}<figcaption><b>${d.titre}</b>${texte(d.legende)}</figcaption></figure>`;

  const carteFormule = f => `<article class="carte" id="f-${f.id}"><header><h3>${ligne(f.libelle)}</h3>${badge(f.niveau)}${boutonAcquis('f:' + f.id)}</header>
    ${encadre('formule', `<div class="eq">${tex(f.latex, true)}</div><dl class="vars">${f.variables.map(v => `<div><dt>${tex(v[0])}</dt><dd>${ligne(v[1])}${v[2] ? ` <span class="unite">${ligne(v[2])}</span>` : ''}</dd></div>`).join('')}</dl>${f.formes ? texte(f.formes) : ''}${f.conventions ? texte(f.conventions) : ''}`)}
    ${encadre('hypo', puces(f.hypotheses))}${encadre('piege', texte(f.piege))}${f.verif ? encadre('verif', texte(f.verif)) : ''}${source(f)}</article>`;
  const carteMethode = (m, ouvert) => `<details class="carte" id="${m.id}"${ouvert ? ' open' : ''}><summary><h3>${ligne(m.libelle)}</h3><span class="tag">${S.themes[m.theme]}</span>${badge(m.niveau)}</summary><div class="corps">
    ${m.quand ? texte('**Quand.** ' + m.quand) : ''}${encadre('methode', etapes(m.etapes))}${encadre('jury', texte(m.redaction))}${m.controle ? encadre('verif', texte(m.controle)) : ''}${source(m)}<p>${boutonAcquis('m:' + m.id)}</p></div></details>`;
  const cartePiege = p => `<article class="carte" id="${p.id}"><header><h3>${ligne(p.libelle)}</h3><span class="tag">${S.themes[p.theme]}</span></header>
    ${encadre('piege', texte(p.erreur), { fatal: 'Piège fatal', majeur: 'Piège majeur', mineur: 'Piège mineur' }[p.gravite])}${encadre('jury', texte(p.parade), 'Le réflexe qui sauve les points')}${source(p)}</article>`;
  const tableau = t => `<div class="pan defile"><h3>${esc(t.titre)} ${COMP}</h3><table><thead><tr>${t.colonnes.map(c => `<th>${ligne(c)}</th>`).join('')}</tr></thead><tbody>${t.lignes.map(l => `<tr>${l.map(c => `<td>${ligne(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>${t.note ? `<p class="src">${ligne(t.note)}</p>` : ''}</div>`;

  const carteQuestion = (s, q) => `<details class="carte question" id="q${q.num}" data-q="${s.id}/${q.num}"><summary><b class="num">Q${q.num}</b><span class="dem">${ligne(demande(q.enonce))}</span>${q.alerte ? '<span class="tag" title="Erreur ou doute signalé">⚠ alerte</span>' : ''}<span class="niv ${q.niveau === 'discriminante' ? 'n3' : 'n2'}">${q.niveau === 'discriminante' ? '16-20' : 'Classique'}</span></summary><div class="corps"></div></details>`;
  const corpsQuestion = (s, q) => `${texte(q.enonce)}${encadre('reponse', texte(q.reponse), s.fichier_corrige ? '' : `Réponse ${COMP}`)}${encadre('methode', etapes(q.demarche), 'Démarche')}${encadre('jury', texte(q.redaction))}${encadre('piege', texte(q.piege))}${encadre('verif', texte(q.verification))}${q.alerte ? encadre('alerte', texte(q.alerte), s.fichier_corrige ? "Attention au corrigé ou à l'énoncé" : "Attention à l'énoncé") : ''}
    <ul class="puces">${q.formules.map(lienF).join('')}${q.methodes.map(lienM).join('')}</ul><p class="src">[Source : ${esc(s.titre)} ${s.annee}, ${q.partie}/Q${q.num}, sujet p. ${q.page_sujet}${q.page_corrige ? `, corrigé UPSTI p. ${q.page_corrige}` : ', corrigé non officiel'}]</p>`;
  function remplir(d) {
    const c = $('.corps', d); if (!d.dataset.q || c.firstChild) return;
    const [i, n] = d.dataset.q.split('/'); c.innerHTML = corpsQuestion(SUJ[i], SUJ[i].q[n]);
  }

  /* ---------- filtres communs ---------- */
  const OPT = {
    theme: ['Thème', () => Object.entries(S.themes)], niveau: ['Priorité', () => Object.keys(NIV).filter(n => S.meta.partiel || n !== 'Pas encore classé').map(n => [n, n])],
    type: ['Contenu', () => ['Formule', 'Méthode', 'Piège', 'Notion', 'Question type', "Question d'annale", 'Sujet', 'Schéma', 'Notation'].map(x => [x, x])],
    gravite: ['Gravité', () => [['fatal', 'Fatal'], ['majeur', 'Majeur'], ['mineur', 'Mineur']]], etat: ['Progression', () => [['non', 'Non maîtrisé'], ['revoir', 'À revoir']]],
  };
  const filtres = noms => `<form class="filtres">${noms.map(n => `<label>${OPT[n][0]}<select name="${n}"><option value="">Tout</option>${OPT[n][1]().map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>`).join('')}</form>`;
  const choix = r => Object.fromEntries(new FormData($('.filtres', r)));
  const passe = (x, f) => ['theme', 'niveau', 'type', 'gravite'].every(c => !f[c] || x[c] === f[c]) && (!f.etat || (f.etat === 'non' ? acquis[x.cle] !== 1 : acquis[x.cle] === -1));

  /* ---------- vues ---------- */
  const bandeau = () => S.meta.partiel ? `<div class="bandeau" role="note"><b aria-hidden="true">⚠</b><div><b>Version provisoire.</b> ${S.meta.sujets} sujets sur ${S.meta.sujets_total} sont analysés en entier, et ${S.meta.questions} questions sur ${S.meta.questions_total} sont corrigées ici. Les fiches n'ont pas encore été relues par un second lecteur. Les priorités sont calculées sur ${S.meta.sujets} sujets seulement.</div></div>` : '';
  const nbQ = (s, t) => s.questions.filter(q => q.themes[0] === t).length;

  vues[''] = () => {
    const m = S.meta, notions = S.frequences.notion.slice(0, 10), maxN = Math.max(...notions.map(n => n.questions));
    const max = Math.max(...S.sujets.flatMap(s => Object.keys(S.themes).map(t => nbQ(s, t))));
    const suivi = [['Formules maîtrisées', compte('f:'), S.formulaire.length, '#/cours'], ['Méthodes maîtrisées', compte('m:'), S.methodes.length, '#/methodes'], ['Questions réussies', compte('q:'), m.questions + S.banque.length, '#/entrainement']];
    return `<h1>Réviser SI A, Banque PT</h1><p class="intro">Tout vient des sujets de ${m.annees[0]} à ${m.annees[1]} et des corrigés du dossier. Chaque élément cite sa question d'origine. Ce qui est ajouté porte la mention ${COMP}.</p>${bandeau()}
    <div class="tuiles">${[[`${m.sujets}/${m.sujets_total}`, 'sujets complets', 'annales'], [m.questions, 'questions corrigées', 'annales'], [m.formules, 'formules', 'cours'], [m.methodes, 'méthodes', 'methodes'], [m.pieges, 'pièges', 'pieges'], [m.questions_types, 'questions types', 'entrainement'], [S.schemas.length, 'schémas', 'schemas']].map(([n, l, h]) => `<a class="tuile" href="#/${h}"><b>${n}</b><span>${l}</span></a>`).join('')}</div>
    <h2>Ta progression</h2><div class="deux">${suivi.map(([l, n, t, h]) => `<a class="tuile" href="${h}"><span>${l}</span><b>${n} <small class="tag">sur ${t}</small></b><div class="jauge" role="img" aria-label="${n} sur ${t}"><i style="width:${100 * n / t}%"></i></div></a>`).join('')}</div>
    <h2>Les notions les plus tombées</h2><p class="intro">Nombre de questions où la notion apparaît, dans les ${m.questions} questions déjà corrigées.</p>
    <ul class="barres">${notions.map(n => `<li><a class="lib" href="#/cours/${n.theme}/${n.id}">${esc(n.libelle)}</a><span class="b"><i style="width:${78 * n.questions / maxN}%"></i>${n.questions}</span></li>`).join('')}</ul>
    <h2>Thèmes et annales</h2><p class="intro">Nombre de questions dont c'est le thème principal. Une case ouvre le sujet, filtré sur ce thème.</p>
    <div class="defile"><table class="matrice"><thead><tr><th>Thème</th>${S.sujets.map(s => `<th scope="col"><a href="#/annales/${s.id}">${s.annee}</a><span class="cours-etat">${s.etat === 'complet' ? 'complet' : s.questions.length ? `${s.questions.length}/${s.total_questions}` : 'à venir'}</span></th>`).join('')}</tr></thead>
    <tbody>${Object.entries(S.themes).map(([t, l]) => `<tr><th scope="row"><a href="#/cours/${t}">${l}</a></th>${S.sujets.map(s => { const n = nbQ(s, t), x = Math.round(14 + 86 * n / max); return `<td>${n ? `<a class="${x >= 85 ? 'inv' : ''}" style="background:color-mix(in srgb, var(--rampe) ${x}%, var(--surface))" href="#/annales/${s.id}/${t}" title="${esc(l)}, ${s.annee} : ${pl(n, 'question')}">${n}</a>` : '<span>·</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  };

  vues.cours = (theme, cible) => {
    if (!theme) return `<h1>Cours et formulaire</h1><p class="intro">Treize thèmes. Dans chacun : l'essentiel du cours, les formules avec leurs hypothèses et leurs unités, les pièges et les questions où ça tombe.</p>${bandeau()}<div class="deux">${Object.entries(S.themes).map(([t, l]) => {
      const f = S.formulaire.filter(x => x.theme === t), a = f.filter(x => acquis['f:' + x.id] === 1).length;
      return `<a class="tuile" href="#/cours/${t}"><h3>${l}</h3><span>${pl(f.length, 'formule')}, ${a} maîtrisée${a > 1 ? 's' : ''}</span><div class="jauge"><i style="width:${100 * a / f.length}%"></i></div></a>`; }).join('')}</div>`;
    if (!S.themes[theme]) return vues.introuvable();
    const notions = Object.entries(S.notions).filter(([, n]) => n.theme === theme).sort(([a], [b]) => (NOTI[b]?.questions || 0) - (NOTI[a]?.questions || 0)), pieges = S.pieges.filter(p => p.theme === theme);
    return { cible, html: `<h1>${S.themes[theme]}</h1><div class="intro">${texte(S.cours.themes[theme])}</div><ul class="puces">${notions.map(([k, n]) => `<li><a href="#/cours/${theme}/${k}">${n.libelle}</a></li>`).join('')}</ul>
      ${notions.map(([k, n]) => { const o = NOTI[k]; return `<section id="${k}" style="scroll-margin-top:76px"><h2>${n.libelle} ${o ? badge(o.niveau) : ''}</h2>${encadre('cours', texte(S.cours.notions[k]), `L'essentiel ${COMP}`)}
        ${o ? `<p class="src">Tombé dans : ${o.sources.map(s => `${SUJ[s.sujet].annee} (${s.questions.map(q => refQ(s.sujet, q)).join(', ')})`).join(' ; ')}</p>` : ''}
        ${S.schemas.filter(d => d.notion === k).map(figure).join('')}${S.formulaire.filter(f => f.notion === k).map(carteFormule).join('')}${S.tableaux.filter(t => t.notion === k).map(tableau).join('')}</section>`; }).join('')}
      ${pieges.length ? `<h2>Pièges du thème</h2>${pieges.map(cartePiege).join('')}` : ''}` };
  };

  vues.methodes = cible => ({ cible, html: `<h1>Méthodes types</h1><p class="intro">Une recette par type de question : les étapes, la phrase à écrire, le contrôle.</p>${filtres(['theme', 'niveau', 'etat'])}<div id="liste"></div>`,
    apres(r) { const f = $('.filtres', r), maj = () => { const c = choix(r), l = S.methodes.filter(m => passe({ ...m, cle: 'm:' + m.id }, c)); $('#liste', r).innerHTML = l.map(m => carteMethode(m, m.id === cible)).join('') || '<p>Aucune méthode pour ces filtres.</p>'; }; f.addEventListener('change', maj); maj(); } });

  vues.pieges = () => ({ html: `<h1>Pièges et rédaction 20/20</h1><p class="intro">Ce qui sépare une copie moyenne d'une excellente copie : les fautes relevées dans les corrigés, puis la phrase modèle de chaque méthode.</p>
      <h2>Ce que le concours exige</h2><div class="pan">${puces(S.checklists.rendu.filter(x => x.source.startsWith('Page')).map(x => x.texte))}<p class="src">[Source : ${esc(S.checklists.rendu[0].source)}]</p></div>
      <h2>Les pièges</h2>${filtres(['theme', 'gravite'])}<div id="liste"></div><h2>La phrase qui rapporte les points</h2><div id="phrases"></div>`,
    apres(r) { const maj = () => { const c = choix(r), l = S.pieges.filter(p => passe(p, c)), m = S.methodes.filter(x => !c.theme || x.theme === c.theme);
        $('#liste', r).innerHTML = l.map(cartePiege).join('') || '<p>Aucun piège relevé pour ces filtres dans les sujets déjà analysés.</p>';
        $('#phrases', r).innerHTML = Object.entries(S.themes).map(([t, lib]) => { const x = m.filter(y => y.theme === t); return x.length ? `<details class="carte"><summary><h3>${lib}</h3><span class="tag">${pl(x.length, 'phrase')}</span></summary><div class="corps">${x.map(y => encadre('jury', texte(y.redaction), `<a href="#/methodes/${y.id}">${ligne(y.libelle)}</a>`)).join('')}</div></details>` : ''; }).join(''); };
      $('.filtres', r).addEventListener('change', maj); maj(); } });

  vues.annales = (id, cible) => {
    if (!id) return `<h1>Annales décortiquées</h1><p class="intro">Le système étudié, la carte des notions, les difficultés et chaque question corrigée.</p>${bandeau()}<div class="deux">${[...S.sujets].reverse().map(s => `<a class="tuile" href="#/annales/${s.id}"><h3>${esc(s.titre)} ${s.annee}</h3><span>${esc(s.systeme)}<br>${s.etat === 'complet' ? pl(s.questions.length, 'question') : s.questions.length ? `en cours, ${s.questions.length} questions sur ${s.total_questions}` : 'à venir'}${s.fichier_corrige ? '' : ', corrigé non officiel'}</span></a>`).join('')}</div>`;
    const s = SUJ[id]; if (!s) return vues.introuvable();
    const n = {}, theme = S.themes[cible] ? cible : ''; s.questions.forEach(q => q.notions.forEach(k => { n[k] = (n[k] || 0) + 1; }));
    const carte = Object.entries(n).sort((a, b) => b[1] - a[1]), parties = s.parties.length ? s.parties : [...new Set(s.questions.map(q => q.partie))].map(p => ({ id: p, titre: `Partie ${p}` }));
    return { cible: theme || !cible ? '' : 'q' + cible, html: `<h1>${esc(s.titre)} ${s.annee}</h1><p class="intro">${esc(s.systeme)}. ${pl(s.total_questions, 'question')}. ${s.fichier_corrige ? 'Corrigé UPSTI du dossier, reformulé et contrôlé.' : `${COMP} Le dossier ne contient pas de corrigé : les réponses ont été rédigées par une IA (Claude) et ne sont pas officielles.`}</p>
      ${s.etat !== 'complet' ? `<div class="bandeau"><b aria-hidden="true">⚠</b><div>${s.questions.length ? `Fiche en cours : ${s.questions.length} questions écrites sur ${s.total_questions}.` : "Ce sujet n'est pas encore analysé."}</div></div>` : ''}
      ${s.fonction_globale ? `<h2>Le système</h2>${texte('**Fonction globale.** ' + s.fonction_globale)}${texte(s.contexte)}${puces(s.chaines)}${encadre('hypo', puces(s.hypotheses), "Hypothèses de l'énoncé")}<h2>Difficultés et stratégie</h2>${texte(s.difficultes)}${encadre('jury', puces(s.conseils), 'Conseils pour ce sujet')}` : ''}
      ${carte.length ? `<h2>Carte des notions</h2><ul class="puces">${carte.map(([k, x]) => `<li><a href="#/cours/${S.notions[k].theme}/${k}">${S.notions[k].libelle}${x > 1 ? ` × ${x}` : ''}</a></li>`).join('')}</ul>` : ''}
      ${s.jury.length ? `<h2>Ce que le jury a relevé ${COMP}</h2>${s.jury.map(j => encadre('jury', texte(j.constat + ' ' + j.conseil), j.questions.map(x => 'Q' + x).join(', ') || 'Toute la copie')).join('')}` : ''}
      ${s.questions.length ? `<h2>Questions${theme ? ` : ${S.themes[theme]} <a class="tag" href="#/annales/${id}">tout afficher</a>` : ''}</h2>` : ''}
      ${parties.map(p => { const q = s.questions.filter(x => x.partie === p.id && (!theme || x.themes.includes(theme))); return q.length ? `<h3 style="margin:1.4rem 0 .7rem">${/^Partie/.test(p.titre) ? '' : `Partie ${p.id} : `}${ligne(p.titre)}${p.duree ? ` <span class="tag">${esc(p.duree)}</span>` : ''}</h3>${q.map(x => carteQuestion(s, x)).join('')}` : ''; }).join('')}
      ${s.schemas.length ? `<h2>Schémas à savoir refaire</h2>${s.schemas.map(x => `<details class="carte"><summary><h3>${ligne(x.titre)}</h3><span class="tag">${esc(x.type)}</span></summary><div class="corps">${texte(x.description)}<p class="src">[Source : ${esc(s.titre)} ${s.annee}, ${x.questions.map(y => refQ(s.id, y)).join(', ')}]</p></div></details>`).join('')}` : ''}` };
  };

  vues.checklist = () => { const bloc = (k, t, d) => { const l = S.checklists[k], g = [...new Set(l.map(x => x.groupe))]; return `<h2>${t} <span class="tag" data-compte="${k}"></span></h2><p class="intro">${d}</p>${g.map(x => `<h3 style="margin:1.2rem 0 .2rem">${x}</h3>${l.map((y, i) => y.groupe !== x ? '' : `<label class="coche"><input type="checkbox" data-coche="${k}:${i}"${coches[`${k}:${i}`] ? ' checked' : ''}><span class="t">${texte(y.texte)}<small class="src">${y.source === '[Complément]' ? COMP : `[Source : ${esc(y.source)}]`}</small></span></label>`).join('')}`).join('')}`; };
    return { html: `<h1>Checklist jour J</h1>${bloc('rendu', 'Avant de rendre la copie', 'Les dix dernières minutes. Une vérification par ligne, dans cet ordre.')}${bloc('revisions', 'Révisions finales', 'À valider dans les semaines qui précèdent le concours.')}<p><button type="button" class="btn" data-raz>Tout décocher</button></p>`, apres: compteCoches }; };
  function compteCoches() { $$('[data-compte]').forEach(e => { const c = $$(`[data-coche^="${e.dataset.compte}:"]`); e.textContent = `${c.filter(x => x.checked).length} sur ${c.length}`; }); }

  vues.schemas = cible => ({ cible: cible && 's-' + cible, html: `<h1>Schémas</h1><p class="intro">Les figures à savoir redessiner de mémoire. Les courbes sont calculées, pas dessinées à main levée.</p>${S.schemas.map(figure).join('')}` });
  vues.glossaire = () => { const g = S.glossaire, t = (tete, l) => `<div class="defile"><table><thead><tr>${tete.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${l.map(x => `<tr>${x.map(y => `<td>${y}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<h1>Notations, conventions et unités</h1><p class="intro">${COMP} Les notations communes à tout le site.</p><h2>Conventions</h2>${g.conventions.map(([a, b]) => `<div class="carte"><h3>${ligne(a)}</h3>${texte(b)}</div>`).join('')}<h2>Notations</h2>${t(['Symbole', 'Sens', 'Unité', 'Thème'], g.notations.map(n => [tex(n[1]), ligne(n[2]), ligne(n[3]), S.themes[n[0]] || '']))}<h2>Conversions</h2>${t(['Grandeur', 'De', 'Vers', 'Opération', 'Exemple'], g.conversions.map(c => [ligne(c[0]), ligne(c[1]), ligne(c[2]), tex(c[3]), ligne(c[4])]))}<h2>Valeurs à connaître sans calculatrice</h2>${t(['Sujet', 'Valeurs'], g.valeurs.map(v => [ligne(v[0]), ligne(v[1])]))}`; };
  vues.introuvable = () => '<h1>Page introuvable</h1><p>Ce lien ne mène à rien. <a href="#/">Revenir au tableau de bord</a>.</p>';

  /* ---------- routeur et événements ---------- */
  const MENU = [['', 'Tableau de bord'], ['cours', 'Cours et formulaire'], ['methodes', 'Méthodes types'], ['pieges', 'Pièges et rédaction'], ['annales', 'Annales décortiquées'], ['entrainement', 'Entraînement'], ['checklist', 'Checklist jour J'], ['schemas', 'Schémas'], ['glossaire', 'Notations et unités']];
  const nav = $('#nav'), main = $('#contenu');
  function avancement() { const e = $('.avance'); if (e) { const n = compte('f:'), t = S.formulaire.length; e.innerHTML = `${n} formules maîtrisées sur ${t}<div class="jauge"><i style="width:${100 * n / t}%"></i></div>`; } }
  function route() {
    if (location.hash && !location.hash.startsWith('#/')) return;
    const [nom = '', ...args] = decodeURIComponent(location.hash.slice(2)).split('/'), v = (Object.hasOwn(vues, nom) ? vues[nom] : vues.introuvable)(...args), r = typeof v === 'string' ? { html: v } : v;
    const sous = nom === 'cours' ? S.themes : nom === 'annales' ? Object.fromEntries([...S.sujets].reverse().map(s => [s.id, `${s.annee} ${s.titre}`])) : null;
    nav.innerHTML = MENU.map(([k, l]) => `<a href="#/${k}"${k === nom ? ' aria-current="page"' : ''}>${l}</a>${k === nom && sous ? `<div class="sous">${Object.entries(sous).map(([i, t]) => `<a href="#/${k}/${i}"${i === args[0] ? ' aria-current="true"' : ''}>${esc(t)}</a>`).join('')}</div>` : ''}`).join('') + '<div class="avance"></div>';
    avancement(); menu(false); main.innerHTML = r.html; r.apres?.(main);
    document.title = `${$('h1', main)?.textContent || 'SI A'}, SI A Banque PT`;
    const c = r.cible && document.getElementById(r.cible);
    if (c) { if (c.tagName === 'DETAILS') { c.open = true; remplir(c); } c.classList.add('cible'); c.scrollIntoView(); } else scrollTo(0, 0);
    if (nom !== 'recherche') main.focus({ preventScroll: true });
  }
  const menu = o => { nav.classList.toggle('ouvert', o); $('#menu').setAttribute('aria-expanded', o); };
  const LUNE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>', SOLEIL = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10 1.8v2M10 16.2v2M1.8 10h2M16.2 10h2M4.2 4.2l1.4 1.4M14.4 14.4l1.4 1.4M4.2 15.8l1.4-1.4M14.4 5.6l1.4-1.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  const mode = t => { document.documentElement.dataset.theme = t; $('#theme').innerHTML = t === 'dark' ? SOLEIL : LUNE; };

  document.addEventListener('click', e => {
    const a = e.target.closest('[data-acquis]');
    if (a) { const k = a.dataset.acquis; note(k, acquis[k] === 1 ? 0 : 1); a.outerHTML = boutonAcquis(k); $(`[data-acquis="${k}"]`)?.focus(); }
    else if (e.target.closest('#menu')) menu(!nav.classList.contains('ouvert'));
    else if (e.target.closest('#theme')) { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; mode(t); try { localStorage.setItem('sia.theme', t); } catch { /* stockage bloqué */ } }
    else if (e.target.closest('[data-raz]')) { Object.keys(coches).forEach(k => delete coches[k]); ecrit('coches', coches); $$('[data-coche]').forEach(c => { c.checked = false; }); compteCoches(); }
    else if (nav.classList.contains('ouvert') && !e.target.closest('#nav')) menu(false);
  });
  document.addEventListener('change', e => { const k = e.target.dataset?.coche; if (k) { if (e.target.checked) coches[k] = 1; else delete coches[k]; ecrit('coches', coches); compteCoches(); } });
  document.addEventListener('toggle', e => { if (e.target.open && e.target.dataset?.q) remplir(e.target); }, true);
  document.addEventListener('submit', e => e.preventDefault());
  document.addEventListener('keydown', e => { if (e.key === 'Escape') menu(false); if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#q').focus(); } });

  S.ui = { $, $$, esc, tex, texte, ligne, puces, etapes, demande, acquis, note, encadre, badge, source, filtres, choix, passe, corpsQuestion, SUJ, COMP, pl };
  addEventListener('hashchange', route);
  addEventListener('DOMContentLoaded', () => { mode(document.documentElement.dataset.theme); route(); });
})();
