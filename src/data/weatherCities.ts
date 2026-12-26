import { slugify } from '../utils/urlUtils';

export interface SlovenianCityWeatherConfig {
  name: string;
  slug: string;
  region: string;
  lat: number;
  lon: number;
  /** Natural Slovenian locative phrase, e.g. "v Ljubljani", "na Bledu" */
  inPhrase: string;
  /** Natural Slovenian accusative phrase for "napoved za ...", e.g. "Ljubljano" */
  forPhrase: string;
}

/**
 * Comprehensive catalog of Slovenian towns, municipalities, and popular destinations
 * grouped across all 12 statistical regions with accurate WGS84 coordinates and
 * native Slovenian grammatical phrases for SEO/GEO/AEO content.
 */
export const SLOVENIAN_WEATHER_CITIES: SlovenianCityWeatherConfig[] = [
  // --- Osrednjeslovenska ---
  { name: 'Ljubljana', slug: 'ljubljana', region: 'Osrednjeslovenska', lat: 46.0569, lon: 14.5058, inPhrase: 'v Ljubljani', forPhrase: 'Ljubljano' },
  { name: 'Kamnik', slug: 'kamnik', region: 'Osrednjeslovenska', lat: 46.2259, lon: 14.6121, inPhrase: 'v Kamniku', forPhrase: 'Kamnik' },
  { name: 'Domžale', slug: 'domzale', region: 'Osrednjeslovenska', lat: 46.1377, lon: 14.5937, inPhrase: 'v Domžalah', forPhrase: 'Domžale' },
  { name: 'Grosuplje', slug: 'grosuplje', region: 'Osrednjeslovenska', lat: 45.9556, lon: 14.6589, inPhrase: 'v Grosupljem', forPhrase: 'Grosuplje' },
  { name: 'Vrhnika', slug: 'vrhnika', region: 'Osrednjeslovenska', lat: 45.9635, lon: 14.2948, inPhrase: 'na Vrhniki', forPhrase: 'Vrhniko' },
  { name: 'Logatec', slug: 'logatec', region: 'Osrednjeslovenska', lat: 45.9144, lon: 14.2258, inPhrase: 'v Logatcu', forPhrase: 'Logatec' },
  { name: 'Ivančna Gorica', slug: 'ivancna-gorica', region: 'Osrednjeslovenska', lat: 45.9383, lon: 14.8044, inPhrase: 'v Ivančni Gorici', forPhrase: 'Ivančno Gorico' },
  { name: 'Mengeš', slug: 'menges', region: 'Osrednjeslovenska', lat: 46.1658, lon: 14.5683, inPhrase: 'v Mengšu', forPhrase: 'Mengeš' },
  { name: 'Medvode', slug: 'medvode', region: 'Osrednjeslovenska', lat: 46.1422, lon: 14.4111, inPhrase: 'v Medvodah', forPhrase: 'Medvode' },
  { name: 'Trzin', slug: 'trzin', region: 'Osrednjeslovenska', lat: 46.1333, lon: 14.5667, inPhrase: 'v Trzinu', forPhrase: 'Trzin' },
  { name: 'Škofljica', slug: 'skofljica', region: 'Osrednjeslovenska', lat: 45.9833, lon: 14.5767, inPhrase: 'na Škofljici', forPhrase: 'Škofljico' },
  { name: 'Brezovica', slug: 'brezovica', region: 'Osrednjeslovenska', lat: 46.0333, lon: 14.4167, inPhrase: 'na Brezovici', forPhrase: 'Brezovico' },
  { name: 'Dobrova', slug: 'dobrova', region: 'Osrednjeslovenska', lat: 46.0542, lon: 14.4167, inPhrase: 'v Dobrovi', forPhrase: 'Dobrovo' },
  { name: 'Ig', slug: 'ig', region: 'Osrednjeslovenska', lat: 45.9603, lon: 14.5289, inPhrase: 'na Igu', forPhrase: 'Ig' },
  { name: 'Horjul', slug: 'horjul', region: 'Osrednjeslovenska', lat: 46.0236, lon: 14.2994, inPhrase: 'v Horjulu', forPhrase: 'Horjul' },
  { name: 'Komenda', slug: 'komenda', region: 'Osrednjeslovenska', lat: 46.2058, lon: 14.5383, inPhrase: 'v Komendi', forPhrase: 'Komendo' },
  { name: 'Lukovica', slug: 'lukovica', region: 'Osrednjeslovenska', lat: 46.1694, lon: 14.6914, inPhrase: 'v Lukovici', forPhrase: 'Lukovico' },
  { name: 'Moravče', slug: 'moravce', region: 'Osrednjeslovenska', lat: 46.1353, lon: 14.7450, inPhrase: 'v Moravčah', forPhrase: 'Moravče' },
  { name: 'Vodice', slug: 'vodice', region: 'Osrednjeslovenska', lat: 46.1897, lon: 14.4947, inPhrase: 'v Vodicah', forPhrase: 'Vodice' },
  { name: 'Dol pri Ljubljani', slug: 'dol-pri-ljubljani', region: 'Osrednjeslovenska', lat: 46.0886, lon: 14.6428, inPhrase: 'v Dolu pri Ljubljani', forPhrase: 'Dol pri Ljubljani' },
  { name: 'Šmartno pri Litiji', slug: 'smartno-pri-litiji', region: 'Osrednjeslovenska', lat: 46.0444, lon: 14.8442, inPhrase: 'v Šmartnem pri Litiji', forPhrase: 'Šmartno pri Litiji' },
  { name: 'Litija', slug: 'litija', region: 'Zasavska', lat: 46.0586, lon: 14.8225, inPhrase: 'v Litiji', forPhrase: 'Litijo' },
  { name: 'Velike Lašče', slug: 'velike-lasce', region: 'Osrednjeslovenska', lat: 45.8322, lon: 14.6364, inPhrase: 'v Velikih Laščah', forPhrase: 'Velike Lašče' },
  { name: 'Dobrepolje', slug: 'dobrepolje', region: 'Osrednjeslovenska', lat: 45.8536, lon: 14.7003, inPhrase: 'v Dobrepolju', forPhrase: 'Dobrepolje' },
  { name: 'Borovnica', slug: 'borovnica', region: 'Osrednjeslovenska', lat: 45.9158, lon: 14.3631, inPhrase: 'v Borovnici', forPhrase: 'Borovnico' },

  // --- Pomurska ---
  { name: 'Murska Sobota', slug: 'murska-sobota', region: 'Pomurska', lat: 46.6625, lon: 16.1664, inPhrase: 'v Murski Soboti', forPhrase: 'Mursko Soboto' },
  { name: 'Lendava', slug: 'lendava', region: 'Pomurska', lat: 46.5649, lon: 16.4509, inPhrase: 'v Lendavi', forPhrase: 'Lendavo' },
  { name: 'Ljutomer', slug: 'ljutomer', region: 'Pomurska', lat: 46.5208, lon: 16.1975, inPhrase: 'v Ljutomeru', forPhrase: 'Ljutomer' },
  { name: 'Gornja Radgona', slug: 'gornja-radgona', region: 'Pomurska', lat: 46.6733, lon: 15.9922, inPhrase: 'v Gornji Radgoni', forPhrase: 'Gornjo Radgono' },
  { name: 'Beltinci', slug: 'beltinci', region: 'Pomurska', lat: 46.6053, lon: 16.2406, inPhrase: 'v Beltincih', forPhrase: 'Beltince' },
  { name: 'Radenci', slug: 'radenci', region: 'Pomurska', lat: 46.6428, lon: 16.0383, inPhrase: 'v Radencih', forPhrase: 'Radence' },
  { name: 'Turnišče', slug: 'turnisce', region: 'Pomurska', lat: 46.6156, lon: 16.3203, inPhrase: 'v Turnišču', forPhrase: 'Turnišče' },
  { name: 'Moravske Toplice', slug: 'moravske-toplice', region: 'Pomurska', lat: 46.6833, lon: 16.2208, inPhrase: 'v Moravskih Toplicah', forPhrase: 'Moravske Toplice' },
  { name: 'Puconci', slug: 'puconci', region: 'Pomurska', lat: 46.7067, lon: 16.1564, inPhrase: 'v Puconcih', forPhrase: 'Puconce' },
  { name: 'Črenšovci', slug: 'crensovci', region: 'Pomurska', lat: 46.5578, lon: 16.2928, inPhrase: 'v Črenšovcih', forPhrase: 'Črenšovce' },
  { name: 'Odranci', slug: 'odranci', region: 'Pomurska', lat: 46.5867, lon: 16.2789, inPhrase: 'v Odrancih', forPhrase: 'Odrance' },
  { name: 'Veržej', slug: 'verzej', region: 'Pomurska', lat: 46.5839, lon: 16.1653, inPhrase: 'v Veržeju', forPhrase: 'Veržej' },
  { name: 'Križevci pri Ljutomeru', slug: 'krizevci-pri-ljutomeru', region: 'Pomurska', lat: 46.5686, lon: 16.1389, inPhrase: 'v Križevcih pri Ljutomeru', forPhrase: 'Križevce pri Ljutomeru' },
  { name: 'Sveti Jurij ob Ščavnici', slug: 'sveti-jurij-ob-scavnici', region: 'Pomurska', lat: 46.5694, lon: 16.0206, inPhrase: 'pri Svetem Juriju ob Ščavnici', forPhrase: 'Sveti Jurij ob Ščavnici' },
  { name: 'Apače', slug: 'apace', region: 'Pomurska', lat: 46.6972, lon: 15.9106, inPhrase: 'v Apačah', forPhrase: 'Apače' },
  { name: 'Tišina', slug: 'tisina', region: 'Pomurska', lat: 46.6581, lon: 16.0917, inPhrase: 'na Tišini', forPhrase: 'Tišino' },
  { name: 'Cankova', slug: 'cankova', region: 'Pomurska', lat: 46.7192, lon: 16.0211, inPhrase: 'v Cankovi', forPhrase: 'Cankovo' },
  { name: 'Rogašovci', slug: 'rogasovci', region: 'Pomurska', lat: 46.8056, lon: 16.0339, inPhrase: 'v Rogašovcih', forPhrase: 'Rogašovce' },
  { name: 'Grad', slug: 'grad', region: 'Pomurska', lat: 46.8000, lon: 16.1000, inPhrase: 'pri Gradu', forPhrase: 'Grad' },
  { name: 'Kuzma', slug: 'kuzma', region: 'Pomurska', lat: 46.8369, lon: 16.0806, inPhrase: 'v Kuzmi', forPhrase: 'Kuzmo' },
  { name: 'Gornji Petrovci', slug: 'gornji-petrovci', region: 'Pomurska', lat: 46.8053, lon: 16.2225, inPhrase: 'v Gornjih Petrovcih', forPhrase: 'Gornje Petrovce' },
  { name: 'Šalovci', slug: 'salovci', region: 'Pomurska', lat: 46.8250, lon: 16.2981, inPhrase: 'v Šalovcih', forPhrase: 'Šalovce' },
  { name: 'Hodoš', slug: 'hodos', region: 'Pomurska', lat: 46.8236, lon: 16.3342, inPhrase: 'v Hodošu', forPhrase: 'Hodoš' },
  { name: 'Dobrovnik', slug: 'dobrovnik', region: 'Pomurska', lat: 46.6514, lon: 16.3525, inPhrase: 'v Dobrovniku', forPhrase: 'Dobrovnik' },
  { name: 'Kobilje', slug: 'kobilje', region: 'Pomurska', lat: 46.6847, lon: 16.3978, inPhrase: 'v Kobilju', forPhrase: 'Kobilje' },
  { name: 'Velika Polana', slug: 'velika-polana', region: 'Pomurska', lat: 46.5719, lon: 16.3469, inPhrase: 'v Veliki Polani', forPhrase: 'Veliko Polano' },
  { name: 'Razkrižje', slug: 'razkrizje', region: 'Pomurska', lat: 46.5217, lon: 16.2811, inPhrase: 'v Razkrižju', forPhrase: 'Razkrižje' },

  // --- Podravska ---
  { name: 'Maribor', slug: 'maribor', region: 'Podravska', lat: 46.5547, lon: 15.6459, inPhrase: 'v Mariboru', forPhrase: 'Maribor' },
  { name: 'Ptuj', slug: 'ptuj', region: 'Podravska', lat: 46.4200, lon: 15.8700, inPhrase: 'na Ptuju', forPhrase: 'Ptuj' },
  { name: 'Slovenska Bistrica', slug: 'slovenska-bistrica', region: 'Podravska', lat: 46.3928, lon: 15.5744, inPhrase: 'v Slovenski Bistrici', forPhrase: 'Slovensko Bistrico' },
  { name: 'Ormož', slug: 'ormoz', region: 'Podravska', lat: 46.4114, lon: 16.1544, inPhrase: 'v Ormožu', forPhrase: 'Ormož' },
  { name: 'Lenart', slug: 'lenart', region: 'Podravska', lat: 46.5761, lon: 15.8314, inPhrase: 'v Lenartu', forPhrase: 'Lenart' },
  { name: 'Ruše', slug: 'ruse', region: 'Podravska', lat: 46.5394, lon: 15.5158, inPhrase: 'v Rušah', forPhrase: 'Ruše' },
  { name: 'Šentilj', slug: 'sentilj', region: 'Podravska', lat: 46.6817, lon: 15.6481, inPhrase: 'v Šentilju', forPhrase: 'Šentilj' },
  { name: 'Hoče', slug: 'hoce', region: 'Podravska', lat: 46.5008, lon: 15.6475, inPhrase: 'v Hočah', forPhrase: 'Hoče' },
  { name: 'Miklavž na Dravskem polju', slug: 'miklavz-na-dravskem-polju', region: 'Podravska', lat: 46.5058, lon: 15.6972, inPhrase: 'v Miklavžu na Dravskem polju', forPhrase: 'Miklavž na Dravskem polju' },
  { name: 'Rače', slug: 'race', region: 'Podravska', lat: 46.4519, lon: 15.6814, inPhrase: 'v Račah', forPhrase: 'Rače' },
  { name: 'Pesnica', slug: 'pesnica', region: 'Podravska', lat: 46.6069, lon: 15.6767, inPhrase: 'v Pesnici', forPhrase: 'Pesnico' },
  { name: 'Duplek', slug: 'duplek', region: 'Podravska', lat: 46.5031, lon: 15.7456, inPhrase: 'v Dupleku', forPhrase: 'Duplek' },
  { name: 'Kidričevo', slug: 'kidricevo', region: 'Podravska', lat: 46.4050, lon: 15.7989, inPhrase: 'v Kidričevem', forPhrase: 'Kidričevo' },
  { name: 'Hajdina', slug: 'hajdina', region: 'Podravska', lat: 46.4083, lon: 15.8386, inPhrase: 'v Hajdini', forPhrase: 'Hajdina' },
  { name: 'Poljčane', slug: 'poljcane', region: 'Podravska', lat: 46.3119, lon: 15.5792, inPhrase: 'v Poljčanah', forPhrase: 'Poljčane' },
  { name: 'Makole', slug: 'makole', region: 'Podravska', lat: 46.3172, lon: 15.6672, inPhrase: 'v Makolah', forPhrase: 'Makole' },
  { name: 'Majšperk', slug: 'majsperk', region: 'Podravska', lat: 46.3517, lon: 15.7336, inPhrase: 'v Majšperku', forPhrase: 'Majšperk' },
  { name: 'Markovci', slug: 'markovci', region: 'Podravska', lat: 46.3958, lon: 15.9283, inPhrase: 'v Markovcih', forPhrase: 'Markovce' },
  { name: 'Gorišnica', slug: 'gorisnica', region: 'Podravska', lat: 46.4142, lon: 16.0139, inPhrase: 'v Gorišnici', forPhrase: 'Gorišnico' },
  { name: 'Sveti Tomaž', slug: 'sveti-tomaz', region: 'Podravska', lat: 46.4836, lon: 16.0794, inPhrase: 'pri Svetem Tomažu', forPhrase: 'Sveti Tomaž' },
  { name: 'Središče ob Dravi', slug: 'sredisce-ob-dravi', region: 'Podravska', lat: 46.3942, lon: 16.2681, inPhrase: 'v Središču ob Dravi', forPhrase: 'Središče ob Dravi' },
  { name: 'Dornava', slug: 'dornava', region: 'Podravska', lat: 46.4358, lon: 15.9539, inPhrase: 'v Dornavi', forPhrase: 'Dornavo' },
  { name: 'Videm pri Ptuju', slug: 'videm-pri-ptuju', region: 'Podravska', lat: 46.3686, lon: 15.8939, inPhrase: 'v Vidmu pri Ptuju', forPhrase: 'Videm pri Ptuju' },
  { name: 'Cirkulane', slug: 'cirkulane', region: 'Podravska', lat: 46.3422, lon: 15.9942, inPhrase: 'v Cirkulanah', forPhrase: 'Cirkulane' },
  { name: 'Zavrč', slug: 'zavrc', region: 'Podravska', lat: 46.3917, lon: 16.0497, inPhrase: 'v Zavrču', forPhrase: 'Zavrč' },
  { name: 'Benedikt', slug: 'benedikt', region: 'Podravska', lat: 46.6086, lon: 15.8883, inPhrase: 'v Benediktu', forPhrase: 'Benedikt' },
  { name: 'Sveta Ana', slug: 'sveta-ana', region: 'Podravska', lat: 46.6500, lon: 15.8453, inPhrase: 'pri Sveti Ani', forPhrase: 'Sveto Ano' },
  { name: 'Sveta Trojica v Slovenskih goricah', slug: 'sveta-trojica', region: 'Podravska', lat: 46.5767, lon: 15.8769, inPhrase: 'pri Sveti Trojici', forPhrase: 'Sveto Trojico' },
  { name: 'Lovrenc na Pohorju', slug: 'lovrenc-na-pohorju', region: 'Podravska', lat: 46.5406, lon: 15.3931, inPhrase: 'v Lovrencu na Pohorju', forPhrase: 'Lovrenc na Pohorju' },
  { name: 'Selnica ob Dravi', slug: 'selnica-ob-dravi', region: 'Podravska', lat: 46.5500, lon: 15.4950, inPhrase: 'v Selnici ob Dravi', forPhrase: 'Selnico ob Dravi' },
  { name: 'Starše', slug: 'starse', region: 'Podravska', lat: 46.4667, lon: 15.7689, inPhrase: 'v Staršah', forPhrase: 'Starše' },
  { name: 'Oplotnica', slug: 'oplotnica', region: 'Podravska', lat: 46.3878, lon: 15.4467, inPhrase: 'v Oplotnici', forPhrase: 'Oplotnico' },

  // --- Savinjska ---
  { name: 'Celje', slug: 'celje', region: 'Savinjska', lat: 46.2360, lon: 15.2677, inPhrase: 'v Celju', forPhrase: 'Celje' },
  { name: 'Velenje', slug: 'velenje', region: 'Savinjska', lat: 46.3625, lon: 15.1144, inPhrase: 'v Velenju', forPhrase: 'Velenje' },
  { name: 'Žalec', slug: 'zalec', region: 'Savinjska', lat: 46.2511, lon: 15.1639, inPhrase: 'v Žalcu', forPhrase: 'Žalec' },
  { name: 'Šentjur', slug: 'sentjur', region: 'Savinjska', lat: 46.2178, lon: 15.3975, inPhrase: 'v Šentjurju', forPhrase: 'Šentjur' },
  { name: 'Slovenske Konjice', slug: 'slovenske-konjice', region: 'Savinjska', lat: 46.3367, lon: 15.4258, inPhrase: 'v Slovenskih Konjicah', forPhrase: 'Slovenske Konjice' },
  { name: 'Rogaška Slatina', slug: 'rogaska-slatina', region: 'Savinjska', lat: 46.2375, lon: 15.6397, inPhrase: 'v Rogaški Slatini', forPhrase: 'Rogaško Slatino' },
  { name: 'Laško', slug: 'lasko', region: 'Savinjska', lat: 46.1544, lon: 15.2356, inPhrase: 'v Laškem', forPhrase: 'Laško' },
  { name: 'Šoštanj', slug: 'sostanj', region: 'Savinjska', lat: 46.3800, lon: 15.0486, inPhrase: 'v Šoštanju', forPhrase: 'Šoštanj' },
  { name: 'Šmarje pri Jelšah', slug: 'smarje-pri-jelsah', region: 'Savinjska', lat: 46.2272, lon: 15.5192, inPhrase: 'v Šmarju pri Jelšah', forPhrase: 'Šmarje pri Jelšah' },
  { name: 'Zreče', slug: 'zrece', region: 'Savinjska', lat: 46.3742, lon: 15.3839, inPhrase: 'v Zrečah', forPhrase: 'Zreče' },
  { name: 'Mozirje', slug: 'mozirje', region: 'Savinjska', lat: 46.3394, lon: 14.9633, inPhrase: 'v Mozirju', forPhrase: 'Mozirje' },
  { name: 'Nazarje', slug: 'nazarje', region: 'Savinjska', lat: 46.3183, lon: 14.9522, inPhrase: 'v Nazarjah', forPhrase: 'Nazarje' },
  { name: 'Gornji Grad', slug: 'gornji-grad', region: 'Savinjska', lat: 46.2953, lon: 14.8083, inPhrase: 'v Gornjem Gradu', forPhrase: 'Gornji Grad' },
  { name: 'Ljubno ob Savinji', slug: 'ljubno-ob-savinji', region: 'Savinjska', lat: 46.3439, lon: 14.8339, inPhrase: 'v Ljubnem ob Savinji', forPhrase: 'Ljubno ob Savinji' },
  { name: 'Luče', slug: 'luce', region: 'Savinjska', lat: 46.3564, lon: 14.7467, inPhrase: 'v Lučah', forPhrase: 'Luče' },
  { name: 'Solčava', slug: 'solcava', region: 'Savinjska', lat: 46.4203, lon: 14.6919, inPhrase: 'v Solčavi', forPhrase: 'Solčavo' },
  { name: 'Podčetrtek', slug: 'podcetrtek', region: 'Savinjska', lat: 46.1567, lon: 15.5986, inPhrase: 'v Podčetrtku', forPhrase: 'Podčetrtek' },
  { name: 'Rogatec', slug: 'rogatec', region: 'Savinjska', lat: 46.2294, lon: 15.7003, inPhrase: 'v Rogatcu', forPhrase: 'Rogatec' },
  { name: 'Kozje', slug: 'kozje', region: 'Savinjska', lat: 46.0747, lon: 15.5603, inPhrase: 'v Kozjem', forPhrase: 'Kozje' },
  { name: 'Štore', slug: 'store', region: 'Savinjska', lat: 46.2208, lon: 15.3139, inPhrase: 'v Štorah', forPhrase: 'Štore' },
  { name: 'Vojnik', slug: 'vojnik', region: 'Savinjska', lat: 46.2933, lon: 15.3033, inPhrase: 'v Vojniku', forPhrase: 'Vojnik' },
  { name: 'Prebold', slug: 'prebold', region: 'Savinjska', lat: 46.2369, lon: 15.0925, inPhrase: 'v Preboldu', forPhrase: 'Prebold' },
  { name: 'Polzela', slug: 'polzela', region: 'Savinjska', lat: 46.2800, lon: 15.0742, inPhrase: 'na Polzeli', forPhrase: 'Polzelo' },
  { name: 'Braslovče', slug: 'braslovce', region: 'Savinjska', lat: 46.2897, lon: 15.0389, inPhrase: 'v Braslovčah', forPhrase: 'Braslovče' },
  { name: 'Vransko', slug: 'vransko', region: 'Savinjska', lat: 46.2450, lon: 14.9522, inPhrase: 'na Vranskem', forPhrase: 'Vransko' },
  { name: 'Tabor', slug: 'tabor', region: 'Savinjska', lat: 46.2361, lon: 15.0167, inPhrase: 'v Taboru', forPhrase: 'Tabor' },
  { name: 'Vitanje', slug: 'vitanje', region: 'Savinjska', lat: 46.3822, lon: 15.2958, inPhrase: 'v Vitanju', forPhrase: 'Vitanje' },
  { name: 'Šmartno ob Paki', slug: 'smartno-ob-paki', region: 'Savinjska', lat: 46.3292, lon: 15.0350, inPhrase: 'v Šmartnem ob Paki', forPhrase: 'Šmartno ob Paki' },
  { name: 'Radeče', slug: 'radece', region: 'Posavska', lat: 46.0669, lon: 15.1839, inPhrase: 'v Radečah', forPhrase: 'Radeče' },

  // --- Gorenjska ---
  { name: 'Kranj', slug: 'kranj', region: 'Gorenjska', lat: 46.2389, lon: 14.3556, inPhrase: 'v Kranju', forPhrase: 'Kranj' },
  { name: 'Bled', slug: 'bled', region: 'Gorenjska', lat: 46.3683, lon: 14.1146, inPhrase: 'na Bledu', forPhrase: 'Bled' },
  { name: 'Škofja Loka', slug: 'skofja-loka', region: 'Gorenjska', lat: 46.1655, lon: 14.3063, inPhrase: 'v Škofji Loki', forPhrase: 'Škofjo Loko' },
  { name: 'Jesenice', slug: 'jesenice', region: 'Gorenjska', lat: 46.4306, lon: 14.0669, inPhrase: 'na Jesenicah', forPhrase: 'Jesenice' },
  { name: 'Radovljica', slug: 'radovljica', region: 'Gorenjska', lat: 46.3444, lon: 14.1744, inPhrase: 'v Radovljici', forPhrase: 'Radovljico' },
  { name: 'Tržič', slug: 'trzic', region: 'Gorenjska', lat: 46.3636, lon: 14.3089, inPhrase: 'v Tržiču', forPhrase: 'Tržič' },
  { name: 'Kranjska Gora', slug: 'kranjska-gora', region: 'Gorenjska', lat: 46.4845, lon: 13.7857, inPhrase: 'v Kranjski Gori', forPhrase: 'Kranjsko Goro' },
  { name: 'Bohinjska Bistrica', slug: 'bohinjska-bistrica', region: 'Gorenjska', lat: 46.2722, lon: 13.9539, inPhrase: 'v Bohinjski Bistrici', forPhrase: 'Bohinjsko Bistrico' },
  { name: 'Bohinj', slug: 'bohinj', region: 'Gorenjska', lat: 46.2833, lon: 13.8667, inPhrase: 'v Bohinju', forPhrase: 'Bohinj' },
  { name: 'Cerklje na Gorenjskem', slug: 'cerklje-na-gorenjskem', region: 'Gorenjska', lat: 46.2542, lon: 14.4886, inPhrase: 'v Cerkljah na Gorenjskem', forPhrase: 'Cerklje na Gorenjskem' },
  { name: 'Šenčur', slug: 'sencur', region: 'Gorenjska', lat: 46.2456, lon: 14.4197, inPhrase: 'v Šenčurju', forPhrase: 'Šenčur' },
  { name: 'Naklo', slug: 'naklo', region: 'Gorenjska', lat: 46.2719, lon: 14.3153, inPhrase: 'v Naklem', forPhrase: 'Naklo' },
  { name: 'Preddvor', slug: 'preddvor', region: 'Gorenjska', lat: 46.3025, lon: 14.4214, inPhrase: 'v Preddvoru', forPhrase: 'Preddvor' },
  { name: 'Železniki', slug: 'zelezniki', region: 'Gorenjska', lat: 46.2256, lon: 14.1694, inPhrase: 'v Železnikih', forPhrase: 'Železnike' },
  { name: 'Žiri', slug: 'ziri', region: 'Gorenjska', lat: 46.0469, lon: 14.1075, inPhrase: 'v Žireh', forPhrase: 'Žiri' },
  { name: 'Gorenja vas', slug: 'gorenja-vas', region: 'Gorenjska', lat: 46.1069, lon: 14.1450, inPhrase: 'v Gorenji vasi', forPhrase: 'Gorenjo vas' },
  { name: 'Gorje', slug: 'gorje', region: 'Gorenjska', lat: 46.3806, lon: 14.0694, inPhrase: 'v Gorjah', forPhrase: 'Gorje' },
  { name: 'Žirovnica', slug: 'zirovnica', region: 'Gorenjska', lat: 46.4047, lon: 14.1400, inPhrase: 'v Žirovnici', forPhrase: 'Žirovnico' },
  { name: 'Lesce', slug: 'lesce', region: 'Gorenjska', lat: 46.3611, lon: 14.1569, inPhrase: 'v Lescah', forPhrase: 'Lesce' },
  { name: 'Mojstrana', slug: 'mojstrana', region: 'Gorenjska', lat: 46.4614, lon: 13.9403, inPhrase: 'v Mojstrani', forPhrase: 'Mojstrano' },
  { name: 'Jezersko', slug: 'jezersko', region: 'Gorenjska', lat: 46.3944, lon: 14.5067, inPhrase: 'na Jezerskem', forPhrase: 'Jezersko' },

  // --- Obalno-kraška ---
  { name: 'Koper', slug: 'koper', region: 'Obalno-kraška', lat: 45.5481, lon: 13.7302, inPhrase: 'v Kopru', forPhrase: 'Koper' },
  { name: 'Portorož', slug: 'portoroz', region: 'Obalno-kraška', lat: 45.5143, lon: 13.5921, inPhrase: 'v Portorožu', forPhrase: 'Portorož' },
  { name: 'Piran', slug: 'piran', region: 'Obalno-kraška', lat: 45.5283, lon: 13.5681, inPhrase: 'v Piranu', forPhrase: 'Piran' },
  { name: 'Izola', slug: 'izola', region: 'Obalno-kraška', lat: 45.5369, lon: 13.6619, inPhrase: 'v Izoli', forPhrase: 'Izolo' },
  { name: 'Ankaran', slug: 'ankaran', region: 'Obalno-kraška', lat: 45.5789, lon: 13.7378, inPhrase: 'v Ankaranu', forPhrase: 'Ankaran' },
  { name: 'Sežana', slug: 'sezana', region: 'Obalno-kraška', lat: 45.7092, lon: 13.8733, inPhrase: 'v Sežani', forPhrase: 'Sežano' },
  { name: 'Divača', slug: 'divaca', region: 'Obalno-kraška', lat: 45.6819, lon: 13.9681, inPhrase: 'v Divači', forPhrase: 'Divačo' },
  { name: 'Hrpelje - Kozina', slug: 'hrpelje-kozina', region: 'Obalno-kraška', lat: 45.6094, lon: 13.9467, inPhrase: 'v Hrpeljah - Kozini', forPhrase: 'Hrpelje - Kozino' },
  { name: 'Komen', slug: 'komen', region: 'Obalno-kraška', lat: 45.8153, lon: 13.7483, inPhrase: 'v Komnu', forPhrase: 'Komen' },
  { name: 'Lucija', slug: 'lucija', region: 'Obalno-kraška', lat: 45.5044, lon: 13.6033, inPhrase: 'v Luciji', forPhrase: 'Lucijo' },
  { name: 'Strunjan', slug: 'strunjan', region: 'Obalno-kraška', lat: 45.5289, lon: 13.6042, inPhrase: 'v Strunjanu', forPhrase: 'Strunjan' },

  // --- Goriška ---
  { name: 'Nova Gorica', slug: 'nova-gorica', region: 'Goriška', lat: 45.9553, lon: 13.6493, inPhrase: 'v Novi Gorici', forPhrase: 'Novo Gorico' },
  { name: 'Ajdovščina', slug: 'ajdovscina', region: 'Goriška', lat: 45.8860, lon: 13.9095, inPhrase: 'v Ajdovščini', forPhrase: 'Ajdovščino' },
  { name: 'Bovec', slug: 'bovec', region: 'Goriška', lat: 46.3381, lon: 13.5524, inPhrase: 'v Bovcu', forPhrase: 'Bovec' },
  { name: 'Tolmin', slug: 'tolmin', region: 'Goriška', lat: 46.1830, lon: 13.7332, inPhrase: 'v Tolminu', forPhrase: 'Tolmin' },
  { name: 'Kobarid', slug: 'kobarid', region: 'Goriška', lat: 46.2475, lon: 13.5792, inPhrase: 'v Kobaridu', forPhrase: 'Kobarid' },
  { name: 'Idrija', slug: 'idrija', region: 'Goriška', lat: 46.0028, lon: 14.0306, inPhrase: 'v Idriji', forPhrase: 'Idrijo' },
  { name: 'Cerkno', slug: 'cerkno', region: 'Goriška', lat: 46.1289, lon: 13.9886, inPhrase: 'v Cerknem', forPhrase: 'Cerkno' },
  { name: 'Vipava', slug: 'vipava', region: 'Goriška', lat: 45.8469, lon: 13.9631, inPhrase: 'v Vipavi', forPhrase: 'Vipavo' },
  { name: 'Šempeter pri Gorici', slug: 'sempeter-pri-gorici', region: 'Goriška', lat: 45.9278, lon: 13.6411, inPhrase: 'v Šempetru pri Gorici', forPhrase: 'Šempeter pri Gorici' },
  { name: 'Kanal ob Soči', slug: 'kanal-ob-soci', region: 'Goriška', lat: 46.0886, lon: 13.6350, inPhrase: 'v Kanalu ob Soči', forPhrase: 'Kanal ob Soči' },
  { name: 'Brda (Dobrovo)', slug: 'brda-dobrovo', region: 'Goriška', lat: 45.9967, lon: 13.5267, inPhrase: 'v Goriških brdih', forPhrase: 'Goriška brda' },
  { name: 'Miren', slug: 'miren', region: 'Goriška', lat: 45.8956, lon: 13.6075, inPhrase: 'v Mirnu', forPhrase: 'Miren' },
  { name: 'Renče', slug: 'rence', region: 'Goriška', lat: 45.8903, lon: 13.6689, inPhrase: 'v Renčah', forPhrase: 'Renče' },
  { name: 'Solkan', slug: 'solkan', region: 'Goriška', lat: 45.9708, lon: 13.6500, inPhrase: 'v Solkanu', forPhrase: 'Solkan' },
  { name: 'Most na Soči', slug: 'most-na-soci', region: 'Goriška', lat: 46.1539, lon: 13.7422, inPhrase: 'na Mostu na Soči', forPhrase: 'Most na Soči' },

  // --- Jugovzhodna Slovenija ---
  { name: 'Novo Mesto', slug: 'novo-mesto', region: 'Jugovzhodna', lat: 45.8039, lon: 15.1689, inPhrase: 'v Novem Mestu', forPhrase: 'Novo Mesto' },
  { name: 'Kočevje', slug: 'kocevje', region: 'Jugovzhodna', lat: 45.6433, lon: 14.8633, inPhrase: 'v Kočevju', forPhrase: 'Kočevje' },
  { name: 'Črnomelj', slug: 'crnomelj', region: 'Jugovzhodna', lat: 45.5711, lon: 15.1889, inPhrase: 'v Črnomlju', forPhrase: 'Črnomelj' },
  { name: 'Metlika', slug: 'metlika', region: 'Jugovzhodna', lat: 45.6472, lon: 15.3142, inPhrase: 'v Metliki', forPhrase: 'Metliko' },
  { name: 'Trebnje', slug: 'trebnje', region: 'Jugovzhodna', lat: 45.9042, lon: 15.0219, inPhrase: 'v Trebnjem', forPhrase: 'Trebnje' },
  { name: 'Ribnica', slug: 'ribnica', region: 'Jugovzhodna', lat: 45.7389, lon: 14.7278, inPhrase: 'v Ribnici', forPhrase: 'Ribnico' },
  { name: 'Semič', slug: 'semic', region: 'Jugovzhodna', lat: 45.6522, lon: 15.1819, inPhrase: 'v Semiču', forPhrase: 'Semič' },
  { name: 'Šentjernej', slug: 'sentjernej', region: 'Jugovzhodna', lat: 45.8400, lon: 15.3378, inPhrase: 'v Šentjerneju', forPhrase: 'Šentjernej' },
  { name: 'Dolenjske Toplice', slug: 'dolenjske-toplice', region: 'Jugovzhodna', lat: 45.7564, lon: 15.0589, inPhrase: 'v Dolenjskih Toplicah', forPhrase: 'Dolenjske Toplice' },
  { name: 'Šmarješke Toplice', slug: 'smarjeske-toplice', region: 'Jugovzhodna', lat: 45.8689, lon: 15.2225, inPhrase: 'v Šmarjeških Toplicah', forPhrase: 'Šmarješke Toplice' },
  { name: 'Žužemberk', slug: 'zuzemberk', region: 'Jugovzhodna', lat: 45.8339, lon: 14.9292, inPhrase: 'v Žužemberku', forPhrase: 'Žužemberk' },
  { name: 'Mirna', slug: 'mirna', region: 'Jugovzhodna', lat: 45.9506, lon: 15.0631, inPhrase: 'na Mirni', forPhrase: 'Mirno' },
  { name: 'Mokronog', slug: 'mokronog', region: 'Jugovzhodna', lat: 45.9417, lon: 15.1450, inPhrase: 'v Mokronogu', forPhrase: 'Mokronog' },
  { name: 'Škocjan', slug: 'skocjan', region: 'Jugovzhodna', lat: 45.9067, lon: 15.2917, inPhrase: 'v Škocjanu', forPhrase: 'Škocjan' },
  { name: 'Sodražica', slug: 'sodrazica', region: 'Jugovzhodna', lat: 45.7606, lon: 14.6361, inPhrase: 'v Sodražici', forPhrase: 'Sodražico' },
  { name: 'Loški Potok', slug: 'loski-potok', region: 'Jugovzhodna', lat: 45.6989, lon: 14.6214, inPhrase: 'v Loškem Potoku', forPhrase: 'Loški Potok' },
  { name: 'Straža', slug: 'straza', region: 'Jugovzhodna', lat: 45.7811, lon: 15.0750, inPhrase: 'v Straži', forPhrase: 'Stražo' },
  { name: 'Otočec', slug: 'otocec', region: 'Jugovzhodna', lat: 45.8386, lon: 15.2356, inPhrase: 'na Otočcu', forPhrase: 'Otočec' },
  { name: 'Kostel', slug: 'kostel', region: 'Jugovzhodna', lat: 45.5089, lon: 14.9106, inPhrase: 'v Kostelu', forPhrase: 'Kostel' },

  // --- Posavska ---
  { name: 'Krško', slug: 'krsko', region: 'Posavska', lat: 45.9592, lon: 15.4917, inPhrase: 'v Krškem', forPhrase: 'Krško' },
  { name: 'Brežice', slug: 'brezice', region: 'Posavska', lat: 45.9044, lon: 15.5922, inPhrase: 'v Brežicah', forPhrase: 'Brežice' },
  { name: 'Sevnica', slug: 'sevnica', region: 'Posavska', lat: 46.0083, lon: 15.3156, inPhrase: 'v Sevnici', forPhrase: 'Sevnico' },
  { name: 'Kostanjevica na Krki', slug: 'kostanjevica-na-krki', region: 'Posavska', lat: 45.8461, lon: 15.4222, inPhrase: 'v Kostanjevici na Krki', forPhrase: 'Kostanjevico na Krki' },
  { name: 'Bistrica ob Sotli', slug: 'bistrica-ob-sotli', region: 'Posavska', lat: 46.0589, lon: 15.6642, inPhrase: 'v Bistrici ob Sotli', forPhrase: 'Bistrico ob Sotli' },
  { name: 'Terme Čatež', slug: 'terme-catez', region: 'Posavska', lat: 45.8894, lon: 15.6056, inPhrase: 'v Termah Čatež', forPhrase: 'Terme Čatež' },
  { name: 'Leskovec pri Krškem', slug: 'leskovec-pri-krskem', region: 'Posavska', lat: 45.9369, lon: 15.4744, inPhrase: 'v Leskovcu pri Krškem', forPhrase: 'Leskovec pri Krškem' },
  { name: 'Senovo', slug: 'senovo', region: 'Posavska', lat: 46.0236, lon: 15.4783, inPhrase: 'na Senovem', forPhrase: 'Senovo' },

  // --- Koroška ---
  { name: 'Slovenj Gradec', slug: 'slovenj-gradec', region: 'Koroška', lat: 46.5103, lon: 15.0806, inPhrase: 'v Slovenj Gradcu', forPhrase: 'Slovenj Gradec' },
  { name: 'Ravne na Koroškem', slug: 'ravne-na-koroskem', region: 'Koroška', lat: 46.5431, lon: 14.9692, inPhrase: 'na Ravnah na Koroškem', forPhrase: 'Ravne na Koroškem' },
  { name: 'Dravograd', slug: 'dravograd', region: 'Koroška', lat: 46.5881, lon: 15.0192, inPhrase: 'v Dravogradu', forPhrase: 'Dravograd' },
  { name: 'Radlje ob Dravi', slug: 'radlje-ob-dravi', region: 'Koroška', lat: 46.6142, lon: 15.2264, inPhrase: 'v Radljah ob Dravi', forPhrase: 'Radlje ob Dravi' },
  { name: 'Mežica', slug: 'mezica', region: 'Koroška', lat: 46.5214, lon: 14.8544, inPhrase: 'v Mežici', forPhrase: 'Mežico' },
  { name: 'Prevalje', slug: 'prevalje', region: 'Koroška', lat: 46.5469, lon: 14.9208, inPhrase: 'na Prevaljah', forPhrase: 'Prevalje' },
  { name: 'Črna na Koroškem', slug: 'crna-na-koroskem', region: 'Koroška', lat: 46.4706, lon: 14.8503, inPhrase: 'v Črni na Koroškem', forPhrase: 'Črno na Koroškem' },
  { name: 'Mislinja', slug: 'mislinja', region: 'Koroška', lat: 46.4425, lon: 15.1972, inPhrase: 'v Mislinji', forPhrase: 'Mislinjo' },
  { name: 'Muta', slug: 'muta', region: 'Koroška', lat: 46.6114, lon: 15.1661, inPhrase: 'na Muti', forPhrase: 'Muto' },
  { name: 'Vuzenica', slug: 'vuzenica', region: 'Koroška', lat: 46.5964, lon: 15.1672, inPhrase: 'v Vuzenici', forPhrase: 'Vuzenico' },
  { name: 'Podvelka', slug: 'podvelka', region: 'Koroška', lat: 46.5872, lon: 15.3289, inPhrase: 'v Podvelki', forPhrase: 'Podvelko' },
  { name: 'Ribnica na Pohorju', slug: 'ribnica-na-pohorju', region: 'Koroška', lat: 46.5364, lon: 15.2744, inPhrase: 'v Ribnici na Pohorju', forPhrase: 'Ribnico na Pohorju' },

  // --- Zasavska ---
  { name: 'Trbovlje', slug: 'trbovlje', region: 'Zasavska', lat: 46.1550, lon: 15.0533, inPhrase: 'v Trbovljah', forPhrase: 'Trbovlje' },
  { name: 'Zagorje ob Savi', slug: 'zagorje-ob-savi', region: 'Zasavska', lat: 46.1319, lon: 14.9969, inPhrase: 'v Zagorju ob Savi', forPhrase: 'Zagorje ob Savi' },
  { name: 'Hrastnik', slug: 'hrastnik', region: 'Zasavska', lat: 46.1461, lon: 15.0814, inPhrase: 'v Hrastniku', forPhrase: 'Hrastnik' },
  { name: 'Izlake', slug: 'izlake', region: 'Zasavska', lat: 46.1497, lon: 14.8964, inPhrase: 'na Izlakah', forPhrase: 'Izlake' },

  // --- Primorsko-notranjska ---
  { name: 'Postojna', slug: 'postojna', region: 'Primorsko-notranjska', lat: 45.7744, lon: 14.2153, inPhrase: 'v Postojni', forPhrase: 'Postojno' },
  { name: 'Cerknica', slug: 'cerknica', region: 'Primorsko-notranjska', lat: 45.7931, lon: 14.3625, inPhrase: 'v Cerknici', forPhrase: 'Cerknico' },
  { name: 'Ilirska Bistrica', slug: 'ilirska-bistrica', region: 'Primorsko-notranjska', lat: 45.5669, lon: 14.2456, inPhrase: 'v Ilirski Bistrici', forPhrase: 'Ilirsko Bistrico' },
  { name: 'Pivka', slug: 'pivka', region: 'Primorsko-notranjska', lat: 45.6828, lon: 14.1967, inPhrase: 'v Pivki', forPhrase: 'Pivko' },
  { name: 'Loška dolina (Stari trg)', slug: 'stari-trg-pri-lozu', region: 'Primorsko-notranjska', lat: 45.7144, lon: 14.4694, inPhrase: 'v Loški dolini', forPhrase: 'Loško dolino' },
  { name: 'Bloke', slug: 'bloke', region: 'Primorsko-notranjska', lat: 45.7742, lon: 14.5067, inPhrase: 'na Blokah', forPhrase: 'Bloke' },
  { name: 'Rakek', slug: 'rakek', region: 'Primorsko-notranjska', lat: 45.8147, lon: 14.3106, inPhrase: 'na Rakeku', forPhrase: 'Rakek' },
];

export function findWeatherCityBySlug(slug?: string | null): SlovenianCityWeatherConfig | undefined {
  if (!slug) return undefined;
  const clean = slugify(slug);
  if (!clean) return undefined;
  return SLOVENIAN_WEATHER_CITIES.find(
    (c) => c.slug === clean || slugify(c.name) === clean
  );
}

export function getWeatherCitySlug(city: Pick<SlovenianCityWeatherConfig, 'name'> & { slug?: string }): string {
  return city.slug || slugify(city.name);
}

export function getWeatherCitiesByRegion(): Array<{ region: string; cities: SlovenianCityWeatherConfig[] }> {
  const map = new Map<string, SlovenianCityWeatherConfig[]>();
  for (const city of SLOVENIAN_WEATHER_CITIES) {
    const existing = map.get(city.region);
    if (existing) {
      existing.push(city);
    } else {
      map.set(city.region, [city]);
    }
  }
  return Array.from(map.entries()).map(([region, cities]) => ({
    region,
    cities: [...cities].sort((a, b) => a.name.localeCompare(b.name, 'sl')),
  }));
}
