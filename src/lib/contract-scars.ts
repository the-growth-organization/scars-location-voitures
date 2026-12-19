/**
 * Modèle « S.CARS » : reproduction du contrat papier (recto : conducteurs, véhicule, signatures ; verso :
 * conditions générales, articles 1 à 9). Chaque ligne pointillée du papier est remplacée par une variable.
 * Chargeable depuis Administration → Contrat, puis modifiable comme tout autre modèle.
 */

const pill = (text: string) =>
  `<div style="background:#111;color:#fff;border-radius:999px;padding:4px 14px;font-weight:700;font-size:12.5px;text-align:center;margin:10px 0 6px">${text}</div>`;
const box = "border:2px solid #111;border-radius:14px;padding:8px 12px";
const line = (label: string, value: string) =>
  `<tr><td style="padding:3px 0;width:42%;font-weight:700;font-style:italic;font-size:12px;white-space:nowrap">${label} :</td><td style="padding:3px 0;border-bottom:1px dotted #777;font-size:12.5px">${value}</td></tr>`;

function driverBlock(p: "client" | "driver2") {
  const v = (k: string) => `{${p}_${k}}`;
  const last = p === "client" ? "{client_last_name}" : "{driver2_last_name}";
  const first = p === "client" ? "{client_first_name}" : "{driver2_first_name}";
  const birth = p === "client" ? "{client_birth_date}" : "{driver2_birth_date}";
  const phone = p === "client" ? "{client_phone}" : "{driver2_phone}";
  const lic = p === "client" ? "{client_license_number}" : "{driver2_license_number}";
  const cin = p === "client" ? "{client_id_number}" : "{driver2_id_number}";
  return `<table style="width:100%;border-collapse:collapse">
${line("Nom", last)}
${line("Prénom", first)}
${line("Nationalité", v("nationality"))}
${line("Date de naissance", birth)}
${line("Adresse Permanente", v("address"))}
${line("Téléphone", phone)}
${line("Permis de conduire", lic)}
${line("Délivré le / par", `${v("license_issued_on")} ${v("license_issued_by")}`)}
${line("Passeport n°", v("passport_number"))}
${line("Délivré le / par", `${v("passport_issued_on")} ${v("passport_issued_by")}`)}
${line("C.I.N. n°", cin)}
${line("Délivré le / par", `${v("id_issued_on")} ${v("id_issued_by")}`)}
</table>`;
}

export const SCARS_CONTRACT_HEADER = `<table style="width:100%;border-collapse:collapse">
  <tr>
    <td style="width:45%;vertical-align:top">{company_logo_img}<div style="font-family:Georgia,serif;font-size:20px;font-weight:700;margin-top:2px">RENT A CAR</div></td>
    <td style="width:55%;vertical-align:top;text-align:right">
      <div style="font-family:Georgia,serif;font-size:28px;font-weight:800">S.CARS <span style="font-size:18px">Sarl</span></div>
      <div style="font-size:16px;font-weight:700;font-style:italic">Contrat de Location de Véhicule</div>
      <div style="font-size:12px;color:#555">N° {reservation_reference} · {today}</div>
    </td>
  </tr>
</table>`;

