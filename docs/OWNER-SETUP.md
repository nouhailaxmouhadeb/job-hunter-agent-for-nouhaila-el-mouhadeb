# Connexions à finaliser — Nouhaila El Mouhadeb

L'installation d'une intégration et son fonctionnement réel sont vérifiés séparément. Les secrets restent dans les réglages des services, jamais dans Trello, GitHub ou une conversation.

## Connexion à l'espace privé avec Supabase

Dans Vercel → le projet → Storage → Supabase → **Open**, ouvre le projet existant. Cela évite de créer une seconde base.

Dans **Authentication → URL Configuration**, enregistre :

```text
Site URL
https://job-hunter-agent-for-nouhaila-el-mo.vercel.app

Redirect URL autorisée
https://job-hunter-agent-for-nouhaila-el-mo.vercel.app/auth/callback
```

Page directe : https://supabase.com/dashboard/project/mrfvycbvubeslgrngbhz/auth/url-configuration

Le compte propriétaire est précréé par l'opérateur. Désactive les inscriptions publiques dans les réglages d'authentification. Vérifie ensuite qu'un lien demandé depuis **Owner sign-in** arrive à ton adresse et rouvre l'application. Le service d'envoi par défaut de Supabase impose des restrictions de destinataires et de fréquence ; un fournisseur d'email peut être nécessaire si l'envoi est refusé.

## CV et disponibilité

Dans **My profile & CV**, relis le texte extrait et les faits avant de les valider pour Gemini. Les connaissances de base, les niveaux de langue et la pratique indépendante sur des données fictives doivent conserver leurs limites réelles. Une compétence absente du CV ne doit pas devenir une qualification inventée.

La recherche initiale indique janvier 2027. Choisis la disponibilité réelle dans les préférences et vérifie sa cohérence avec le CV, à corriger séparément si nécessaire. Aucun original n'est remplacé automatiquement. Les lettres ne doivent pas affirmer une date encore contestée.

## Vérifier Gemini

Connectée comme propriétaire, ouvre **Settings → Test AI connection**. Ce test limité envoie une demande fictive de connexion, sans ton CV ni une offre. Un succès confirme un appel réel au modèle à cet instant ; il ne garantit pas des crédits illimités.

Si le résultat signale des crédits manquants, choisis dans Vercel les crédits/conditions du Gateway ou configure une clé Gemini directement dans les secrets du projet. Aucun achat ni réapprovisionnement automatique n'est activé par le code. Ne partage jamais une clé dans Trello ou le chat. Après correction, reprends explicitement les évaluations bloquées dans l'espace privé.

## Connecter Gmail

Cette connexion utilise **ton propre client OAuth Google**, pas une connexion Gmail de ChatGPT.

1. Dans [Google Cloud Console](https://console.cloud.google.com/), active **Gmail API** dans le projet choisi.
2. Configure l'écran de consentement/Google Auth Platform. En mode Testing, ajoute ton compte comme utilisateur de test.
3. Crée un client OAuth **Web application** nommé pour le projet.
4. Renseigne exactement :

   ```text
   Origine autorisée
   https://job-hunter-agent-for-nouhaila-el-mo.vercel.app

   URI de redirection
   https://job-hunter-agent-for-nouhaila-el-mo.vercel.app/api/gmail/callback
   ```

5. Enregistre l'identifiant et le secret dans Vercel →Settings →Environment Variables sous `GOOGLE_OAUTH_CLIENT_ID` et `GOOGLE_OAUTH_CLIENT_SECRET`. Redéploie après modification. L'opérateur conserve également la clé de chiffrement des jetons.
6. Dans l'application, connectée comme propriétaire, clique **Connect Gmail** et relis le consentement Google. La permission demandée permet uniquement l'envoi.

Chaque candidature affiche ensuite le destinataire, sa provenance, l'objet, le message et les pièces jointes. Tu dois approuver chaque envoi. Aucun email de recruteur n'est inventé. Pour un portail externe, utilise le lien et les documents préparés. Une autorisation de connexion à Gmail n'autorise pas l'envoi automatique d'une candidature.

## Trello

Après les vérifications, ajoute le nom complet et les deux liens dans les **commentaires de la carte désignée par le professeur**, ou joins les deux liens à cette même carte avec le nom complet. Le modèle [TRELLO-SUBMISSION.md](TRELLO-SUBMISSION.md) précise le statut réel à conserver. Le professeur doit pouvoir accéder au dépôt GitHub privé.
