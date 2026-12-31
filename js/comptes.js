'use strict';
/* Comptes en ligne (Firebase, appelé en direct sans bibliothèque) et page de profil.
   L'avancée est aussi gardée ici : sans réseau, elle part à la prochaine connexion. */
(() => {
  const S = window.SIA, { $, $$, esc, ligne, acquis, coches, stock, jauge, rangee, repere, lienF, lienM, pl, route, rafraichir, SUJ, ORDRE, COURT } = S.ui;
  const CLE = 'AIzaSyC2ug2KsKXC58itc-chU76fGXPolAK3T3M', PROJET = 'si-a-banque-pt';  // publics par nature : ce sont les règles de la base qui protègent les données
  const PARTS = ['acquis', 'coches', 'dernier'];
  const NOM = 'Choisis un nom de 2 à 24 caractères : lettres, chiffres, espace, point ou tiret.', FAUX = 'Nom ou mot de passe incorrect.', FERME = 'Les inscriptions sont fermées. Demande à la personne qui gère le site.';
  const DIT = { EMAIL_EXISTS: 'Ce nom est déjà pris. Choisis-en un autre, ou connecte-toi.', INVALID_LOGIN_CREDENTIALS: FAUX, INVALID_PASSWORD: FAUX, EMAIL_NOT_FOUND: FAUX, INVALID_EMAIL: NOM, WEAK_PASSWORD: 'Le mot de passe doit avoir au moins 6 caractères.',
    TOO_MANY_ATTEMPTS_TRY_LATER: "Trop d'essais. Attends quelques minutes.", ADMIN_ONLY_OPERATION: FERME, OPERATION_NOT_ALLOWED: FERME, USER_DISABLED: 'Ce compte est bloqué.', RESEAU: 'Pas de connexion. Réessaie quand tu auras du réseau.' };
  const dire = e => DIT[e.message] || `Le service ne répond pas (${e.message}). Réessaie plus tard.`;
  /* Le nom sert d'identifiant : sans accent ni majuscule, « Léa » et « lea » sont le même compte. */
  const slug = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, '_');

  /* ---------- service ---------- */
  async function appel(url, o) {
    let r; try { r = await fetch(url, o); } catch { throw new Error('RESEAU'); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(String(d.error?.message || r.status).split(' ')[0]), { statut: r.status });
    return d;
  }
  const json = (methode, corps, plus) => ({ method: methode, headers: { 'Content-Type': 'application/json', ...plus }, body: JSON.stringify(corps) });
  const auth = (action, corps) => appel(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?key=${CLE}`, json('POST', corps));
  const identifie = (action, cle, mdp) => auth(action, { email: cle + '@sia.invalid', password: mdp, returnSecureToken: true });

  let acces = {};  // jeton d'une heure, jamais enregistré
  const garde = (cle, d) => { acces = { cle, id: d.idToken || d.id_token, fin: Date.now() + ((d.expiresIn || d.expires_in) - 60) * 1000 }; };
  const inscrit = (cle, champs) => stock.ecrit('comptes', [...stock.lit('comptes', []).filter(c => c.cle !== cle), { ...stock.lit('comptes', []).find(c => c.cle === cle), cle, ...champs }]);
  async function porteur(cle) {
    if (acces.cle !== cle || Date.now() > acces.fin) {
      const d = await appel(`https://securetoken.googleapis.com/v1/token?key=${CLE}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: stock.compte()?.jeton || '' }) });
      garde(cle, d); inscrit(cle, { jeton: d.refresh_token });
    }
    return { Authorization: 'Bearer ' + acces.id };
  }
  const doc = cle => `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents/avancees/${cle}`;
  async function lire(cle) {
    try { return await appel(doc(cle), { headers: await porteur(cle), cache: 'no-store' }); } catch (e) { if (e.statut === 404) return null; throw e; }
  }
  /* La condition fait échouer l'écriture si un autre appareil a écrit entre-temps. */
  const ecrire = async (cle, nom, etat, d) => appel(`${doc(cle)}?currentDocument.${d ? 'updateTime=' + encodeURIComponent(d.updateTime) : 'exists=false'}`,
    json('PATCH', { fields: { nom: { stringValue: nom }, json: { stringValue: JSON.stringify(etat) } } }, await porteur(cle)));

  /* ---------- avancée : { 'a/…': 1 ou -1, 'c/…': 1, d: [adresse, titre] } ---------- */
  const etat = p => { const [a, c, d] = PARTS.map(k => stock.lit(p + k, {})); return Object.fromEntries([...Object.entries(a).map(([k, v]) => ['a/' + k, v]), ...Object.entries(c).map(([k, v]) => ['c/' + k, v]), ...(d.h ? [['d', [d.h, d.t]]] : [])]); };
  const pose = (p, e) => { const sous = x => Object.fromEntries(Object.entries(e).filter(([k]) => k.startsWith(x)).map(([k, v]) => [k.slice(2), v])); stock.ecrit(p + 'acquis', sous('a/')); stock.ecrit(p + 'coches', sous('c/')); stock.ecrit(p + 'dernier', e.d ? { h: e.d[0], t: e.d[1] } : {}); };
  const recu = d => { let e; try { e = JSON.parse(d.fields.json.stringValue); } catch { return {}; } return Object.fromEntries(Object.entries(e || {}).filter(([k, v]) => k === 'd' ? Array.isArray(v) && /^#\//.test(v[0]) : /^[ac]\//.test(k) && (v === 1 || v === -1))); };
  const egal = (a, b) => JSON.stringify(a) === JSON.stringify(b), memes = (a, b) => Object.keys({ ...a, ...b }).every(k => egal(a[k], b[k]));
  /* Ce qui a changé ici depuis le dernier envoi l'emporte ; pour le reste, on prend ce qui est en ligne. */
  const fusion = (base, ici, la) => Object.fromEntries(Object.keys({ ...ici, ...la }).map(k => [k, egal(ici[k], base[k]) ? la[k] : ici[k]]).filter(([, v]) => v !== undefined));

  async function synchro() {
    const moi = stock.compte(); if (!moi) return; if (!moi.jeton) throw new Error('ANCIEN');
    const p = `u.${moi.cle}.`;
    for (let essai = 1; ; essai++) {
      const d = await lire(moi.cle), la = d ? recu(d) : {}, ici = etat(p), tout = fusion(stock.lit(p + 'base', {}), ici, la);
      if (!d || !memes(tout, la)) try { await ecrire(moi.cle, moi.nom, tout, d); } catch (e) { if (essai < 4 && [400, 404, 409].includes(e.statut)) continue; throw e; }
      if (stock.compte()?.cle !== moi.cle) return;
      const pendant = etat(p), fin = fusion(ici, pendant, tout); stock.ecrit(p + 'base', tout);
      if (!memes(fin, pendant)) { pose(p, fin); rafraichir(); }
      return;
    }
  }

  let minuterie = 0, file = Promise.resolve(), panne = '', le = 0;
  function bilan() {
    if (!panne) return le ? `Avancée enregistrée en ligne à ${new Date(le).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}. Connecte-toi avec le même nom sur un autre appareil pour la retrouver.` : 'Enregistrement en ligne…';
    if (panne === 'ANCIEN') return "Ce compte n'existe que dans ce navigateur. Déconnecte-toi, puis crée-le à nouveau avec le même nom : ton avancée sera reprise et te suivra partout.";
    if (/TOKEN|USER/.test(panne)) return 'Ta connexion a expiré. Déconnecte-toi puis reconnecte-toi : ce que tu as coché ici sera gardé.';
    return 'Pas encore enregistré en ligne : ce sera fait dès que le réseau revient.';
  }
  const lance = () => { clearTimeout(minuterie); minuterie = 0; return file = file.then(synchro).then(() => { panne = ''; le = Date.now(); }, e => { panne = e.message; }).then(() => { const z = $('.avis.bilan'); if (z) z.textContent = bilan(); }); };
  S.change = () => { clearTimeout(minuterie); minuterie = setTimeout(lance, 1500); };
  addEventListener('online', lance);
  document.addEventListener('visibilitychange', () => { if (!document.hidden || minuterie) lance(); });
  addEventListener('storage', e => { if (e.key?.startsWith('sia.')) { rafraichir(); if (e.key === 'sia.session') route(); } });  // le même compte ouvert dans un autre onglet
  if (stock.compte()) lance();

  /* Rend un message d'erreur, ou rien si le compte est ouvert. */
  async function entrer(mode, saisi, mdp) {
    const nom = saisi.trim().replace(/\s+/g, ' ').normalize('NFC'), cle = slug(nom), p = `u.${cle}.`;
    if (!CLE) return 'Les comptes en ligne ne sont pas encore activés.';
    if (cle.length < 2 || cle.length > 24 || !/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(cle)) return mode === 'creer' ? NOM : FAUX;
    if (mode === 'creer' && mdp.length < 6) return DIT.WEAK_PASSWORD;
    let d, fiche; try { d = await identifie(mode === 'creer' ? 'signUp' : 'signInWithPassword', cle, mdp); } catch (e) { return dire(e); }
    garde(cle, d); try { fiche = await lire(cle); } catch { /* la synchronisation réessaiera */ }
    const vieux = stock.lit('comptes', []).find(c => c.h && slug(c.nom) === cle);  // compte de l'ancienne version, propre à ce navigateur
    if (vieux) { pose(p, etat(`u.${vieux.cle}.`)); stock.ecrit('comptes', stock.lit('comptes', []).filter(c => c !== vieux && c.cle !== vieux.cle)); if (vieux.cle !== cle) PARTS.forEach(k => stock.retire(`u.${vieux.cle}.${k}`)); }
    if (mode === 'creer') { stock.retire(p + 'base'); pose(p, fusion({}, etat(''), etat(p))); }  // la progression faite sans compte suit son auteur
    if (!inscrit(cle, { nom: fiche?.fields?.nom?.stringValue || nom, le: fiche ? Date.parse(fiche.createTime) : Date.now(), jeton: d.refreshToken })) return "Ce navigateur bloque l'enregistrement.";
    if (mode === 'creer') PARTS.forEach(k => stock.retire(k));
    le = 0; stock.ouvre(cle); await lance();
  }

  /* À la déconnexion, la copie locale n'est effacée que si tout est bien en ligne. */
  async function sortir(cle, efface) {
    if (!efface) await lance();
    stock.ouvre(''); acces = {}; stock.ecrit('comptes', stock.lit('comptes', []).filter(c => c.cle !== cle || c.h));
    if (efface || !panne) [...PARTS, 'base'].forEach(k => stock.retire(`u.${cle}.${k}`));
    panne = '';
  }

  /* Changer le mot de passe ou supprimer le compte : le mot de passe actuel est redemandé. */
  async function gerer(moi, quoi, actuel, nouveau) {
    if (quoi === 'changer' && nouveau.length < 6) return DIT.WEAK_PASSWORD;
    try {
      const d = await identifie('signInWithPassword', moi.cle, actuel); garde(moi.cle, d);
      if (quoi === 'changer') { const n = await auth('update', { idToken: d.idToken, password: nouveau, returnSecureToken: true }); garde(moi.cle, n); inscrit(moi.cle, { jeton: n.refreshToken }); return; }
      await auth('delete', { idToken: d.idToken });
      await appel(doc(moi.cle), { method: 'DELETE', headers: { Authorization: 'Bearer ' + d.idToken } }).catch(() => {});
      await sortir(moi.cle, true);
    } catch (e) { return e.message in DIT && DIT[e.message] === FAUX ? 'Mot de passe actuel incorrect.' : dire(e); }
  }

  function progression() {
    const l = { f: S.formulaire.map(f => ({ cle: 'f:' + f.id, theme: f.theme, lien: lienF(f.id) })), m: S.methodes.map(m => ({ cle: 'm:' + m.id, theme: m.theme, lien: lienM(m.id) })),
      a: S.sujets.flatMap(s => s.questions.map(q => ({ cle: `q:${s.id}/${q.num}`, theme: q.themes[0], sujet: s.id, lien: `<li><a href="#/annales/${s.id}/${q.num}">${esc(s.titre)} ${s.annee}, question ${q.num}</a></li>` }))),
      b: S.banque.map(b => ({ cle: 'q:' + b.id, theme: b.theme, lien: `<li><a href="#/annales/${b.sujet}/${b.question}">${ligne(b.titre)}</a></li>` })) };
    const su = x => x.filter(y => acquis[y.cle] === 1).length, tout = Object.values(l).flat(), revoir = tout.filter(x => acquis[x.cle] === -1);
    const coche = k => [S.checklists[k].filter((_, i) => coches[`${k}:${i}`]).length, S.checklists[k].length];
    const lignes = [['Formules', su(l.f), l.f.length, 'formules'], ['Méthodes', su(l.m), l.m.length, 'methodes'], ["Questions d'annales", su(l.a), l.a.length, 'annales'], ['Questions types', su(l.b), l.b.length, 'entrainement'], ['Révisions finales', ...coche('revisions'), 'checklist'], ['Avant de rendre la copie', ...coche('rendu'), 'checklist']];
    const cellule = x => `<td>${x.length ? `${su(x)}<span class="tag">/${x.length}</span>${jauge(su(x), x.length)}` : '<span class="tag">·</span>'}</td>`;
    return { part: Math.round(100 * su(tout) / tout.length), html: `<div class="deux profil-2"><section class="volet"><h2>Par activité</h2>${lignes.map(([t, n, sur, h]) => `<a class="suivi" href="#/${h}"><span>${t}</span><span>${n} sur ${sur}</span>${jauge(n, sur)}</a>`).join('')}</section>
      <section class="volet"><h2>À revoir</h2>${revoir.length ? `<ul class="liens">${revoir.map(x => x.lien).join('')}</ul>` : `<p class="note">Rien pour l'instant. Dans <a href="#/entrainement">S'entraîner</a>, le bouton « À revoir » range une carte ici.</p>`}</section></div>
      <h2>Par thème</h2><div class="defile"><table class="avancee"><thead><tr><th>Thème</th><th>Formules</th><th>Méthodes</th><th>Annales</th></tr></thead><tbody>${ORDRE.map(t => `<tr><th scope="row"><a href="#/cours/${t}">${repere(t)}${COURT[t]}</a></th>${[l.f, l.m, l.a].map(x => cellule(x.filter(y => y.theme === t))).join('')}</tr>`).join('')}</tbody></table></div>
      <h2>Par sujet</h2><section class="groupe">${[...S.sujets].reverse().map(s => { const x = l.a.filter(y => y.sujet === s.id); return rangee('annales/' + s.id, `<span class="an">${s.annee}</span>`, esc(s.titre), x.length ? jauge(su(x), x.length) : 'Pas encore de questions corrigées', x.length ? `${su(x)} sur ${x.length}` : ''); }).join('')}</section>` };
  }

  let mode = '';
  const FORM = { creer: ['Créer un compte', 'Créer mon compte', 'new-password'], connexion: ['Se connecter', 'Me connecter', 'current-password'] };
  S.vues.profil = () => {
    const moi = stock.compte(), p = progression();
    if (moi) return { html: `<div class="entete"><span class="anneau" style="--p:${p.part}" role="img" aria-label="${p.part} % maîtrisé"><b>${esc([...moi.nom][0].toUpperCase())}</b></span><h1>${esc(moi.nom)}</h1></div>
        <p class="intro">${p.part} % du site maîtrisé. Compte créé le ${new Date(moi.le).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}.</p>${p.html}
        <div class="rang"><button type="button" class="btn" data-sortir>Se déconnecter</button></div><p class="avis bilan" role="status">${bilan()}</p>
        <details class="volet carte gerer"><summary><h3>Mot de passe et suppression</h3></summary><form class="compte"><input name="nom" value="${esc(moi.nom)}" autocomplete="username" hidden>
          <label>Mot de passe actuel<input name="actuel" type="password" autocomplete="current-password" required></label>
          <label>Nouveau mot de passe<input name="nouveau" type="password" autocomplete="new-password"></label>
          <p class="erreur" role="alert"></p><button class="btn plein">Changer mon mot de passe</button><button type="button" class="btn" data-supprimer>Supprimer ce compte</button></form></details>`,
      apres(r) {
        const f = $('.gerer form', r), dit = m => { $('.erreur', f).textContent = m; };
        $('[data-sortir]', r).addEventListener('click', async e => { e.target.disabled = true; await sortir(moi.cle); mode = 'connexion'; route(); });
        f.addEventListener('submit', async () => {
          const b = $('.plein', f); if (b.disabled) return; b.disabled = true;
          const err = await gerer(moi, 'changer', f.elements.actuel.value, f.elements.nouveau.value); b.disabled = false; if (!err) f.reset(); dit(err || 'Mot de passe changé. Tes autres appareils devront se reconnecter.');
        });
        $('[data-supprimer]', r).addEventListener('click', async e => {
          if (!f.elements.actuel.value) { dit('Écris ton mot de passe actuel, puis recommence.'); f.elements.actuel.focus(); return; }
          if (!('sur' in e.target.dataset)) { e.target.dataset.sur = ''; e.target.textContent = 'Effacer le compte et sa progression ?'; return; }
          e.target.disabled = true; const err = await gerer(moi, 'supprimer', f.elements.actuel.value); if (err) { e.target.disabled = false; dit(err); } else { mode = ''; route(); }
        });
      } };
    const deja = Object.keys(acquis).length + Object.keys(coches).length; mode ||= 'connexion';
    return { html: `<h1>Ton profil</h1><p class="intro">Avec un compte, ton avancée te suit sur ton téléphone, ta tablette et ton ordinateur.</p>
      <form class="volet compte"><div class="onglets">${Object.entries(FORM).map(([k, f]) => `<button type="button" class="btn" data-form="${k}" aria-pressed="${k === mode}">${f[0]}</button>`).join('')}</div>
        <label>Nom d'utilisateur<input name="nom" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="24" required></label>
        <label>Mot de passe<input name="mdp" type="password" autocomplete="${FORM[mode][2]}" required></label>
        <p class="erreur" role="alert"></p><button class="btn plein">${FORM[mode][1]}</button>
        <p class="note">${mode === 'creer' ? `${deja ? `Ce que tu as déjà coché (${pl(deja, 'élément')}) passera dans ton compte. ` : ''}Ton nom et ton avancée sont enregistrés chez Google Firebase. Personne d'autre que toi et la personne qui gère le site ne peut les lire.` : 'Mot de passe oublié ? Préviens la personne qui gère le site : tu pourras en choisir un nouveau sans perdre ton avancée.'}</p></form>
      <h2>Ton avancée sans compte</h2>${p.html}`,
    apres(r) {
      const f = $('.compte', r);
      $('.onglets', f).addEventListener('click', e => { const b = e.target.closest('[data-form]'); if (b) { mode = b.dataset.form; route(); $(`[data-form=${mode}]`).focus(); } });
      f.addEventListener('submit', async () => {
        const b = $('.plein', f); if (b.disabled) return; b.disabled = true;
        const err = await entrer(mode, f.elements.nom.value, f.elements.mdp.value); b.disabled = false;
        if (err) { $('.erreur', f).textContent = err; f.elements[/passe/.test(err) ? 'mdp' : 'nom'].focus(); } else route();
      });
    } };
  };
})();
