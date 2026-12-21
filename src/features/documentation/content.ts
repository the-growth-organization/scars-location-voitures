/**
 * Documentation fonctionnelle de l'application (menu « Documentation » du back-office).
 * Format du texte : « ### » intertitre, « - » liste, ligne vide = nouveau paragraphe, **gras**.
 * adminOnly : section affichée seulement à l'administrateur.
 */
export type DocSection = { id: string; title: string; adminOnly?: boolean; body: string };

export const DOC: DocSection[] = [
  {
    id: "presentation",
    title: "Vue d'ensemble",
    body: `Dizy Cars est un site de location de voitures au Maroc. Il réunit un **site public**, où les clients découvrent les voitures et réservent, et un **back-office**, où l'équipe gère les agences, le parc, les réservations, les clients et la communication.

### Les trois profils
- **Client** : il consulte le site, réserve une voiture et suit ses réservations depuis son espace.
- **Gestionnaire** : membre de l'équipe. Il gère les voitures, les réservations, les clients et les prospects de son périmètre.
- **Administrateur** : il a accès à tout. Il crée les agences et les gestionnaires, règle le site public, les modèles d'email et la sécurité.

### Neuf langues
Toute l'application existe en français, darija, arabe, anglais, espagnol, allemand, japonais, chinois et coréen. La langue se choisit en haut à droite avec le drapeau. L'arabe et la darija s'affichent de droite à gauche. Les emails partent dans la langue du destinataire.

### Désactiver ou supprimer
Une agence, un gestionnaire ou un client se **désactive** (avec un motif quand il est demandé) et se réactive plus tard. L'administrateur peut aussi les **supprimer**, un par un ou en action groupée : une fenêtre demande de taper la phrase exacte (« Delete Agency », « Delete Managers », « Delete Client »…). Une fiche supprimée disparaît des listes et ne peut plus se connecter, mais son historique (réservations, actions) reste complet. Une voiture et une réservation ne se suppriment jamais : on les désactive ou on les annule.

### Le bandeau du haut
Le bandeau noir en haut de chaque page, sur le site comme dans le back-office, rappelle l'ouverture 24h/24 et 7j/7, la phrase de livraison gratuite, les réseaux sociaux, l'email, le téléphone et le WhatsApp. Son contenu se règle dans **Site public**.`,
  },
  {
    id: "public",
    title: "Le site public",
    body: `### Menu
Le menu propose **Nos voitures**, **Réservation**, **Nos agences**, **À propos** et **Contact**. « Nos agences » n'apparaît que s'il y a au moins deux agences actives ; avec une seule agence, ses coordonnées sont reprises dans Contact.

### Accueil
La recherche demande le **lieu de prise en charge** (liste des agences, avec leur adresse), la **date de départ** et la **date de retour**, obligatoires, et les **heures**, facultatives. Aucune connexion n'est nécessaire. Plus bas, les voitures sont regroupées par type de carrosserie, par ville ou par agence.

### Nos voitures
Le catalogue se filtre par ville, dates, catégorie, boîte, carburant, nombre de places et prix. La fiche d'une voiture affiche ses photos, ses caractéristiques, son prix par jour, une éventuelle promotion et ses disponibilités.

### Résultats de la recherche
La page Réservation affiche le **nombre de voitures disponibles** sur la période, un tri par **prix** ou par **nom**, et pour chaque voiture le prix total, le prix par jour et deux boutons : **Afficher tous les détails** et **Réserver cette voiture**.

### Réserver une voiture
La page de réservation reprend tous les détails de la voiture, puis :
- le **lieu de départ** : par défaut l'agence de la voiture ; la liste propose aussi toutes les villes du Maroc, pour une **livraison** dans la ville choisie. La voiture est rendue au même endroit, sauf si le client coche **Lieu de retour différent**, qui affiche le lieu de retour ;
- seules les voitures **disponibles** sont présentées sur la page d'accueil ; la recherche propose les agences et **toutes les villes du Maroc** (livraison de la voiture dans la ville choisie) ;
- les dates et les heures (facultatives) ;
- les **suppléments** (« Vous avez besoin d'un chauffeur ? », GPS, siège enfant, siège bébé, assistance…), facturés par jour ou une seule fois ;
- le récapitulatif : location, suppléments, code promo, **dépôt de garantie** et **somme totale** ;
- la case **J'accepte les conditions générales**, avec un lien qui les affiche dans une fenêtre. Les conditions précisent que le client est inscrit automatiquement à la newsletter.

Au clic sur **Réserver**, le visiteur non connecté choisit :
- un **réseau social** (Google, Apple, Facebook, X, TikTok, Instagram) ; à son retour, il complète son numéro de carte d'identité et de permis ;
- **J'ai un compte** : email et mot de passe ;
- **Nouveau client** : civilité, nom, prénom, ville, téléphone (la case « Mon numéro WhatsApp est différent » affiche le champ WhatsApp) et email, facultatif mais recommandé (pour recevoir la réservation et récupérer son compte).

Un nouveau client est connecté automatiquement. Comme il n'a pas encore de mot de passe, une fenêtre s'ouvre aussitôt la réservation envoyée et lui demande de **choisir son mot de passe et de le retaper** (sauf s'il s'est connecté avec un réseau social). Il arrive ensuite sur le **récapitulatif** de sa réservation, avec le message « demande prise en compte, réponse sous 1 heure maximum » (délai réglable). La réservation commence **en attente de réservation** (c'est le libellé vu par le client) : l'administrateur et les responsables de l'agence et de la voiture reçoivent un email avec les boutons **Accepter** et **Refuser**.

### Pages d'information
**À propos** (qui nous sommes, mission, vision, services), **Contact** (adresse, carte, email, téléphone, WhatsApp, réseaux sociaux et formulaire), **Conditions de location** et **Confidentialité**. Tous ces textes se modifient dans Site public, langue par langue.

### Créer un compte
Pour **créer un compte**, le client indique sa civilité (obligatoire), son nom, son prénom, sa ville, son téléphone (obligatoire, avec la case « c'est mon WhatsApp », sinon un numéro WhatsApp facultatif), son email (facultatif) et un mot de passe. Il se connecte ensuite avec son **email ou son téléphone**.

Chaque champ mot de passe a un **œil** : un clic affiche ce qui a été saisi, un second le masque.

### Protection anti-robot
La connexion, l'inscription, le mot de passe oublié, la réservation et le formulaire de contact sont protégés par reCAPTCHA v3, invisible pour le visiteur.`,
  },
  {
    id: "client-space",
    title: "L'espace client",
    body: `L'espace client ressemble à la fiche d'un gestionnaire, avec quatre onglets :
- **Informations** : civilité et téléphone obligatoires, WhatsApp, ville, carte d'identité, permis ;
- **Réservations** : toutes ses locations, avec la vraie photo de chaque voiture ;
- **Documents de voyage** : carte d'identité et permis, recto et verso, déposés une fois pour toutes ;
- **Historique** : inscription, connexions et déconnexions, réservations, confirmations, départs, retours, prolongations, documents déposés et mot de passe défini.

Un client connecté sans mot de passe (compte créé pendant une réservation) voit d'abord un écran qui lui demande de le choisir et de le retaper.

### Le récapitulatif d'une réservation
Tous les détails (agences, dates et heures, chauffeur, suppléments, total, caution) avec les boutons **Imprimer**, **Télécharger en PDF**, **Contrat PDF** et **Signer le contrat** (dès que la réservation est confirmée ; le bouton devient **Contrat co-signé final** une fois les deux signatures posées), **Annuler** (tant que c'est possible) et **Prolonger**. Une prolongation est une **demande** : l'équipe qui valide reçoit un email avec Accepter / Refuser, puis le client reçoit la réponse par email. Le client y dépose aussi son **permis** et sa **carte d'identité**, recto et verso ; ces documents sont privés et visibles par l'équipe dans la réservation.

Un client ajouté par l'équipe avec un email reçoit une invitation : il choisit son mot de passe puis complète son profil.`,
  },
  {
    id: "backoffice",
    title: "Le back-office",
    body: `Le menu de gauche donne accès au **Tableau de bord**, à **Mes agences**, aux **Gestionnaires**, au **Parc automobile** (sous-menu **Toutes les voitures**, puis une entrée par agence), aux **Clients**, aux **Réservations**, aux **Messages**, aux **Emails** et à cette **Documentation**. L'administrateur a en plus **Site public**, **Contrat**, **Suppléments**, **SEO**, **Sécurité** et **Sauvegarde** ; le gestionnaire a **Mon profil**. En haut à droite : thème clair ou sombre, menu du compte (historique, mes voitures, déconnexion) et langue.

### Les tableaux
Tous les tableaux fonctionnent de la même façon :
- recherche globale et filtre par colonne (texte, liste ou liste avec saisie, comme la ville) ;
- tri en cliquant sur l'en-tête ;
- choix des colonnes affichées et du nombre de lignes, mémorisés pour chaque utilisateur ;
- **sélection multiple** avec les cases à cocher, puis **actions groupées** sur les lignes cochées ;
- **export** de ce qui est affiché en PDF, CSV, Word, PowerPoint, JSON, XML ou texte.

### Tableau de bord
Les départs et retours du jour, les réservations en attente et les chiffres clés.

### Statistiques et graphiques
Le tableau de bord, les listes (agences, gestionnaires, réservations, parc) et les fiches (agence, gestionnaire, voiture : onglet **Statistiques**) montrent les 12 derniers mois : chiffre d'affaires et locations par mois, taux d'occupation, panier moyen, durée moyenne, demandes perdues, répartition par état, par agence, par catégorie, jours de départ et voitures qui rapportent le plus. Un gestionnaire ne voit que son périmètre. Au-dessus des listes, le titre **Statistiques des 12 derniers mois** replie ou déplie les graphiques.`,
  },
  {
    id: "agencies",
    title: "Les agences",
    body: `**Mes agences** liste toutes les agences, actives et désactivées. On y retrouve la ville, l'adresse, le téléphone, le WhatsApp, les **responsables** (photo, civilité, nom et prénom, téléphone et email, chaque nom menant à la fiche du gestionnaire), le nombre de voitures et le statut.

### Actions groupées (administrateur)
Cochez des agences pour les **désactiver** (motif obligatoire), les **réactiver** ou les **supprimer** (taper « Delete Agency » ou « Delete Agencies »). Une agence qui a encore des voitures en service ne peut être ni désactivée ni supprimée : déplacez ou désactivez d'abord ses voitures. La suppression existe aussi sur la fiche de l'agence.

### La fiche d'une agence
- **Statistiques** : voitures, voitures en location, en réparation, gestionnaires, locations et chiffre d'affaires (total et 30 derniers jours).
- **Informations** : nom, ville, adresse, téléphone, WhatsApp, agence d'aéroport, site web et réseaux sociaux (Facebook, Instagram, LinkedIn, X, TikTok). C'est aussi là qu'on la désactive ou la réactive.
- **Responsables** : 0, 1 ou plusieurs gestionnaires. Les responsables valident les réservations au départ de l'agence et en sont automatiquement membres.
- **Gestionnaires** : les gestionnaires rattachés à l'agence. Les responsables et l'administrateur en font toujours partie.
- **Voitures** : entre parenthèses, le nombre de voitures affectées à l'agence.

### Affecter des responsables et des gestionnaires
Les onglets Responsables et Gestionnaires fonctionnent de la même façon. « Tous » affiche toute l'équipe, « Affectés » seulement les personnes cochées. Une recherche filtre par nom, téléphone ou email. Cochez ou décochez, puis **Enregistrer**. Le bouton **Exporter** produit la liste des affectés en PDF, Word, CSV… Un gestionnaire nouvellement rattaché est annoncé par email à l'équipe de l'agence.

### Affecter des voitures
L'onglet Voitures affiche **Affectées** (agence principale ou agence supplémentaire) ou **Toutes**. Cochez des voitures puis **Affecter à l'agence** ou **Retirer de l'agence**. On ne retire pas ici une voiture de son agence principale : on change l'agence principale dans la fiche de la voiture. Les autres actions groupées du parc sont aussi disponibles, ainsi que l'export.

### Une seule agence
Avec une seule agence active, le site public masque « Nos agences » et affiche ses coordonnées dans Contact.`,
  },
  {
    id: "managers",
    title: "Les gestionnaires",
    body: `### Créer un gestionnaire (administrateur)
La fiche comprend l'identité, le contact, la ville, le contrat (CDI, CDD ou Freelance), la photo et les pièces d'identité (CINE, permis), facultatives à l'inscription et conservées de façon privée. Le gestionnaire reçoit une **invitation** par email : il reste « Invitation en attente » jusqu'à ce qu'il choisisse son mot de passe.

### La liste
Recherche, filtres, export et actions groupées : désactiver (avec motif), réactiver, renvoyer l'invitation et **supprimer** (taper « Delete Manager » ou « Delete Managers »), aussi possible depuis la fiche. Un gestionnaire supprimé ne peut plus se connecter ; ses actions passées restent dans l'historique. On ne peut pas supprimer son propre compte.

### La fiche d'un gestionnaire
Statistiques, informations, **Périmètre** (en un seul onglet : l'affectation des agences — toutes les agences existantes, filtrables par ville et par « affectées / non affectées » —, la règle d'affectation automatique des voitures et les voitures affectées), deals, rendez-vous, réalisations et historique.

### Le périmètre d'action
Un gestionnaire rattaché à une ou plusieurs agences n'agit que sur les voitures de ces agences, qu'il s'agisse de l'agence principale de la voiture ou d'une agence supplémentaire. Cela vaut pour l'ajout et la modification d'une voiture, la réparation, la désactivation, les promotions, les actions groupées, les deals et les réservations. Son parc n'affiche que ces voitures. S'il ouvre une voiture hors de son périmètre, un bandeau indique qu'il peut la consulter mais pas la modifier.

Un gestionnaire rattaché à aucune agence, et l'administrateur, ne sont pas limités.

### L'administrateur
Le super administrateur est l'adresse définie dans la variable SEED_ADMIN_EMAIL. S'il n'existe pas, il est créé au démarrage de l'application ; à la première connexion, il passe par « Mot de passe oublié ». Il appartient à toutes les agences.`,
  },
  {
    id: "fleet",
    title: "Le parc automobile",
    body: `### La fiche d'une voiture
- **Informations** : marque, modèle, année, catégorie, boîte, carburant, places, couleur, immatriculation, kilométrage, achat (ville, date, prix).
- **Tarifs** : prix par jour et caution.
- **Promotion** : un pourcentage, avec ou sans dates de début et de fin.
- **Photos** : une photo principale obligatoire, puis avant, arrière, côtés, intérieur… une photo par vue.
- **Descriptions** : un texte par langue.
- **Agence** : l'**agence principale**, obligatoire (lieu de prise en charge affiché sur le site), et des **agences supplémentaires**, de 0 à plusieurs, qui partagent la gestion de la voiture.
- **Gestionnaires** : les gestionnaires qui suivent la voiture (aucun coché = tous), et les **responsables de la voiture**, de 0 à plusieurs, qui valident ses réservations.
- **Statistiques** et **Historique** des locations.

### Par agence
Le sous-menu **Parc automobile** du menu de gauche liste **Toutes les voitures**, puis chaque agence : un clic affiche seulement les voitures de cette agence.

### États d'une voiture
Disponible, **réservation non confirmée** (une réservation en attente, en cours ou à venir), en location, en réparation ou désactivée. Dans la liste, la colonne **Statut** suit l'agence de rattachement. Une voiture **désactivée** (volée, vendue, accidentée…) disparaît du site, ses réservations à venir sont annulées avec un email au client, et ses données sont figées.

### Trois affichages
- **Tableau** : la liste des voitures.
- **Calendrier** : un mois ; chaque jour résume l'état des voitures (non confirmée, confirmée, en cours, terminée, réparation, libre). Un clic sur un jour liste toutes les voitures avec leur état ce jour-là et la référence de la réservation.
- **Planning** : une ligne par voiture, une barre par réservation.

### Publier sur les réseaux sociaux
Le bouton **Publier**, en haut de la fiche d'une voiture, prépare une publication (texte modifiable, photo principale et lien de la voiture). Facebook, X et LinkedIn s'ouvrent avec le lien ; pour Instagram et TikTok, le texte est copié et la photo téléchargée (sur téléphone, elle est partagée directement vers l'application).

### Supprimer une voiture
L'administrateur supprime une voiture depuis la corbeille de sa ligne, ou plusieurs à la fois en les cochant, après avoir tapé **Delete Car** (ou **Delete Cars**). La voiture disparaît du parc, du site et des listes ; ses réservations passées, contrats et documents restent dans l'historique. Impossible tant qu'une réservation est en attente, confirmée ou en cours.

### Actions groupées
Cochez des voitures pour : désactiver, remettre en service, mettre en réparation, affecter à des gestionnaires (administrateur), changer d'agence principale ou appliquer une promotion.

### Affectation automatique
Dans la fiche d'un gestionnaire, une règle par marque, ville ou agence ajoute automatiquement les voitures correspondantes à sa liste, y compris les voitures créées plus tard.`,
  },
  {
    id: "car-file",
    title: "Le dossier d'une voiture",
    body: `La fiche d'une voiture présente ses onglets **à la verticale**, à gauche (en haut sur téléphone) : plus besoin de faire défiler les onglets.

### Assurance, vignette, vidange, visite technique
Chaque onglet affiche l'échéance en cours (à jour, bientôt, expirée) puis l'**historique**. **Ajouter** enregistre une nouvelle ligne : dates, montant, assureur ou garage, numéro de police ou de procès-verbal, et les **documents** (attestation d'assurance, carte grise, facture…), conservés en privé. Pour la vidange, on note aussi le kilométrage et la prochaine vidange en date et en kilomètres. Une saisie erronée s'**annule** : elle reste visible, barrée, et sort des calculs.

### États des lieux
Au départ et au retour de chaque location : kilométrage, niveau de carburant (en huitièmes), dégâts constatés, **photos** prises avec le téléphone et **signature du client** au doigt. Le kilométrage de la voiture se met à jour. Depuis une réservation, les boutons « État des lieux départ » et « État des lieux retour » ouvrent directement le bon formulaire.

### Rentabilité
Chiffre d'affaires des locations, toutes les dépenses (assurance, vignette, vidange, visite, entretien, réparations, pneus…), **marge réelle**, et ce qu'il reste à amortir sur le prix d'achat. Un graphique montre les 12 derniers mois. Les dépenses s'ajoutent en bas de l'onglet.

### Statut de la voiture
En haut de la fiche, le statut du jour : **Disponible**, **Réservation non confirmée (à partir du…)**, **Louée jusqu'au…**, **Location prolongée jusqu'au…**, **Remise** (rendue, à nouveau disponible), **En réparation** ou **Désactivée**. Cliquez dessus pour passer la voiture en réparation, la remettre disponible ou la désactiver (motif obligatoire). Louée, prolongée et remise suivent les réservations.

### Planning et réservations
Un seul onglet, avec trois vues :
- **Calendrier** : le mois de la voiture, avec ses réservations colorées selon leur état et son taux d'occupation ;
- **Timeline** : une frise jour par jour, de 2 mois avant à 3 mois après (louée, prolongée, en attente, remise, réparation) ;
- **Tableau** : tous les clients qui ont réservé la voiture (référence, client, dates, statut, total), un clic ouvre la réservation.

### Le parc en calendrier
Dans **Parc automobile**, **Calendrier** montre l'état des voitures jour par jour, et **Planning** une ligne par voiture avec une barre par réservation.`,
  },
  {
    id: "reservations",
    title: "Les réservations",
    body: `Une réservation passe par les étapes **en attente → confirmée → en cours → terminée**. Elle peut aussi être **refusée** ou **annulée**.

### Étapes numérotées
En haut de chaque réservation, les étapes s'affichent à l'horizontale, avec ce qu'il reste à faire :
- Équipe : **1 Demande reçue → 2 Validation → 3 Contrat et documents → 4 Remise des clés → 5 Retour et clôture**.
- Client : **1 Demande envoyée → 2 Confirmation de l'agence → 3 Contrat et documents → 4 Prise de la voiture → 5 Restitution**.
Une étape sautée (par exemple clés remises sans contrat signé) est signalée en orange.

### Actions par étape
Sous les étapes, les actions sont rangées par étape : seules celles de l'étape en cours (ou d'une étape sautée, en orange) sont actives, les autres sont grisées. Exemple : à l'étape Contrat et documents, **Signer le contrat** et **Rappeler au client de signer**.
Chaque bouton de rappel prévient le client **par son canal** : email s'il en a un ; sinon WhatsApp s'il a un numéro WhatsApp ; sinon SMS. Sans Twilio configuré, WhatsApp s'ouvre avec le message prêt à envoyer.
**Revenir à cette étape** rouvre une étape déjà faite le temps de refaire une action (renvoyer un rappel, refaire un état des lieux) ; **Retour à l'étape N** revient à l'étape en cours.

### Signature du contrat
- **Agence** : dans la fenêtre de signature, on peut **dessiner**, réutiliser **Ma signature** enregistrée, ou **importer une image** (photo ou scan, par exemple signature tamponnée). La case « Enregistrer comme ma signature » la garde pour les prochains contrats ; on peut la supprimer au même endroit.
- **Le client ne signe pas en ligne** : l'agence signe, clique **Le client signe sur papier**, imprime le contrat, et le client signe à la main en agence. L'étape Contrat est alors faite et les clés peuvent être remises.

### Ajouter au calendrier
Sur sa réservation, le client a **Ajouter au calendrier** : Google Agenda, ou un fichier .ics pour Apple Calendrier et Outlook (du départ au retour, avec l'agence et un rappel la veille).

### Messages envoyés et lus
Sous chaque étape, les messages envoyés au client s'affichent avec leur suivi : ✓ envoyé, ✓✓ délivré, ✓✓ bleu **lu**. Un email est lu quand il est ouvert ou que son lien est cliqué ; un WhatsApp quand le client l'a lu (si ses confirmations de lecture sont activées) ou a cliqué le lien ; un SMS n'a pas d'accusé de lecture chez les opérateurs : il est marqué lu quand le client clique son lien.

### Créer une réservation pour un client
**Nouvelle réservation** (en haut de la liste) : un client existant (recherche par nom, téléphone ou email) ou un nouveau client (civilité, nom, prénom, ville, téléphone, WhatsApp s'il est différent, email facultatif), la voiture, l'agence de départ (celle de la voiture par défaut) ou une ville de livraison, le lieu de retour s'il est différent, les dates et heures, les suppléments et, si besoin, un autre conducteur. La réservation commence **en attente**, comme celles du site.
- Client avec un **email** : il reçoit la réservation et, s'il n'a pas encore de mot de passe, le lien pour le choisir, qui ouvre ensuite sa réservation.
- Client **sans email** : s'il a WhatsApp, il reçoit automatiquement chaque étape par WhatsApp, sinon par SMS (Twilio configuré). Les boutons **Lien d'accès** et **Contrat à signer** de la fiche restent disponibles pour un envoi manuel.

### Lien d'accès WhatsApp
Pour un client sans email (ou qui a oublié son mot de passe) : **Lien d'accès** prépare un message WhatsApp avec un lien personnel, **valable 48 heures et une seule fois**. Le client choisit son mot de passe, est connecté et arrive sur sa réservation (ou sur son contrat). Il se connecte ensuite avec son téléphone et ce mot de passe.

### La liste des réservations
Cochez des réservations pour les **confirmer** (une fenêtre demande l'état des lieux de départ de chacune : kilométrage, carburant, dégâts) ou les **refuser** (motif commun), et pour les exporter. Chaque ligne s'exporte aussi seule (PDF, Excel, Word, CSV, JSON…). La colonne Actions propose **Confirmer**, **Refuser**, **Remettre les clés**, **Retour** et **Prolonger** ; confirmer, remettre les clés et le retour ouvrent la fiche, avec la bonne fenêtre déjà ouverte.

### Fiche du client
La réservation affiche toutes les informations du client : civilité, nom, prénom, email, téléphone, WhatsApp, ville, date de naissance, carte d'identité, permis, date d'inscription et s'il a déjà un mot de passe, avec un lien vers sa fiche.

### Imprimer et supprimer depuis la liste
L'imprimante de la colonne Actions ouvre la réservation complète, prête à imprimer ou à enregistrer en PDF : client, voiture, dates et lieux, conducteur, prix, puis les états des lieux avec photos et signatures. La corbeille (ou l'action groupée **Supprimer**, après avoir tapé **Delete Reservation(s)**) retire des réservations des listes : une réservation en attente ou confirmée est d'abord annulée, une location en cours doit être rendue avant.

### Qui valide
Confirmer ou refuser une réservation est réservé à l'**administrateur**, aux **responsables de l'agence de départ** et aux **responsables de la voiture**. La fiche de la réservation affiche qui peut la valider. Les autres gestionnaires du périmètre enregistrent le départ et le retour.

### Emails
Chaque email au client contient le récapitulatif complet et un bouton vers **sa** réservation. À la validation, l'email lui demande de vérifier le lieu de départ et le lieu de retour et liste les documents qui manquent encore (permis, carte d'identité, recto et verso) : il peut répondre à l'email avec les photos ou les déposer depuis le lien. Le message WhatsApp « Confirmation » reprend les mêmes informations.

Le client reçoit aussi un email au refus et à l'annulation. Chaque nouvelle réservation est envoyée au **client**, aux **administrateurs**, aux **responsables de l'agence**, à **tous les gestionnaires de l'agence** et aux **gestionnaires et responsables de la voiture**. Ceux qui peuvent valider ont deux boutons, **Accepter** et **Refuser**, qui ouvrent la réservation prête à être confirmée ou refusée. Chaque type d'email s'active ou se désactive dans **Templates des emails**.

### Demandes de prolongation
Les demandes du client apparaissent dans la réservation avec **Accepter** et **Refuser** (motif obligatoire). Acceptée, la location est prolongée et le prix recalculé ; dans les deux cas le client est prévenu par email.

### Détails et documents
La réservation affiche la vraie photo de la voiture, les heures de départ et de retour, les lieux (agence ou ville de livraison), les suppléments et les documents déposés par le client (permis, carte d'identité).

### Confirmer : état des lieux de départ
**Confirmer** ouvre d'abord l'**état des lieux de départ** (kilométrage, carburant, dégâts, photos, signature). La réservation n'est confirmée qu'une fois l'état des lieux enregistré ; la base refuse une confirmation sans état des lieux.

### Suppléments de l'agence
Tant que la réservation est **en attente**, l'administrateur et les responsables peuvent ajouter **Déplacement de la voiture jusqu'au client** et **Récupération de la voiture chez le client**, au prix de leur choix. Le total est recalculé et le client voit ces lignes dans sa réservation. Ces suppléments ne sont pas proposés aux clients sur le site.

### Refus
Le client reçoit le motif par email, avec un bouton vers les autres voitures disponibles aux mêmes dates. Sans email, le message WhatsApp **Refus** reprend le motif et le lien.

### Retour : état des lieux de retour
**Retour** ouvre l'état des lieux de retour ; la voiture n'est marquée rendue qu'après son enregistrement.

### Remise des clés
Avant de remettre les clés, l'équipe **vérifie le permis** : numéro, date de validité (elle doit couvrir toute la location) et original présenté. Sans cette vérification, la location ne peut pas démarrer. La fiche de la réservation affiche « Permis vérifié ». Dans la même fenêtre, la personne qui remet les clés **signe le contrat au nom de l'agence** (si ce n'est pas déjà fait).

### Pièces d'identité : quand sont-elles obligatoires ?
- **À la réservation** : le n° de CIN et le n° de permis sont facultatifs, sauf si l'administrateur coche « N° de CIN et de permis obligatoires dès la réservation » (Suppléments → Règles de réservation).
- **À la remise des clés** : le permis est toujours vérifié (numéro et date de validité). Si l'administrateur coche « CIN et permis déposés obligatoires avant la remise des clés », les quatre photos (CIN et permis, recto et verso) doivent être sur la fiche du client.
- **Sur le contrat** : le n° de CIN est obligatoire ; le client le saisit au moment de signer s'il manque.

### Contrat co-signé
Dès la **confirmation**, le client est invité (email de confirmation, ou message WhatsApp **Contrat à signer**) à signer son contrat en ligne depuis son espace. L'agence signe de son côté, au plus tard à la remise des clés. À la deuxième signature, le **contrat co-signé final** part par email au client et à l'équipe (administrateurs, responsables et gestionnaires de l'agence ou de la voiture), et le bouton **Contrat co-signé final** apparaît sur la réservation. Les **états des lieux** de départ et de retour (kilométrage, carburant, dégâts, photos, signature) y figurent en **annexe**.

### Prolonger
Une location confirmée ou en cours se **prolonge** avec une nouvelle date de retour ; le prix est recalculé avec le même prix par jour et les mêmes options. La base refuse si la voiture est déjà réservée sur les jours ajoutés.

### Télécharger en PDF
**Réservation PDF** enregistre la fiche de la réservation ; **Contrat PDF** télécharge le contrat. Sur la réservation, **Signer le contrat** ouvre le contrat pour la signature de l'agence (puis **Voir le contrat** une fois signé par l'agence). Dès que le contrat est co-signé, ces boutons laissent la place à **Contrat co-signé (PDF)**. Le client a les mêmes boutons dans son espace (le contrat dès que l'agence l'a signé).

### Contrat
Le bouton **Contrat** ouvre le contrat de location rempli avec les données du client, de la voiture, de la location et des états des lieux, prêt à imprimer ou à enregistrer en PDF.

### Signature du contrat
Sous le contrat, deux cadres : **Signature du client** et **Signature de l'agence**. Chacun ne signe que son cadre : le client signe le sien depuis son espace, l'équipe signe celui de l'agence ; l'autre cadre affiche « En attente de la signature… ». **Signer** ouvre une fenêtre : le nom du signataire, puis la signature au doigt (tablette, téléphone) ou à la souris, comme pour l'état des lieux. Une signature enregistrée ne se modifie plus ; elle apparaît sur le contrat imprimé avec le nom, la date et l'heure.

### Messages WhatsApp
Quatre messages pré-remplis, dans la langue de la réservation : **réservation reçue**, **confirmation**, **rappel la veille** et **retour**, avec le lien de la réservation et celui de la voiture (WhatsApp affiche alors sa photo principale).

### Selon les coordonnées du client
- Avec un **email** : il reçoit l'email de la réservation avec le lien vers sa réservation.
- Avec **WhatsApp** seulement : envoyez le message « Réservation reçue » depuis la fiche.
- Avec un **téléphone** seulement : rien n'est envoyé ; à sa première connexion, son espace lui demande d'abord de choisir un mot de passe (et de le confirmer), puis il retrouve sa réservation. Un clic ouvre WhatsApp avec le message prêt à envoyer au client.

### Garanties
Une même voiture ne peut pas être réservée deux fois sur la même période, et une voiture désactivée ne peut pas être réservée.`,
  },
  {
    id: "clients",
    title: "Clients, deals et rendez-vous",
    body: `### Clients
La liste des clients, répartis en segments (en location, **réservation à confirmer**, en négociation, a déjà loué, jamais loué), et leur fiche : informations, réservations, **documents de voyage** (carte d'identité et permis, recto et verso), deals, rendez-vous et **historique** (inscription, connexions et déconnexions, réservations, documents déposés). Chaque ligne s'exporte seule, ou la sélection en entier. Un client ajouté avec un email reçoit une invitation. Cochez des clients pour les **activer**, les **désactiver** (motif obligatoire) ou les **supprimer** (taper « Delete Client » ou « Delete Clients »), et exportez la liste (PDF, CSV, Word…). Un client supprimé perd son email et son téléphone et ne peut plus se connecter ; son nom reste sur ses anciennes réservations. Impossible s'il a une location en cours ou à venir.

### Groupes de clients (administrateur)
Le menu **Clients → Groupes de clients** sert à regrouper des clients (VIP, entreprises…). Un client peut être dans aucun, un ou plusieurs groupes. Choisissez un groupe à gauche, puis cochez des clients à droite pour les ajouter ou les retirer. On peut aussi le faire depuis la liste des clients (action groupée) ou depuis la fiche d'un client. Un groupe visé par une promotion ne peut pas être supprimé ; ses membres restent toujours des clients.

### Liste noire
Cochez un ou plusieurs clients puis **Mettre sur liste noire**, avec un motif. Un client sur liste noire ne peut plus réserver, ses réservations ne peuvent plus être confirmées et les clés ne peuvent pas lui être remises. Sa fiche affiche un bandeau rouge avec le motif.

### Deals (prospects)
Un deal est toujours lié à un client. Il précise le type de prospection, la source, la date et l'heure de l'échange, la voiture et le code promo éventuels, une note et la prochaine action. Le bouton **Envoyer au client** envoie le modèle « Suivi de prospection ». Un gestionnaire limité à des agences ne choisit que des voitures de son périmètre.

### Rendez-vous et réalisations
Les rendez-vous se planifient avec les clients ; les réalisations récapitulent l'activité de chaque gestionnaire.`,
  },
  {
    id: "header",
    title: "En haut à droite : alertes, notifications, équipe",
    body: `- **Alertes** (triangle) : voitures à nouveau disponibles, voitures en réparation, et échéances proches ou dépassées pour l'assurance, la vidange (en jours ou en kilomètres), la vignette et la visite technique. Les **rappels** créés dans Administration → Alertes (une date, « rappeler X jours avant », « supprimer seul Y jours après », pour toute l'équipe ou les administrateurs) s'y ajoutent. Un clic sur une alerte ouvre la fiche concernée et la marque comme lue (le compteur baisse) ; **Tout lu** les marque toutes. Une nouvelle échéance redevient non lue. L'administrateur règle les délais avec **Régler**.
- **Notifications** (cloche) : les événements récents (nouvelle réservation, location démarrée, voiture à nouveau disponible, prolongation, nouveau gestionnaire, nouveau client en négociation, nouvelle voiture). Le chiffre rouge compte les non lues : un clic sur une notification la marque comme lue (le chiffre baisse) et **Tout lu** les marque toutes, y compris après un retour sur la page.
- **Gestionnaires** : toute l'équipe avec son état de connexion, point vert pour les personnes en ligne, gris pour les autres.
- **Clients connectés** : uniquement les clients en ligne (actifs depuis moins de 5 minutes), avec un lien vers leur fiche.

Un gestionnaire limité à des agences ne voit que les alertes et notifications des voitures de son périmètre.`,
  },
  {
    id: "promotions",
    title: "Promotions",
    adminOnly: true,
    body: `Une promotion est un pourcentage ou un montant en MAD, avec une durée minimale de location et des dates facultatives (c'est la date de départ qui compte).

### Les cibles
- **Code promo** : le client saisit le code à la réservation.
- **Tous les clients**, **Une voiture**, **Un groupe de clients**, **Un client** : la remise s'applique d'elle-même, sans rien saisir. Pour un groupe ou un client, il faut que le client soit identifié.

### Le calcul
Une seule promotion par réservation : la plus avantageuse pour le client. Elle porte sur la location, les suppléments et le chauffeur ; la protection, les frais jeune conducteur et les frais de retour s'ajoutent après. Elle se cumule avec le prix barré d'une voiture et le prix dégressif.

### Les options
- **Réservée aux clients attribués** : le code n'est utilisable qu'une fois, par les clients à qui une campagne l'a attribué.
- **Afficher sur l'accueil** : coupon visible sur la page d'accueil (cible « Tous les clients », 3 coupons au maximum, les plus fortes valeurs d'abord).

L'interrupteur active ou arrête une promotion. Pour supprimer, tapez « Delete Promotion » ou, pour plusieurs, « Delete 3 Promotions » (le nombre exact) ; les réservations déjà faites gardent leur remise.`,
  },
  {
    id: "marketing",
    title: "Email Marketing",
    body: `Ciblez les clients par **ville** et par **nombre de jours de location**, puis envoyez un email de promotion. Chaque destinataire reçoit un **code promo personnel**, qui lui est attribué au moment où il clique sur le lien de l'email. Le code s'applique ensuite à sa réservation.`,
  },
  {
    id: "site",
    title: "Site public (réglages)",
    adminOnly: true,
    body: `- **Contact** : adresse principale, email, téléphone, WhatsApp, pages Facebook, Instagram, LinkedIn, X et TikTok, et la phrase du bandeau du haut (par langue).
- **À propos** : qui nous sommes, mission, vision et services (un intertitre « ## » par service).
- **Conditions de location** et **Confidentialité**.

Chaque texte se règle langue par langue (drapeau à côté de chaque langue). Une langue laissée vide affiche le texte par défaut. Dans les textes, une ligne qui commence par « ## » devient un intertitre et une ligne qui commence par « - » un élément de liste.`,
  },
  {
    id: "extras",
    title: "Suppléments",
    adminOnly: true,
    body: `**Suppléments** liste les options proposées à la réservation : nom, prix, facturation **par jour** ou **une seule fois**, actif ou non, et l'ordre d'affichage (flèches). Un supplément n'est jamais supprimé : décochez « Actif » pour le masquer ; les réservations passées gardent leur prix.

Le chauffeur est un supplément comme les autres : « **Vous avez besoin d'un chauffeur ?** », avec son prix par jour. On y règle aussi le **délai de réponse** annoncé au client après sa demande (1 heure par défaut).

Le bouton **Langues** de chaque supplément donne son nom dans les autres langues du site (sinon le nom français est affiché). Les suppléments **Déplacement de la voiture jusqu'au client** et **Récupération de la voiture chez le client** sont réservés à l'équipe : ils s'ajoutent depuis la réservation, avant sa confirmation, avec leur prix.`
  },
  {
    id: "seo",
    title: "SEO et partage",
    adminOnly: true,
    body: `**SEO** gère la visibilité du site sur Google et son aperçu au partage.
- **Sitemap automatique** : la liste des pages publiques et de chaque voiture, dans les 9 langues, servie sur /sitemap.xml et mise à jour toute seule (une voiture ajoutée ou retirée y apparaît dans l'heure). Ajoutez cette adresse une seule fois dans Google Search Console.
- **robots.txt** : les moteurs indexent le site public, jamais l'administration, les espaces clients ni les pages de réservation.
- **Partage** : sur WhatsApp, Facebook ou X, le site s'affiche avec son logo et son titre ; le lien d'une voiture affiche sa photo, sa marque et son modèle et « disponible : nous sommes à votre disposition ».`,
  },
  {
    id: "contract",
    title: "Contrat (modèle)",
    adminOnly: true,
    body: `Dans **Contrat**, l'administrateur règle le modèle du contrat de location en deux parties : l'**en-tête** (logo, nom et coordonnées de la société, numéro du contrat) et le **contrat** lui-même.

- Mode **Visuel** : on écrit comme dans un traitement de texte (gras, titres, listes, tableaux, alignement).
- Mode **HTML** : pour modifier le code directement.
- Mode **Aperçu** : le contrat rempli avec des données d'exemple.

Les **variables** (nom et prénom du client, civilité, permis, voiture, dates, prix, caution, kilométrage et carburant des états des lieux, signature…) s'insèrent d'un clic et sont remplacées à la génération. Le logo s'ajoute dans la colonne de droite. « Modèle par défaut » remet le texte d'origine. Les cadres de signature numérique (client et agence) s'ajoutent toujours sous le contrat.`,
  },
  {
    id: "emails",
    title: "Emails : réglages, journal et modèles",
    adminOnly: true,
    body: `### Configuration de l'envoi
En haut de **Templates des emails**, l'état de l'envoi : clé Resend présente ou non, et adresse d'expédition. Tant que l'expéditeur est l'adresse de test de Resend (onboarding@resend.dev), **seuls les emails vers le titulaire du compte Resend partent** : il faut vérifier le domaine dans Resend puis renseigner EMAIL_FROM dans Netlify. Le bouton **Envoyer un email de test** vérifie la configuration.

### Emails envoyés
Chaque email s'active ou se désactive : clients (inscription, invitation, désactivation, réactivation, suppression), réservations (nouvelle, confirmée, refusée, annulée, demande et réponse de prolongation), voitures (nouvelle, modification des données, association à une agence), équipe (invitation, mot de passe, nouveau gestionnaire d'agence) et formulaire de contact. Le mot de passe oublié, les campagnes marketing, les relances et l'email de test partent toujours.

### Journal des envois
Les derniers emails, avec le destinataire, le statut (envoyé, échec, non envoyé, désactivé) et l'erreur éventuelle : c'est là qu'on voit pourquoi un email n'est pas arrivé.

### Modèles
Ces emails ont un modèle par langue, modifiable : invitation gestionnaire, invitation client, mot de passe défini par l'administrateur, nouvelle voiture, voiture associée à une agence, nouveau gestionnaire d'agence, nouvelle réservation, suivi de prospection et promotion (Email Marketing). Les variables entre accolades (prénom, agence, lien…) sont remplacées à l'envoi.

Les emails de confirmation, de refus et d'annulation de réservation, de mot de passe oublié et du formulaire de contact partent automatiquement, dans la langue du destinataire.`,
  },
  {
    id: "security",
    title: "Sécurité",
    adminOnly: true,
    body: `- Double authentification (application d'authentification et codes de secours) pour l'administrateur.
- Verrouillage temporaire d'un compte après plusieurs mots de passe erronés, avec la liste des comptes verrouillés.
- reCAPTCHA v3 sur les formulaires publics.
- Les comptes de l'équipe se connectent uniquement par email et mot de passe.
- Les pièces d'identité ne sont jamais publiques : elles s'ouvrent par un lien temporaire.
- Chaque action importante est enregistrée dans l'historique, avec son auteur.`,
  },
  {
    id: "messages",
    title: "Messagerie",
    body: `**Messages** (menu de gauche, et l'icône de bulle en haut avec le nombre de messages non lus).

### Avec les clients
Le client connecté a une bulle de discussion en bas à droite du site. Ses messages arrivent dans la messagerie de l'équipe : **les administrateurs et tous les responsables d'agence** peuvent lire et répondre. Depuis la fiche d'un client, **Discuter** ouvre sa conversation (on peut lui écrire en premier).

### Dans l'équipe
Dans la liste des gestionnaires, la bulle de chaque ligne ouvre une conversation privée avec cette personne.

### Écrire à quelqu'un
L'icône de bulle en haut a deux onglets, **Gestionnaires** et **Clients** : un clic sur une personne ouvre la conversation, même si elle n'est pas connectée (onglet Clients : cherchez par nom, téléphone ou email). Dans la page Messages, **Nouveau message** fait de même. **Messages** est aussi dans le menu en haut à droite, sous Profil, pour tout le monde.

### Personnes connectées
Dans l'icône des messages, les personnes connectées sont en tête de chaque onglet (point vert). Onglet Clients : ceux qui attendent une réponse, puis les 10 derniers clients connectés ; la recherche démarre dès la première lettre. Un clic ouvre une **fenêtre de discussion en bas à droite**, sans quitter la page (trois fenêtres au plus, à réduire ou fermer).

Les messages s'actualisent tout seuls toutes les quelques secondes ; Entrée envoie, Maj+Entrée passe à la ligne.

### Onglet Discussion
La fiche d'un gestionnaire, d'un client et votre propre profil ont un onglet **Discussion** : l'historique est gardé. **Effacer l'historique** l'efface pour vous seulement (l'autre personne garde le sien). Le client retrouve la même conversation dans son espace, onglet **Messages**.

### Documents
Le trombone joint une photo ou un PDF (10 Mo au plus). Le document apparaît comme un lien : un clic le télécharge. Seuls les participants de la conversation peuvent l'ouvrir.

### Notifications du navigateur
Dans le panneau des notifications ou des alertes, **Activer** demande une seule fois l'autorisation du navigateur. Ensuite, chaque nouvelle notification, alerte ou nouveau message s'affiche aussi dans le système, même si l'onglet est en arrière-plan. Le client peut faire de même depuis sa bulle de discussion.`,
  },
  {
    id: "emails-menu",
    title: "Emails : communication, journal, modèles",
    body: `Le menu **Emails** a trois sous-menus.

### Communication par emails
Choisissez les destinataires par filtres (clients : ville, jours loués, recherche ; gestionnaires pour l'administrateur), décochez ceux à exclure, puis :
- **Email** : un objet et un message libres ; {prenom} et {nom} sont remplacés pour chaque destinataire.
- **Promotion** (clients) : un code de réduction, comme avant.
Les **Emails envoyés** et les **Campagnes envoyées** sont listés en dessous.

### Journal des envois (administrateur)
Tous les emails, SMS et WhatsApp envoyés, avec la raison d'un échec.

### Modèles d'emails (administrateur)
Configuration d'envoi, emails automatiques activés et texte de chaque modèle.

### SMS et WhatsApp automatiques
Un client **sans email** reçoit les étapes de sa réservation (demande reçue, confirmation avec lien de signature, refus, annulation, contrat co-signé) **sans que personne clique** : par WhatsApp s'il a un numéro WhatsApp, sinon par SMS. Il faut configurer Twilio (voir le Journal des envois). Les liens envoyés par email, WhatsApp et SMS sont raccourcis sur le site lui-même (par exemple dizy-cars.com/e2F) ; un lien personnel (mot de passe, accès) a un code plus long et expire après 7 jours.`,
  },
  {
    id: "backup",
    title: "Sauvegarde",
    adminOnly: true,
    body: `**Sauvegarde** (menu de gauche) exporte toutes les données du site : un **instantané JSON** ou un **script SQL**. Gardez ces fichiers en lieu sûr : ils contiennent des données personnelles et les empreintes des mots de passe. Les photos et documents restent sur Cloudinary.

### Restaurer
Choisissez un instantané JSON puis tapez RESTAURER : les lignes absentes de la base sont ajoutées, les lignes existantes ne sont jamais modifiées ni supprimées. Un rapport indique, table par table, les lignes ajoutées.

### Repartir de zéro
Sur une base vide : npm run db:migrate, puis restaurez l'instantané JSON depuis cette page, ou rejouez le script SQL avec psql "$DATABASE_URL" -f sauvegarde.sql.`,
  },
  {
    id: "history",
    title: "Historique",
    body: `Connexions, parc, réservations, clients, deals, agences et fiches : chaque événement est enregistré avec son auteur, son rôle et sa date, en frise ou en tableau. L'administrateur voit toute l'équipe ; un gestionnaire voit son activité. Les exports de tableaux sont aussi tracés.`,
  },
  {
    id: "operations",
    title: "Mise en ligne et maintenance",
    adminOnly: true,
    body: `- **Hébergement** : Netlify, relié au dépôt GitHub. Chaque envoi sur la branche main redéploie le site.
- **Base de données** : PostgreSQL (Neon). Les migrations sont appliquées automatiquement par Netlify avant chaque build ; si l'une échoue, l'ancien site reste en ligne.
- **Emails** : Resend, avec le domaine vérifié (enregistrements DNS chez OVH). À chaque mise en ligne, un email « L'application est démarrée » part une seule fois vers l'adresse STARTUP_EMAIL_TO (satour.abdelahad@gmail.com par défaut) : s'il arrive, Resend fonctionne ; sinon, consultez le journal dans Templates des emails.
- **Photos** : Cloudinary.
- **reCAPTCHA** : variables RECAPTCHA_KEY et RECAPTCHA_SECRET, avec les domaines du site autorisés dans la console Google.
- Les clés et mots de passe restent dans .env.local et dans les variables de Netlify, jamais dans le dépôt.`,
  },
];
