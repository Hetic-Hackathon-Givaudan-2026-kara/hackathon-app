/* src/lexicon.js */
/* Nota · V5 lexicon — a wider vocabulary for the « Autre… » suggestions (fr | en | de | es | it).
   Catalogue notes stay the engine's; these entries are answered as client words (custom), so an expert
   confirms them. Each note entry: [labels, family]. */
(function () {
  'use strict';
  var N = function (s, fam) {
    return { l: s.split('|'), family: fam };
  };
  var P = function (s) {
    return { l: s.split('|') };
  };
  var note = [
    // fruits rouges & baies
    N(
      'Fruits des bois|Forest fruits|Waldfrüchte|Frutos del bosque|Frutti di bosco',
      'fruits-rouges',
    ),
    N(
      'Airelle|Lingonberry|Preiselbeere|Arándano rojo|Mirtillo rosso',
      'fruits-rouges',
    ),
    N(
      'Canneberge|Cranberry|Cranberry|Arándano rojo americano|Mirtillo americano',
      'fruits-rouges',
    ),
    N(
      'Baie de goji|Goji berry|Gojibeere|Baya de goji|Bacca di goji',
      'fruits-rouges',
    ),
    N('Açaï|Açaí|Açaí|Asaí|Açaí', 'fruits-rouges'),
    N(
      'Fraise des bois|Wild strawberry|Walderdbeere|Fresa silvestre|Fragolina di bosco',
      'fruits-rouges',
    ),
    N('Griotte|Sour cherry|Sauerkirsche|Guinda|Amarena', 'fruits-rouges'),
    N('Baie d’aronia|Aronia berry|Aroniabeere|Aronia|Aronia', 'fruits-rouges'),
    N(
      'Sureau noir|Elderberry|Holunderbeere|Baya de saúco|Bacca di sambuco',
      'fruits-rouges',
    ),
    N('Grenade|Pomegranate|Granatapfel|Granada|Melograno', 'fruits-rouges'),
    N('Figue|Fig|Feige|Higo|Fico', 'fruits-du-verger'),
    // agrumes
    N('Clémentine|Clementine|Clementine|Clementina|Clementina', 'agrumes'),
    N('Mandarine|Mandarin|Mandarine|Mandarina|Mandarino', 'agrumes'),
    N('Kumquat|Kumquat|Kumquat|Kumquat|Kumquat', 'agrumes'),
    N(
      'Citron de Menton|Menton lemon|Menton-Zitrone|Limón de Menton|Limone di Mentone',
      'agrumes',
    ),
    N(
      'Citron Meyer|Meyer lemon|Meyer-Zitrone|Limón Meyer|Limone Meyer',
      'agrumes',
    ),
    N('Combava|Kaffir lime|Kaffernlimette|Lima kaffir|Combava', 'agrumes'),
    N('Cédrat|Citron (cedrat)|Zedrat|Cidra|Cedro', 'agrumes'),
    N('Pomelo|Pomelo|Pomelo|Pomelo|Pomelo', 'agrumes'),
    N('Sudachi|Sudachi|Sudachi|Sudachi|Sudachi', 'agrumes'),
    N('Calamansi|Calamansi|Calamansi|Calamansi|Calamansi', 'agrumes'),
    N('Limonade|Lemonade|Limonade|Limonada|Limonata', 'agrumes'),
    N(
      'Zeste d’orange|Orange zest|Orangenschale|Ralladura de naranja|Scorza d’arancia',
      'agrumes',
    ),
    // tropicaux
    N('Goyave|Guava|Guave|Guayaba|Guava', 'fruits-tropicaux'),
    N('Papaye|Papaya|Papaya|Papaya|Papaya', 'fruits-tropicaux'),
    N(
      'Fruit du dragon|Dragon fruit|Drachenfrucht|Pitahaya|Frutto del drago',
      'fruits-tropicaux',
    ),
    N('Kiwi|Kiwi|Kiwi|Kiwi|Kiwi', 'fruits-tropicaux'),
    N('Banane|Banana|Banane|Plátano|Banana', 'fruits-tropicaux'),
    N('Melon|Melon|Melone|Melón|Melone', 'fruits-du-verger'),
    N('Pastèque|Watermelon|Wassermelone|Sandía|Anguria', 'fruits-du-verger'),
    N(
      'Carambole|Star fruit|Sternfrucht|Carambola|Carambola',
      'fruits-tropicaux',
    ),
    N('Ramboutan|Rambutan|Rambutan|Rambután|Rambutan', 'fruits-tropicaux'),
    N(
      'Mangoustan|Mangosteen|Mangostan|Mangostán|Mangostano',
      'fruits-tropicaux',
    ),
    N('Corossol|Soursop|Stachelannone|Guanábana|Graviola', 'fruits-tropicaux'),
    N('Acérola|Acerola|Acerola|Acerola|Acerola', 'fruits-tropicaux'),
    N('Cupuaçu|Cupuaçu|Cupuaçu|Cupuazú|Cupuaçu', 'fruits-tropicaux'),
    N('Jaque|Jackfruit|Jackfrucht|Yaca|Jackfruit', 'fruits-tropicaux'),
    N(
      'Noix de coco grillée|Toasted coconut|Geröstete Kokosnuss|Coco tostado|Cocco tostato',
      'fruits-tropicaux',
    ),
    N(
      'Piña colada|Piña colada|Piña colada|Piña colada|Piña colada',
      'fruits-tropicaux',
    ),
    // verger
    N('Prune|Plum|Pflaume|Ciruela|Prugna', 'fruits-du-verger'),
    N(
      'Mirabelle|Mirabelle plum|Mirabelle|Ciruela mirabel|Mirabella',
      'fruits-du-verger',
    ),
    N('Nectarine|Nectarine|Nektarine|Nectarina|Nettarina', 'fruits-du-verger'),
    N(
      'Pêche blanche|White peach|Weißer Pfirsich|Melocotón blanco|Pesca bianca',
      'fruits-du-verger',
    ),
    N(
      'Pomme verte|Green apple|Grüner Apfel|Manzana verde|Mela verde',
      'fruits-du-verger',
    ),
    N('Coing|Quince|Quitte|Membrillo|Mela cotogna', 'fruits-du-verger'),
    N('Raisin|Grape|Traube|Uva|Uva', 'fruits-du-verger'),
    N(
      'Raisin muscat|Muscat grape|Muskatellertraube|Uva moscatel|Uva moscato',
      'fruits-du-verger',
    ),
    N('Datte|Date|Dattel|Dátil|Dattero', 'fruits-du-verger'),
    N('Cidre|Cider|Cidre|Sidra|Sidro', 'fruits-du-verger'),
    // gourmand
    N(
      'Vanille de Madagascar|Madagascar vanilla|Madagaskar-Vanille|Vainilla de Madagascar|Vaniglia del Madagascar',
      'vanille',
    ),
    N(
      'Vanille Tahiti|Tahitian vanilla|Tahiti-Vanille|Vainilla de Tahití|Vaniglia di Tahiti',
      'vanille',
    ),
    N('Fève tonka|Tonka bean|Tonkabohne|Haba tonka|Fava tonka', 'vanille'),
    N(
      'Crème brûlée|Crème brûlée|Crème brûlée|Crema catalana|Crème brûlée',
      'vanille',
    ),
    N(
      'Crème pâtissière|Custard|Vanillecreme|Crema pastelera|Crema pasticcera',
      'vanille',
    ),
    N('Biscuit|Biscuit|Keks|Galleta|Biscotto', 'vanille'),
    N('Speculoos|Speculoos|Spekulatius|Speculoos|Speculoos', 'vanille'),
    N('Cookie|Cookie|Cookie|Cookie|Cookie', 'vanille'),
    N('Guimauve|Marshmallow|Marshmallow|Malvavisco|Marshmallow', 'vanille'),
    N('Miel|Honey|Honig|Miel|Miele', 'cafe-caramel'),
    N(
      'Caramel au beurre salé|Salted caramel|Salzkaramell|Caramelo salado|Caramello salato',
      'cafe-caramel',
    ),
    N(
      'Dulce de leche|Dulce de leche|Dulce de leche|Dulce de leche|Dulce de leche',
      'cafe-caramel',
    ),
    N('Toffee|Toffee|Toffee|Toffee|Toffee', 'cafe-caramel'),
    N('Praliné|Praline|Praliné|Praliné|Pralinato', 'chocolat'),
    N(
      'Chocolat blanc|White chocolate|Weiße Schokolade|Chocolate blanco|Cioccolato bianco',
      'chocolat',
    ),
    N(
      'Chocolat noir|Dark chocolate|Zartbitterschokolade|Chocolate negro|Cioccolato fondente',
      'chocolat',
    ),
    N(
      'Chocolat au lait|Milk chocolate|Milchschokolade|Chocolate con leche|Cioccolato al latte',
      'chocolat',
    ),
    N('Amande|Almond|Mandel|Almendra|Mandorla', 'chocolat'),
    N('Pistache|Pistachio|Pistazie|Pistacho|Pistacchio', 'chocolat'),
    N('Noix de pécan|Pecan|Pekannuss|Nuez pecana|Noce pecan', 'chocolat'),
    N('Cacahuète|Peanut|Erdnuss|Cacahuete|Arachide', 'chocolat'),
    N('Macadamia|Macadamia|Macadamia|Macadamia|Macadamia', 'chocolat'),
    N('Malt|Malt|Malz|Malta|Malto', 'cafe-caramel'),
    N('Espresso|Espresso|Espresso|Espresso|Espresso', 'cafe-caramel'),
    N('Cold brew|Cold brew|Cold Brew|Cold brew|Cold brew', 'cafe-caramel'),
    N('Moka|Mocha|Mokka|Moca|Moka', 'cafe-caramel'),
    N('Tiramisu|Tiramisu|Tiramisu|Tiramisú|Tiramisù', 'cafe-caramel'),
    N(
      'Sirop d’érable|Maple syrup|Ahornsirup|Jarabe de arce|Sciroppo d’acero',
      'cafe-caramel',
    ),
    N('Cola|Cola|Cola|Cola|Cola', 'cafe-caramel'),
    N('Root beer|Root beer|Root Beer|Root beer|Root beer', 'cafe-caramel'),
    // plantes, épices, fleurs
    N(
      'Menthe poivrée|Peppermint|Pfefferminze|Menta piperita|Menta piperita',
      'menthe-plantes',
    ),
    N(
      'Menthe verte|Spearmint|Grüne Minze|Hierbabuena|Menta verde',
      'menthe-plantes',
    ),
    N('Thé noir|Black tea|Schwarzer Tee|Té negro|Tè nero', 'menthe-plantes'),
    N('Thé matcha|Matcha|Matcha|Matcha|Matcha', 'menthe-plantes'),
    N(
      'Thé Earl Grey|Earl Grey|Earl Grey|Earl Grey|Earl Grey',
      'menthe-plantes',
    ),
    N('Rooibos|Rooibos|Rooibos|Rooibos|Rooibos', 'menthe-plantes'),
    N('Maté|Yerba mate|Mate|Yerba mate|Mate', 'menthe-plantes'),
    N('Chai|Chai|Chai|Chai|Chai', 'menthe-plantes'),
    N('Camomille|Chamomile|Kamille|Manzanilla|Camomilla', 'menthe-plantes'),
    N('Lavande|Lavender|Lavendel|Lavanda|Lavanda', 'menthe-plantes'),
    N(
      'Fleur d’oranger|Orange blossom|Orangenblüte|Azahar|Fiori d’arancio',
      'menthe-plantes',
    ),
    N('Jasmin|Jasmine|Jasmin|Jazmín|Gelsomino', 'menthe-plantes'),
    N(
      'Fleur de cerisier|Cherry blossom|Kirschblüte|Flor de cerezo|Fiore di ciliegio',
      'menthe-plantes',
    ),
    N('Romarin|Rosemary|Rosmarin|Romero|Rosmarino', 'menthe-plantes'),
    N('Thym|Thyme|Thymian|Tomillo|Timo', 'menthe-plantes'),
    N('Sauge|Sage|Salbei|Salvia|Salvia', 'menthe-plantes'),
    N(
      'Citronnelle|Lemongrass|Zitronengras|Hierba limón|Citronella',
      'menthe-plantes',
    ),
    N('Mélisse|Lemon balm|Zitronenmelisse|Melisa|Melissa', 'menthe-plantes'),
    N('Aloe vera|Aloe vera|Aloe vera|Aloe vera|Aloe vera', 'menthe-plantes'),
    N('Curcuma|Turmeric|Kurkuma|Cúrcuma|Curcuma', 'menthe-plantes'),
    N(
      'Poivre rose|Pink pepper|Rosa Pfeffer|Pimienta rosa|Pepe rosa',
      'menthe-plantes',
    ),
    N(
      'Badiane|Star anise|Sternanis|Anís estrellado|Anice stellato',
      'menthe-plantes',
    ),
    N('Anis|Aniseed|Anis|Anís|Anice', 'menthe-plantes'),
    N('Réglisse|Liquorice|Lakritz|Regaliz|Liquirizia', 'menthe-plantes'),
    N(
      'Clou de girofle|Clove|Gewürznelke|Clavo|Chiodo di garofano',
      'menthe-plantes',
    ),
    N('Muscade|Nutmeg|Muskatnuss|Nuez moscada|Noce moscata', 'menthe-plantes'),
    N(
      'Pain d’épices|Gingerbread|Lebkuchen|Pan de especias|Pan di zenzero',
      'cafe-caramel',
    ),
    N('Safran|Saffron|Safran|Azafrán|Zafferano', 'menthe-plantes'),
    N('Yuzu kosho|Yuzu kosho|Yuzu Kosho|Yuzu kosho|Yuzu kosho', 'agrumes'),
    N('Piment|Chili|Chili|Chile|Peperoncino', 'menthe-plantes'),
    N('Jalapeño|Jalapeño|Jalapeño|Jalapeño|Jalapeño', 'menthe-plantes'),
    N('Wasabi|Wasabi|Wasabi|Wasabi|Wasabi', 'menthe-plantes'),
    N('Tomate|Tomato|Tomate|Tomate|Pomodoro', 'menthe-plantes'),
    N('Carotte|Carrot|Karotte|Zanahoria|Carota', 'menthe-plantes'),
    N('Betterave|Beetroot|Rote Bete|Remolacha|Barbabietola', 'menthe-plantes'),
    N('Céleri|Celery|Sellerie|Apio|Sedano', 'menthe-plantes'),
    N('Eucalyptus|Eucalyptus|Eukalyptus|Eucalipto|Eucalipto', 'menthe-plantes'),
    N('Mojito|Mojito|Mojito|Mojito|Mojito', 'menthe-plantes'),
    N('Spritz|Spritz|Spritz|Spritz|Spritz', 'agrumes'),
    N('Gin tonic|Gin and tonic|Gin Tonic|Gin tonic|Gin tonic', 'agrumes'),
    N('Tonic|Tonic|Tonic|Tónica|Acqua tonica', 'agrumes'),
  ];
  var product = [
    P(
      'Eau pétillante|Sparkling water|Sprudelwasser|Agua con gas|Acqua frizzante',
    ),
    P(
      'Eau plate aromatisée|Still flavoured water|Stilles aromatisiertes Wasser|Agua sin gas saborizada|Acqua naturale aromatizzata',
    ),
    P(
      'Limonade artisanale|Craft lemonade|Handwerkliche Limonade|Limonada artesanal|Limonata artigianale',
    ),
    P('Soda craft|Craft soda|Craft-Soda|Refresco artesanal|Bibita artigianale'),
    P(
      'Tonic premium|Premium tonic|Premium-Tonic|Tónica premium|Tonica premium',
    ),
    P('Ginger beer|Ginger beer|Ginger Beer|Ginger beer|Ginger beer'),
    P('Kombucha|Kombucha|Kombucha|Kombucha|Kombucha'),
    P('Kéfir de fruits|Water kefir|Wasserkefir|Kéfir de agua|Kefir d’acqua'),
    P('Thé glacé|Iced tea|Eistee|Té helado|Tè freddo'),
    P(
      'Infusion glacée|Iced infusion|Kalter Kräutertee|Infusión fría|Infuso freddo',
    ),
    P('Jus de fruits|Fruit juice|Fruchtsaft|Zumo de frutas|Succo di frutta'),
    P('Nectar|Nectar|Nektar|Néctar|Nettare'),
    P('Smoothie|Smoothie|Smoothie|Smoothie|Smoothie'),
    P(
      'Boisson isotonique|Isotonic drink|Isotonisches Getränk|Bebida isotónica|Bevanda isotonica',
    ),
    P(
      'Shot énergisant|Energy shot|Energy-Shot|Shot energético|Shot energetico',
    ),
    P(
      'Shot gingembre|Ginger shot|Ingwer-Shot|Shot de jengibre|Shot allo zenzero',
    ),
    P(
      'Boisson fonctionnelle|Functional drink|Funktionsgetränk|Bebida funcional|Bevanda funzionale',
    ),
    P(
      'Boisson aux électrolytes|Electrolyte drink|Elektrolytgetränk|Bebida con electrolitos|Bevanda agli elettroliti',
    ),
    P(
      'Boisson collagène|Collagen drink|Kollagen-Drink|Bebida de colágeno|Bevanda al collagene',
    ),
    P('Boisson CBD|CBD drink|CBD-Getränk|Bebida CBD|Bevanda CBD'),
    P('Mocktail|Mocktail|Mocktail|Mocktail|Mocktail'),
    P(
      'Bière sans alcool|Alcohol-free beer|Alkoholfreies Bier|Cerveza sin alcohol|Birra analcolica',
    ),
    P(
      'Cidre sans alcool|Alcohol-free cider|Alkoholfreier Cidre|Sidra sin alcohol|Sidro analcolico',
    ),
    P('Hard seltzer|Hard seltzer|Hard Seltzer|Hard seltzer|Hard seltzer'),
    P('Sirop|Syrup|Sirup|Sirope|Sciroppo'),
    P(
      'Concentré à diluer|Squash / cordial|Sirupkonzentrat|Concentrado|Concentrato da diluire',
    ),
    P('Café glacé|Iced coffee|Eiskaffee|Café helado|Caffè freddo'),
    P(
      'Café prêt à boire|Ready-to-drink coffee|Trinkfertiger Kaffee|Café listo para beber|Caffè pronto da bere',
    ),
    P(
      'Lait aromatisé|Flavoured milk|Milchmischgetränk|Leche aromatizada|Latte aromatizzato',
    ),
    P('Milkshake|Milkshake|Milchshake|Batido|Frappè'),
    P(
      'Yaourt à boire|Drinking yoghurt|Trinkjoghurt|Yogur bebible|Yogurt da bere',
    ),
    P('Lassi|Lassi|Lassi|Lassi|Lassi'),
    P('Lait d’avoine|Oat drink|Haferdrink|Bebida de avena|Bevanda d’avena'),
    P(
      'Lait d’amande|Almond drink|Mandeldrink|Bebida de almendra|Bevanda di mandorla',
    ),
    P('Boisson soja|Soy drink|Sojadrink|Bebida de soja|Bevanda di soia'),
    P(
      'Shake protéiné|Protein shake|Proteinshake|Batido de proteínas|Frullato proteico',
    ),
    P(
      'Boisson de récupération|Recovery drink|Regenerationsgetränk|Bebida de recuperación|Bevanda di recupero',
    ),
    P('Pré-workout|Pre-workout|Pre-Workout|Pre-entreno|Pre-workout'),
    P('Gainer|Mass gainer|Weight Gainer|Ganador de masa|Gainer'),
    P(
      'Substitut de repas|Meal replacement|Mahlzeitersatz|Sustitutivo de comida|Sostituto del pasto',
    ),
    P(
      'Boisson pour enfants|Kids’ drink|Kindergetränk|Bebida infantil|Bevanda per bambini',
    ),
    P(
      'Chocolat chaud|Hot chocolate|Heiße Schokolade|Chocolate caliente|Cioccolata calda',
    ),
    P(
      'Sticks à diluer|Drink sticks|Trinkpulver-Sticks|Sticks para diluir|Stick da diluire',
    ),
    P(
      'Comprimé effervescent|Effervescent tablet|Brausetablette|Comprimido efervescente|Compressa effervescente',
    ),
    P(
      'Glaçon aromatisé|Flavoured ice|Aromatisiertes Eis|Hielo aromatizado|Ghiaccio aromatizzato',
    ),
  ];
  var target = [
    P('Enfants|Children|Kinder|Niños|Bambini'),
    P('Adolescents|Teenagers|Jugendliche|Adolescentes|Adolescenti'),
    P(
      'Jeunes adultes|Young adults|Junge Erwachsene|Jóvenes adultos|Giovani adulti',
    ),
    P('Génération Z|Gen Z|Generation Z|Generación Z|Generazione Z'),
    P('Millennials|Millennials|Millennials|Millennials|Millennials'),
    P('Seniors|Seniors|Senioren|Personas mayores|Anziani'),
    P(
      'Sportifs d’endurance|Endurance athletes|Ausdauersportler|Deportistas de resistencia|Atleti di resistenza',
    ),
    P('Musculation|Strength training|Kraftsport|Musculación|Bodybuilding'),
    P('Running|Runners|Läufer|Corredores|Runner'),
    P('Gamers|Gamers|Gamer|Gamers|Gamer'),
    P('Étudiants|Students|Studierende|Estudiantes|Studenti'),
    P(
      'Actifs urbains|Urban professionals|Berufstätige in der Stadt|Profesionales urbanos|Professionisti urbani',
    ),
    P(
      'Femmes enceintes|Pregnant women|Schwangere|Embarazadas|Donne in gravidanza',
    ),
    P('Végans|Vegans|Veganer|Veganos|Vegani'),
    P('Flexitariens|Flexitarians|Flexitarier|Flexitarianos|Flessitariani'),
    P(
      'Sans sucre|Sugar-free seekers|Zuckerfrei-Fans|Sin azúcar|Senza zucchero',
    ),
    P('Bien-être|Wellness|Wellness|Bienestar|Benessere'),
    P(
      'Hôtellerie-restauration|Hospitality (HoReCa)|Gastronomie|Hostelería|Ho.Re.Ca.',
    ),
    P(
      'Bars et cocktails|Bars & mixology|Bars und Mixologie|Bares y coctelería|Bar e mixology',
    ),
    P(
      'Distribution bio|Organic retail|Bio-Handel|Distribución ecológica|Distribuzione bio',
    ),
    P(
      'Grande distribution|Mass retail|Lebensmittelhandel|Gran distribución|Grande distribuzione',
    ),
    P(
      'Export Asie|Asian markets|Asiatische Märkte|Mercados asiáticos|Mercati asiatici',
    ),
    P(
      'Export Moyen-Orient|Middle East|Naher Osten|Oriente Medio|Medio Oriente',
    ),
    P('Halal|Halal|Halal|Halal|Halal'),
    P('Casher|Kosher|Koscher|Kosher|Kosher'),
  ];
  window.NotaLexicon = { note: note, product: product, target: target };
})();
