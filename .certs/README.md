# Certificats racine supplémentaires (facultatif, développement local)

Certains antivirus (Avast, Kaspersky…) ou proxys d'entreprise inspectent le HTTPS avec leur propre
certificat racine : `npm install` et `pip install` échouent alors **dans les builds Docker**
(« unable to verify the first certificate »).

Déposer ici le certificat racine au format PEM avec l'extension `.crt` : les étapes de build
(`npm ci`, `pip install`) l'ajoutent au magasin de confiance. Les images finales n'en dépendent pas.

Sur une machine « propre » (ex. celle du correcteur), ce dossier ne contient que ce README : rien ne change.
Les fichiers `.crt` / `.pem` de ce dossier sont ignorés par git.
