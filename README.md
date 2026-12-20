# OUTCOINS-POW-1

Réseau expérimental public indépendant. Le registre de comptes OUT et les OUT-POW ne sont pas interchangeables. Aucun transfert des soldes historiques. Aucun droit bancaire ou prix garanti. Bloc initial sans attribution. Récompense de 50 unités divisée par deux après chaque tranche de 210 000 blocs, maturité de 100 blocs. Cible de 600 secondes ajustée tous les 2016 blocs. La durée réelle dépend de la puissance disponible. Cette chaîne utilise Ed25519, le double SHA-256 et un format JSON distinct de Bitcoin.

## Windows, Node.js 24

Extraire dans un dossier personnel. Dans PowerShell, exécuter node cli.mjs create une seule fois. La clé chiffrée est dans outcoins-wallet.dpapi, liée au profil Windows courant. Elle ne dispose pas de phrase de récupération. Ne jamais la publier ou la joindre à une demande. Ne pas utiliser pour des actifs de valeur. La commande node cli.mjs address affiche la clé publique. La variable OUT_KEY permet de choisir le chemin du fichier.

- node cli.mjs verify vérifie la chaîne publiée par le nœud choisi.
- node cli.mjs mine lance le calcul volontaire jusqu’à Ctrl+C. La commande once s’arrête au premier bloc accepté. Le mineur utilise les transactions et la cible du serveur choisi. Pour les vérifier indépendamment, exploiter son propre nœud.
- node cli.mjs balance affiche le solde disponible pour le bloc suivant. La commande node cli.mjs send ADRESSE MONTANT signe localement puis transmet une transaction sans frais. Utiliser un point pour les décimales. Contrôler le destinataire et attendre plusieurs confirmations. Les paiements en attente peuvent disparaître après un redémarrage.
- node node.mjs démarre un nœud local sur 127.0.0.1 port 8791. La base chain.sqlite est créée dans le dossier courant. Pour servir une archive, placer outcoins.zip à côté du programme et définir SERVE_ZIP=1.
- Dans un second terminal PowerShell, utiliser les deux lignes suivantes pour synchroniser un nœud local avec le serveur public. Ajouter un processus par pair HTTPS de confiance. La synchronisation est bidirectionnelle et vérifie les blocs reçus. Pour publier un autre nœud, utiliser un proxy TLS sans le préfixe local /pow et limiter les requêtes à 8 Ko.

```powershell
$env:OUT_NODE='http://127.0.0.1:8791'
node cli.mjs peer https://outcoins.bstudiocorp.site/pow
```

Pas de découverte automatique. Le client relit actuellement toute la chaîne. Le nœud conserve les branches secondaires, vérifie le travail cumulé, garde les transactions en attente en mémoire et ne fournit pas de protection complète contre les abus. Un petit réseau est particulièrement exposé aux réorganisations. Aucun audit indépendant.
