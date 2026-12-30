import type { CategoryId } from './categories';

/**
 * One line per group of products with the same icon, which follows after ">". Other words and
 * spellings of a product follow after "/"; they are recognised but never suggested. An asterisk
 * marks a first product that nearly everyone buys; those come first in the suggestions. A
 * misleading name, such as "kokosmelk", simply is a product of its own.
 */
export const PRODUCTS: Readonly<Record<CategoryId, string>> = {
  'groente-fruit': `
*Aardappelen/aardappel/aardappels/piepers, krieltjes/krieltje, vastkokers > potato
*Appels/appel, elstar, jonagold, goudreinet/goudreinetten, pink lady, granny smith > red-apple
*Bananen/banaan > banana
*Tomaten/tomaat/tomaatjes, trostomaat, cherrytomaten/cherrytomaatjes, roma > tomato
*Komkommer/komkommers, snackkomkommer/snackkomkommers > cucumber
*Uien/ui/uitjes, sjalot/sjalotten/sjalotje/sjalotjes > onion
*Paprika/paprika's, snackpaprika's, puntpaprika/puntpaprika's > bell-pepper
*Wortels/wortel/wortelen/worteltjes, peen, waspeen, bospeen > carrot
*Sla, kropsla, botersla, krulsla, slamix, little gem, romaine > leafy-green
*Broccoli > broccoli
*Champignons/champignon, paddenstoelen, paddestoelen, kastanjechampignons, shiitake, oesterzwammen, portobello/portobello's > brown-mushroom
*Knoflook, knoflookteentjes, teentjes knoflook > garlic
*Sinaasappels/sinaasappel/sinaasappelen, perssinaasappels, handsinaasappels > tangerine
*Mandarijnen/mandarijntjes/mandarijn, clementines > tangerine
*Citroenen/citroen > lemon
*Avocado/avocado's > avocado
*Druiven/druif/druifjes > grapes
*Aardbeien/aardbei > strawberry
*Peren/peer, conference, handperen, stoofperen > pear
*Courgette/courgettes > cucumber
*Spinazie, bladspinazie > leafy-green
*Sperziebonen/boontjes/haricots verts/sperzieboon > pea-pod
*Bloemkool, bloemkoolroosjes, bloemkoolrijst > broccoli
Ananas > pineapple
Abrikozen/abrikoos > peach
Alfalfa, kiemgroente > herb
Andijvie > leafy-green
Artisjok/artisjokken > leafy-green
Asperges/asperge, witte asperges, groene asperges
Aubergine/aubergines > eggplant
Basilicum > herb
Bieslook > herb
Bieten/biet/kroten/bietjes, rode biet/rode bieten
Bleekselderij, bleekselderie, selderij, selderie, snijselderij > leafy-green
Blauwe bessen/blauwe bes, bosbessen/bosbes > blueberries
Bessen, rode bessen, zwarte bessen, cassis bessen, aalbessen > blueberries
Boerenkool > leafy-green
Bosui/bosuitjes/lente-ui/lente-uitjes/lenteui > onion
Bramen/braam > blueberries
Cactusvijg
Chilipepers/chilipeper, rode peper/rode pepers, groene peper, spaanse peper/spaanse pepers, jalapeno/jalapenos > hot-pepper
Chinese kool, paksoi > leafy-green
Cranberry's/cranberry, cranberries, veenbessen > cherries
Dadels/dadel, medjool > chestnut
Daslook > herb
Dille > herb
Doperwten vers, peultjes/peulen, sugarsnaps > pea-pod
Dragon > herb
Edamame, sojaboontjes > pea-pod
Eikenbladsla, veldsla, rucola, rucolasla, waterkers, postelein > leafy-green
Frambozen/framboos > strawberry
Fruit, fruitsalade, fruitmix > red-apple
Fruithapje vers, gesneden fruit > melon
Galiameloen, meloen/meloenen, cantaloupe, honingmeloen > melon
Gember, verse gember, gemberwortel > ginger-root
Granaatappel/granaatappels, granaatappelpitjes > cherries
Grapefruit/grapefruits/pompelmoes > tangerine
Groente/groenten, soepgroente/soepgroenten, wokgroente/wokgroenten, roerbakgroente, roerbakmix, groentemix > green-salad
IJsbergsla, ijsberg > leafy-green
Kaki/kaki's, sharonfruit > tomato
Kastanjes, tamme kastanjes > chestnut
Kersen/kers > cherries
Kiwi/kiwi's > kiwi-fruit
Knolselderij, knolselderie
Kokosnoot/kokosnoten > coconut
Kool, spitskool, witte kool, rodekool/rode kool, savooiekool, groene kool, zuurkool vers > leafy-green
Koolraap, raapstelen, rammenas
Koolrabi
Koriander, verse koriander > herb
Kousenband, snijbonen/snijboon, tuinbonen/tuinboon > pea-pod
Kruiden, verse kruiden, tuinkruiden > herb
Laurier vers, citroengras, limoenblad > herb
Limoenen/limoentje/limoen > lime
Lychees/lychee > cherries
Maiskolf/maiskolven, mais vers, suikermais > ear-of-corn
Mango/mango's > mango
Munt, verse munt, muntblaadjes > herb
Nectarines/nectarine > peach
Okra > pea-pod
Papaja/papaya > mango
Passievrucht/passievruchten, passiefruit
Pastinaak/pastinaken > carrot
Perziken/perzik > peach
Peterselie > herb
Pompoen/pompoenen, flespompoen, butternut > jack-o-lantern
Prei/preien > leafy-green
Pruimen/pruim, reine claude > peach
Rabarber
Radijs/radijzen/radijsjes
Rauwkost, rauwkostsalade, wortelsalade > green-salad
Rozemarijn > herb
Salade, maaltijdsalade, gemengde salade > green-salad
Salie > herb
Schorseneren/schorseneer
Snoepgroente/snoepgroenten > carrot
Spruitjes/spruiten/spruit > leafy-green
Taugé > herb
Tijm > herb
Venkel, venkelknol
Vijgen/vijg
Watermeloen/watermeloenen > watermelon
Witlof, witlofstronkjes > leafy-green
Zoete aardappel/zoete aardappelen/zoete aardappels/bataat > roasted-sweet-potato
`,
  bakkerij: `
*Brood/broden, volkorenbrood, bruinbrood, witbrood, heel volkoren, half volkoren, heel bruin, half bruin, heel wit, half wit, boterhammen > bread
*Broodjes/broodje, bolletjes/bollen, witte bolletjes, bruine bolletjes, kadetjes, zachte broodjes, pistolets, desembroodjes/desembroden > bread
*Croissants/croissant, roomboter croissants > croissant
*Stokbrood/stokbroden, baguette/baguettes > baguette-bread
*Wraps/wrap, tortillawraps, tortilla's/tortilla > flatbread
Afbakbroodjes/afbakbrood > bread
Appelflappen/appelflap, appelcarré, appelbeignet/appelbeignets > pie
Bagels/bagel > bagel
Beschuitbollen, eierkoeken/eierkoek > cookie
Brioche, briochebroodjes > bread
Cake, plakcake, marmercake > shortcake
Ciabatta, focaccia > bread
Cupcakes/cupcake, muffins/muffin > cupcake
Donuts/donut, doughnuts > doughnut
Gebak/gebakje/gebakjes, tompouce/tompoucen, soesjes, moorkoppen, petitfours > shortcake
Hamburgerbroodjes/hamburgerbroodje, hotdogbroodjes > hamburger
Kaasbroodjes/kaasbroodje, saucijzenbroodjes/saucijzenbroodje, worstenbroodjes/worstenbroodje > stuffed-flatbread
Knäckebröd vers, roggebrood, zuurdesem, zuurdesembrood, desembrood, speltbrood, maisbrood, notenbrood > bread
Krentenbollen/krentenbol, krentenbrood, rozijnenbrood, suikerbrood, kerststol, paasstol, stol > bread
Naanbrood, naan, pitabrood/pitabroodjes, pita, turks brood, libanees brood, roti vellen > flatbread
Oliebollen/oliebol > doughnut
Pannenkoeken/pannenkoek, poffertjes, american pancakes, pancakes > pancakes
Paneermeel, broodkruim > bread
Pizzadeeg, pizzabodem/pizzabodems, bladerdeeg vers, croissantdeeg, deeg > pizza
Taart, slagroomtaart, appeltaart, vlaai, cheesecake, kwarktaart > pie
Tijgerbrood > bread
Toastbrood, tosti brood/tostibrood, casinobrood > bread
Verjaardagstaart > birthday-cake
Glutenvrij brood > bread
`,
  'vlees-vis': `
*Gehakt, rundergehakt, half-om-half gehakt/half om half, kipgehakt, varkensgehakt, lamsgehakt > cut-of-meat
*Kip, kipfilet/kipfilets, kippendijen, kipdijfilet, kippenpoten, kippenbouten, kippenvleugels, drumsticks, kipreepjes, kipblokjes, kipschnitzel, kippensoep vlees, kipshoarma > poultry-leg
*Zalm, zalmfilet, zalmmoot, gerookte zalm > fish
*Spek/spekjes, spekreepjes, speklap/speklappen, ontbijtspek, bacon, pancetta, katenspek > bacon
*Worst, verse worst, braadworst/braadworsten, rookworst/rookworsten, hotdogs, knakworst vers, chorizo vers, merguez, chipolata, bbq worst > hot-dog
*Hamburgers/hamburger, runderburgers, burgers/burger, slavinken/slavink, cordon bleu > hamburger
Ansjovis vers, haring/haringen, zoute haring > fish
Barbecuevlees/bbq vlees/bbq pakket, gourmetvlees, gourmetschotel, gourmet, fonduevlees > meat-on-bone
Biefstuk/biefstukken, steak/steaks, entrecote, ribeye, kogelbiefstuk, ossenhaas, bavette, tartaar/tartaartje, tournedos > cut-of-meat
Eend, eendenborst, kalkoen, kalkoenfilet, kwartel > poultry-leg
Forel, zeebaars, dorade, tilapia, pangasius, schol, tong, zeewolf, heilbot, schelvis, koolvis > fish
Garnalen/garnaal, gamba's, scampi/scampi's > shrimp
Gehaktballen/gehaktbal/gehaktballetjes, soepballetjes > cut-of-meat
Inktvis, calamares, octopus, pijlinktvis > squid
Kabeljauw, kabeljauwfilet, kibbeling, lekkerbek/lekkerbekje/lekkerbekjes > fish
Karbonade/karbonades, schouderkarbonade, haaskarbonade, ribkarbonade, varkenshaas, varkensvlees, varkensfilet, hamlap/hamlappen, fricandeau rauw, procureur, pulled pork, casselerrib > cut-of-meat
Krab, krabsticks, surimi > crab
Kreeft, rivierkreeftjes > lobster
Lamsvlees, lam, lamskotelet/lamskoteletten, lamsbout, lamsrack > meat-on-bone
Makreel, gerookte makreel, stoommakreel, paling, sprotjes > fish
Mosselen/mossel, vongole, kokkels, sint-jakobsschelpen, coquilles > oyster
Oesters/oester > oyster
Runderlappen, sucadelappen, sucade, riblappen, stoofvlees, runderpoulet, rundvlees, klapstuk, draadjesvlees, rosbief rauw, schenkel, kalfsvlees, kalfsoester > cut-of-meat
Saté, kipsaté, shoarma, shoarmavlees, gyros, döner, kebab, spiesjes, shaslick > meat-on-bone
Schnitzel/schnitzels, wiener schnitzel > cut-of-meat
Spareribs/sparerib, ribben, krabbetjes > meat-on-bone
Sushi, poke bowl > sushi
Tonijn, tonijnsteak, tonijn vers > fish
Vegaburger/vegaburgers, vegetarische burger, vega gehakt/vegagehakt, vegetarisch gehakt, vegastukjes, vegetarische kipstukjes, vleesvervanger/vleesvervangers, groenteburger, groenteschijf, vegetarische schnitzel > hamburger
Vis, visfilet, vismix, visspiesen, vissticks vers > fish
Vlees, vleesspies, wild, hertenbiefstuk, konijn, hazenpeper vlees > cut-of-meat
`,
  'zuivel-eieren': `
*Melk, halfvolle melk, volle melk, magere melk, lactosevrije melk, houdbare melk > glass-of-milk
*Eieren/ei/eitjes, scharreleieren, vrije uitloop eieren, gekookte eieren > egg
*Boter, roomboter, margarine, halvarine, bakboter, becel, blue band/blueband, kruidenboter, vloeibare bakboter, bakken en braden/bak en braad > butter
*Yoghurt/yogurt, griekse yoghurt, magere yoghurt, volle yoghurt, yoghurt griekse stijl, roeryoghurt, vruchtenyoghurt > bowl-with-spoon
*Kwark, magere kwark, volle kwark, vruchtenkwark, franse kwark > bowl-with-spoon
*Vla, vanillevla, chocoladevla, dubbelvla, hopjesvla > custard
*Slagroom, room, kookroom, kookzuivel, spuitslagroom, slagroom spuitbus, culinaire room > glass-of-milk
Biogarde, kefir, skyr, ayran, hangop > bowl-with-spoon
Boerenkaas yoghurt drank, yoghurtdrink, drinkyoghurt, optimel, fristi, vifit, yakult, actimel > beverage-box
Chocolademelk, chocomel, chocomelk, warme chocomelk > glass-of-milk
Crème fraîche, zure room > bowl-with-spoon
Eiwit, eidooiers > egg
Havermelk, haverdrink, haverdrank, sojamelk/soja melk, amandelmelk, plantaardige melk, oatly, alpro, rijstmelk, sojadrink, barista melk > glass-of-milk
Karnemelk > glass-of-milk
Koffiemelk, koffieroom, koffiecreamer, koffiemelkcupjes > glass-of-milk
Pap, griesmeelpap, havermoutpap, rijstepap, lammetjespap, bambix pap > bowl-with-spoon
Pudding, griesmeelpudding, chipolatapudding, dessert, toetje/toetjes, toetjes yoghurt, panna cotta, tiramisu, chocolademousse, mousse, bavarois, monatoetje > custard
Sojayoghurt/soja yoghurt, kokosyoghurt, plantaardige yoghurt > bowl-with-spoon
`,
  'kaas-vleeswaren': `
*Kaas, jonge kaas, jong belegen, jong belegen kaas, belegen kaas, belegen, extra belegen, oude kaas, overjarige kaas/old amsterdam, plakken kaas, plakjes kaas, komijnekaas, goudse kaas, edammer, 48+, 30+ kaas, kaasplakken, kaasblokjes, boerenkaas > cheese-wedge
*Geraspte kaas/raspkaas/gemalen kaas/strooikaas > cheese-wedge
*Ham, achterham, schouderham, beenham, parmaham, serranoham, prosciutto, rauwe ham, coburger ham > bacon
*Mozzarella, burrata, buffelmozzarella > cheese-wedge
*Roomkaas, smeerkaas, philadelphia, boursin, kruidenkaas, monchou, kruidenroomkaas > cheese-wedge
Blauwe kaas, gorgonzola, roquefort, danish blue > cheese-wedge
Boterhamworst, leverworst, smeerworst, berliner, smeerleverworst, paté, leverpastei, filet americain, corned beef > hot-dog
Brie, camembert, zachte kaas, port salut, buitenlandse kaas, franse kaas > cheese-wedge
Cheddar, emmentaler, gruyère, raclette, kaasfondue, maasdammer, leerdammer, manchego, comté, halloumi, grillkaas, bakkaas > cheese-wedge
Feta, witte kaas, geitenkaas, schapenkaas > cheese-wedge
Fricandeau, gebraden gehakt, rosbief, rookvlees, kipfilet beleg, gerookte kipfilet, gebraden kipfilet, kalkoenfilet beleg, pastrami, carpaccio, paardenrookvlees, casselerrib beleg > bacon
Hüttenkäse/cottage cheese > cheese-wedge
Hummus/houmous/humus/hoemoes > bowl-with-spoon
Mascarpone, ricotta > cheese-wedge
Parmezaanse kaas/parmezaan/parmigiano/parmigiano reggiano, grana padano, pecorino > cheese-wedge
Salami, cervelaat, snijworst, chorizo, fuet, droge worst, grillworst, borrelworst, plakken worst > hot-dog
Salades broodbeleg, eiersalade, kipkerriesalade/kip kerrie salade, tonijnsalade, zalmsalade, krabsalade, selleriesalade, komkommersalade, farmersalade, sandwichspread vers, huzarensalade > bowl-with-spoon
Tapenade, tzatziki, aioli, muhammara, dips, borrelhapjes, kruidendip > bowl-with-spoon
Vleeswaren/vleeswaar, broodbeleg vlees > bacon
`,
  'ontbijt-beleg': `
*Pindakaas/pinda kaas, notenpasta, amandelpasta > jar
*Hagelslag, vlokken, chocoladevlokken, vruchtenhagel, muisjes, anijshagel, gestampte muisjes, chocoladehagel, hagel > chocolate-bar
*Jam, aardbeienjam, marmelade, confiture, bosvruchtenjam > strawberry
*Honing > honey-pot
*Havermout, havervlokken, brinta, haver > bowl-with-spoon
*Muesli, granola, cruesli, krokante muesli > bowl-with-spoon
*Cornflakes, ontbijtgranen, cereals, cornflakes honing, frosties, cheerios, kellogg's, krispies > bowl-with-spoon
*Beschuit/beschuiten > bread
Ahornsiroop/maple syrup/maple siroop/maple sirop/maplesiroop/esdoornsiroop > pancakes
Appelstroop, stroop, schenkstroop, keukenstroop, perenstroop > jar
Chiazaad/chia zaad/chiazaadjes, chia > sheaf-of-rice
Chocoladepasta, chocopasta/choco pasta, nutella, duo penotti, hazelnootpasta, speculoospasta, speculaaspasta > chocolate-bar
Crackers/cracker, cracottes, knäckebröd/wasa, rijstwafels/rijstwafel, maiswafels, matzes, toastjes ontbijt > bread
Lijnzaad, gebroken lijnzaad, zemelen, tarwezemelen, hennepzaad, psyllium > sheaf-of-rice
Ontbijtkoek, peperkoek, kruidkoek > bread
Pannenkoekenmix, pannenkoekmix, wafelmix, poffertjesmix > pancakes
Sandwichspread > jar
Kokosbrood > coconut
`,
  'pasta-rijst': `
*Pasta, spaghetti, macaroni, penne, fusilli, tagliatelle, farfalle, rigatoni, linguine, pappardelle, orzo, vermicelli, volkorenpasta, lasagnebladen, lasagnevellen, tortellini, ravioli, gnocchi, capellini > spaghetti
*Rijst, basmati, basmatirijst/basmati rijst, zilvervliesrijst, pandanrijst, risottorijst, risotto, witte rijst, snelkookrijst, sushirijst, jasmijnrijst, paellarijst > cooked-rice
*Noedels/noodles, mie, mienestjes, eiermie, mihoen, bami, udon, ramen, rijstnoedels, instant noedels, cup noodles, glasnoedels > steaming-bowl
*Kokosmelk, kokosroom, santen > coconut
*Couscous, bulgur, quinoa, parelcouscous, freekeh, polenta, boekweit, parelgort, gort, gierst > sheaf-of-rice
*Sojasaus/soja saus/soya saus, ketjap/ketjap manis, ketjapsaus, teriyakisaus, teriyaki, oestersaus, vissaus, hoisinsaus, woksaus > amphora
Boemboe, boembu, bumbu, kruidenpasta, currypasta, rode currypasta, groene currypasta, tandoori pasta, tikka masala, tikka masalapasta, kerriepasta > curry-rice
Taco's, taco schelpen/tacoschelpen, tacokruiden/taco kruiden, tacosaus, burrito's, burritokit, fajita kruiden, fajitakit, mexicaanse kruiden, wereldgerecht, enchiladasaus > taco
Nasikruiden/nasi kruiden, bamikruiden, nasi, seroendeng, gebakken uitjes, wereldkruiden > curry-rice
Rijstvellen, rijstpapier, nori, nori vellen, zeewier, wasabi, sushi azijn, miso, misopasta, mirin > sushi
Sambal, sambal oelek, sambal badjak, sriracha, sriracha saus, chilisaus, zoete chilisaus > hot-pepper
Satésaus, pindasaus > peanuts
Sesamolie > amphora
Tahin, tahini, sesampasta > jar
Tofu, tempeh, tahoe, seitan
Papadums/papadum/pappadums > flatbread
`,
  'conserven-sauzen': `
*Tomatenblokjes, gepelde tomaten, tomaten in blik, blik tomaten, tomatenpuree, tomatensaus, passata, gezeefde tomaten, pastasaus, pizzasaus, bolognesesaus, tomaten basilicum saus, arrabiata, tomatenfrito > tomato
*Olijfolie, olie, zonnebloemolie, arachideolie, wokolie, kokosolie, slaolie, koolzaadolie, bakolie, frituurvet, frituurolie, traanvrije olie > amphora
*Bouillon, bouillonblokjes/bouillonblokje, groentebouillon, kippenbouillon, runderbouillon, fond, visfond > pot-of-food
*Mayonaise/mayo, fritessaus, frietsaus > jar
*Ketchup, tomatenketchup, curry saus, curryketchup > tomato
*Suiker, kristalsuiker, basterdsuiker, bruine suiker, rietsuiker, poedersuiker, suikerklontjes, vanillesuiker, zoetstof, stevia, geleisuiker > salt
*Zout, zeezout, keukenzout, jozo > salt
*Bloem, meel, tarwebloem, volkorenmeel, zelfrijzend bakmeel, bakmeel, amandelmeel, speltmeel, patentbloem, tarwemeel, kikkererwtenmeel, griesmeel, maismeel > sheaf-of-rice
*Peper, zwarte peper, witte peper, peperkorrels, pepermolen > salt
*Bonen, bruine bonen, witte bonen, witte bonen in tomatensaus, kidneybonen/kidney bonen, zwarte bonen, chilibonen, borlottibonen, limabonen, boterbonen > beans
*Mais, blikje mais > ear-of-corn
*Soep, tomatensoep, groentesoep, kippensoep, erwtensoep, snert, cup-a-soup, uiensoep, champignonsoep, linzensoep, pompoensoep > pot-of-food
Ansjovis, ansjovisfilets, sardientjes, sardines, tonijn in blik, blikje tonijn, tonijn in water, tonijn in olie, zalm in blik, makreel in blik > canned-food
Appelmoes, appelcompote > red-apple
Augurken/augurk, zure bommen, uitjes in het zuur, zilveruitjes, amsterdamse uien, piccalilly, kappertjes, tafelzuur, zuurwaren > cucumber
Azijn, natuurazijn, balsamico, balsamicoazijn/balsamico azijn, wijnazijn, appelazijn, rijstazijn, witte wijnazijn > amphora
Bakpoeder, baking soda, zuiveringszout, natron, gist, instantgist, verse gist > sheaf-of-rice
Barbecuesaus/bbq saus/bbqsaus, knoflooksaus, cocktailsaus, whiskysaus, burgersaus, sausje/saus, worcestersaus, worcestershire saus, tabasco, hot sauce, pepersaus, champignonsaus, hollandaisesaus, kaassaus, roomsaus, carbonarasaus > jar
Cacao, cacaopoeder/cacao poeder, bakcacao, couverture > chocolate-bar
Chutney, mangochutney, cranberrysaus, cranberrycompote, atjar, atjar tjampoer, relish > jar
Custard, custardpoeder, puddingpoeder, gelatine, agar agar, maizena, maiszetmeel, aardappelzetmeel, bindmiddel > bowl-with-spoon
Doperwten, erwten/erwtjes, spliterwten, kapucijners, doperwten en wortelen, worteltjes in blik > pea-pod
Fruit op sap, perziken op sap, ananas op sap, ananasschijven, fruitcocktail, mandarijntjes op sap, vruchtencocktail > canned-food
Gebakmix, cakemix, brownie mix/browniemix, appeltaartmix, koekjesmix, taartdecoratie, bakmix, bakingrediënten, marsepein, fondant > cupcake
Jus, jusblokje, juspoeder, vleesjus > pot-of-food
Kaneel, kaneelstokjes, nootmuskaat, kruidnagel, kerrie, kerriepoeder, kurkuma, komijn, komijnzaad, paprikapoeder, oregano, italiaanse kruiden, provençaalse kruiden, gedroogde kruiden, laurier, laurierblad/laurierblaadjes, knoflookpoeder, uienpoeder, chilipoeder, chilivlokken, cayennepeper, gemberpoeder, kardemom, steranijs, saffraan, speculaaskruiden, koekkruiden, gehaktkruiden, kipkruiden, garam masala, korianderzaad, jeneverbessen, sumak, ras el hanout, piri piri, vijfkruidenpoeder, kruidenmix, gedroogde tijm > herb
Kikkererwten > beans
Knakworst/knakworsten, knaks, smac, ragout, pasteibakjes > canned-food
Linzen, rode linzen, groene linzen > beans
Mosterd, dijonmosterd, zaanse mosterd > jar
Olijven/olijf, groene olijven, zwarte olijven > olive
Pesto, groene pesto, rode pesto > herb
Rode kool in pot, rodekool met appel, zuurkool, bietjes in pot, sperziebonen in pot, artisjokharten, zongedroogde tomaten, gegrilde paprika > jar
Aardappelpuree, aardappelpuree poeder, puree, puree poeder > potato
Salsa, salsasaus, guacamole, guacamolekruiden > avocado
Saladedressing, dressing, slasaus, vinaigrette, caesardressing > green-salad
Vanille-extract/vanille-aroma, vanillestokje/vanillestokjes, vanillepasta, amandelextract, rumaroma, vanille > bottle-with-popping-cork
Croutons, soepstengels > bread
Pijnboompitten, sesamzaad, zonnebloempitten, pompoenpitten, maanzaad, pitten, zaden, zadenmix > chestnut
`,
  snacks: `
*Chips, naturel chips, ribbelchips, paprika chips, lay's, doritos, tortillachips/tortilla chips, nachochips, nacho's, pringles, hamka's, wokkels, nibb-it, bugles, cheetos > french-fries
*Koekjes/koekje/koek/koeken, biscuits/biscuitjes, speculaas/speculaasjes, sprits, gevulde koek/gevulde koeken, bastogne, oreo/oreo's, maria biscuits, mariakaakjes, café noir, stroopkoeken, jodenkoeken, theebiscuit, liga koek, sultana, boterkoek > cookie
*Chocolade/chocola, reep/repen, chocoladereep, melkchocolade, pure chocolade, witte chocolade, bonbons, kitkat, mars, snickers, twix, bounty, m&m's, chocoladeletter, tony's, tony chocolonely, merci, celebrations, after eight, paaseitjes/paaseieren, chocolade eitjes, smarties, maltesers > chocolate-bar
*Snoep/snoepjes, winegums/winegum, zoethout, spekkies, marshmallows, kauwgom/kauwgum/kauwgompjes, pepermunt/pepermuntjes, haribo, zuurtjes, tumtum, toffees, fruittella, tictac/tic tac, mentos, napoleon, schuimpjes, gummibeertjes, zure matten, stophoest > candy
*Drop/dropje, engelse drop, zoute drop, venco, katjesdrop > candy
*Noten/nootjes, borrelnootjes/borrelnoten, pinda's, cashewnoten, cashews, amandelen, walnoten, hazelnoten, pistachenoten, pistache, pecannoten, macadamia, notenmix, studentenhaver, paranoten, ongezouten noten, gezouten pinda's, amandelschaafsel > peanuts
*Popcorn > popcorn
*Stroopwafel, stroopwafel koek, wafels/wafel, suikerwafels, galettes, luikse wafels > waffle
Toastjes/toast, melba toast, cream crackers, tuc/tucjes, japanse mix, borrelmix, zoutjes, zoute sticks, pretzels, kaaskoekjes, kaasstengels, kaasvlinders, broodstengels, grissini, soepstengels borrel, borrelplank > pretzel
Gedroogd fruit, rozijnen/rozijntjes, krenten, abrikozen gedroogd, gedroogde abrikozen, gedroogde mango, gedroogde vijgen, pruimen gedroogd, bananenchips, appeltjes gedroogd, cranberries gedroogd, vruchtenmix > grapes
Kroepoek, garnalenkroepoek, emping, seaweed snack, erwtensnack/erwten snack, linzenchips, groentechips > fried-shrimp
Lolly's/lolly, lollies > lollipop
Mueslirepen/mueslireep/muesli repen, notenreep/notenrepen, proteïnereep, eiwitreep, granolareep, energiereep, evergreen, snelle jelle, fruitreep > chocolate-bar
Kruidnoten, pepernoten, taaitaai, kerstkransjes/kerstkrans, banketstaaf, amandelstaaf, kerstkoekjes > cookie
Brownies/brownie, lange vingers, speculoos, amaretti, madeleines > shortcake
`,
  dranken: `
*Koffie, koffiebonen, filterkoffie, oploskoffie, koffiepads, koffiecups, koffiecapsules/koffie capsules, nespresso, senseo, espresso, espressobonen, cafeïnevrije koffie, douwe egberts, snelfiltermaling, ijskoffie > hot-beverage
*Thee, theezakjes, groene thee, zwarte thee, kamillethee, muntthee, rooibos, rooibosthee, earl grey, kruidenthee, gemberthee, losse thee > teapot
*Bier, pils, speciaalbier, witbier, alcoholvrij bier, radler, heineken, hertog jan, grolsch, amstel, jupiler, brand, corona, tripel, ipa, bavaria, krat, blond bier, rosébier, weizen > beer-mug
*Wijn, rode wijn, witte wijn, rosé, chardonnay, merlot, sauvignon blanc, pinot grigio, port, sherry, glühwein, alcoholvrije wijn > wine-glass
*Water, spa blauw, spa rood, mineraalwater, bruiswater, bronwater, spa, flesjes water, sourcy, bar le duc, san pellegrino, plat water, sodawater, kokoswater > droplet
*Cola, coca cola/coke, cola zero, cola light, pepsi, pepsi max > cup-with-straw
*Frisdrank/fris, sinas, fanta, sprite, 7up/7 up/seven up, cassis, ice tea/icetea, ijsthee, lipton, bitter lemon, tonic, ginger ale, gemberbier, ginger beer, rivella, dubbelfrisss, crystal clear, dr pepper, royal club, kinnie, limonade light > cup-with-straw
*Sap/sapje/sapjes, sinaasappelsap, jus d'orange/jus d orange, appelsap, multivitamine, druivensap, tomatensap, cranberrysap, ananassap, vruchtensap, perensap, smoothie/smoothies, bietensap, wortelsap, versgeperst sap, fruitsap, citroensap, limoensap > tropical-drink
*Limonade, limonadesiroop, ranja, siroop, karvan cevitam, aanmaaklimonade, diksap, vruchtensiroop, vlierbloesemsiroop, roosvicee > cup-with-straw
Energiedrank, energydrink/energy drink, red bull/redbull, monster, sportdrank, aa drink, aquarius, extran, isostar, elektrolyten > cup-with-straw
Champagne, prosecco, cava, bubbels, mousserende wijn, kinderchampagne, jip en janneke champagne, lambrusco > bottle-with-popping-cork
Cider, apfelschorle > beer-mug
Pakjes drinken, pakje drinken, pakjes, wicky, taksi, capri-sun, capri zon, schoolpakjes > beverage-box
Sterke drank, whisky/whiskey, wodka/vodka, gin, rum, jenever, likeur, cognac, vieux, brandewijn, beerenburg, tequila, bacardi, baileys, licor 43, limoncello, advocaat, amaretto, aperol, campari, martini, vermout, jägermeister, kruidenbitter > tumbler-glass
Mixdrank, cocktail, cocktailmix, breezer, sangria, mojito > cocktail-glass
Kombucha > cup-with-straw
`,
  diepvries: `
*IJs/ijsjes/ijsje, roomijs, waterijs/waterijsje, magnum/magnums, cornetto, raketjes/raketje/raketten, ben & jerry's/ben en jerry's, schepijs, softijs, sorbet, sorbetijs, vanille ijs/vanilleijs, chocolade ijs, ola, perenijsjes, ijstaart > ice-cream
*Pizza/pizza's, diepvriespizza, pizza margherita, pizza salami, pizza baguette, mini pizza's > pizza
*Friet/patat/frites/frieten/patatje, ovenfriet, ovenfrites, airfryer friet, aardappelschijfjes, aardappelkroketjes, rösti, rösti rondjes, aardappelpartjes, pommes duchesse, zoete aardappelfriet, frietjes/ovenfrietjes > french-fries
*Diepvries, diepvriesgroente/diepvriesgroenten, diepvriesfruit, diepvriesmaaltijd, bevroren fruit, diepvriesspinazie, diepvrieserwten, diepvries frambozen, spinazie a la creme > snowflake
Bitterballen/bitterbal, kroketten/kroket, frikandellen/frikandel/frikadellen/frikadel, kipnuggets, nuggets, kaassoufflé/kaassouffles, bamischijf/bamischijven, nasischijf, mini snacks, mini loempia's, loempia's/loempia/loempiaatjes, kipcorn, vlammetjes, borrelsnacks, bittergarnituur, snacks, frituursnacks, berenklauw, kipkluifjes, uienringen/uienring > hot-dog
Bladerdeeg, filodeeg, hartige taart deeg, kruimeldeeg > pie
IJsblokjes/ijsblokje, crushed ice > ice
Lasagne, kant-en-klaar maaltijd/kant-en-klaarmaaltijd, magnetronmaaltijd, stamppot, quiche, ovenschotel, verspakket, maaltijd > shallow-pan-of-food
Vissticks/visstick/fishsticks > fish
Dumplings/dumpling, gyoza/gyoza's, dim sum > dumpling
Falafel, falafelballetjes > falafel
`,
  huishouden: `
*Wc-papier/toiletpapier/toiletrollen/wc-rollen/wcpapier/closetpapier > roll-of-paper
*Keukenrol/keukenrollen/keukenpapier > roll-of-paper
*Afwasmiddel, dreft, afwas > bubbles
*Vaatwastabletten/vaatwastablet, vaatwasblokjes, vaatwasser tabletten, vaatwasmiddel, vaatwascapsules, spoelglans/glansspoelmiddel, vaatwaszout, vaatwasserzout, sun tabletten, vaatwasreiniger > bubbles
*Wasmiddel, waspoeder, wascapsules, wasverzachter, robijn, ariel, persil, vloeibaar wasmiddel, vlekverwijderaar, vanish, kleurdoekjes, wasparfum, ontkleurder, bleekmiddel was > basket
*Vuilniszakken/vuilniszak/afvalzakken/zakken voor de prullenbak, pedaalemmerzakken, prullenbakzakken, gft zakken, biozakken > wastebasket
*Bakpapier, aluminiumfolie/alufolie, vershoudfolie, huishoudfolie, plastic folie, folie, ovenpapier, bakspray, ovenschaaltjes > roll-of-paper
*Allesreiniger, schoonmaakmiddel/schoonmaakmiddelen, schoonmaakdoekjes, glasreiniger, glassex, badkamerreiniger, keukenreiniger, ontvetter, chloor, bleek, bleekmiddel, ajax, cif, schuurmiddel, ontkalker, antikal, ammoniak, soda, schoonmaakazijn, dettol, dasty, vloerreiniger, ovenreiniger, meubelspray, hygiënische doekjes > bucket
*Batterijen/batterij, aa batterijen, aaa batterijen, knoopcel > battery
Wc-eend, toiletreiniger, toiletblok, wc blokje/wc-blokjes, wc reiniger, toiletverfrisser > toilet
Sponsjes/sponsje/sponzen/spons, schuurspons/schuursponsjes/schuursponsje, vaatdoek/vaatdoeken/vaatdoekjes, afwasborstel, borstel, doekjes, microvezeldoekjes, stofdoekjes, swiffer, swifferdoekjes, theedoeken/theedoek, dweil/dweilen, huishouddoekjes, zeem, zeemleer, huishoudhandschoenen, rubber handschoenen > sponge
Boterhamzakjes, diepvrieszakjes/diepvrieszakken, ziploc, zipzakjes, hersluitbare zakjes, lunchzakjes, plastic zakjes, boodschappentas, broodtrommel, vershouddoosjes > shopping-cart
Lampen/lamp, ledlamp/ledlampen, gloeilamp/gloeilampen, peertje > light-bulb
Kaarsen/kaars, waxinelichtjes/waxinelichten, theelichtjes, geurkaars, verjaardagskaarsjes, dinerkaarsen > candle
Lucifers, aansteker/aanstekers, aanmaakblokjes, houtskool, briketten, barbecue/bbq, gasfles, openhaardhout > fire
Koffiefilters/koffiefilter, filterzakjes, theefilters > hot-beverage
Servetten/servet/servetjes, wegwerpbordjes, papieren bordjes, wegwerpbestek, plastic bekers, bekertjes, rietjes, prikkers, cocktailprikkers, satéprikkers, tafelkleed > fork-and-knife
Stofzuigerzakken/stofzuigerzak, bezem, stoffer en blik, emmer, wasknijpers, wasrek, trekker, kliko zakken > broom
Bloemen, bos bloemen, boeket, tulpen, rozen, bosje bloemen > bouquet
Plant/planten, potgrond, plantenvoeding, zaadjes, kamerplant, violen, bloembollen > potted-plant
Cadeau/cadeautje/kado/kadootje, cadeaubon, inpakpapier, cadeaupapier, speelgoed > wrapped-gift
Kaart/kaartje, wenskaart, verjaardagskaart, postzegels, enveloppen, kerstkaarten > envelope
Pen/pennen, potlood/potloden, stiften, schrift/schriften, printpapier, papier, plakband, lijm, gum, nietjes, notitieblok, ducttape > pen
Tijdschrift/tijdschriften, krant, puzzelboekje > newspaper
Slingers, ballonnen, feestversiering, confetti > balloon
Muggenspray, deet, insectenspray, anti-mug, mierenlokdoos, vliegenvanger, mottenballen, muizenval > mosquito
Luchtverfrisser, wc spray, geurstokjes, ambi pur > bouquet
Sigaretten, shag, vloei/vloeitjes, tabak
Schoensmeer, impregneerspray, veters > running-shoe
`,
  verzorging: `
*Tandpasta, tandpasta kinderen, sensodyne, elmex, prodent > toothbrush
*Shampoo, droogshampoo, conditioner, crèmespoeling, haarmasker, anti-roos shampoo, head & shoulders > lotion-bottle
*Douchegel/douche gel, douchecrème, douche, doucheschuim, badschuim, badolie, scrub > shower
*Deodorant/deo, deoroller, deospray, deostick, rexona > lotion-bottle
*Zeep, handzeep, zeeppompje, zeep navulling, waslotion, vloeibare zeep, zeepblok, desinfecterende handgel, handgel > soap
Tandenborstel/tandenborstels, opzetborstels, elektrische tandenborstel, tandfloss, flosdraad, floss, mondwater, tandenstokers/tandenstoker, ragers, tandragers, stokers, kunstgebitreiniger, steradent > toothbrush
Bodylotion, bodymilk, bodycrème, bodyolie, handcrème, gezichtscrème, dagcrème, nachtcrème, vaseline, nivea, crème, serum, gezichtsreiniging, micellair water, tonic gezicht, gezichtsmasker, reinigingsdoekjes, voetencrème, vochtinbrengende crème > lotion-bottle
Zonnebrand, zonnebrandcrème, zonnebrandolie, aftersun/after sun, zonnemelk > sun
Scheermesjes/scheermesje/scheermessen/scheermes, scheerschuim, scheergel, aftershave, gillette, ontharingscrème, wegwerpmesjes, harsstrips > razor
Haargel, gel, haarlak, haarspray, haarmousse, haarverf, wax, haarwax, haarelastiekjes, elastiekjes, haarborstel, kam, haarspeldjes, haarolie > hair-pick
Make-up, mascara, lippenstift, foundation, oogschaduw, nagellak, nagellakremover/nagellak remover, make-up remover/makeup remover, eyeliner, poeder make-up, concealer, parfum, eau de toilette > lipstick
Lippenbalsem/lipbalsem/lippenbalm/lipbalm, labello, blistex > lipstick
Wattenschijfjes, watten/watjes, wattenstaafjes, wattenbolletjes, zakdoekjes/zakdoeken, tissues, papieren zakdoekjes, kleenex > roll-of-paper
Maandverband, tampons/tampon, inlegkruisjes, menstruatiecup, always, incontinentieverband, tena > drop-of-blood
Paracetamol, ibuprofen, aspirine, pijnstillers/pijnstiller, hoestdrank, hoestsiroop, neusspray, keeltabletten, strepsils, maagtabletten, rennie, ors, norit, imodium, medicijnen/medicijn, allergietabletten, hooikoortstabletten, neusdruppels, zelftest, lozenges, koortslipcrème > pill
Vitamines/vitamine/vitaminen, vitamine c, vitamine d, multivitaminen, magnesium, visolie, visoliecapsules, omega 3, ijzertabletten, supplementen, eiwitpoeder, proteïnepoeder, foliumzuur, creatine, probiotica > pill
Pleisters/pleister, verband, betadine, jodium, blarenpleisters, sporttape, gaasjes, ontsmettingsmiddel, sterilon > adhesive-bandage
Lenzenvloeistof, lenzen, oogdruppels, brillendoekjes > lotion-bottle
Condooms/condoom, glijmiddel, zwangerschapstest
Nagelvijl, nagelschaar, nagelknipper, pincet, eeltrasp > scissors
Thermometer, koortsthermometer > thermometer
Oordopjes, mondkapjes
`,
  baby: `
*Luiers/luier, pampers, luierbroekjes/luierbroekje, zwemluiers > baby-bottle
Billendoekjes/babydoekjes/natte doekjes/vochtige doekjes, snoetenpoetsers, vochtig toiletpapier baby, hydrofieldoeken, hydrofiele doeken > baby-bottle
Babyvoeding, flesvoeding, babymelk, melkpoeder baby, opvolgmelk, nutrilon, hero baby, peutermelk, kunstvoeding, startvoeding, nan melkpoeder > baby-bottle
Babyhapjes, fruithapje/fruithapjes, groentehapje/groentehapjes, potjes babyvoeding, babypotje/babypotjes, olvarit, knijpfruit, fruitknijpers, knijpzakjes, babykoekjes, liga, babypap, bambix, rijstebloem, maaltijdpotje > baby-bottle
Babyshampoo, babyolie, babyzalf, billencrème, zinkzalf, sudocrem, zwitsal, babylotion, babyzeep, babypoeder, talkpoeder > lotion-bottle
Spenen/speen, fopspeen, zuigfles, babyfles, flessen baby, slabbetjes/slabbetje, zoogcompressen, tuitbeker, rammelaar > baby-bottle
Vitamine d druppels, vitamine k druppels > baby-bottle
`,
  huisdier: `
*Kattenvoer, kattenbrokken/kattenbrokjes, natvoer kat, kattensnoepjes, kattensnacks, whiskas, felix, sheba, kattenmelk, nat kattenvoer, kitekat, kittenvoer, kattensoep > cat-face
*Kattenbakvulling, kattengrit, kattenbakkorrels, kattenbakzakken, kattenbak > cat-face
*Hondenvoer, hondenbrokken/hondenbrokjes, hondensnacks, hondenkoekjes, frolic, pedigree, nat hondenvoer, puppyvoer, hondenworst, hondenvlees, hondensnoepjes > dog-face
Kluifjes/kluif, hondenbot, hondenkluif, kauwbot, kauwstaafjes > bone
Poepzakjes, hondenpoepzakjes, vlooienband, vlooiendruppels, vlooienmiddel, tekentang, hondenspeelgoed, kattenspeelgoed, hondenshampoo > paw-prints
Vogelvoer, vogelzaad, vetbollen/vetbol, parkietenvoer, kippenvoer, strooivoer, pindakaas voor vogels, mezenbollen > bird
Konijnenvoer, knaagdiervoer, caviavoer, hooi, stro, zaagsel, hamstervoer, houtkrullen > rabbit-face
Vissenvoer, visvoer, aquariumplanten, waterverbeteraar aquarium > tropical-fish
Dierenvoer, huisdierenvoer, dierenvoeding, brokjes/brokken > paw-prints
`,
  overig: `
Spijkers/spijker > hammer
`,
};
