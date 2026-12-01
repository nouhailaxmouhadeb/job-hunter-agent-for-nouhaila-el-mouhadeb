# Derniers réglages — Nouhaila El Mouhadeb

L'application et les recherches serveur sont en service. Les derniers réglages concernent l'accès personnel à l'IA et l'accès du professeur au code.

## 1. Ouvrir ton espace privé

Ouvre https://job-hunter-agent-for-nouhaila-el-mo.vercel.app puis **Settings & connections**. Dans **Your email address**, saisis l'adresse propriétaire du projet et clique **Email me a sign-in link**.

Tu peux ouvrir le lien reçu si les URL Supabase sont configurées. L'option **Use the sign-in link from your email** permet aussi de copier le lien original du bouton de l'email, avant de l'ouvrir, puis de le coller dans le champ privé et de cliquer **Sign in with this link**. Cette option vérifie le jeton auprès de Supabase sans suivre sa redirection. Un lien expiré ou déjà utilisé nécessite une nouvelle demande. La livraison des emails reste soumise aux restrictions du service Supabase.

Pour configurer le parcours normal en un clic, ouvre le projet Supabase existant depuis Vercel → Storage → Supabase → Open, puis Authentication → URL Configuration :

```text
Site URL
https://job-hunter-agent-for-nouhaila-el-mo.vercel.app

Redirect URL
https://job-hunter-agent-for-nouhaila-el-mo.vercel.app/auth/callback
```

Le compte propriétaire existe déjà ; les inscriptions publiques peuvent être désactivées dans les réglages Supabase.

## 2. Connecter Gemini

Codex construit le site. Les évaluations exécutées automatiquement par le serveur utilisent l'API du modèle configuré.

1. Crée ou récupère ta clé sur https://aistudio.google.com/api-keys.
2. Connectée au site, ouvre **Settings & connections → Connect your evaluations**.
3. Colle la clé dans **Google AI Studio API key**, puis clique **Save private key**.
4. Clique **Test AI connection**. Ce test limité n'envoie ni CV ni annonce.

La clé est chiffrée et le champ visible est effacé après l'enregistrement. Les quotas, prix et conditions du projet Google choisi s'appliquent ; le budget Vercel de 1 $ ne couvre pas les appels Google directs. Le Gateway Vercel reste une autre option après sa vérification de compte/paiement. Aucun achat ni réapprovisionnement n'est automatique. Les clés restent dans les réglages privés du site.

## 3. Valider le CV et la disponibilité

Dans **My profile & CV**, relis le texte et les faits extraits du PDF fourni puis valide-les. Conserve les limites réellement indiquées : connaissances de base, pratique indépendante sur données fictives, niveaux de langue. Les suggestions ne remplacent jamais l'original.

Vérifie aussi la date dans les préférences : la recherche initiale indique janvier 2027 et toute divergence avec le CV reste signalée. Les lettres ne doivent pas affirmer une disponibilité contestée.

Après validation du CV, les évaluations sont mises en file. Si la file reste bloquée après correction de l'IA, utilise l'action de reprise des évaluations. La recherche et la file éligible continuent côté serveur lorsque tu fermes le tableau de bord.

## 4. Préparer une candidature Gmail

Sélectionne une offre, génère puis relis la lettre et le message. Le destinataire doit avoir une provenance vérifiable ; pour un portail, utilise son lien et les documents préparés.

Dans le parcours Gmail web, approuve le brouillon exact, télécharge le CV et la lettre, ouvre le brouillon dans ton Gmail, joins manuellement les documents puis clique toi-même sur **Envoyer**. Ouvrir Gmail ne marque pas la candidature comme envoyée. Une modification du brouillon impose une nouvelle relecture.

Le mode API est une option séparée : il nécessite un client OAuth Google, la permission `gmail.send` et le consentement du compte. Sa configuration est décrite dans [DEPLOYMENT.md](DEPLOYMENT.md). Une connexion Gmail dans ChatGPT ne fournit pas de jeton réutilisable au site Vercel.

## 5. Rendre le code accessible au professeur

La publication du code a été autorisée, mais le connecteur ne possède pas les droits administrateur GitHub nécessaires pour changer sa visibilité. Depuis ton compte, ouvre :

https://github.com/nouhailaxmouhadeb/job-hunter-agent-for-nouhaila-el-mouhadeb/settings

Tout en bas : **Danger Zone → Change repository visibility → Public**, puis confirme. Si tu conserves le dépôt privé, donne un accès au professeur. Le CV et les clés ne font pas partie du dépôt.

Enfin, ajoute les deux liens et ton nom complet dans les commentaires de la carte Trello désignée par le professeur, ou joins les deux liens nommés sur cette même carte. Le texte [TRELLO-SUBMISSION.md](TRELLO-SUBMISSION.md) conserve les limites d'activation encore réelles.
