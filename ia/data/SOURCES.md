# Corpus de connaissances SmartOrder — contenu et sources

Givaudan ne communique pas ses données internes (catalogue SAP/R&D). Le corpus ci-dessous est donc
**simulé** : il décrit des références fictives, mais chaque fait technique ou réglementaire s'appuie
sur une source publique du secteur, citée ci-dessous. Aucune information n'est présentée comme une
donnée réelle de Givaudan.

## Fichiers du corpus

| Fichier                    | Contenu                                                                                            | Nature                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `catalogue_aromes.jsonl`   | 80 fiches produits (61 arômes, 19 fragrances), copiées dans la table `catalog_items` à l'ingestion | Références fictives ; molécules, numéros FEMA, mentions UE et procédés issus des sources |
| `guides_application.md`    | pH, traitement thermique, émulsions, poudres, masquage d'amertume, dosage                          | Synthèse de la littérature technique                                                     |
| `reglementation.md`        | UE 1334/2008, allergènes, FEMA GRAS, Codex, IFRA, cosmétiques                                      | Synthèse de textes réglementaires publics                                                |
| `commande_echantillons.md` | Échantillons, statuts, quantités minimales, délais, Incoterms                                      | Règles commerciales **fictives** (sauf Incoterms)                                        |
| `evaluation.jsonl`         | 25 questions et éléments de réponse attendus                                                       | Jeu de test du RAG                                                                       |

Le fichier `catalogue_aromes.jsonl` est produit par `ia/scripts/generer_catalogue.py` à partir de
`data/raw_catalog.json` (50 références) et des 30 variantes de `ia/scripts/catalogue_extension.py`, ajoutées pour
offrir plusieurs vraies options par besoin courant. La naturalité d'un arôme est déduite de sa mention UE
(`data/raw_catalog.json` marquait à tort l'ananas comme naturel). Présentation pour le jury :
`docs/demo/jeux-de-donnees.md`.

## Ce qui est réel et ce qui est simulé

| Élément                                                                                   | Statut                                                                 |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Noms, `ref_code`, profils sensoriels des 80 références                                    | Fictifs (50 repris de `data/raw_catalog.json`, 30 variantes ajoutées)  |
| Molécules caractéristiques de chaque profil                                               | Réelles : composés connus de ces arômes [S02] [S09]                    |
| Numéros FEMA des molécules                                                                | Réels [S01] — à vérifier un par un avant publication (voir ci-dessous) |
| Mentions d'étiquetage (« arôme naturel de X »…)                                           | Règles réelles [S03], appliquées à des produits fictifs                |
| Plages de pH, températures de procédés, dosages types                                     | Ordres de grandeur réels [S08] [S09] [S10] [S16]                       |
| Allergènes et seuils de déclaration                                                       | Règles réelles [S05] [S12]                                             |
| Prix indicatifs, conditionnements, quantités minimales, délais, gratuité des échantillons | **Fictifs**                                                            |
| Statuts Demandé / Préparé / Expédié                                                       | Repris de l'API SmartOrder (`openapi.yaml`)                            |

## Références

- **[S01]** Flavor and Extract Manufacturers Association (FEMA). _FEMA GRAS™ Program_ et _Flavor Ingredient Library_. https://www.femaflavor.org/fema-gras — https://www.femaflavor.org/flavor-library
- **[S02]** Bagler Lab, IIIT-Delhi. _FlavorDB2 : base de données de molécules aromatiques_. https://cosylab.iiitd.edu.in/flavordb2/ — publication d'origine : Garg N. et al. (2018), « FlavorDB: a database of flavor molecules », _Nucleic Acids Research_, 46(D1), D1210-D1216, doi:10.1093/nar/gkx957.
- **[S03]** Règlement (CE) n° 1334/2008 du Parlement européen et du Conseil du 16 décembre 2008 relatif aux arômes et à certains ingrédients alimentaires possédant des propriétés aromatisantes (art. 16 et annexe III). https://eur-lex.europa.eu/eli/reg/2008/1334/oj
- **[S04]** Règlement d'exécution (UE) n° 872/2012 de la Commission du 1er octobre 2012 portant adoption de la liste de substances aromatisantes. https://eur-lex.europa.eu/eli/reg_impl/2012/872/oj
- **[S05]** Règlement (UE) n° 1169/2011 concernant l'information des consommateurs sur les denrées alimentaires (annexe II, allergènes). https://eur-lex.europa.eu/eli/reg/2011/1169/oj
- **[S06]** U.S. Code of Federal Regulations, 21 CFR 101.22 — _Foods; labeling of spices, flavorings, colorings and chemical preservatives_. https://www.ecfr.gov/current/title-21/chapter-I/subchapter-B/part-101/subpart-B/section-101.22
- **[S07]** Codex Alimentarius, _Guidelines for the Use of Flavourings_, CXG 66-2008. https://www.fao.org/fao-who-codexalimentarius/
- **[S08]** U.S. Food and Drug Administration (CFSAN), _Approximate pH of Foods and Food Products_. https://www.fda.gov
- **[S09]** Reineccius G. (2006). _Flavor Chemistry and Technology_, 2e édition. CRC Press / Taylor & Francis.
- **[S10]** Fellows P. J. (2017). _Food Processing Technology: Principles and Practice_, 4e édition. Woodhead Publishing.
- **[S11]** International Fragrance Association (IFRA). _IFRA Standards_. https://ifrafragrance.org/standards
- **[S12]** Règlement (CE) n° 1223/2009 relatif aux produits cosmétiques (annexe III) https://eur-lex.europa.eu/eli/reg/2009/1223/oj et Règlement (UE) 2023/1545 (étiquetage des allergènes parfumants) https://eur-lex.europa.eu/eli/reg/2023/1545/oj
- **[S13]** Chambre de commerce internationale (ICC). _Incoterms® 2020_. https://iccwbo.org/business-solutions/incoterms-rules/
- **[S14]** Edwards M. _Fragrances of the World_ (roue des familles olfactives). https://www.fragrancesoftheworld.com
- **[S15]** Schieberle P., Grosch W. (1988). « Identification of potent flavor compounds formed in an aqueous lemon oil/citric acid emulsion ». _Journal of Agricultural and Food Chemistry_, 36(4), 797-800.
- **[S16]** Gharsallaoui A. et al. (2007). « Applications of spray-drying in microencapsulation of food ingredients: An overview ». _Food Research International_, 40(9), 1107-1121.
- **[S17]** Ley J. P. (2008). « Masking bitter taste by molecules ». _Chemosensory Perception_, 1, 58-77.
- **[S18]** EFSA (2008). « Coumarin in flavourings and other food ingredients with flavouring properties ». _EFSA Journal_, 793, 1-15.

## Points à vérifier avant de citer dans un document

- Les numéros FEMA et les références bibliographiques ont été rédigés de mémoire, sans consultation
  en ligne. Ils correspondent aux valeurs connues, mais il faut en vérifier un échantillon dans la
  FEMA Flavor Ingredient Library [S01] et vérifier les DOI et pages des articles avant publication.
- [S08] : retrouver l'URL exacte du document FDA sur fda.gov.
- `data/raw_catalog.csv` (parfums du commerce issus de scento.com) n'est **pas** utilisé dans ce
  corpus : il s'agit de produits de marques réelles, sans lien avec Givaudan.
- Dans `data/raw_catalog.json`, les 10 fragrances portent un `application_type` de boisson
  (« Prête à boire », « Poudre à mélanger ») sans signification pour un parfum. Les fiches le
  signalent ; le fichier source n'a pas été modifié pour ne pas casser la recherche actuelle de l'app.
