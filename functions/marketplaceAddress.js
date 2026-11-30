const REGION_CITIES = {
  'Tanger-Tétouan-Al Hoceïma': ['Tanger', 'Tétouan', 'Al Hoceïma', 'Fnideq', 'Martil', 'Mdiq', 'Ksar El Kébir', 'Larache'],
  "L'Oriental": ['Oujda', 'Nador', 'Berkane', 'Al Hoceima', 'Taourirt', 'Jerada', 'Farkhana'],
  'Fès-Meknès': ['Fès', 'Meknès', 'Taza', 'Ifrane', 'Sefrou', 'Moulay Yaacoub', 'El Hajeb'],
  'Rabat-Salé-Kénitra': ['Rabat', 'Salé', 'Kénitra', 'Skhirate', 'Témara', 'Khémisset', 'Sidi Slimane', 'Sidi Kacem'],
  'Béni Mellal-Khénifra': ['Béni Mellal', 'Khénifra', 'Khouribga', 'Fquih Ben Salah', 'Azilal', 'Demnate'],
  'Casablanca-Settat': ['Casablanca', 'Mohammedia', 'El Jadida', 'Settat', 'Berrechid', 'Beni Mellal'],
  'Marrakech-Safi': ['Marrakech', 'Safi', 'Essaouira', 'El Jadida', 'Chichaoua'],
  'Drâa-Tafilalet': ['Ouarzazate', 'Errachidia', 'Zagora', 'Tinghir', 'Boumalne Dadès'],
  'Souss-Massa': ['Agadir', 'Inezgane', 'Tiznit', 'Guelmim', 'Taroudant', 'Chtouka Aït Baha', 'Tata'],
  'Guelmim-Oued Noun': ['Guelmim', 'Tan-Tan'],
  'Laâyoune-Sakia El Hamra': ['Laâyoune', 'Dakhla', 'Boujdour', 'Smara'],
  'Dakhla-Oued Ed-Dahab': ['Dakhla', 'Oued Ed-Dahab', 'Aousserd'],
};

const normalizeText = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase();

const getLocationFields = (service) => {
  const location = String(
    service.locationName || service.address || service.location || service.city || '',
  ).trim();
  const city = String(service.city || location.split(',')[0] || '').trim();
  const region = service.region || Object.entries(REGION_CITIES).find(([name, cities]) =>
    normalizeText(name) === normalizeText(location) ||
    cities.some((candidate) => normalizeText(candidate) === normalizeText(city)),
  )?.[0] || '';

  return { city, region, location };
};

module.exports = { getLocationFields, normalizeText };
