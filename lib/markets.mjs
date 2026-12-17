// Markets: the country a shopper is in decides which shops are searched, which currency
// prices are in, and where the shop must deliver. The UK is the home market, with its
// hand-checked shop list; every other country uses an open web search limited to shops
// that sell in that country's currency and deliver there.

export const HOME = 'GB';

// Currency by country (ISO 3166 -> ISO 4217). Countries not listed use US dollars.
const EUR = 'AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK AD MC SM VA ME XK';
const CURRENCY = {
  GB: 'GBP', IM: 'GBP', JE: 'GBP', GG: 'GBP', US: 'USD', CA: 'CAD', AU: 'AUD', NZ: 'NZD',
  CH: 'CHF', LI: 'CHF', NO: 'NOK', SE: 'SEK', DK: 'DKK', IS: 'ISK', PL: 'PLN', CZ: 'CZK',
  HU: 'HUF', RO: 'RON', BG: 'BGN', TR: 'TRY', IL: 'ILS', AE: 'AED', SA: 'SAR', QA: 'QAR',
  KW: 'KWD', BH: 'BHD', OM: 'OMR', EG: 'EGP', ZA: 'ZAR', NG: 'NGN', KE: 'KES', GH: 'GHS',
  MA: 'MAD', IN: 'INR', PK: 'PKR', BD: 'BDT', LK: 'LKR', SG: 'SGD', MY: 'MYR', TH: 'THB',
  ID: 'IDR', PH: 'PHP', VN: 'VND', HK: 'HKD', TW: 'TWD', JP: 'JPY', KR: 'KRW', CN: 'CNY',
  MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', UA: 'UAH', RS: 'RSD',
};
for (const c of EUR.split(' ')) CURRENCY[c] = 'EUR';

// Currencies whose prices have no pence (no decimal part).
const NO_DECIMALS = new Set(['JPY', 'KRW', 'VND', 'IDR', 'CLP', 'HUF', 'ISK', 'COP', 'TWD']);

// Big shops worth naming in the search instruction, per country (examples only).
const EXAMPLES = {
  GB: 'Amazon UK, Argos, Currys, John Lewis, AO, Very, Tesco, Boots',
  IE: 'Amazon, Harvey Norman, Currys Ireland, Power City, Boots Ireland',
  US: 'Amazon, Walmart, Target, Best Buy, Costco, Home Depot, Macy\'s',
  CA: 'Amazon.ca, Best Buy Canada, Walmart Canada, Canadian Tire, Costco Canada',
  AU: 'Amazon Australia, JB Hi-Fi, Harvey Norman, The Good Guys, Big W, Kmart',
  NZ: 'Noel Leeming, JB Hi-Fi NZ, Harvey Norman NZ, The Warehouse, PB Tech',
  DE: 'Amazon.de, MediaMarkt, Otto, Galaxus',
  FR: 'Amazon.fr, Fnac, Darty, Boulanger, Cdiscount',
  ES: 'Amazon.es, El Corte Inglés, MediaMarkt, PcComponentes, Fnac',
  IT: 'Amazon.it, MediaWorld, Unieuro, Euronics',
  NL: 'Bol.com, Coolblue, MediaMarkt, Amazon.nl',
  IN: 'Amazon.in, Flipkart, Croma, Reliance Digital, Tata CLiQ',
};

const names = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();

export function validCountry(code) {
  const c = String(code || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(c) || ['XX', 'T1', 'EU', 'AP', 'ZZ', 'A1', 'A2', 'O1'].includes(c)) return null;
  if (names) { try { const n = names.of(c); if (!n || n === c || /unknown/i.test(n)) return null; } catch { return null; } }
  return c;
}

export function marketFor(code) {
  const country = validCountry(code) || HOME;
  const currency = CURRENCY[country] || 'USD';
  const name = (names && names.of(country)) || country;
  return {
    country,
    name: country === 'GB' ? 'the UK' : country === 'US' ? 'the US' : country === 'NL' ? 'the Netherlands' : name,
    label: name,
    currency,
    decimals: NO_DECIMALS.has(currency) ? 0 : 2,
    home: country === HOME,
    examples: EXAMPLES[country] || '',
  };
}

// The money words a shop might print for this currency, for reading prices.
export function currencyMarks(currency) {
  const m = { GBP: ['£', 'GBP'], EUR: ['€', 'EUR'], USD: ['$', 'US$', 'USD'], CAD: ['$', 'C$', 'CA$', 'CAD'], AUD: ['$', 'A$', 'AU$', 'AUD'], NZD: ['$', 'NZ$', 'NZD'],
    JPY: ['¥', '￥', 'JPY', '円'], CNY: ['¥', '￥', 'CNY', 'RMB', '元'], INR: ['₹', 'Rs', 'Rs.', 'INR'], KRW: ['₩', 'KRW', '원'], CHF: ['CHF', 'Fr.', 'SFr.'],
    SEK: ['kr', 'SEK'], NOK: ['kr', 'NOK'], DKK: ['kr', 'kr.', 'DKK'], ISK: ['kr', 'ISK'], PLN: ['zł', 'PLN'], CZK: ['Kč', 'CZK'], HUF: ['Ft', 'HUF'],
    ZAR: ['R', 'ZAR'], BRL: ['R$', 'BRL'], MXN: ['$', 'MX$', 'MXN'], SGD: ['$', 'S$', 'SGD'], HKD: ['$', 'HK$', 'HKD'], AED: ['AED', 'د.إ'],
    TRY: ['₺', 'TL', 'TRY'], ILS: ['₪', 'ILS'], PHP: ['₱', 'PHP'], THB: ['฿', 'THB'], MYR: ['RM', 'MYR'], IDR: ['Rp', 'IDR'], VND: ['₫', 'VND'], NGN: ['₦', 'NGN'], UAH: ['₴', 'UAH'] };
  return m[currency] || [currency];
}
