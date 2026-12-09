const rowLimit = 10000;
const money = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const string = (value) => String(value ?? '').trim();
const normalized = (value) => string(value).normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g, 'е').replace(/\s+/gu, ' ');
const titleKey = (item) => JSON.stringify([normalized(item.category), normalized(item.title)]);
const randomId = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const aliases = {
  title: ['название', 'название услуги', 'услуга', 'title', 'service'],
  category: ['категория', 'группа', 'category'],
  id: ['id', 'id услуги', 'идентификатор'],
  description: ['описание', 'description'],
  price: ['цена', 'стоимость', 'price'],
  min: ['цена от', 'стоимость от'],
  max: ['цена до', 'стоимость до'],
  duration: ['длительность', 'длительность, сек', 'длительность (сек)'],
  minutes: ['длительность, мин', 'длительность (мин)', 'продолжительность, мин', 'duration'],
};

function byHeader(row) {
  const values = row.map(normalized);
  return Object.fromEntries(Object.entries(aliases).map(([field, names]) => [
    field, values.findIndex((value) => names.includes(value)),
  ]));
}

function numeric(value, field, location) {
  const canonical = string(value).replace(/[\s₽]/gu, '').replace(',', '.');
  if (!canonical) return 0;
  if (!/^\d+(?:\.\d+)?$/.test(canonical) || Number(canonical) > 1e9) {
    throw new Error(`${location}: проверьте поле «${field}».`);
  }
  return Number(canonical);
}

function priceLabel(item) {
  if (!item.high) return 'По запросу';
  const low = money.format(item.low);
  if (item.openPrice) return `от ${low} ₽`;
  return item.low === item.high ? `${low} ₽` : `${low}–${money.format(item.high)} ₽`;
}

function durationLabel(item) {
  if (!item.longest) return '';
  const low = Math.ceil(item.shortest);
  const high = Math.ceil(item.longest);
  return low === high ? `${low} мин` : `${low}–${high} мин`;
}

export async function readServiceFile(bytes, filename) {
  const { read, utils } = await import('./vendor/xlsx.mjs');
  let workbook;
  try {
    let source = bytes;
    if (/\.csv$/i.test(filename)) {
      try {
        source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        source = new TextDecoder('windows-1251').decode(bytes);
      }
    }
    workbook = read(source, { type: typeof source === 'string' ? 'string' : 'array', raw: true, dense: true, sheetRows: rowLimit + 1 });
  } catch {
    throw new Error('Не удалось прочитать файл. Выберите таблицу XLS, XLSX или CSV.');
  }
  const groups = new Map();
  if (workbook.SheetNames.length > 20) throw new Error('В файле должно быть не более 20 листов.');
  let totalRows = 0;
  let records = 0;
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet?.['!ref']) continue;
    const range = utils.decode_range(sheet['!ref']);
    if (range.e.c - range.s.c >= 100) throw new Error(`Лист «${name}» содержит больше 100 столбцов.`);
    const rows = utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: true });
    totalRows += rows.length;
    if (totalRows > rowLimit) throw new Error(`В файле должно быть не более ${rowLimit} строк.`);
    const header = rows.findIndex((row) => {
      const fields = byHeader(row);
      return fields.title >= 0 && fields.category >= 0;
    });
    if (header === -1) continue;
    const columns = byHeader(rows[header]);
    for (let i = header + 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row.some(value => string(value))) continue;
      const location = `Лист «${name}», строка ${i + 1}`;
      const title = string(row[columns.title]);
      const category = string(row[columns.category]);
      const sourceId = string(row[columns.id]);
      const description = string(row[columns.description]);
      if (!title || !category || title.length > 250 || category.length > 250 || description.length > 4000) {
        throw new Error(`${location}: проверьте название, категорию и описание.`);
      }
      if (sourceId && !/^\d{1,32}$/.test(sourceId)) throw new Error(`${location}: ID должен содержать только цифры.`);
      const simplePrice = columns.min === -1 && columns.price !== -1;
      const low = numeric(row[simplePrice ? columns.price : columns.min], 'Цена от', location);
      const high = simplePrice ? low : numeric(row[columns.max], 'Цена до', location);
      if (low && high && high < low) throw new Error(`${location}: цена «до» меньше цены «от».`);
      const minutes = columns.minutes >= 0
        ? numeric(row[columns.minutes], 'Длительность, мин', location)
        : numeric(row[columns.duration], 'Длительность', location) / 60;
      const data = { sourceId, title, category, description };
      const key = sourceId ? `id:${sourceId}` : titleKey(data);
      const item = groups.get(key) ?? { ...data, low: Infinity, high: 0, shortest: Infinity, longest: 0, openPrice: false };
      if (titleKey(item) !== titleKey(data)) throw new Error(`${location}: у одного ID разные названия или категории.`);
      item.description ||= description;
      item.low = Math.min(item.low, low || high || Infinity);
      item.high = Math.max(item.high, low, high);
      item.openPrice ||= low > 0 && high === 0;
      item.shortest = Math.min(item.shortest, minutes || Infinity);
      item.longest = Math.max(item.longest, minutes);
      groups.set(key, item);
      records++;
    }
  }
  if (!groups.size) throw new Error('В таблице нужны столбцы «Категория» и «Название» и хотя бы одна услуга.');
  if (groups.size > 2000) throw new Error('За один раз можно загрузить до 2000 услуг.');
  return {
    duplicates: records - groups.size,
    services: [...groups.values()].map(item => ({
      slug: item.sourceId ? `service-${item.sourceId}` : `service-${randomId()}`,
      sourceId: item.sourceId,
      title: item.title,
      category: item.category,
      description: item.description,
      price: priceLabel(item),
      duration: durationLabel(item),
      visible: true,
      blocks: [],
    })),
  };
}

export function newServices(incoming, existing) {
  const ids = new Set(existing.map(item => item.sourceId).filter(Boolean));
  const slugs = new Set(existing.map(item => item.slug));
  const titles = new Set(existing.map(titleKey));
  const titlesWithoutId = new Set(existing.filter(item => !item.sourceId).map(titleKey));
  return incoming.filter(item => {
    const title = titleKey(item);
    if (slugs.has(item.slug) || ids.has(item.sourceId) ||
        (item.sourceId ? titlesWithoutId : titles).has(title)) return false;
    titles.add(title);
    if (item.sourceId) ids.add(item.sourceId);
    else titlesWithoutId.add(title);
    return true;
  });
}

export function isExistingService(item, existing) {
  const ids = new Set(existing.map((service) => service.sourceId).filter(Boolean));
  const slugs = new Set(existing.map((service) => service.slug));
  const titles = new Set(existing.map(titleKey));
  const titlesWithoutId = new Set(existing.filter((service) => !service.sourceId).map(titleKey));
  return slugs.has(item.slug) || ids.has(item.sourceId)
    || (item.sourceId ? titlesWithoutId : titles).has(titleKey(item));
}
