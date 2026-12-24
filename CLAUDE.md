# ORKA (anciennement TriSeason) — notes pour Claude

> **Nom** : l'appli s'appelle **ORKA** depuis le 9 novembre 2026 (avant : TriSeason). Tous les textes visibles disent
> « ORKA ». Les **noms internes gardent l'ancien préfixe** et ne doivent pas être renommés (les données déjà
> enregistrées sur les téléphones seraient perdues) : clés `localStorage` (`triseason_data`, `triseason_owner`,
> `triseason_theme`, `triseason_trend`), événement `triseason:update`, cache `triseason-v…` de `sw.js`, adresse du site
> (`…github.io/TriSeason/`), dépôt GitHub, projet Firebase, adresse e-mail tri.season.tracker@gmail.com.

## Le produit

TriSeason sert à suivre son entraînement et sa nutrition pour améliorer ses
performances sportives (triathlon : natation, vélo, course à pied).

- **Aujourd'hui** : suivre ses séances, performances, records et compétitions,
  comme Strava / Coros / Garmin, **en plus** d'un suivi nutritionnel et d'un
  suivi de forme (charge d'entraînement, fatigue). L'idée qui le distingue :
  **corréler** nutrition, forme et performances, pour voir si la nutrition a un
  impact sur les entraînements.
- **Utilisateurs** : l'appli est déjà testée par plusieurs personnes. Chacun suit
  **sa propre** performance (compte personnel). Les textes s'adressent à
  l'utilisateur (« tes séances »), pas au créateur de l'appli.
- **Plus tard (pas maintenant)** : commercialisation, et un accès pour des
  nutritionnistes qui suivraient la nutrition et les entraînements de leurs
  clients. Ne pas construire ça sans demande, mais éviter les choix qui le
  rendraient difficile.
- **Priorités** : simple à utiliser pour quelqu'un qui découvre l'appli, chiffres
  justes (dates, durées à la seconde, records), données jamais perdues.

## Garder le code léger

À chaque modification, vérifier si une partie du code ne sert plus (fonction, réglage, règle, texte) à cause du changement, et la retirer **dans la même demande de fusion**, seulement si elle est liée au changement. Vérifier les appels (y compris depuis d'autres pages et la liste `window.TS`) avant de supprimer. Ne pas nettoyer hors sujet : le noter dans la feuille de route pour une étape à part. Le signaler dans la description de la demande de fusion.

## Feuille de route

`FEUILLE-DE-ROUTE.md` (racine) est la to-do list partagée avec le propriétaire,
classée par échéance. **La lire au début de chaque demande** pour situer le
travail, et **la mettre à jour dans chaque pull request** : cocher / déplacer
ce qui est fait dans « Fait » (date + n° de PR), ajouter ce qui est décidé ou
reporté, noter les idées écartées avec leur raison.

## Le propriétaire

Il n'est pas développeur et pousse souvent des fichiers via « Add files via
upload » sur GitHub. Expliquer en français simple, sans jargon. Après une
fusion, lui rappeler de recharger le site.

## Architecture

Site statique (HTML + JS sans framework ni build), installable en PWA. Une page
HTML par écran, chacune avec son `<style>` et son `<script>` en ligne.

- `app.js` : couche de données partagée, exposée via `window.TS` (séances,
  compétitions, records, poids, profil, saisons, synchro des compétitions et
  records automatiques, formats FFTri, helpers de dates et d'allure,
  `getNutritionImpact` : croisement nutrition × séances affiché dans Forme (résultats : ressenti,
  effort ressenti `rpe`, performance vs habitude : vitesse en natation / vélo / course, **charge** `calcTSS` en musculation, sport `muscu` compris ; la carte « Avant tes courses » de Nutrition montre eau et kcal à J-7) ;
  `FUEL_PRESETS` / `fuelCarbs` : glucides des ravitaillements (valeurs indicatives
  des fabricants, octobre 2026, à mettre à jour si les formules changent) ; ravitaillement relié à une
  séance : `session_id` + moment `timing` (minutes, saisi et affiché en « 1h15 » : `parseFuelTime` /
  `fuelTimeText`) ou `km` (`sessionFuel` / `sessionFuelSummary` :
  glucides par heure, facteur `fuel_hour` de `getNutritionImpact`) ;
  **totaux du jour** : `dayIntake(day)` = repas + ravitaillements (`fuelTotals` : glucides, prot., kcal 4/g) et eau
  notée + boissons (`fuelWater` : `f.ml` par unité, 500 ml par défaut pour `boisson-iso`) ; `dailyWater()` pour tous les jours ;
  à utiliser partout au lieu de relire `hydration` ou les repas seuls ;
  **sodium** (mg) : repas `m.sodium` (rempli par les produits Open Food Facts : `sodium_100g` en g × 1000, sinon `salt_100g` × 400 ; `products[].na` = mg pour 100 g),
  ravitaillement `f.sodium` par unité (`fuelSodium`, préréglages `[nom, glucides, protéines, sodium]` : seulement les valeurs sûres, ex. Tailwind), total du jour `dayIntake(day).sodium` (tuile `#kpiSodium` du bilan du jour ; facteur `sodium_day` de `getNutritionImpact`, repas + ravitaillements du jour de la séance) ;
  **objectifs en g/kg** : `data.nutrition.macroGoals = {prot, carbs, fat, na}` (g/kg pour un **jour de repos**, `na` = sodium en **mg/kg** ; ancien rangement `{train, rest}` lu comme un jour de repos par `macroGoals`, ancien `sodium` = total par jour gardé tant que `na` n'est pas réglé) réglés avec des jauges (`openMacroGoals`, `MG_ROWS`, `mgUpdate` : valeur par kg et total par jour avec le poids ; en bougeant protéines, glucides ou lipides (les trois suivis), **un seul** autre objectif compense (`MG_CHAIN` : protéines → lipides → glucides → protéines) pour que les trois fassent le besoin de repos `mgRest` = `restKcal(jour)` ; sans poids, taille ou âge, les deux autres bougent ensemble pour garder les mêmes kcal ; valeurs exactes gardées dans `mgPrev` (c'est elle qu'on enregistre, arrondie à 2 décimales), `MG_KCAL` ; la valeur est aussi saisissable dans une case `#mg_<k>_num` : `mgType` passe par `mgUpdate(k, exact)`) ; **besoin du jour** : `energySettings` / `energyNeeds` / `restKcal` (app.js, réglages Sédentaire ×1,2 / Légère ×1,3 / Active ×1,4 et part des séances 100 / 80 / 60 / 50 % de `data.nutrition.energySettings`, aussi utilisés par le bilan d'énergie de nutrition.html) ; `macroTargets(jour)` : protéines, glucides et lipides = objectif de repos × le même facteur, pour garder la répartition : (kcal des trois + `sportKcal` × part gardée) / kcal des trois (kcal `s.kcal` des séances du jour, `noKcal` si une séance n'en a pas), ou, si le besoin du jour est réglé à la main (`data.nutrition.kcalGoals[jour]`, bilan d'énergie), besoin / kcal des trois (`manualKcal`) ; `restKcal` / `needKcal` = besoin du jour ; la fenêtre des objectifs affiche la part de chaque objectif dans les calories avec un repère (`MG_REF` : protéines 10-20 %, glucides 40-55 %, lipides 35-40 %), poids = `bodyWeightOn` ; carte « Objectifs du jour » (`#macroGoalsCard`) et fenêtre `#macroGoalsModal` dans nutrition.html ;
  **table Ciqual** (Anses, édition 2025, Licence Ouverte) : `ciqual.json` à la racine, fabriqué par `python3 tools/ciqual/build.py <table .xlsx> ciqual.json` (3 478 aliments, `[code, nom, kcal, prot., gluc., lip., sodium mg]` pour 100 g, sodium `null` si inconnu), lu une seule fois par `loadCiqual` (nutrition.html) ; `ciqualSearch` : ses résultats passent avant ceux d'Open Food Facts dans la recherche « Aliment ou produit du commerce » (même fenêtre de quantité, `products[].code` = `ciqual:<code>`) ;
  la liste d'aliments écrite à la main (`FOODS`, reconnaissance du texte « riz 150g ») : chaque aliment a un sodium `na` (mg pour 100 g / 100 ml, ou par unité) venu de Ciqual, **relié à la main** dans `tools/ciqual/liens.txt` (numéro = ordre dans `FOODS`) puis écrit par `python3 tools/ciqual/appliquer.py` (aussi `tools/ciqual/aliments.tsv`, à relire) : ne pas modifier `na` à la main dans nutrition.html, modifier `liens.txt` et relancer. Un aliment sans équivalent Ciqual n'a pas de `na` : le sodium du repas n'est alors pas calculé (champ laissé vide, `res.na === null`) ; `raw:{…}` = valeurs avant cuisson (riz, pâtes, quinoa, boulgour, lentilles, pois chiche, haricot rouge) choisies en écrivant « cru » après l'aliment (« riz cru 80g »), les valeurs de base sont **cuites** ; « cuit » est lu et ignoré. Le sodium Ciqual est sans sel ajouté (cuisson, assaisonnement) : une estimation basse ;
  objectifs (`data.goals[sport]`) : `goalPeriodValue` / `goalStreak` (série de semaines ou de mois atteints d'affilée) ;
  `getPlans` / `savePlan` / `planStatuses` : séances prévues (`data.plans`), reconnues
  toutes seules quand une séance du même sport existe le même jour ;
  `weeklyChallenges` / `challengeHistory` / `getAchievements` : défis de la
  semaine et badges, calculés à partir des données, seuls les badges déjà
  annoncés sont gardés dans `data.achievements_seen` ; défi **bonus** de musculation
  (`muscuChallenge`, `bonus: true`) qui ne compte pas pour la série ;
  objectif d'eau `hydroGoal(data)` = `data.profile.hydro_goal` en ml, 1,5 L par défaut) ;
  équipement (`data.gear`, `gearRanges` / `gearStats`) : chaque équipement est en service de sa première utilisation
  à la veille du suivant **du même sport et du même terrain** (`gearTerrain` : `tout` / `route` / `trail` (chaussures) ou `vtt` (vélo) / `manuel` ;
  `GEAR_OFFROAD` = { run: 'trail', velo: 'vtt' }, `isOffroadSession` = `s.trail` (course) ou `s.vtt` (vélo, Strava `MountainBikeRide`, montre « mountain »)),
  ou à son retrait ; une séance va sur `s.gear_id` (choisi dans la fenêtre de la séance) sinon `gearAuto` (course : chaussures trail si
  `isTrailSession` — `s.trail`, Strava `TrailRun`, montre, ou course `trail` reliée — puis tous terrains, puis route ;
  sortie non trail : route puis tous terrains, **jamais trail** ; rien en service : aucun ; une paire `manuel` n'est jamais prise
  automatiquement ; `s.gear_id = 'none'` (`GEAR_NONE`) : aucun équipement pour cette séance ; équipement rangé `g.stored`
  (`storeGear`) : plus proposé dans les séances, retiré ce jour-là s'il était en service (`stored_retired`), km passés gardés) ;
  option santé « Blessures, maladie et reprise » : `data.health = {consent, periods}`
  et `pain` (0-10) sur les séances, voir RGPD ci-dessous ;
  **musculation** : sport `muscu` (violet), `session.exercises = [{name, group, sets, reps, kg}]`
  ou, si les séries diffèrent, `{name, group, series: [{reps, kg, max}]}` (`max` = série au maximum) :
  toujours lire les séries avec `exSeries(e)` (charge d'une séance = série la plus lourde)
  (exercice au temps : secondes dans `reps` ; unité au choix « Rép. / Temps » par exercice : `exHold(e)` = `e.hold` sinon `holdByName` (gainage, hollow body) ;
  `isHoldExercise(nom)` = dernier choix `data.muscu_hold[nom]` (`rememberMuscuHold`), unité des records et de la progression : les séances dans l'autre unité n'y comptent pas), catalogue `MUSCU_CATALOG` par groupe : `[nom, muscles]`
  (clés de `MUSCLES`, « - » = secondaire ; ne jamais renommer un exercice, en ajouter un ; autres noms courants pour la recherche : `MUSCU_ALIASES`),
  **modèles de séance** : `data.muscu_templates = [{id, name, exercises: [{name, group, hold?, sets}]}]` (`saveMuscuTemplate` / `templateExercises` : charges et répétitions = dernière fois de chaque exercice, `lastExerciseOf`), panneau « Reprendre une séance » dans sessions.html ;
  `muscuTargets(ex)` : muscles d'un exercice (catalogue, puis exercice créé, sinon ceux de son groupe) ;
  **exercices créés** : `data.muscu_exercises = [{name, main, sub}]` (`saveMuscuExercise` / `deleteMuscuExercise` / `muscuOwnExercise`,
  groupe = `MUSCLE_GROUP[main]`), formulaire dans la fenêtre de choix (`openExerciseForm`), proposés dans « Mes exercices » et la zone de leur muscle principal ;
  `MUSCU_ZONES` / `muscuZones(ex)` : zones de travail du choix d'exercice (d'après les muscles principaux),
  **sports suivis** : `data.profile.sports` (Profil → Paramètres → Mes sports) ; `sportsShown` /
  `sportOn(sp)` / `muscuOn` : l'appli n'affiche que ces sports et les imports (Strava, archive,
  fichiers) ignorent les autres (séances déjà enregistrées gardées) ; sans choix (`sportsChosen` = null) :
  natation, vélo, course + musculation si `hasMuscu`, le formulaire de séance propose tout et
  `sportImported` importe tout ; sport décoché : date dans `data.profile.sports_off`, recoché :
  `data.strava.backfill_after` (la synchro Strava repart de cette date) ; `triOn` : sans les 3 sports,
  textes sans « triathlon », mais les courses multisport (triathlon, duathlon, aquathlon) restent
  toujours proposées et leurs records (créés tout seuls) visibles : `multisportShown` ;
  `muscuRecords` / `muscuExerciseHistory` (records et progression, calculés à partir de
  toutes les séances, rien d'enregistré ; 1RM estimé Epley jusqu'à 12 rép. ; `rm` = meilleure
  charge pour au moins 1/3/5/8/10/12 rép. ; `rel` = meilleure charge / poids du corps du jour, `bodyWeightOn(jour)` :
  pesée du jour ou la plus récente avant, sinon la première si moins de 60 jours après ; badges `muscu_pr` / `muscu_pr10`), `muscuRecordEvents` (records battus, la 1re
  séance n'en est pas un) / `muscuSessionRecords` (records d'une séance : annonce, calendrier), `muscuMuscleLoad` + `renderBodyMap`
  (carte du corps SVG dans Sports → Muscu, `#carte-du-corps` ; Forme n'en montre qu'une ligne et un lien) ;
  **nouveautés** : `NEWS` / `showNews`, message une fois par compte (`data.news_seen`),
  seulement pour les comptes qui avaient déjà des séances) ;
  **questionnaire de bienvenue** : `showWelcome` (3 écrans `.ms.wq` + « C'est prêt »), montré par `maybeShowWelcome` (appelé en premier par `showNews`)
  sur le Dashboard d'un compte sans séance ni `data.welcome_done` ; « Refaire le questionnaire » dans Profil → Paramètres (`#redoWelcome`) ;
  réponses dans `data.profile` : `level` (debut / regulier / competition), `goal`, `weekly_sessions` ('1-2'… '7+', `welcomeTarget` = départ du défi
  de la semaine sans séance récente), `devices`, `age`, `nutrition_later` (`nutritionLater` : défi d'eau au lieu des repas tant qu'aucun repas), `hydro_goal` ;
  + « Mes sports », poids du jour et course préparée (`saveCompetition`) ;
  **saison** = année civile : `getSeasonStats(saison)` (Dashboard « Saison 2026 », Profil) ne compte que l'année en cours par défaut, `'all'` = tout l'historique ; filtre de la page Sports : `getSeasonFilter` / `getSeasonRange` ;
  **mention « à titre indicatif »** : `addAppNote` (app.js) ajoute `.app-note` en bas de `.page > .container` sur les pages de l'appli (pas la connexion ni les pages publiques) ;
  **sexe** (facultatif, `data.profile.sex` = 'f' / 'h' / rien, réglé dans Profil → Mon profil) : `TS.bmr(poids, taille, âge, sexe)` = métabolisme de base
  Mifflin-St Jeor (+5 sans sexe précisé ou homme, −161 femme), à utiliser partout au lieu de la formule écrite à la main ; `TS.cycleOptionShown()` :
  l'option « Cycle menstruel » (Forme, Profil) n'est pas proposée à un homme, sauf si elle était déjà activée (gardée pour pouvoir l'effacer) ;
  **résumé du mois** : `monthSummary(ym)` (calcul) / `monthSummaryPages` / `showMonthSummary(ym)` (pages plein écran `.ms`),
  affiché une fois à l'ouverture du Dashboard pour le mois écoulé (`maybeShowMonthSummary`, appelé par `showNews` quand il n'y a
  pas de nouveauté ; `data.month_seen` = dernier mois vu), par le bouton « Résumé du mois » du calendrier, et par la liste des mois de Profil (`#resumes`, `renderMonthList`) ;
  **comparer deux mois** : `monthCompare(a, b)` / `showMonthCompare(a, b)` (bouton de `#resumes`) : `monthSummary(ym, data, {until})` coupe au même jour
  quand l'un des deux est le mois en cours ; courbe cumulée en SVG (`wireCompareChart`, filtrable par sport : `c.curve(key, sport)`, `c.sports`, `byDay[d].bySp`), calendriers `monthCalHtml` ; sports suivis seulement,
  jamais les options santé ni le cycle.
- **Espace pro** (prototype, PR n° 134, réservé à Nathan : un compte est « pro » si le document `pros/{uid}` existe, créé à la main dans la console ; aucune vérification des pros) :
  `pro.html` (5 pages à onglets, hash `#`, `#c=ID`, `#c=ID&p=partage|plan`, `#parametres` : Mes suivis (cartes), Fiche (tuiles forme, courbe 8 semaines, tableau 7 jours, repères, séances, nutrition), Partage et accord, Plan et notes (note du pro dans `pros/{pro}/notes/{client}`, lue par lui seul), Paramètres (code) ; `computeForme` ; code du pro `proCodes/{code}`), lien « Espace pro » ajouté par `initProNav` / `addProNav` / `isPro` (app.js, mémorisé par compte dans `sessionStorage.triseason_pro`).
  **Partage choisi par le client** (carte `#partage` de Profil → Paramètres, cachée sauf `profile.html?partage=1` ou 5 appuis rapides sur le titre « Apparence » ou lien existant) : `shareAdd(code, {sessions, nutrition})` crée `users/{uid}/links/{pro}` + `pros/{pro}/clients/{uid}` ;
  après chaque envoi au cloud, `shareSync` écrit une **copie réduite** `users/{uid}/shared/{profile|sessions|nutrition}` (`shareSnapshots` : liste blanche de champs ; **jamais** blessures, cycle, douleur `pain`, notes, réglages ; 180 jours de séances, 60 jours de nutrition) ;
  le pro ne lit que ces documents et seulement si le lien l'autorise (`firestore.rules`, à coller dans la console : règles **non testées** par l'émulateur, seulement par le faux Firebase des tests) ; arrêt par le client (`shareRemove`) **ou** par le pro (`removeClient` dans pro.html) ; `shareStopAll` à l'effacement des données et à la suppression du compte.
  Tout nouveau champ de séance ou de repas **n'est pas partagé** tant qu'on ne l'ajoute pas à `SHARE_*_FIELDS`. Un futur accès pro ne doit jamais lire les tiroirs ni le document principal du client.
- `import.js` + `fit-parser.js` (chargé seulement au premier import .fit, `loadFitParser`, pour ne pas alourdir la page Séances) : import de fichiers .fit / .gpx / .tcx (50 au
  plus, enregistrés en une fois avec `TS.saveSessions`) et de l'**archive
  Strava** (`readStravaArchive` : lit seulement `activities.csv` dans le .zip,
  par morceaux ; `TS.planStravaArchive` / `applyStravaArchive` : doublons
  écartés, place limitée à `DATA_MAX_BYTES` en gardant les plus récentes).
- **Strava** (dans `app.js`) : connexion depuis Profil, puis à chaque ouverture
  de l'appli (au plus toutes les 15 min par appareil) le navigateur lit les
  nouvelles activités chez Strava et crée les séances (`strava_id` sur la
  séance, doublons avec un import .fit reliés). Réglages publics
  `STRAVA_CLIENT_ID` et `TS_SERVER_URL` en haut du bloc Strava : vides = carte
  Strava cachée. Jetons dans `data.strava` (retirés de l'export). Les **kcal**
  ne sont pas dans la liste des activités : `stravaFillCalories` lit le détail
  (`/activities/{id}`) des séances Strava des 30 derniers jours, 15 au plus par
  synchro (limite Strava 100 requêtes / 15 min pour toute l'appli). **Strava est la
  référence** : son chiffre remplace celui d'un fichier de montre (séance reliée) ;
  `kcal_set` = calories fixées (venues de Strava ou saisies à la main), plus jamais remplacées.
  **Temps sans pauses** : `moving` (heures) sur la séance Strava quand il est plus court d'au moins 5 s (`stravaMoving`), complété pour les séances reliées à une course par `stravaFillCalories` ; seules les courses l'utilisent (`compDur` : temps de la course, total multisport, records par discipline), le reste de l'appli garde `duration` (temps total). Course simple : un temps saisi à la main n'est jamais remplacé (`auto_time`, comme en multisport).
- `tools/server/` : petit serveur Cloudflare Workers (gratuit) qui garde la clé
  secrète Strava (échange et renouvellement des jetons, déconnexion) et relaie
  la recherche Open Food Facts, et envoie les rappels (notifications). N'enregistre ni séance ni repas. Mise en place : son README.
- **Rappels (notifications)**, facultatifs et **désactivés au départ** : `pushPrefs` / `pushEnable` / `pushDisable` /
  `pushSetPrefs` / `pushSyncState` / `pushTest` / `pushStop` (app.js), carte « Rappels » de Profil → Paramètres (`#rappels`,
  `renderRappels`, `REMINDER_ROWS`), `push` et `notificationclick` dans `sw.js`. Réglages de l'appareil dans `localStorage.triseason_push`
  (`{on, pid, ep, seances|repas|courses|ressenti|materiel|resume: {on, h}}`, effacés à la déconnexion et au changement de compte,
  `pushStop` prévient le serveur). Six rappels (heures par défaut, `PUSH_TYPES`) : séances prévues du jour (8 h), repas du soir si rien n'est
  noté (21 h), course dans 7 jours (8 h), ressenti (10 h, le lendemain de la dernière séance quand 5 séances des 30 derniers jours n'en ont pas,
  au plus tous les 14 jours), équipement (9 h, seulement les nouveaux passages « proche du seuil » / « seuil atteint »), résumé du mois (8 h le 1er,
  si le mois écoulé a des séances). Heures réglables sauf ressenti et équipement ; un rappel manqué reste envoyable 3 h.
  Le serveur ORKA (`tools/server/worker.js`, Cloudflare KV `NOTIF`, Cron toutes les 15 min) ne reçoit **jamais** de séance, de repas ni de nom :
  seulement `pid` (aléatoire), adresse de notification, fuseau, heures, et les faits de `pushFacts` : `plans` (date → nombre de séances prévues),
  `mealDay`, `races` (dates), `unfelt` ({n, day}), `gear` (`id:état:sport`) et `months`. Messages chiffrés (aes128gcm, RFC 8291) + VAPID, sans donnée
  de santé. La carte est visible pour tous (interrupteurs gris qui passent au vert, `role="switch"`) ; un message d'annonce unique (`NEWS` id `rappels`, lien vers `profile.html#rappels`) est montré
  à la première ouverture aux comptes qui ont déjà des séances, sauf si les rappels sont déjà actifs. Clés d'envoi fabriquées par `tools/server/cles-rappels.html` (dans le navigateur de Nathan : **Claude ne voit jamais la clé privée**) ; mise en place :
  README du serveur. Politique de confidentialité : section « Rappels sur ton téléphone ». À venir : espace pro (notification quand un pro ajoute quelque chose).
- `auth-guard.js` : connexion Firebase, redirige vers `login.html` si personne
  n'est connecté. Pendant la vérification, `html.ts-boot` cache la page et un
  écran de démarrage (`#tsSplash`, visible après ~0,3 s) s'affiche.
- **États de chargement** (app.js) : `syncPill(state)` = pastille sous la barre
  du haut (« Enregistré » (pas de message pendant l'envoi : on n'attend pas), hors connexion, erreur,
  « Chargement de tes données… ») ; `html.ts-loading-data` = cartes « en cours
  de chargement » quand il n'y a pas de copie locale et que le compte est relu ;
  `.spinner` = roue en ligne (imports, recherche d'aliments, boutons Strava).
- **Fenêtres** (`.modal-overlay.open`, `html.ms-open`, `#consentGate`) : la page de derrière est figée (`initScrollLock` / `syncScrollLock`, app.js, `html.modal-lock`)
  et revient à sa position à la fermeture ; une fenêtre qui s'ouvre repart toujours en haut (`toTop`, dans `initScrollLock`).
- **Barre d'état iPhone** : `apple-mobile-web-app-status-bar-style` = `default` dans les pages de l'appli (jamais `black-translucent` : depuis
  iOS 26.1 le système y ajoute un flou que le CSS ne peut pas retirer, le haut de la barre ORKA devenait flou) ; la page commence sous la
  barre (`env(safe-area-inset-top)` vaut 0) et `theme-color` (`theme.js`) donne sa couleur. iOS garde ce réglage à l'installation : retirer l'icône
  de l'écran d'accueil et la rajouter.
- **Téléphone** : champs de saisie à 16 px sur écran tactile (sinon l'iPhone zoome
  tout seul), `body { overflow-x: clip }` et fenêtres `.modal` en `overflow-x: hidden` :
  ne pas réintroduire de défilement horizontal (la liste des séances est en lignes, `.ses-row`, sans tableau).
- `style.css` : design system (variables sur `:root`, et `:root[data-theme="light"]`
  pour le thème clair).
- `theme.js` : chargé **en premier** dans le `<head>` de chaque page. Thème clair /
  sombre / « comme le téléphone » (Profil → Apparence, préférence de l'appareil :
  `localStorage.triseason_theme`, sombre par défaut). En clair, il convertit aussi
  les couleurs écrites en dur (styles en ligne générés, couleurs des graphiques
  Chart.js) vers la palette claire (`MAP`) : en ajoutant une couleur en dur, l'ajouter
  à `MAP` ou, mieux, utiliser une variable CSS.
- `sw.js` : service worker (réseau d'abord, cache en secours).
- **Tirer pour actualiser** (`initPullToRefresh`, app.js) : seulement dans l'appli
  installée (`navigator.standalone` ou `display-mode: standalone`) ; en haut de
  page, hors fenêtre ouverte : synchro Strava forcée (10 s max) puis rechargement.
- **Navigation téléphone** : barre du bas Dashboard, Séances, Sports, Nutrition, Forme ; Profil = icône
  `.nav__profile` en haut (toujours visible) + lien `.nav__link--menu` dans le menu ☰.
  Photo de profil (`data.profile.photo`, JPEG 192 px en data URL, `setProfilePhoto(file, crop)` / `applyProfilePhoto` ;
  recadrage `{x, y, side}` choisi dans la fenêtre `#cropModal` de Profil, sinon carré centré) :
  remplace l'icône `.nav__profile` partout. Attention : profile.html a sa propre fonction globale
  `saveProfile` (formulaire) qui masque celle d'app.js : dans app.js, enregistrer via `getData`/`saveData`.
- **Dashboard** : bandeau prochaine course (`#raceBanner`), tuiles de la semaine (`#heroStrip`, une par sport suivi),
  défis + lien badges, graphique unique « Évolution » (`chartTrend`, choix gardés dans `localStorage.triseason_trend`),
  calendrier, nutrition du jour, derniers records. Le **poids** est saisi dans Profil → Mon profil (`#poids`).
- **Forme** : « Ta forme » (résumé `#tsbInterpretation` en grand), nutrition × séances, observations, ligne muscu,
  temps de course estimés, puis options santé : tant qu'une option n'est pas activée, une ligne dans `#healthOptsCard`
  (`renderHealthOpts`, « Découvrir » ou `forme.html#healthCard` / `#cycleCard` ouvre sa carte).
- **Profil → Paramètres** : lignes `.set-row`, options santé regroupées (`#options-sante`), « Zone sensible » à part en bas.
- **Graphiques** (app.js) : courbes et barres en `interaction` `index` / `intersect: false` (l'infobulle suit le doigt),
  `canvas { touch-action: pan-y }` (style.css) ; un clic qui ouvre une page doit vérifier un vrai toucher
  (`getElementsAtEventForMode(e, 'nearest', { intersect: true })`).
- **Notes de séance** : effort `rpe` 1 à 10 et douleur `pain` 0 à 10 en cases (`.scale-picker`, `setScale`) dans le formulaire ; ressenti `sensation` 1 à 5 (visages), affiché en mots (`TS.feelWord` : « bon »), jamais « /5 » à côté d'un « /10 ».
- **Séances** : liste `.ses-row` (bouton invisible `.ses-row__hit` sur la ligne + lien `.ses-strava` « Voir sur Strava ») (30 puis « Voir plus »), fenêtre `#importModal` (fichiers + archive Strava,
  ouverte aussi par `sessions.html#historique-strava`), filtres repliés. FC, puissance, W/kg et moyennes par
  séance : page Sports (`#perSessionCard`, `#muscuAvgs`).
- **Profil** : onglets « Mon profil » et « Paramètres » (`profile.html#parametres`, ou l'id d'une section :
  `#mes-sports`, `#apparence`… ouvre l'onglet Paramètres) ; réglages, Strava et données sont dans Paramètres.
- Pages : `index.html` (Dashboard), `sessions.html`, `sport.html`,
  `competitions.html`, `nutrition.html`, `records.html`, `forme.html`,
  `profile.html`, `login.html`, et deux pages publiques sans connexion :
  `confidentialite.html` et `aide.html` (FAQ avec recherche par mots et thèmes + contact par e-mail vers
  tri.season.tracker@gmail.com, sans aucune donnée de santé jointe).

### Données

- Dans l'appli, tout est dans **un seul objet** : `localStorage['triseason_data']`
  (`getData` / `saveData`, les pages ne voient que lui). Dans Firestore, il est
  **rangé en tiroirs** (`splitData` / `assembleData`) :
  `users/{uid}` (champ `data` = tout sauf séances, repas et ravitaillements,
  `layout: 2`, `drawers` = sommaire `{ clé: empreinte }`),
  `users/{uid}/drawers/sessions-AAAA` (séances de l'année, ou `sessions-AAAA-MM`
  si l'année dépasse ~900 Ko), `users/{uid}/drawers/nutrition-AAAA-MM` (repas et
  ravitaillements du mois) ; chaque tiroir = `{ json, n, at }` (texte JSON, pour
  une empreinte exacte). La copie Firestore fait foi : relue à la connexion
  (`syncFromCloud` → `readDrawers`, seuls les tiroirs dont l'empreinte diffère de
  la copie locale sont relus), puis chaque `saveData` la renvoie (`pushToCloud` →
  `writeDrawers` : tiroirs modifiés + sommaire, en un seul lot).
- **Déménagement** (`migrateToDrawers`, une fois par compte, à l'ouverture) :
  copie de secours complète dans `users/{uid}/backup/v1` (gardée, supprimée
  seulement sur décision de Nathan, et avec le compte), tiroirs écrits, relus et
  comparés, puis seulement document principal allégé. Si les règles Firebase
  refusent les sous-documents (`drawersBlocked`), l'ancien rangement (tout dans
  `data`) continue de fonctionner. Si `data.sessions` existe dans le document
  principal (appareil resté sur une ancienne version), il fait foi et il est
  rangé à nouveau. Règles de référence : `firestore.rules` (à coller dans la console).
- **Saisies pas encore envoyées** : `saveData` pose `localStorage.triseason_unsent` (heure du 1er enregistrement non envoyé),
  effacé quand l'envoi réussit. À l'ouverture d'une page, si la marque est là, la copie locale est gardée et renvoyée au lieu
  d'être remplacée par le cloud (sinon un repas saisi juste avant de changer de page était perdu) ; si le cloud a été modifié
  depuis par un autre appareil (`updatedAt` plus récent), les deux sont réunis (`mergeUnsent` : séances, repas, ravitaillements).
- `pushToCloud` n'envoie rien tant que les données du compte n'ont pas été lues
  (`cloudLoaded`) : un navigateur vide ne doit jamais écraser le cloud.
  Un seul envoi à la fois : pendant un envoi, seule la dernière version attend
  (jamais d'enregistrement séance par séance dans une boucle : `saveSessions`).
- Les séances ne stockent que des résumés (pas de traces GPS).
- Le document `users/{uid}` contient aussi `activeDays` (jours d'ouverture de
  l'appli, via `markActiveToday`) et `lastActive`. `pushToCloud` écrit avec
  `mergeFields: ['data', 'updatedAt']` pour ne pas les effacer : ne jamais
  revenir à un `set()` qui remplace tout le document.
- Durées en **heures décimales**, à la seconde près (`Math.round(sec) / 3600`),
  enregistrées arrondies à 6 décimales (`compactSession`) : relire les secondes avec
  `Math.round(h * 3600)`, jamais par comparaison exacte.
- **Séances compactes** (`compactSession`, appliqué à chaque enregistrement et une
  fois aux séances existantes, `data._compact`) : aucun champ vide, pas de
  « · Strava » dans les notes (`strava_id` suffit), pas de nom automatique Strava
  (« Morning Run », « Course à pied le matin »… : `STRAVA_DEFAULT_NAME`).
  Temps de course et records en texte `h:mm:ss`. **Affichage** : durées de
  séance, temps de course et records en `h:mm:ss` ; tous les totaux et moyennes
  d'heures au format `1h30` avec `TS.formatHours` (jamais « 7,5 h »).
- Limites : un document Firestore fait **1 Mo maximum** (d'où les tiroirs) ;
  la copie locale du navigateur ~5 Mo (`dataMaxBytes` : 3,5 Mo avec les tiroirs,
  850 Ko si l'ancien rangement est encore utilisé). Un accès nutritionniste
  demandera de nouvelles règles.
- Règles de sécurité Firestore (console Firebase ; copie dans `firestore.rules`) :
  seul le propriétaire peut lire/écrire `users/{userId}` **et ses sous-documents**
  (`match /users/{userId}/{document=**}`).

## Règles à respecter

1. **Dates** : une date de séance est un jour local `YYYY-MM-DD`. Ne jamais
   utiliser `toISOString()` pour produire une date (passage en UTC, donc un jour
   de décalage en France). Utiliser `TS.localDateStr(date)` et
   `TS.parseLocalDate('YYYY-MM-DD')`.
2. **Version des fichiers** : chaque page charge `theme.js`, `app.js`, `import.js`,
   `auth-guard.js`, `fit-parser.js` et `style.css` avec `?v=…`. **À chaque
   modification d'un de ces fichiers, changer ce numéro dans toutes les pages**,
   sinon un navigateur peut mélanger une page récente et un ancien `app.js`
   (pages vides). En cas de grosse modification, passer aussi le cache de
   `sw.js` à la version suivante.
3. **Firebase sur chaque page** (sauf exceptions voulues) : les 3 scripts
   `firebase-*-compat.js` puis `auth-guard.js`, dans le `<head>`, avant
   `app.js`. Sans eux, la page ne lit plus les données du compte.
4. **Design** : pro mais coloré sans excès. Fond ardoise légèrement bleuté,
   IBM Plex, accent citron vert (`--accent`) pour les boutons principaux et
   l'élément actif, couleurs de sport vives (natation bleu, vélo orange, course
   framboise) en touches : barres, fonds teintés `--*-dim`. Coins arrondis (`--r` 18 px, `--r-sm` 10 px, `--r-lg` 24 px), cartes sans filet. Pas de dégradés,
   de halos ni d'emojis décoratifs. **Lisibilité** : une carte = un titre + le chiffre ou le
   graphique, une phrase de plus au maximum ; les explications (méthode, limites, « pas un avis ») vont dans
   un « ? » (`<span class="tip-icon" data-tip="…">?</span>`, s'ouvre au toucher et au clavier : `initTooltips`) ;
   toujours « tu », nombres avec une virgule (« 28,0 km/h »), dates « 31 oct. ». Utiliser les variables de `style.css` (`--nat`, `--velo`,
   `--run`, `--text-2`…) et le repère `.sport-dot` plutôt que des emojis de sport.
   Les 3 couleurs de sport et le violet de la musculation (`--muscu` : `#9256fb`,
   clair `#4b2a85`) ont été validés (daltonisme compris) sur le fond
   sombre, et leurs versions claires (`#2273c9`, `#bd5f00`, `#cb2f63`, contraste
   ≥ 4,4 sur blanc) sur le fond clair : ne pas les modifier sans revérifier qu'elles
   restent distinguables. Thème clair : accent texte `#5a8c00`, boutons principaux
   citron vert plus vif `#93c932` avec encre sombre.
5. **Records automatiques** : créés depuis les compétitions (`compRefreshRecordsInData`),
   marqués `auto` + `comp_id`. Ne jamais toucher aux records saisis à la main.
   Course à pied (`compRunRecord`) : sur route, jamais une distance standard que la course n'atteint pas (à 0,01 km près : 4,99 km = 5 km, 4,98 km non), puis distance de course la plus proche (5 km → marathon)
   avec le temps estimé à l'allure moyenne (note sur le record) ; moins de 5 km : la plus longue des petites distances atteintes (3 km, mile, 1 km) à l'allure moyenne ; au-delà de 30 km, distance réelle
   (sauf à 3 % de 35/40 km/marathon) ; compétition `trail: true` : « Trail 23 km », distance réelle.

## RGPD et données personnelles

Les données de santé (poids, FC, puissance, ressenti, repas, hydratation) sont
des données sensibles (art. 9) : ne rien ajouter qui les envoie à un tiers sans
le dire dans `confidentialite.html` et sans accord explicite.

- **Copie locale liée à un compte** : `triseason_owner` dans le localStorage.
  `claimLocalData` efface la copie si un autre compte se connecte ;
  `TS_logout` (auth-guard.js) efface les données locales à la déconnexion et pose
  `window.TS_LOGGED_OUT` : `saveData` n'écrit plus rien ensuite (minuteries en retard).
- **Consentement** : `users/{uid}.consent = {healthData, version, at}`. Sans
  consentement à jour, `showConsentGate` bloque l'appli. Augmenter
  `CONSENT_VERSION` (app.js) redemande l'accord à tous, par ex. après une
  modification importante de la politique de confidentialité.
- **Option « Blessures, maladie et reprise »** (page Forme) : accord **séparé**,
  stocké dans `data.health.consent` (`HEALTH_CONSENT_VERSION`). Sans lui, rien
  n'est enregistré (`saveHealthPeriod` refuse, case douleur cachée). Retirer
  l'accord (`TS.disableHealth`) efface `data.health` et tous les `pain`. Pendant
  un arrêt ou une reprise, les défis s'adaptent et la série est en pause
  (`healthWeekPhase`). Uniquement des faits, aucun conseil médical. Un futur accès
  coach/nutritionniste ne doit **jamais** montrer ces informations par défaut.
- **Option « Cycle menstruel »** (page Forme) : accord **séparé** dans `data.cycle.consent`
  (`CYCLE_CONSENT_VERSION`), sans lui rien n'est enregistré (`cycleEdit` refuse) ; `data.cycle =
  {mode, starts, period_days, signs}` ; `cycleInfo` / `cyclePhaseOn` (phases seulement en cycle naturel avec
  une durée moyenne) / `cyclePredicted` / `cycleImpact` ; couleur `--cycle` (rose `#f472d0`, clair `#c638c9`) pour les règles (calendrier, graphique de forme) ; niveau de douleur du jour `data.cycle.pain[jour]` (1 à 10, seulement avec un signe de `CYCLE_PAIN_SIGNS` : crampes, maux de tête ; `setCyclePain` / `cyclePainOn` / `cyclePainStats`, barres roses en bas du graphique de forme) ; retirer l'accord (`TS.disableCycle`) efface tout.
  Estimations, jamais d'avis médical ni de contraception ; jamais montré à un coach par défaut.
- **Effacement** : `TS.resetAllData()` (données à zéro, compte gardé) et
  `TS.deleteAccount(password)` (réauthentification, suppression du document
  Firestore puis du compte Auth). Profil → « Supprimer mon compte ».
- **Mot de passe oublié** : `sendPasswordResetEmail` sur login.html (message
  identique que le compte existe ou non).
- `confidentialite.html` : politique de confidentialité, mentions légales,
  conditions d'utilisation. Page publique : **ne pas** y inclure auth-guard.js.
  Éditeur : Nathan SIMON (particulier) ; site sur GitHub Pages ; Firestore en
  région eur3 (UE) ; comptes inactifs supprimés après 3 ans (engagement écrit
  dans la politique, pas encore automatisé).
- **Pas de ressource tierce inutile** : polices IBM Plex servies depuis
  `fonts/` (pas de Google Fonts), Chart.js et ZXing (scan de code-barres, chargé
  seulement au scan) depuis `vendor/` (pas de CDN). Seuls les scripts Firebase
  (gstatic.com) restent externes. Exception voulue : la recherche de produits
  (Nutrition) appelle Open Food Facts, uniquement quand l'utilisateur cherche,
  avec seulement le texte tapé ou le code-barres (écrit dans `confidentialite.html`).
  Même chose pour Strava (api.strava.com, seulement si l'utilisateur l'a connecté),
  le serveur TriSeason sur Cloudflare, et les rappels (seulement si la personne les active : messages chiffrés
  transmis par Apple, Google ou Mozilla).

## Rapport hebdomadaire

`tools/weekly-report/` : script Node en lecture seule (clé de compte de service
dans les variables d'environnement `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`,
clé Resend en secret réseau injecté par le proxy), lancé chaque lundi matin par
une tâche planifiée Claude qui affiche le rapport dans la conversation du
propriétaire et l'envoie par e-mail. Il reprend aussi la feuille de route (fait
la semaine, à faire maintenant, ensuite) et des graphiques d'évolution sur 8
semaines (`computeTrends`) : dans le tableau « Fait », mettre la
**vraie date de fusion**. Jamais visible dans l'appli. Voir son README. Tests : `npm test` dans ce
dossier.

## Vérifier un changement

Lancer les tests automatiques avant chaque pull request :
`cd tools/app-tests && npm install && node run.mjs` (navigateur invisible,
Firebase simulé, données de test). Tout doit passer. Ajouter un test dans
`run.mjs` pour chaque bug corrigé ou chaque règle importante (voir son README).
Les mêmes tests tournent chaque lundi à 6h53 et leur résultat figure dans le
rapport hebdomadaire.

Pour un changement visuel, faire aussi une capture d'écran (Playwright) et la
regarder. Pour les dates, tester avec le fuseau `Europe/Paris`.
