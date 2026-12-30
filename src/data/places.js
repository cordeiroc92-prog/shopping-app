/* Popular destinations, for the city search.

   The places service matches spelling, not fame: "athens" led with Georgia and
   "bali" found a town in Turkey. It also has no idea about islands or regions
   (Santorini, Maui, Tuscany), which is how people name a lot of trips. These
   are matched first, on the device; everything else still comes from the
   service (see engine/places.js).

   One per line: name | lat | lon | coast or inland | other names people type.
   For a region, the point is where most visitors stay, because its job is to
   fetch the weather. `coast` turns on beach items, so it means people swim or
   walk by the sea there, not that the sea is somewhere near. */
const BY_COUNTRY = {
  "Indonesia|id": `
    Bali|-8.72|115.17|coast|Denpasar, Kuta, Seminyak, Canggu
    Ubud|-8.51|115.26|inland|
    Lombok|-8.89|116.28|coast|Kuta Lombok
    Gili Islands|-8.35|116.04|coast|Gili Trawangan
    Jakarta|-6.21|106.85|inland|`,
  "Thailand|th": `
    Bangkok|13.76|100.50|inland|
    Phuket|7.89|98.30|coast|Patong
    Chiang Mai|18.79|98.99|inland|
    Koh Samui|9.53|100.06|coast|Ko Samui
    Krabi|8.03|98.82|coast|Ao Nang, Railay
    Koh Phi Phi|7.74|98.77|coast|Ko Phi Phi`,
  "Vietnam|vn": `
    Hanoi|21.03|105.85|inland|
    Ho Chi Minh City|10.78|106.70|inland|Saigon
    Hoi An|15.88|108.33|coast|
    Da Nang|16.07|108.22|coast|Danang
    Ha Long Bay|20.95|107.05|coast|Halong Bay`,
  "Cambodia|kh": `
    Siem Reap|13.36|103.86|inland|Angkor Wat`,
  "Philippines|ph": `
    Manila|14.60|120.98|inland|
    Boracay|11.97|121.92|coast|
    Palawan|11.18|119.39|coast|El Nido
    Siargao|9.79|126.16|coast|
    Cebu|10.32|123.89|coast|`,
  "Malaysia|my": `
    Kuala Lumpur|3.14|101.69|inland|KL
    Langkawi|6.29|99.73|coast|
    Penang|5.42|100.33|coast|George Town`,
  "Singapore|sg": `
    Singapore|1.29|103.85|inland|`,
  "Hong Kong|hk": `
    Hong Kong|22.28|114.16|inland|`,
  "China|cn": `
    Shanghai|31.23|121.47|inland|
    Beijing|39.90|116.41|inland|`,
  "Taiwan|tw": `
    Taipei|25.03|121.57|inland|`,
  "South Korea|kr": `
    Seoul|37.57|126.98|inland|
    Busan|35.16|129.16|coast|
    Jeju|33.50|126.53|coast|Jeju Island`,
  "Japan|jp": `
    Tokyo|35.68|139.69|inland|
    Kyoto|35.01|135.77|inland|
    Osaka|34.69|135.50|inland|
    Okinawa|26.21|127.68|coast|Naha
    Sapporo|43.06|141.35|inland|Hokkaido
    Hiroshima|34.39|132.46|inland|
    Hakone|35.23|139.11|inland|`,
  "India|in": `
    Delhi|28.61|77.21|inland|New Delhi
    Mumbai|19.08|72.88|inland|Bombay
    Goa|15.55|73.76|coast|
    Jaipur|26.92|75.79|inland|
    Agra|27.18|78.01|inland|Taj Mahal
    Kerala|9.97|76.24|coast|Kochi, Cochin`,
  "Sri Lanka|lk": `
    Sri Lanka|6.93|79.86|coast|Colombo
    Galle|6.03|80.22|coast|`,
  "Nepal|np": `
    Kathmandu|27.72|85.32|inland|`,
  "Maldives|mv": `
    Maldives|4.18|73.51|coast|Male`,
  "United Arab Emirates|ae": `
    Dubai|25.20|55.27|coast|
    Abu Dhabi|24.45|54.38|coast|`,
  "Qatar|qa": `
    Doha|25.29|51.53|coast|`,
  "Oman|om": `
    Muscat|23.59|58.41|coast|`,
  "Jordan|jo": `
    Petra|30.32|35.48|inland|Wadi Musa
    Amman|31.95|35.93|inland|`,
  "Israel|il": `
    Tel Aviv|32.08|34.78|coast|
    Jerusalem|31.77|35.22|inland|`,
  "Georgia|ge": `
    Tbilisi|41.72|44.79|inland|`,
  "Turkey|tr": `
    Istanbul|41.01|28.98|inland|
    Cappadocia|38.64|34.83|inland|Goreme
    Bodrum|37.03|27.43|coast|
    Antalya|36.89|30.70|coast|`,
  "Egypt|eg": `
    Cairo|30.04|31.24|inland|Giza, Pyramids
    Luxor|25.69|32.64|inland|
    Sharm El Sheikh|27.92|34.33|coast|
    Hurghada|27.26|33.81|coast|`,
  "Morocco|ma": `
    Marrakesh|31.63|-7.99|inland|Marrakech
    Fes|34.03|-5.00|inland|Fez
    Casablanca|33.57|-7.59|coast|
    Essaouira|31.51|-9.76|coast|`,
  "South Africa|za": `
    Cape Town|-33.92|18.42|coast|
    Johannesburg|-26.20|28.05|inland|
    Kruger National Park|-24.99|31.59|inland|Kruger, safari`,
  "Kenya|ke": `
    Nairobi|-1.29|36.82|inland|
    Diani Beach|-4.30|39.58|coast|`,
  "Tanzania|tz": `
    Zanzibar|-6.16|39.19|coast|
    Serengeti|-2.33|34.83|inland|safari`,
  "Mauritius|mu": `
    Mauritius|-20.01|57.58|coast|Grand Baie, Port Louis`,
  "Seychelles|sc": `
    Seychelles|-4.62|55.45|coast|Mahe, Victoria`,
  "Greece|gr": `
    Athens|37.98|23.73|inland|
    Santorini|36.42|25.43|coast|Thira, Fira, Oia
    Mykonos|37.45|25.33|coast|
    Crete|35.34|25.13|coast|Heraklion, Chania
    Rhodes|36.44|28.22|coast|
    Corfu|39.62|19.92|coast|
    Paros|37.09|25.15|coast|
    Naxos|37.10|25.38|coast|
    Milos|36.74|24.43|coast|
    Zakynthos|37.79|20.90|coast|Zante
    Thessaloniki|40.64|22.94|coast|`,
  "Cyprus|cy": `
    Cyprus|34.77|32.42|coast|Paphos
    Limassol|34.68|33.04|coast|`,
  "Malta|mt": `
    Malta|35.90|14.51|coast|Valletta`,
  "Italy|it": `
    Rome|41.90|12.50|inland|
    Florence|43.77|11.26|inland|Firenze
    Venice|45.44|12.32|inland|Venezia
    Milan|45.46|9.19|inland|Milano
    Naples|40.85|14.27|coast|Napoli
    Amalfi Coast|40.63|14.60|coast|Amalfi
    Positano|40.63|14.48|coast|
    Sorrento|40.63|14.38|coast|
    Capri|40.55|14.24|coast|
    Cinque Terre|44.13|9.68|coast|
    Lake Como|45.99|9.26|inland|Como, Bellagio
    Tuscany|43.32|11.33|inland|Siena
    Sicily|38.12|13.36|coast|Palermo
    Taormina|37.85|15.29|coast|
    Sardinia|39.22|9.12|coast|Cagliari
    Puglia|41.13|16.87|coast|Bari, Apulia
    Verona|45.44|10.99|inland|
    Bologna|44.49|11.34|inland|
    Turin|45.07|7.69|inland|Torino`,
  "Spain|es": `
    Barcelona|41.39|2.17|coast|
    Madrid|40.42|-3.70|inland|
    Seville|37.39|-5.98|inland|Sevilla
    Valencia|39.47|-0.38|coast|
    Granada|37.18|-3.60|inland|
    Málaga|36.72|-4.42|coast|
    Marbella|36.51|-4.88|coast|
    Ibiza|38.91|1.43|coast|Eivissa
    Mallorca|39.57|2.65|coast|Majorca, Palma
    Menorca|39.89|4.26|coast|Minorca
    Tenerife|28.10|-16.72|coast|Canary Islands
    Gran Canaria|27.77|-15.58|coast|Canary Islands, Las Palmas
    Lanzarote|28.96|-13.55|coast|Canary Islands
    San Sebastián|43.32|-1.98|coast|Donostia
    Bilbao|43.26|-2.93|inland|`,
  "Portugal|pt": `
    Lisbon|38.71|-9.14|coast|Lisboa
    Porto|41.15|-8.61|coast|Oporto
    Funchal|32.65|-16.91|coast|
    Madeira|32.65|-16.91|coast|
    Algarve|37.09|-8.25|coast|Albufeira, Faro
    Lagos|37.10|-8.67|coast|
    Azores|37.74|-25.67|coast|Ponta Delgada, Sao Miguel
    Sintra|38.80|-9.38|inland|`,
  "France|fr": `
    Paris|48.86|2.35|inland|
    Nice|43.70|7.27|coast|French Riviera, Cote d'Azur
    Cannes|43.55|7.02|coast|French Riviera
    Saint-Tropez|43.27|6.64|coast|French Riviera
    Marseille|43.30|5.37|coast|
    Provence|43.95|4.81|inland|Avignon, Aix-en-Provence
    Lyon|45.76|4.84|inland|
    Bordeaux|44.84|-0.58|inland|
    Strasbourg|48.58|7.75|inland|Alsace
    Corsica|41.92|8.74|coast|Ajaccio
    Chamonix|45.92|6.87|inland|French Alps, ski`,
  "Monaco|mc": `
    Monaco|43.74|7.42|coast|Monte Carlo`,
  "United Kingdom|gb": `
    London|51.51|-0.13|inland|
    Edinburgh|55.95|-3.19|inland|
    Glasgow|55.86|-4.25|inland|
    Manchester|53.48|-2.24|inland|
    Bath|51.38|-2.36|inland|
    Cornwall|50.21|-5.48|coast|St Ives
    Scottish Highlands|57.48|-4.22|inland|Inverness, Loch Ness
    Isle of Skye|57.41|-6.19|coast|
    Belfast|54.60|-5.93|inland|`,
  "Ireland|ie": `
    Dublin|53.35|-6.26|inland|
    Galway|53.27|-9.05|coast|`,
  "Netherlands|nl": `
    Amsterdam|52.37|4.90|inland|`,
  "Belgium|be": `
    Brussels|50.85|4.35|inland|
    Bruges|51.21|3.22|inland|Brugge`,
  "Germany|de": `
    Berlin|52.52|13.40|inland|
    Munich|48.14|11.58|inland|Munchen, Oktoberfest
    Hamburg|53.55|9.99|inland|
    Frankfurt|50.11|8.68|inland|
    Cologne|50.94|6.96|inland|Koln`,
  "Switzerland|ch": `
    Zurich|47.38|8.54|inland|
    Geneva|46.20|6.14|inland|
    Interlaken|46.69|7.86|inland|Swiss Alps
    Zermatt|46.02|7.75|inland|Swiss Alps, Matterhorn, ski
    Lucerne|47.05|8.31|inland|`,
  "Austria|at": `
    Vienna|48.21|16.37|inland|Wien
    Salzburg|47.80|13.04|inland|
    Innsbruck|47.27|11.40|inland|ski
    Hallstatt|47.56|13.65|inland|`,
  "Czechia|cz": `
    Prague|50.08|14.44|inland|Praha`,
  "Hungary|hu": `
    Budapest|47.50|19.04|inland|`,
  "Poland|pl": `
    Kraków|50.06|19.94|inland|
    Warsaw|52.23|21.01|inland|`,
  "Croatia|hr": `
    Dubrovnik|42.65|18.09|coast|
    Split|43.51|16.44|coast|
    Hvar|43.17|16.44|coast|
    Zagreb|45.81|15.98|inland|`,
  "Slovenia|si": `
    Ljubljana|46.05|14.51|inland|
    Lake Bled|46.37|14.11|inland|Bled`,
  "Montenegro|me": `
    Kotor|42.42|18.77|coast|`,
  "Albania|al": `
    Ksamil|39.77|20.00|coast|Albanian Riviera, Sarande`,
  "Denmark|dk": `
    Copenhagen|55.68|12.57|inland|`,
  "Sweden|se": `
    Stockholm|59.33|18.07|inland|`,
  "Norway|no": `
    Oslo|59.91|10.75|inland|
    Bergen|60.39|5.32|inland|
    Tromsø|69.65|18.96|inland|Northern Lights`,
  "Finland|fi": `
    Helsinki|60.17|24.94|inland|
    Lapland|66.50|25.73|inland|Rovaniemi`,
  "Iceland|is": `
    Reykjavik|64.15|-21.94|inland|Iceland`,
  "Mexico|mx": `
    Cancún|21.15|-86.84|coast|
    Tulum|20.21|-87.47|coast|
    Playa del Carmen|20.63|-87.07|coast|
    Riviera Maya|20.63|-87.07|coast|
    Cozumel|20.51|-86.95|coast|
    Isla Mujeres|21.23|-86.73|coast|
    Cabo San Lucas|22.89|-109.91|coast|Los Cabos
    Puerto Vallarta|20.65|-105.23|coast|
    Sayulita|20.87|-105.44|coast|
    Puerto Escondido|15.86|-97.07|coast|
    Mexico City|19.43|-99.13|inland|CDMX
    Oaxaca|17.06|-96.73|inland|
    San Miguel de Allende|20.91|-100.74|inland|
    Mérida|20.97|-89.62|inland|`,
  "Dominican Republic|do": `
    Punta Cana|18.58|-68.40|coast|
    Puerto Plata|19.79|-70.69|coast|`,
  "Cuba|cu": `
    Havana|23.11|-82.37|coast|
    Varadero|23.16|-81.24|coast|`,
  "Jamaica|jm": `
    Jamaica|18.47|-77.92|coast|Montego Bay
    Montego Bay|18.47|-77.92|coast|
    Negril|18.27|-78.35|coast|`,
  "Bahamas|bs": `
    Bahamas|25.05|-77.35|coast|Nassau
    Nassau|25.05|-77.35|coast|`,
  "Puerto Rico|pr": `
    San Juan|18.47|-66.11|coast|Puerto Rico`,
  "Aruba|aw": `
    Aruba|12.52|-70.03|coast|Oranjestad`,
  "Curaçao|cw": `
    Curaçao|12.11|-68.93|coast|Willemstad`,
  "Barbados|bb": `
    Barbados|13.10|-59.61|coast|Bridgetown`,
  "Saint Lucia|lc": `
    Saint Lucia|14.01|-60.99|coast|Castries`,
  "Antigua and Barbuda|ag": `
    Antigua|17.12|-61.85|coast|`,
  "Turks and Caicos Islands|tc": `
    Turks and Caicos|21.77|-72.27|coast|Providenciales, Provo`,
  "Cayman Islands|ky": `
    Grand Cayman|19.29|-81.38|coast|Cayman Islands`,
  "Saint Barthélemy|bl": `
    Saint Barts|17.90|-62.85|coast|Saint Barths, Gustavia`,
  "Sint Maarten|sx": `
    Sint Maarten|18.03|-63.05|coast|Saint Martin, Saint Maarten, Philipsburg`,
  "Bermuda|bm": `
    Bermuda|32.29|-64.78|coast|Hamilton`,
  "Belize|bz": `
    Belize|17.92|-87.96|coast|San Pedro, Ambergris Caye`,
  "Costa Rica|cr": `
    Tamarindo|10.30|-85.84|coast|Guanacaste
    La Fortuna|10.47|-84.65|inland|Arenal
    Manuel Antonio|9.39|-84.14|coast|
    San José|9.93|-84.08|inland|`,
  "Panama|pa": `
    Panama City|8.98|-79.52|inland|`,
  "Guatemala|gt": `
    Antigua Guatemala|14.56|-90.73|inland|`,
  "Colombia|co": `
    Cartagena|10.40|-75.55|coast|
    Medellín|6.24|-75.58|inland|
    Bogotá|4.71|-74.07|inland|`,
  "Peru|pe": `
    Lima|-12.05|-77.04|coast|
    Cusco|-13.53|-71.97|inland|Cuzco
    Machu Picchu|-13.15|-72.53|inland|Aguas Calientes`,
  "Ecuador|ec": `
    Galápagos Islands|-0.74|-90.31|coast|Puerto Ayora
    Quito|-0.18|-78.47|inland|`,
  "Brazil|br": `
    Rio de Janeiro|-22.97|-43.19|coast|Copacabana, Ipanema
    São Paulo|-23.55|-46.63|inland|`,
  "Argentina|ar": `
    Buenos Aires|-34.60|-58.38|inland|
    Mendoza|-32.89|-68.84|inland|
    Patagonia|-50.34|-72.26|inland|El Calafate`,
  "Chile|cl": `
    Santiago|-33.45|-70.67|inland|`,
  "Australia|au": `
    Sydney|-33.87|151.21|coast|
    Melbourne|-37.81|144.96|inland|
    Brisbane|-27.47|153.03|inland|
    Gold Coast|-28.00|153.43|coast|Surfers Paradise
    Perth|-31.95|115.86|coast|
    Cairns|-16.92|145.77|coast|Great Barrier Reef
    Byron Bay|-28.64|153.61|coast|`,
  "New Zealand|nz": `
    Queenstown|-45.03|168.66|inland|
    Auckland|-36.85|174.76|coast|`,
  "Fiji|fj": `
    Fiji|-17.76|177.44|coast|Nadi`,
  "French Polynesia|pf": `
    Bora Bora|-16.50|-151.74|coast|
    Tahiti|-17.54|-149.57|coast|Papeete`,
  "Canada|ca": `
    Toronto|43.65|-79.38|inland|
    Vancouver|49.28|-123.12|coast|
    Montréal|45.50|-73.57|inland|
    Québec City|46.81|-71.21|inland|
    Victoria|48.43|-123.37|coast|
    Tofino|49.15|-125.91|coast|
    Whistler|50.12|-122.95|inland|ski
    Banff|51.18|-115.57|inland|Lake Louise, ski
    Calgary|51.05|-114.07|inland|
    Ottawa|45.42|-75.70|inland|
    Halifax|44.65|-63.58|coast|
    Niagara Falls|43.09|-79.08|inland|
    Prince Edward Island|46.24|-63.13|coast|PEI, Charlottetown`,
  "United States|us": `
    New York|40.71|-74.01|inland|NYC, Manhattan, Brooklyn
    Los Angeles|34.05|-118.24|coast|LA, Hollywood
    San Francisco|37.77|-122.42|inland|
    San Diego|32.72|-117.16|coast|
    Santa Barbara|34.42|-119.70|coast|
    Palm Springs|33.83|-116.55|inland|Coachella
    Napa Valley|38.30|-122.29|inland|
    Lake Tahoe|38.94|-119.98|inland|ski
    Las Vegas|36.17|-115.14|inland|
    Sedona|34.87|-111.76|inland|
    Scottsdale|33.49|-111.93|inland|Phoenix
    Grand Canyon|36.05|-112.14|inland|
    Miami|25.76|-80.19|coast|South Beach
    Orlando|28.54|-81.38|inland|Disney World
    Key West|24.56|-81.78|coast|Florida Keys
    Tampa|27.95|-82.46|coast|
    New Orleans|29.95|-90.07|inland|NOLA
    Nashville|36.16|-86.78|inland|
    Austin|30.27|-97.74|inland|
    Charleston|32.78|-79.93|coast|
    Savannah|32.08|-81.09|inland|
    Atlanta|33.75|-84.39|inland|
    Chicago|41.88|-87.63|inland|
    Boston|42.36|-71.06|inland|
    Cape Cod|41.65|-70.28|coast|Hyannis
    Washington DC|38.91|-77.04|inland|Washington D.C.
    Philadelphia|39.95|-75.17|inland|
    Seattle|47.61|-122.33|inland|
    Portland|45.52|-122.68|inland|
    Denver|39.74|-104.99|inland|
    Aspen|39.19|-106.82|inland|ski
    Park City|40.65|-111.50|inland|ski
    Honolulu|21.31|-157.86|coast|Hawaii, Waikiki
    Oahu|21.31|-157.86|coast|Hawaii
    Maui|20.88|-156.68|coast|Hawaii, Lahaina
    Kauai|21.97|-159.37|coast|Hawaii, Lihue
    Big Island|19.64|-155.99|coast|Hawaii, Kona
    Anchorage|61.22|-149.90|inland|Alaska`,
};

// Same shape as a result from the places service, plus the other names.
export const DESTINATIONS = Object.entries(BY_COUNTRY).flatMap(([key, lines]) => {
  const [country, countryCode] = key.split("|");
  return lines.trim().split("\n").map((line) => {
    const [name, lat, lon, setting, also] = line.trim().split("|");
    return {
      id: `d-${countryCode}-${name}`, name, country, countryCode, lat: Number(lat), lon: Number(lon),
      label: name === country ? name : `${name}, ${country}`, coastal: setting === "coast",
      also: also ? also.split(",").map((a) => a.trim()) : [],
    };
  });
});

// One-tap starting points for someone who hasn't typed anything yet.
export const QUICK_PLACES = ["Cancún", "Lisbon", "Vienna", "Funchal"].map((name) => DESTINATIONS.find((d) => d.name === name));
