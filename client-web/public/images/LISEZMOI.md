# Images de SahaLink

Déposez vos images ici **avec exactement ces noms**. Tant qu'un fichier est absent, l'interface affiche
un visuel de repli (dégradé médical + pictogramme) : rien ne casse. Après ajout, reconstruisez le client :
`docker compose up -d --build client-web` (ou rechargez la page en développement avec `npm run dev`).

Format conseillé : **JPG** (ou WebP renommé en .jpg), compressé (< 300 Ko), sans texte incrusté.

| Fichier | Où il apparaît | Format conseillé | Idée de visuel |
|---|---|---|---|
| `connexion.jpg` | panneau gauche de la page de connexion (assombri par un voile sarcelle) | 1600 × 1800, portrait | façade d'hôpital, couloir lumineux, équipe soignante |
| `banniere-medecin.jpg` | bannière du tableau de bord médecin | 900 × 600 | médecin avec stéthoscope / tablette |
| `banniere-patient.jpg` | bannière d'accueil de l'espace patient | 900 × 600 | patient âgé à domicile avec un capteur, proche aidant |
| `banniere-admin.jpg` | bannière du tableau de bord administration | 900 × 600 | accueil / bureau administratif de l'hôpital |
| `banniere-ambulancier.jpg` | bannière « Mes missions » | 900 × 600 | ambulance, équipage |
| `banniere-surveillance.jpg` | bannière « Surveillance en direct » | 900 × 600 | moniteur de constantes, montre connectée |
| `medecins/M-01.jpg` … `medecins/M-05.jpg` | photo du médecin traitant (espace patient) | 400 × 400, carré | portrait |
| `equipe/<identifiant>.jpg` | avatar dans la barre de navigation (ex. `equipe/dr.chaabane.jpg`, `equipe/admin.facturation.jpg`, `equipe/ambulancier.nour1.jpg`) | 400 × 400, carré | portrait |

Médecins : M-01 Dr Ines Chaabane (cardiologie), M-02 Dr Walid Ferchichi (cardiologie), M-03 Dr Rym Saadaoui (pneumologie),
M-04 Dr Bilel Mejri (pneumologie), M-05 Dr Asma Dridi (gériatrie).

Utilisez des images dont vous avez les droits (photos personnelles, banques libres de droits comme
Unsplash ou Pexels, ou images générées). Évitez toute photo de vrai patient.
