# Serveur ORKA (Cloudflare Workers)

Un tout petit programme en ligne, gratuit, qui fait trois choses :

1. **Strava** : garder la *clé secrète* de l'appli Strava. Le site ne peut pas
   la contenir (tout le monde peut lire le code d'un site). Le serveur s'en sert
   pour obtenir les clés d'accès d'un utilisateur, les renouveler (toutes les
   6 heures) et retirer l'accès à la déconnexion.
2. **Open Food Facts** : relayer la recherche d'aliments vers leur nouvelle
   recherche, plus rapide, qui refuse les appels venant directement d'un site.

3. **Rappels sur le téléphone** (facultatifs, désactivés au départ) : envoie les
   notifications à l'heure choisie (séances prévues le matin, repas le soir).

Pour Strava et Open Food Facts il n'enregistre rien et ne lit aucune séance : ce
sont les navigateurs des utilisateurs qui lisent leurs séances chez Strava. Pour les
rappels, il garde seulement, par appareil qui les a activés : un identifiant aléatoire,
l'adresse de notification du téléphone, les heures choisies, les dates où une séance est
prévue (sans détail), le dernier jour où un repas a été noté, les dates des courses à venir,
le nombre de séances sans ressenti, le matériel proche de son seuil (identifiant, état et
sport, sans le nom) et les mois avec des séances. Jamais une séance, un repas ni un nom. Fiche effacée à la désactivation, à la déconnexion, ou après 60 jours sans ouvrir ORKA.

Fichier à copier : `worker.js`. Test automatique : dans `tools/app-tests`
(« Serveur ORKA… »).

## Mise en place (une seule fois, environ 10 minutes)

### 1. Créer l'appli Strava
Sur un ordinateur : <https://www.strava.com/settings/api>

| Champ | Valeur |
|---|---|
| Nom de l'application | ORKA |
| Catégorie | Analyse des performances |
| Site web | l'adresse complète de ORKA |
| Description | Suivi d'entraînement triathlon et nutrition : ORKA importe tes séances pour les relier à ce que tu manges et à ta forme. |
| Domaine du rappel d'autorisation | le nom du site seul, ex. `nathansimon-gif.github.io` |
| Icône | `icon-512.png` (racine du dépôt) |

Strava affiche ensuite l'**ID client** (pas secret) et le **secret client**
(secret : ne le colle que dans Cloudflare, étape 3).

### 2. Créer le serveur
1. Créer un compte gratuit sur <https://dash.cloudflare.com/sign-up>.
2. Menu **Compute (Workers)** → **Workers & Pages** → **Create** → **Start with Hello World!**
   (ou « Create Worker »). Nom : `triseason`. **Deploy**.
3. **Edit code** : tout effacer, coller le contenu de `worker.js`, **Deploy**.
4. Noter l'adresse affichée, du type `https://triseason.<ton-nom>.workers.dev`.

### 3. Donner les réglages au serveur
Dans le Worker → **Settings** → **Variables and Secrets** → **Add** :

| Type | Nom | Valeur |
|---|---|---|
| Text | `STRAVA_CLIENT_ID` | l'ID client Strava |
| **Secret** | `STRAVA_CLIENT_SECRET` | le secret client Strava |
| Text | `ALLOWED_ORIGIN` | l'adresse du site sans rien après le nom, ex. `https://nathansimon-gif.github.io` |

Puis **Deploy**.

### 4. Brancher le site
Dans `app.js`, remplir les deux réglages publics (Claude le fait) :

```js
const STRAVA_CLIENT_ID = '12345';
const TS_SERVER_URL = 'https://triseason.<ton-nom>.workers.dev';
```

Tant qu'ils sont vides, la carte Strava n'apparaît pas dans Profil et la
recherche d'aliments interroge directement Open Food Facts.

## Rappels sur le téléphone (une seule fois, environ 15 minutes)

Tant que ces réglages manquent, la carte « Rappels » de Profil → Paramètres répond
« pas encore disponibles » et rien n'est envoyé.

1. **Fabriquer les clés d'envoi** : ouvrir
   <https://nathansimon-gif.github.io/TriSeason/tools/server/cles-rappels.html>, puis « Fabriquer mes clés ».
   La page travaille dans le navigateur : personne d'autre ne voit les clés. Laisser la page ouverte.
2. **Créer l'espace de stockage** : Cloudflare → **Storage & databases** → **KV** → **Create** → nom `orka-rappels`.
3. **Le relier au Worker** : Worker `triseason` → **Settings** → **Bindings** → **Add** → **KV namespace** →
   *Variable name* : `NOTIF` → choisir `orka-rappels` → **Deploy**.
4. **Les trois réglages** : Worker → **Settings** → **Variables and Secrets** → **Add** :

   | Type | Nom | Valeur |
   |---|---|---|
   | Text | `VAPID_PUBLIC_KEY` | la clé publique de la page |
   | **Secret** | `VAPID_PRIVATE_KEY` | la clé privée de la page (jamais ailleurs) |
   | Text | `VAPID_SUBJECT` | `mailto:tri.season.tracker@gmail.com` |

5. **Le déclencheur** : Worker → **Settings** → **Triggers** → **Cron Triggers** → **Add** → `*/15 * * * *`
   (toutes les 15 minutes).
6. **Le nouveau code** : **Edit code** → tout effacer → coller le contenu de `worker.js` → **Deploy**.
7. **Tester sur le téléphone** : ajouter ORKA à l'écran d'accueil (iPhone avec iOS 16.4 ou plus : Safari →
   Partager → Sur l'écran d'accueil), l'ouvrir depuis l'icône, Profil → Paramètres → Rappels → **Activer**,
   autoriser les notifications, puis **Envoyer un test**.

Les six rappels (heure par défaut, en heure locale de la personne) :

| Rappel | Quand |
|---|---|
| Séances prévues du jour | 8 h, s'il y en a une |
| Repas du jour | 21 h, si aucun repas n'est noté aujourd'hui |
| Course dans 7 jours | 8 h, le matin du jour J-7 |
| Ressenti à noter | 10 h, le lendemain de la dernière séance quand 5 séances des 30 derniers jours n'ont pas de ressenti, au plus tous les 14 jours |
| Équipement | 9 h, quand un équipement passe à « proche de son seuil » ou « seuil atteint » (ce qui l'était déjà à l'activation ne déclenche rien) |
| Résumé du mois | 8 h le 1er du mois, si le mois écoulé a des séances |

Un rappel manqué reste envoyable 3 heures après son heure. La personne règle l'heure des rappels
séances, repas, course et résumé ; le ressenti et l'équipement ont une heure fixe.

## Limites à connaître
- **Strava** : 10 utilisateurs connectés possibles tout de suite. Au-delà, faire
  la demande de validation sur la page de l'appli Strava (gratuite, délai non
  garanti). L'abonnement Strava du compte qui a créé l'appli doit rester actif.
- **Cloudflare (gratuit)** : 100 000 appels par jour, très au-delà des besoins. Rappels : 1 000
  écritures KV par jour (une par appareil et par jour, plus une à chaque changement de réglage,
  de séance prévue ou de repas), largement assez pour quelques dizaines d'appareils.
- **Rappels** : sur iPhone, seulement dans l'appli ajoutée à l'écran d'accueil (iOS 16.4 ou plus).
- Les séances arrivent quand l'utilisateur ouvre ORKA (au plus une
  vérification toutes les 15 minutes par appareil), pas en temps réel.
