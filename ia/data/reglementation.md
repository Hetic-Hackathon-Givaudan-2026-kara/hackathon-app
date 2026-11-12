# Réglementation des arômes et fragrances — repères

> Document de connaissances SIMULÉ pour le prototype SmartOrder. Résumé pédagogique de textes
> publics, qui ne remplace pas un avis réglementaire. Références [Sxx] : voir `SOURCES.md`.

## Définitions européennes des arômes

Le Règlement (CE) n° 1334/2008 encadre les arômes utilisés dans les denrées alimentaires de l'Union européenne [S03]. Il distingue notamment :

- les **substances aromatisantes** : molécules définies, naturelles ou obtenues par synthèse ;
- les **préparations aromatisantes** : extraits obtenus à partir de matières d'origine végétale, animale ou microbiologique ;
- les **arômes de transformation** et les **arômes de fumée**.

Seules les substances aromatisantes inscrites sur la **liste de l'Union** peuvent être utilisées. Cette liste a été adoptée par le Règlement d'exécution (UE) n° 872/2012 et est régulièrement mise à jour [S04].

## Mentions « arôme naturel »

Selon l'article 16 du Règlement 1334/2008 [S03] :

- **« Arôme »** : l'arôme contient au moins une substance aromatisante de synthèse (non naturelle).
- **« Arôme naturel »** : toutes les parties aromatisantes sont naturelles.
- **« Arôme naturel de X »** (par exemple « arôme naturel de citron ») : au moins 95 % de la partie aromatisante provient de la source X. Les 5 % restants ne servent qu'à standardiser le goût ou à lui donner une note plus fraîche, plus piquante, plus mûre ou plus verte.
- **« Arôme naturel de X avec autres arômes naturels »** : la partie aromatisante provient en partie de X, mais son goût reste reconnaissable.

Chaque fiche du catalogue indique la mention d'étiquetage qui s'applique à l'arôme.

## Substances soumises à restriction

L'annexe III du Règlement 1334/2008 fixe des teneurs maximales pour certaines substances naturellement présentes dans des arômes ou des ingrédients [S03]. C'est le cas, par exemple, de l'estragole (basilic, estragon), de la pulégone (menthe pouliot) ou de la coumarine (cannelle casse, fève tonka).

Pour la coumarine, les limites dans l'aliment fini sont notamment de 50 mg/kg pour les produits de boulangerie traditionnels ou saisonniers mentionnant la cannelle, 20 mg/kg pour les céréales du petit-déjeuner, 15 mg/kg pour les pâtisseries fines et 5 mg/kg pour les desserts [S03]. L'EFSA a fixé la dose journalière tolérable de coumarine à 0,1 mg/kg de poids corporel [S18]. La cannelle de Ceylan contient beaucoup moins de coumarine que la cannelle casse.

## Allergènes alimentaires

Le Règlement (UE) n° 1169/2011 (dit « INCO ») impose de signaler 14 allergènes dans la liste des ingrédients (annexe II) [S05] : céréales contenant du gluten, crustacés, œufs, poissons, arachides, soja, lait, fruits à coque, céleri, moutarde, graines de sésame, anhydride sulfureux et sulfites (au-delà de 10 mg/kg), lupin et mollusques. Un arôme qui contient l'un de ces allergènes, par exemple une préparation à base de beurre (lait) ou un extrait de noisette (fruits à coque), doit le signaler.

## États-Unis : FEMA GRAS et « natural flavor »

Aux États-Unis, une substance aromatisante peut être utilisée si elle est reconnue sûre (GRAS, « Generally Recognized As Safe »). Depuis 1960, le panel d'experts de la Flavor and Extract Manufacturers Association (FEMA) évalue les substances aromatisantes. Chaque substance reconnue reçoit un numéro FEMA (par exemple vanilline : FEMA 3107) [S01].

La définition américaine de « natural flavor » figure au 21 CFR 101.22(a)(3) : l'arôme doit provenir d'épices, de fruits, de légumes, de levures, d'herbes, d'écorces, de bourgeons, de racines, de feuilles, de viande, de poisson, de produits laitiers ou de leurs produits de fermentation [S06]. Cette définition ne recoupe pas exactement la définition européenne : un même arôme peut nécessiter deux étiquetages différents selon le marché.

## Cadre international

Les lignes directrices du Codex Alimentarius pour l'utilisation des arômes (CXG 66-2008) servent de référence aux pays qui n'ont pas leur propre réglementation [S07]. Les évaluations de sécurité du comité mixte FAO/OMS (JECFA) y sont prises en compte.

## Fragrances : IFRA et cosmétiques

Les compositions parfumantes ne relèvent pas des règlements sur les arômes alimentaires.

- Les **standards IFRA** (International Fragrance Association) interdisent, limitent ou encadrent certaines matières premières selon la catégorie de produit (produits rincés, non rincés, produits pour les lèvres, etc.) [S11]. Un certificat IFRA accompagne chaque fragrance.
- Dans l'UE, le Règlement (CE) n° 1223/2009 relatif aux cosmétiques impose de déclarer sur l'étiquette certains allergènes parfumants : au-delà de 0,001 % dans les produits non rincés et de 0,01 % dans les produits rincés [S12]. Exemples : limonène, linalol, géraniol, citronellol, citral, eugénol, coumarine, benzoate de benzyle. Le Règlement (UE) 2023/1545 étend cette liste à environ 80 substances, avec une période de transition [S12].

## Documents fournis avec un échantillon (prototype)

Dans le prototype SmartOrder, chaque échantillon est accompagné (de manière simulée) des documents suivants : fiche technique, fiche de données de sécurité (FDS), déclaration réglementaire (mention UE et statut FEMA GRAS des substances), déclaration allergènes et, pour une fragrance, certificat IFRA.