export const SCARS_CONTRACT_BODY = `<table style="width:100%;border-collapse:separate;border-spacing:10px 0">
  <tr>
    <td style="width:50%;vertical-align:top">${pill("Renseignements concernant 1<sup>er</sup> conducteur")}<div style="${box}">${driverBlock("client")}</div></td>
    <td style="width:50%;vertical-align:top">${pill("Renseignements concernant 2<sup>ème</sup> conducteur")}<div style="${box}">${driverBlock("driver2")}</div></td>
  </tr>
  <tr>
    <td style="vertical-align:top">${pill("Signature concernant 1<sup>er</sup> conducteur")}<div style="${box};height:80px;text-align:center">{client_signature_img}</div></td>
    <td style="vertical-align:top">${pill("Signature concernant 2<sup>ème</sup> conducteur")}<div style="${box};height:80px"></div></td>
  </tr>
</table>

<div style="width:60%;margin:0 auto">${pill("Caractéristiques du véhicule")}</div>
<div style="${box};margin:0 10px">
  <table style="width:100%;border-collapse:collapse">
    <tr>
      <td style="width:55%;vertical-align:top">
        <table style="width:100%;border-collapse:collapse">
          ${line("Marque", "{car_brand}")}
          ${line("Type", "{car_model} ({car_year})")}
          ${line("Immatriculation", "{car_plate}")}
          <tr><td style="padding:6px 0;font-weight:700;font-style:italic;font-size:12px">Carburant :</td><td style="padding:6px 0;font-size:12.5px">{fuel_petrol_box} Super sans plomb &nbsp; {fuel_diesel_box} Gasoile</td></tr>
          <tr><td style="padding:6px 0;font-weight:700;font-style:italic;font-size:12px">Niveau au départ :</td><td style="padding:6px 0">{departure_fuel_gauge}</td></tr>
          <tr><td style="padding:6px 0;font-weight:700;font-style:italic;font-size:12px">Niveau au retour :</td><td style="padding:6px 0">{return_fuel_gauge}</td></tr>
          ${line("Km de départ", "{departure_mileage}")}
          ${line("Km de retour", "{return_mileage}")}
        </table>
      </td>
      <td style="width:45%;vertical-align:top;padding-left:14px">
        <div style="font-size:11px;font-style:italic;text-align:center">Dommages apparents sur le véhicule</div>
        <div style="border:1px dashed #999;border-radius:8px;min-height:52px;padding:6px;font-size:12px;margin:4px 0 8px">{departure_damages}</div>
        <div style="font-size:11.5px;margin-bottom:6px">Auto Radio : &#9744; oui &#9744; non &nbsp; · &nbsp; Roue de secours : &#9744; oui &#9744; non</div>
        <table style="width:100%;border-collapse:collapse">
          ${line("Date et Heure de Départ", "{start_day} {start_time}")}
          ${line("Date et Heure de Retour", "{end_day} {end_time}")}
          ${line("Prolongation", "{extension}")}
          ${line("Véhicule rendu le", "{returned_at}")}
        </table>
      </td>
    </tr>
  </table>
</div>

<table style="width:100%;border-collapse:separate;border-spacing:10px 0;margin-top:4px">
  <tr>
    <td style="width:50%;vertical-align:top">${pill("Visa de la Direction")}<div style="${box};height:80px;text-align:center">{agency_signature_img}</div></td>
    <td style="width:50%;vertical-align:middle;text-align:center;font-size:12px;font-weight:700;line-height:1.5">
      Angle 56 Avenue France<br>et 37 Avenue Ibn Sina - Rabat<br>GSM : 06 61 04 25 22<br>Patente : 25743410 - I.F : 24826319<br>ICE : 001928146000055<br>E-mail : hicham.scars@gmail.com
    </td>
  </tr>
</table>

<table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:12px">
  <tr><td style="padding:2px 6px">Durée : {days} jour(s) à {daily_price}</td><td style="padding:2px 6px">Options : {extras} ({extras_total})</td></tr>
  <tr><td style="padding:2px 6px">Protection : {protection} · franchise {franchise}</td><td style="padding:2px 6px">Caution : {deposit}</td></tr>
  <tr><td style="padding:2px 6px">Frais de retour : {return_fee}</td><td style="padding:2px 6px"><strong>Total : {total_price}</strong></td></tr>
</table>

<div style="page-break-before:always;break-before:page"></div>
<h1 style="text-align:center;font-size:17px;font-weight:800;border:0">CONDITIONS GÉNÉRALES DE LOCATIONS</h1>
<div style="column-count:2;column-gap:22px;font-size:11px;line-height:1.45;text-align:justify">
<p><strong>Article Premier - UTILISATION DU VÉHICULE</strong></p>
<p>La location est personnelle et elle n'est en aucun cas transmissible. Le locataire s'engage à ne pas laisser conduire le véhicule par d'autres personnes que celles ci-contre agréées par le loueur. Les conducteurs agréés agissent comme mandataires du Locataire, lequel devient entièrement responsable du véhicule dès que celui-ci a été pris en charge.</p>
<p>Le locataire s'interdit de participer à tous rallye, course, concours ou toute autre compétition de quelque nature que ce soit ainsi qu'à des essais ou préparations. Il s'interdit également de circuler en dehors des voies carrossables et d'utiliser des pistes non goudronnées. Tous dégâts causés par suite de cette utilisation seront facturés au client qui s'oblige à les régler.</p>
<p>Le locataire s'engage à ne pas utiliser les véhicules à des fins illicites, au transport de personnes à titre onéreux, et à ne pas l'emmener hors du territoire marocain. Il s'engage également à ne pas atteler de remorque ou véhicule similaire, à n'apporter aucune modification au véhicule, à ne pas laisser en aucun cas les titres de circulation dans celui-ci, et à utiliser à chaque arrêt les systèmes de fermeture et de protection.</p>
<p><strong>Art. 2 - ÉTAT DU VÉHICULE</strong></p>
<p>Le véhicule est livré au locataire en parfait état de marche et de carrosserie avec les accessoires normaux : les compteurs sont plombés. Les plombs ne pourront être enlevés ou violés sous peine de payer une distance de 500 km par jour de location. Le véhicule sera rendu dans le même état qu'à son départ. À défaut, le locataire devra acquitter le montant de la remise en état. Les kilomètres facturés sont ceux indiqués par le compteur, et les prix de location tiennent compte de la tolérance normale de construction de ces appareils. Les cinq pneus sont au départ en bon état. En cas de détérioration de l'un d'entre eux pour une cause autre que l'usage normal, ou de disparition de l'un d'entre eux, le locataire s'engage à le remplacer immédiatement par un pneu de même dimension, de même marque et d'usure sensiblement égale.</p>
<p><strong>Art. 3 - CARBURANT ET LUBRIFIANTS</strong></p>
<p>La fourniture de carburant est à la charge du locataire. Celui-ci doit vérifier en permanence le niveau d'huile et d'eau, et effectuer aux intervalles indiqués par le constructeur le graissage (y compris la vérification des niveaux de la boîte de vitesses et du pont) et la vidange du moteur. Il justifiera de ces travaux par des factures correspondantes, stipulant le nombre de kilomètres relevés au compteur lors de l'opération. Si la voiture est livrée neuve, le locataire s'engage à faire effectuer les révisions obligatoires par un agent officiel de la marque du véhicule. Celles-ci seront remboursées sur présentation des justificatifs.</p>
<p><strong>Art. 4 - ENTRETIEN, RÉPARATIONS</strong></p>
<p>Les réparations, échanges de pièces ou de pneumatiques résultant de l'usure normale sont à la charge du loueur ; ceux résultant d'usure anormale, de négligences, de causes accidentelles ou indéterminées demeurent à la charge du locataire et seront effectués sans délai par le loueur. Leur montant sera augmenté de l'indemnité d'immobilisation prévue à l'article 7.</p>
<p>Dans l'un et l'autre cas, si le véhicule est immobilisé hors de la ville de Rabat, le locataire ne peut charger de ces travaux ou fournitures qu'un agent officiel de la marque du véhicule, après accord écrit ou télégraphique du loueur, et doit se faire remettre une facture acquittée ainsi que les pièces défectueuses remplacées.</p>
<p><strong>Art. 5 - ASSURANCES</strong></p>
<p>Sous réserve de l'exécution de ses obligations découlant du présent contrat, le locataire est garanti :</p>
<p>A) Sans limitation, contre les conséquences pécuniaires de sa responsabilité civile à raison des accidents causés aux tiers, dans les limites fixées par le code des assurances.</p>
<p>B) Contre le vol et l'incendie du véhicule, sous déduction de la franchise prévue au tarif, et à l'exclusion des vêtements et de tous objets transportés. La garantie ne joue pas en cas de vol du véhicule par un préposé du locataire ou par l'un de ses représentants.</p>
<p>C) En cas d'accident fortuit ou causé par autrui, le locataire est astreint de régler la franchise non rachetable arrêtée à 10 % de la valeur globale du véhicule. Est exclu de la garantie tout accident survenant à des objets ou marchandises transportés ou occasionné par ces objets ou marchandises. Les assurances ci-dessus ne sont en vigueur que pour la durée de la location stipulée. Si le locataire conserve la voiture au-delà sans avoir régularisé sa situation dans les conditions prévues à l'article 6, il perd le bénéfice de toutes les garanties prévues au contrat.</p>
<p>Il n'y a pas d'assurance pour tout conducteur âgé de moins de 21 ans ou muni d'un permis de conduire en état de validité depuis un an ou moins.</p>
<p>Enfin est déchu des garanties vol, incendie et dommages causés aux véhicules (si cette dernière garantie est acquise par convention écrite selon les précisions ci-dessus) tout conducteur en état d'ivresse ou sous l'emprise d'un état alcoolique, et connu tel dans le rapport de police ou de gendarmerie.</p>
<p>Le locataire s'engage à déclarer au loueur sous 48 heures, et immédiatement aux autorités de police, tout accident, vol ou incendie même partiel, sous peine d'être déchu du bénéfice de l'assurance. Sa déclaration devra comporter obligatoirement les circonstances, la date et l'heure, le lieu, le numéro d'agent, un constat de gendarmerie ou des huissiers en dehors des grandes villes, les noms et adresses des témoins, ainsi que les renseignements sur l'adversaire, et ne devra en aucun cas discuter de la responsabilité, ni traiter ou transiger avec des tiers relativement à l'accident. Le locataire s'engage à communiquer immédiatement au loueur toute pièce reçue à la suite d'un accident et tout renseignement utile.</p>
<p><strong>Art. 6 - RÈGLEMENT DE LA LOCATION - VERSEMENT DE PRÉPAIEMENT - PROLONGATION - RETOUR DU VÉHICULE</strong></p>
<p>Les montants de la location et du versement de prépaiement sont déterminés par les tarifs en vigueur et payables d'avance. Le versement de prépaiement ne pourra servir en aucun cas à une prolongation de location. Afin d'éviter toute contestation, et pour le cas où le locataire voudrait conserver la voiture pour un temps supérieur à celui indiqué sur le document de location, il devra, après avoir obtenu l'accord du loueur, faire parvenir le montant de la période supplémentaire avant l'expiration de la location en cours, sous peine de s'exposer à des poursuites judiciaires pour détournement de véhicule et abus de confiance.</p>
<p>Sauf convention écrite contraire, toute journée commencée est due. Le loueur se réserve, sans être tenu à justification ni indemnité, de mettre fin à tout moment à la location ou de refuser la prolongation, en remboursant au locataire, s'il y a lieu, le montant des journées non utilisées.</p>
<p>Le retour de la voiture au garage ou au bureau du loueur devra être effectué pendant les heures ouvrables ; sinon, il appartiendra au locataire d'assister à sa réception le lendemain à l'ouverture, cette vérification lui étant opposable comme s'il elle était contradictoire. Le loueur n'est pas responsable des objets laissés par le locataire dans la voiture. Le locataire s'interdit formellement d'abandonner le véhicule sans avoir obtenu l'accord écrit du loueur. À défaut, la voiture sera rapatriée aux frais du locataire par les soins du loueur. La location continue de courir jusqu'au retour de la voiture. En fin de location, le règlement du solde dû éventuellement par le locataire doit intervenir au plus tard dans les 48 heures.</p>
<p>Faute de quoi, il devra payer au loueur, outre les frais répétables et intérêts moratoires, une indemnité fixée forfaitairement à 20 % des sommes restant dues à titre de clause pénale.</p>
<p><strong>Art. 7 - DOCUMENTS DE LA VOITURE</strong></p>
<p>Le locataire remettra au loueur, dès le retour de la voiture, tous les titres de circulation afférents à cette dernière ; faute de quoi, la location continuera de lui être facturée au prix initial jusqu'à production d'un certificat de perte et règlement des frais de duplicata.</p>
<p><strong>Art. 8 - RESPONSABILITÉ</strong></p>
<p>Le locataire demeure seul responsable des amendes, contraventions, procès-verbaux et poursuites douanières établis contre lui. En conséquence, il s'engage à rembourser au loueur les frais de cette nature éventuellement payés en ses lieu et place.</p>
<p><strong>Art. 9 - JURIDICTION</strong></p>
<p>En cas de contestation relative à l'exécution du présent contrat, il est fait attribution de juridiction aux tribunaux de Rabat. Si le locataire est un particulier, le tribunal compétent sera, au choix du demandeur, celui du lieu du demandeur, du défendeur ou celui du lieu de la signature du contrat.</p>
</div>`;
