/* Popular destinations, for the city search.

   The places service matches spelling, not fame: "athens" led with Georgia and
   "bali" found a town in Turkey. It also has no idea about islands or regions
   (Santorini, Maui, Tuscany), which is how people name a lot of trips. These
   are matched first, on the device; everything else still comes from the
   service (see engine/places.js).

   One per line: name | lat | lon | coast or inland | other names people type |
   what people go there to do, most typical first (ids from OCCASIONS). These
   order the plans someone is offered; see suggestPlans.
   For a region, the point is where most visitors stay, because its job is to
   fetch the weather. `coast` turns on beach items, so it means people swim or
   walk by the sea there, not that the sea is somewhere near. */
const BY_COUNTRY = {
  "Indonesia|id": `
    Bali|-8.72|115.17|coast|Denpasar, Kuta, Seminyak, Canggu|beach sites watersports pool workout hiking
    Ubud|-8.51|115.26|inland||sites workout hiking pool walking dinners
    Lombok|-8.89|116.28|coast|Kuta Lombok|beach watersports hiking boat sites
    Gili Islands|-8.35|116.04|coast|Gili Trawangan|beach watersports boat nights cycling
    Jakarta|-6.21|106.85|inland||walking sites dinners nights pool`,
  "Thailand|th": `
    Bangkok|13.76|100.50|inland||sites walking nights dinners pool
    Phuket|7.89|98.30|coast|Patong|beach watersports nights boat sites pool
    Chiang Mai|18.79|98.99|inland||sites walking hiking safari dinners
    Koh Samui|9.53|100.06|coast|Ko Samui|beach pool watersports boat workout sites
    Krabi|8.03|98.82|coast|Ao Nang, Railay|beach watersports boat hiking sites
    Koh Phi Phi|7.74|98.77|coast|Ko Phi Phi|beach watersports nights boat hiking`,
  "Vietnam|vn": `
    Hanoi|21.03|105.85|inland||walking sites dinners nights pool
    Ho Chi Minh City|10.78|106.70|inland|Saigon|walking sites nights dinners pool
    Hoi An|15.88|108.33|coast||walking sites beach cycling dinners
    Da Nang|16.07|108.22|coast|Danang|beach sites watersports hiking dinners
    Ha Long Bay|20.95|107.05|coast|Halong Bay|boat beach watersports hiking dinners`,
  "Cambodia|kh": `
    Siem Reap|13.36|103.86|inland|Angkor Wat|sites walking cycling pool dinners`,
  "Philippines|ph": `
    Manila|14.60|120.98|inland||walking sites nights dinners pool
    Boracay|11.97|121.92|coast||beach watersports nights boat pool
    Palawan|11.18|119.39|coast|El Nido|beach watersports boat hiking camping
    Siargao|9.79|126.16|coast||beach watersports nights boat hiking
    Cebu|10.32|123.89|coast||beach watersports boat hiking sites`,
  "Malaysia|my": `
    Kuala Lumpur|3.14|101.69|inland|KL|walking sites dinners nights pool
    Langkawi|6.29|99.73|coast||beach boat watersports hiking pool
    Penang|5.42|100.33|coast|George Town|walking sites dinners beach hiking`,
  "Singapore|sg": `
    Singapore|1.29|103.85|inland||walking dinners nights pool sites`,
  "Hong Kong|hk": `
    Hong Kong|22.28|114.16|inland||walking dinners nights hiking sites`,
  "China|cn": `
    Shanghai|31.23|121.47|inland||walking dinners nights sites
    Beijing|39.90|116.41|inland||walking sites hiking dinners`,
  "Taiwan|tw": `
    Taipei|25.03|121.57|inland||walking sites hiking dinners pool`,
  "South Korea|kr": `
    Seoul|37.57|126.98|inland||walking dinners sites nights hiking
    Busan|35.16|129.16|coast||beach walking sites dinners hiking
    Jeju|33.50|126.53|coast|Jeju Island|hiking beach walking dinners`,
  "Japan|jp": `
    Tokyo|35.68|139.69|inland||walking sites dinners nights
    Kyoto|35.01|135.77|inland||sites walking dinners hiking pool
    Osaka|34.69|135.50|inland||walking dinners nights sites
    Okinawa|26.21|127.68|coast|Naha|beach watersports boat dinners walking
    Sapporo|43.06|141.35|inland|Hokkaido|snow walking dinners pool hiking
    Hiroshima|34.39|132.46|inland||walking sites dinners boat
    Hakone|35.23|139.11|inland||pool walking hiking boat sites`,
  "India|in": `
    Delhi|28.61|77.21|inland|New Delhi|sites walking dinners
    Mumbai|19.08|72.88|inland|Bombay|walking sites dinners nights
    Goa|15.55|73.76|coast||beach nights watersports sites pool
    Jaipur|26.92|75.79|inland||sites walking dinners pool
    Agra|27.18|78.01|inland|Taj Mahal|sites walking dinners
    Kerala|9.97|76.24|coast|Kochi, Cochin|boat beach sites pool dinners`,
  "Sri Lanka|lk": `
    Sri Lanka|6.93|79.86|coast|Colombo|beach sites safari watersports hiking
    Galle|6.03|80.22|coast||beach walking sites watersports dinners`,
  "Nepal|np": `
    Kathmandu|27.72|85.32|inland||sites hiking walking dinners`,
  "Maldives|mv": `
    Maldives|4.18|73.51|coast|Male|beach watersports boat pool dinners`,
  "United Arab Emirates|ae": `
    Dubai|25.20|55.27|coast||beach pool dinners nights sites walking
    Abu Dhabi|24.45|54.38|coast||beach sites pool dinners walking`,
  "Qatar|qa": `
    Doha|25.29|51.53|coast||walking beach dinners sites pool`,
  "Oman|om": `
    Muscat|23.59|58.41|coast||beach sites hiking boat dinners`,
  "Jordan|jo": `
    Petra|30.32|35.48|inland|Wadi Musa|hiking walking sites camping dinners
    Amman|31.95|35.93|inland||walking sites dinners`,
  "Israel|il": `
    Tel Aviv|32.08|34.78|coast||beach nights dinners walking cycling
    Jerusalem|31.77|35.22|inland||sites walking dinners`,
  "Georgia|ge": `
    Tbilisi|41.72|44.79|inland||walking sites dinners pool nights`,
  "Turkey|tr": `
    Istanbul|41.01|28.98|inland||sites walking dinners boat pool
    Cappadocia|38.64|34.83|inland|Goreme|hiking sites walking pool dinners
    Bodrum|37.03|27.43|coast||beach boat nights dinners walking
    Antalya|36.89|30.70|coast||beach pool boat walking sites`,
  "Egypt|eg": `
    Cairo|30.04|31.24|inland|Giza, Pyramids|sites walking dinners boat
    Luxor|25.69|32.64|inland||sites walking boat pool
    Sharm El Sheikh|27.92|34.33|coast||beach watersports pool boat sites
    Hurghada|27.26|33.81|coast||beach watersports pool boat sites`,
  "Morocco|ma": `
    Marrakesh|31.63|-7.99|inland|Marrakech|walking sites pool dinners hiking
    Fes|34.03|-5.00|inland|Fez|walking sites dinners
    Casablanca|33.57|-7.59|coast||walking sites beach dinners
    Essaouira|31.51|-9.76|coast||beach walking watersports dinners`,
  "South Africa|za": `
    Cape Town|-33.92|18.42|coast||walking hiking beach dinners safari
    Johannesburg|-26.20|28.05|inland||walking safari dinners nights
    Kruger National Park|-24.99|31.59|inland|Kruger, safari|safari camping walking pool`,
  "Kenya|ke": `
    Nairobi|-1.29|36.82|inland||safari walking dinners
    Diani Beach|-4.30|39.58|coast||beach watersports safari boat pool`,
  "Tanzania|tz": `
    Zanzibar|-6.16|39.19|coast||beach watersports boat sites walking
    Serengeti|-2.33|34.83|inland|safari|safari camping walking`,
  "Mauritius|mu": `
    Mauritius|-20.01|57.58|coast|Grand Baie, Port Louis|beach watersports hiking boat pool`,
  "Seychelles|sc": `
    Seychelles|-4.62|55.45|coast|Mahe, Victoria|beach watersports boat hiking pool`,
  "Greece|gr": `
    Athens|37.98|23.73|inland||walking sites dinners nights hiking
    Santorini|36.42|25.43|coast|Thira, Fira, Oia|walking beach boat dinners pool
    Mykonos|37.45|25.33|coast||beach nights boat pool dinners
    Crete|35.34|25.13|coast|Heraklion, Chania|beach hiking walking boat dinners
    Rhodes|36.44|28.22|coast||beach walking boat sites dinners
    Corfu|39.62|19.92|coast||beach boat hiking walking dinners
    Paros|37.09|25.15|coast||beach boat nights cycling watersports
    Naxos|37.10|25.38|coast||beach hiking boat watersports dinners
    Milos|36.74|24.43|coast||beach boat hiking watersports dinners
    Zakynthos|37.79|20.90|coast|Zante|beach boat watersports nights dinners
    Thessaloniki|40.64|22.94|coast||walking sites dinners nights beach`,
  "Cyprus|cy": `
    Cyprus|34.77|32.42|coast|Paphos|beach boat walking hiking pool
    Limassol|34.68|33.04|coast||beach dinners nights boat walking`,
  "Malta|mt": `
    Malta|35.90|14.51|coast|Valletta|walking beach boat sites dinners`,
  "Italy|it": `
    Rome|41.90|12.50|inland||walking sites dinners nights
    Florence|43.77|11.26|inland|Firenze|walking sites dinners cycling
    Venice|45.44|12.32|inland|Venezia|walking sites dinners boat
    Milan|45.46|9.19|inland|Milano|walking dinners sites nights
    Naples|40.85|14.27|coast|Napoli|walking sites dinners boat beach
    Amalfi Coast|40.63|14.60|coast|Amalfi|beach boat hiking dinners walking
    Positano|40.63|14.48|coast||beach boat dinners hiking walking
    Sorrento|40.63|14.38|coast||boat walking dinners beach hiking
    Capri|40.55|14.24|coast||boat beach walking dinners hiking
    Cinque Terre|44.13|9.68|coast||hiking beach boat watersports dinners
    Lake Como|45.99|9.26|inland|Como, Bellagio|boat walking hiking dinners cycling
    Tuscany|43.32|11.33|inland|Siena|walking cycling sites dinners pool
    Sicily|38.12|13.36|coast|Palermo|beach walking sites dinners hiking
    Taormina|37.85|15.29|coast||beach walking dinners hiking boat
    Sardinia|39.22|9.12|coast|Cagliari|beach boat hiking watersports dinners
    Puglia|41.13|16.87|coast|Bari, Apulia|beach walking sites cycling dinners
    Verona|45.44|10.99|inland||walking sites dinners festival
    Bologna|44.49|11.34|inland||walking sites dinners cycling
    Turin|45.07|7.69|inland|Torino|walking sites dinners snow`,
  "Spain|es": `
    Barcelona|41.39|2.17|coast||walking beach sites dinners nights
    Madrid|40.42|-3.70|inland||walking dinners nights sites pool
    Seville|37.39|-5.98|inland|Sevilla|walking sites dinners nights pool
    Valencia|39.47|-0.38|coast||walking beach cycling dinners nights
    Granada|37.18|-3.60|inland||walking sites hiking dinners snow
    Málaga|36.72|-4.42|coast||beach walking dinners sites nights
    Marbella|36.51|-4.88|coast||beach pool dinners nights cycling
    Ibiza|38.91|1.43|coast|Eivissa|beach nights boat pool cycling
    Mallorca|39.57|2.65|coast|Majorca, Palma|beach cycling boat hiking dinners
    Menorca|39.89|4.26|coast|Minorca|beach boat hiking cycling watersports
    Tenerife|28.10|-16.72|coast|Canary Islands|hiking beach boat pool watersports
    Gran Canaria|27.77|-15.58|coast|Canary Islands, Las Palmas|beach hiking pool watersports cycling
    Lanzarote|28.96|-13.55|coast|Canary Islands|beach hiking watersports cycling boat
    San Sebastián|43.32|-1.98|coast|Donostia|beach walking dinners hiking watersports
    Bilbao|43.26|-2.93|inland||walking dinners sites hiking`,
  "Portugal|pt": `
    Lisbon|38.71|-9.14|coast|Lisboa|walking dinners nights sites beach
    Porto|41.15|-8.61|coast|Oporto|walking dinners sites boat nights
    Funchal|32.65|-16.91|coast||hiking walking boat pool dinners
    Madeira|32.65|-16.91|coast||hiking walking boat pool dinners
    Algarve|37.09|-8.25|coast|Albufeira, Faro|beach boat hiking watersports pool
    Lagos|37.10|-8.67|coast||beach watersports boat hiking nights
    Azores|37.74|-25.67|coast|Ponta Delgada, Sao Miguel|hiking boat pool watersports walking
    Sintra|38.80|-9.38|inland||walking sites dinners hiking`,
  "France|fr": `
    Paris|48.86|2.35|inland||walking sites dinners nights cycling
    Nice|43.70|7.27|coast|French Riviera, Cote d'Azur|beach walking dinners boat cycling
    Cannes|43.55|7.02|coast|French Riviera|beach boat dinners nights walking
    Saint-Tropez|43.27|6.64|coast|French Riviera|beach boat nights dinners pool
    Marseille|43.30|5.37|coast||beach walking boat hiking dinners
    Provence|43.95|4.81|inland|Avignon, Aix-en-Provence|walking cycling dinners hiking sites
    Lyon|45.76|4.84|inland||walking dinners sites cycling
    Bordeaux|44.84|-0.58|inland||walking dinners cycling beach
    Strasbourg|48.58|7.75|inland|Alsace|walking sites dinners cycling
    Corsica|41.92|8.74|coast|Ajaccio|beach hiking boat watersports dinners
    Chamonix|45.92|6.87|inland|French Alps, ski|snow hiking pool dinners camping`,
  "Monaco|mc": `
    Monaco|43.74|7.42|coast|Monte Carlo|walking dinners boat beach nights`,
  "United Kingdom|gb": `
    London|51.51|-0.13|inland||walking dinners nights sites festival
    Edinburgh|55.95|-3.19|inland||walking dinners hiking sites festival
    Glasgow|55.86|-4.25|inland||walking nights festival dinners hiking
    Manchester|53.48|-2.24|inland||walking nights festival dinners
    Bath|51.38|-2.36|inland||walking pool dinners sites
    Cornwall|50.21|-5.48|coast|St Ives|beach hiking watersports dinners camping
    Scottish Highlands|57.48|-4.22|inland|Inverness, Loch Ness|hiking walking camping cycling boat
    Isle of Skye|57.41|-6.19|coast||hiking walking boat camping
    Belfast|54.60|-5.93|inland||walking dinners nights hiking`,
  "Ireland|ie": `
    Dublin|53.35|-6.26|inland||walking nights dinners sites
    Galway|53.27|-9.05|coast||walking nights dinners hiking`,
  "Netherlands|nl": `
    Amsterdam|52.37|4.90|inland||walking cycling dinners nights boat`,
  "Belgium|be": `
    Brussels|50.85|4.35|inland||walking dinners sites nights
    Bruges|51.21|3.22|inland|Brugge|walking cycling dinners sites`,
  "Germany|de": `
    Berlin|52.52|13.40|inland||walking nights dinners cycling festival
    Munich|48.14|11.58|inland|Munchen, Oktoberfest|walking dinners nights hiking pool
    Hamburg|53.55|9.99|inland||walking dinners nights boat
    Frankfurt|50.11|8.68|inland||walking dinners cycling
    Cologne|50.94|6.96|inland|Koln|walking sites dinners nights`,
  "Switzerland|ch": `
    Zurich|47.38|8.54|inland||walking dinners hiking pool snow
    Geneva|46.20|6.14|inland||walking dinners hiking boat snow
    Interlaken|46.69|7.86|inland|Swiss Alps|hiking snow boat camping dinners
    Zermatt|46.02|7.75|inland|Swiss Alps, Matterhorn, ski|snow hiking dinners pool walking
    Lucerne|47.05|8.31|inland||walking hiking boat dinners snow`,
  "Austria|at": `
    Vienna|48.21|16.37|inland|Wien|walking dinners sites festival pool
    Salzburg|47.80|13.04|inland||walking sites hiking dinners festival
    Innsbruck|47.27|11.40|inland|ski|snow hiking pool dinners walking
    Hallstatt|47.56|13.65|inland||walking boat hiking dinners pool`,
  "Czechia|cz": `
    Prague|50.08|14.44|inland|Praha|walking sites dinners nights festival`,
  "Hungary|hu": `
    Budapest|47.50|19.04|inland||pool walking dinners nights sites`,
  "Poland|pl": `
    Kraków|50.06|19.94|inland||walking sites dinners nights
    Warsaw|52.23|21.01|inland||walking dinners sites nights`,
  "Croatia|hr": `
    Dubrovnik|42.65|18.09|coast||walking beach boat sites dinners
    Split|43.51|16.44|coast||beach boat walking dinners nights
    Hvar|43.17|16.44|coast||beach boat nights cycling dinners
    Zagreb|45.81|15.98|inland||walking dinners sites`,
  "Slovenia|si": `
    Ljubljana|46.05|14.51|inland||walking cycling dinners hiking
    Lake Bled|46.37|14.11|inland|Bled|hiking walking boat cycling pool`,
  "Montenegro|me": `
    Kotor|42.42|18.77|coast||walking boat hiking sites beach`,
  "Albania|al": `
    Ksamil|39.77|20.00|coast|Albanian Riviera, Sarande|beach boat watersports dinners hiking`,
  "Denmark|dk": `
    Copenhagen|55.68|12.57|inland||walking cycling dinners pool nights`,
  "Sweden|se": `
    Stockholm|59.33|18.07|inland||walking dinners boat cycling nights`,
  "Norway|no": `
    Oslo|59.91|10.75|inland||walking hiking dinners pool snow
    Bergen|60.39|5.32|inland||hiking walking boat dinners
    Tromsø|69.65|18.96|inland|Northern Lights|snow hiking boat walking dinners`,
  "Finland|fi": `
    Helsinki|60.17|24.94|inland||walking pool dinners boat cycling
    Lapland|66.50|25.73|inland|Rovaniemi|snow hiking walking pool camping`,
  "Iceland|is": `
    Reykjavik|64.15|-21.94|inland|Iceland|pool hiking walking dinners boat`,
  "Mexico|mx": `
    Cancún|21.15|-86.84|coast||beach pool nights watersports boat
    Tulum|20.21|-87.47|coast||beach watersports nights pool workout
    Playa del Carmen|20.63|-87.07|coast||beach watersports nights pool boat
    Riviera Maya|20.63|-87.07|coast||beach pool watersports boat workout
    Cozumel|20.51|-86.95|coast||watersports boat beach pool dinners
    Isla Mujeres|21.23|-86.73|coast||beach watersports boat pool dinners
    Cabo San Lucas|22.89|-109.91|coast|Los Cabos|beach boat pool nights watersports
    Puerto Vallarta|20.65|-105.23|coast||beach boat nights dinners hiking
    Sayulita|20.87|-105.44|coast||beach watersports nights hiking workout
    Puerto Escondido|15.86|-97.07|coast||beach watersports nights boat workout
    Mexico City|19.43|-99.13|inland|CDMX|walking dinners sites nights festival
    Oaxaca|17.06|-96.73|inland||walking sites dinners hiking nights
    San Miguel de Allende|20.91|-100.74|inland||walking sites dinners pool
    Mérida|20.97|-89.62|inland||walking sites dinners pool`,
  "Dominican Republic|do": `
    Punta Cana|18.58|-68.40|coast||beach pool watersports boat nights
    Puerto Plata|19.79|-70.69|coast||beach pool watersports boat`,
  "Cuba|cu": `
    Havana|23.11|-82.37|coast||walking nights dinners beach sites
    Varadero|23.16|-81.24|coast||beach pool watersports boat`,
  "Jamaica|jm": `
    Jamaica|18.47|-77.92|coast|Montego Bay|beach pool watersports hiking nights
    Montego Bay|18.47|-77.92|coast||beach pool watersports boat nights
    Negril|18.27|-78.35|coast||beach watersports nights boat pool`,
  "Bahamas|bs": `
    Bahamas|25.05|-77.35|coast|Nassau|beach watersports boat pool dinners
    Nassau|25.05|-77.35|coast||beach boat pool watersports nights`,
  "Puerto Rico|pr": `
    San Juan|18.47|-66.11|coast|Puerto Rico|beach walking nights dinners hiking`,
  "Aruba|aw": `
    Aruba|12.52|-70.03|coast|Oranjestad|beach watersports pool nights dinners`,
  "Curaçao|cw": `
    Curaçao|12.11|-68.93|coast|Willemstad|beach watersports walking boat dinners`,
  "Barbados|bb": `
    Barbados|13.10|-59.61|coast|Bridgetown|beach watersports pool nights boat`,
  "Saint Lucia|lc": `
    Saint Lucia|14.01|-60.99|coast|Castries|beach hiking boat watersports pool`,
  "Antigua and Barbuda|ag": `
    Antigua|17.12|-61.85|coast||beach boat watersports pool dinners`,
  "Turks and Caicos Islands|tc": `
    Turks and Caicos|21.77|-72.27|coast|Providenciales, Provo|beach watersports boat pool dinners`,
  "Cayman Islands|ky": `
    Grand Cayman|19.29|-81.38|coast|Cayman Islands|beach watersports boat pool dinners`,
  "Saint Barthélemy|bl": `
    Saint Barts|17.90|-62.85|coast|Saint Barths, Gustavia|beach dinners boat nights pool`,
  "Sint Maarten|sx": `
    Sint Maarten|18.03|-63.05|coast|Saint Martin, Saint Maarten, Philipsburg|beach boat nights dinners pool`,
  "Bermuda|bm": `
    Bermuda|32.29|-64.78|coast|Hamilton|beach boat walking watersports dinners`,
  "Belize|bz": `
    Belize|17.92|-87.96|coast|San Pedro, Ambergris Caye|watersports boat beach hiking dinners`,
  "Costa Rica|cr": `
    Tamarindo|10.30|-85.84|coast|Guanacaste|beach watersports hiking nights safari
    La Fortuna|10.47|-84.65|inland|Arenal|hiking pool safari walking watersports
    Manuel Antonio|9.39|-84.14|coast||beach hiking safari watersports boat
    San José|9.93|-84.08|inland||walking hiking dinners pool`,
  "Panama|pa": `
    Panama City|8.98|-79.52|inland||walking dinners nights hiking pool`,
  "Guatemala|gt": `
    Antigua Guatemala|14.56|-90.73|inland||walking hiking sites dinners`,
  "Colombia|co": `
    Cartagena|10.40|-75.55|coast||walking beach nights dinners boat
    Medellín|6.24|-75.58|inland||walking nights dinners hiking
    Bogotá|4.71|-74.07|inland||walking dinners nights hiking`,
  "Peru|pe": `
    Lima|-12.05|-77.04|coast||walking dinners nights watersports
    Cusco|-13.53|-71.97|inland|Cuzco|hiking sites walking dinners
    Machu Picchu|-13.15|-72.53|inland|Aguas Calientes|hiking walking camping sites`,
  "Ecuador|ec": `
    Galápagos Islands|-0.74|-90.31|coast|Puerto Ayora|boat watersports hiking safari beach
    Quito|-0.18|-78.47|inland||walking hiking sites dinners`,
  "Brazil|br": `
    Rio de Janeiro|-22.97|-43.19|coast|Copacabana, Ipanema|beach nights hiking walking dinners
    São Paulo|-23.55|-46.63|inland||walking dinners nights festival`,
  "Argentina|ar": `
    Buenos Aires|-34.60|-58.38|inland||walking nights dinners festival
    Mendoza|-32.89|-68.84|inland||dinners cycling hiking walking snow
    Patagonia|-50.34|-72.26|inland|El Calafate|hiking camping walking boat`,
  "Chile|cl": `
    Santiago|-33.45|-70.67|inland||walking dinners hiking snow`,
  "Australia|au": `
    Sydney|-33.87|151.21|coast||beach walking dinners watersports boat
    Melbourne|-37.81|144.96|inland||walking dinners nights festival
    Brisbane|-27.47|153.03|inland||walking dinners boat nights
    Gold Coast|-28.00|153.43|coast|Surfers Paradise|beach watersports nights pool workout
    Perth|-31.95|115.86|coast||beach walking dinners boat
    Cairns|-16.92|145.77|coast|Great Barrier Reef|watersports boat hiking beach safari
    Byron Bay|-28.64|153.61|coast||beach watersports hiking workout festival`,
  "New Zealand|nz": `
    Queenstown|-45.03|168.66|inland||hiking snow boat dinners pool
    Auckland|-36.85|174.76|coast||walking boat hiking beach dinners`,
  "Fiji|fj": `
    Fiji|-17.76|177.44|coast|Nadi|beach watersports boat pool dinners`,
  "French Polynesia|pf": `
    Bora Bora|-16.50|-151.74|coast||beach watersports boat pool dinners
    Tahiti|-17.54|-149.57|coast|Papeete|beach watersports hiking boat pool`,
  "Canada|ca": `
    Toronto|43.65|-79.38|inland||walking dinners nights festival
    Vancouver|49.28|-123.12|coast||walking hiking cycling dinners beach
    Montréal|45.50|-73.57|inland||walking dinners nights festival cycling
    Québec City|46.81|-71.21|inland||walking dinners sites snow
    Victoria|48.43|-123.37|coast||walking boat hiking dinners cycling
    Tofino|49.15|-125.91|coast||watersports hiking beach camping walking
    Whistler|50.12|-122.95|inland|ski|snow hiking cycling pool dinners
    Banff|51.18|-115.57|inland|Lake Louise, ski|hiking snow pool camping walking
    Calgary|51.05|-114.07|inland||walking festival dinners hiking snow
    Ottawa|45.42|-75.70|inland||walking cycling dinners snow festival
    Halifax|44.65|-63.58|coast||walking boat hiking dinners
    Niagara Falls|43.09|-79.08|inland||walking boat dinners pool
    Prince Edward Island|46.24|-63.13|coast|PEI, Charlottetown|beach cycling walking hiking boat`,
  "United States|us": `
    New York|40.71|-74.01|inland|NYC, Manhattan, Brooklyn|walking dinners nights festival sites
    Los Angeles|34.05|-118.24|coast|LA, Hollywood|beach walking hiking dinners nights
    San Francisco|37.77|-122.42|inland||walking dinners hiking cycling boat
    San Diego|32.72|-117.16|coast||beach walking watersports dinners boat
    Santa Barbara|34.42|-119.70|coast||beach walking dinners hiking cycling
    Palm Springs|33.83|-116.55|inland|Coachella|pool hiking festival dinners workout
    Napa Valley|38.30|-122.29|inland||dinners cycling walking pool festival
    Lake Tahoe|38.94|-119.98|inland|ski|snow hiking beach boat camping
    Las Vegas|36.17|-115.14|inland||nights pool dinners festival hiking
    Sedona|34.87|-111.76|inland||hiking pool workout dinners walking
    Scottsdale|33.49|-111.93|inland|Phoenix|pool hiking dinners workout nights
    Grand Canyon|36.05|-112.14|inland||hiking camping walking
    Miami|25.76|-80.19|coast|South Beach|beach nights pool dinners workout
    Orlando|28.54|-81.38|inland|Disney World|walking pool dinners
    Key West|24.56|-81.78|coast|Florida Keys|beach boat watersports nights dinners
    Tampa|27.95|-82.46|coast||beach walking dinners boat
    New Orleans|29.95|-90.07|inland|NOLA|walking dinners nights festival sites
    Nashville|36.16|-86.78|inland||nights festival walking dinners
    Austin|30.27|-97.74|inland||festival nights walking dinners hiking
    Charleston|32.78|-79.93|coast||walking dinners beach boat sites
    Savannah|32.08|-81.09|inland||walking dinners sites nights
    Atlanta|33.75|-84.39|inland||walking dinners nights festival
    Chicago|41.88|-87.63|inland||walking dinners nights festival boat
    Boston|42.36|-71.06|inland||walking dinners sites boat
    Cape Cod|41.65|-70.28|coast|Hyannis|beach boat cycling dinners walking
    Washington DC|38.91|-77.04|inland|Washington D.C.|walking dinners sites cycling
    Philadelphia|39.95|-75.17|inland||walking dinners nights sites
    Seattle|47.61|-122.33|inland||walking hiking dinners boat festival
    Portland|45.52|-122.68|inland||walking hiking dinners cycling festival
    Denver|39.74|-104.99|inland||walking hiking dinners festival snow
    Aspen|39.19|-106.82|inland|ski|snow hiking dinners pool cycling
    Park City|40.65|-111.50|inland|ski|snow hiking pool dinners cycling
    Honolulu|21.31|-157.86|coast|Hawaii, Waikiki|beach watersports hiking dinners boat
    Oahu|21.31|-157.86|coast|Hawaii|beach watersports hiking boat dinners
    Maui|20.88|-156.68|coast|Hawaii, Lahaina|beach watersports hiking boat dinners
    Kauai|21.97|-159.37|coast|Hawaii, Lihue|hiking beach watersports boat camping
    Big Island|19.64|-155.99|coast|Hawaii, Kona|hiking beach watersports boat dinners
    Anchorage|61.22|-149.90|inland|Alaska|hiking boat safari snow camping`,
};

// Same shape as a result from the places service, plus the other names.
export const DESTINATIONS = Object.entries(BY_COUNTRY).flatMap(([key, lines]) => {
  const [country, countryCode] = key.split("|");
  return lines.trim().split("\n").map((line) => {
    const [name, lat, lon, setting, also, plans] = line.trim().split("|");
    return {
      id: `d-${countryCode}-${name}`, name, country, countryCode, lat: Number(lat), lon: Number(lon),
      label: name === country ? name : `${name}, ${country}`, coastal: setting === "coast",
      plans: plans.split(" "),
      also: also ? also.split(",").map((a) => a.trim()) : [],
    };
  });
});

// One-tap starting points for someone who hasn't typed anything yet.
export const QUICK_PLACES = ["Cancún", "Lisbon", "Vienna", "Funchal"].map((name) => DESTINATIONS.find((d) => d.name === name));
