import { blockTypes, siteFields, footerFields, bookingFields, navFields, pageFields, serviceFields, maxServices } from '../public/editor-schema.js';
import studioServices from './studio-services.json' with { type: 'json' };

export class InputError extends Error {}

const invalid = (message) => { throw new InputError(message); };
const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reserved = new Set(['admin', 'api', 'booking', 'fonts', 'media', 'uploads']);
const clinicReplacements = [
  ['СТУДИЯ КОСМЕТОЛОГИИ', 'КЛИНИКА КОСМЕТОЛОГИИ'],
  ['Студия косметологии', 'Клиника косметологии'],
  ['студия косметологии', 'клиника косметологии'],
  ['УСЛУГИ СТУДИИ', 'УСЛУГИ КЛИНИКИ'],
  ['Услуги студии', 'Услуги клиники'],
  ['услуги студии', 'услуги клиники'],
  ['О СТУДИИ', 'О КЛИНИКЕ'],
  ['О Студии', 'О Клинике'],
  ['О студии', 'О клинике'],
  ['о студии', 'о клинике'],
  ['студии Luméa', 'клиники Luméa'],
  ['Администратор студии', 'Администратор клиники'],
  ['администратор студии', 'администратор клиники'],
  ['из настроек студии', 'из настроек клиники'],
  ['СТУДИИ', 'КЛИНИКИ'],
  ['Студии', 'Клиники'],
  ['студии', 'клиники'],
  ['СТУДИЮ', 'КЛИНИКУ'],
  ['Студию', 'Клинику'],
  ['студию', 'клинику'],
  ['СТУДИЯ', 'КЛИНИКА'],
  ['Студия', 'Клиника'],
  ['студия', 'клиника'],
];

const clinicText = (value) => clinicReplacements.reduce((result, [from, to]) => result.replaceAll(from, to), value);

export function withClinicCopy(content) {
  const replace = (value) => {
    if (typeof value === 'string') return clinicText(value);
    if (Array.isArray(value)) return value.map(replace);
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replace(item)]));
    return value;
  };
  return replace(content);
}

export function href(value, mode = 'link') {
  if (typeof value !== 'string' || /[\s\\\u0000-\u001F\u007F]/u.test(value)) return '';
  if (mode === 'external' && !/^https:\/\//i.test(value)) return '';
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  if (mode === 'link' && value.startsWith('#')) return value;
  try {
    const url = new URL(value);
    const allowed = mode === 'link' ? ['https:', 'http:', 'tel:', 'mailto:'] : ['https:'];
    return allowed.includes(url.protocol) ? value : '';
  } catch {
    return '';
  }
}

function fields(input, schema) {
  if (!isObject(input)) invalid('Неверный формат данных.');
  return Object.fromEntries(schema.map(({ key, title, type, options, defaultValue = '' }) => {
    const raw = input[key] ?? defaultValue;
    const max = type === 'textarea' ? 4000 : type === 'text' ? 250 : 1500;
    if (typeof raw !== 'string' || raw.length > max) invalid(`Проверьте поле «${title}».`);
    const value = raw.trim();
    if (options && !Object.hasOwn(options, value)) invalid(`Проверьте поле «${title}».`);
    if (value && ['link', 'image', 'video', 'external'].includes(type) && !href(value, type)) {
      invalid(`Проверьте адрес в поле «${title}».`);
    }
    return [key, value];
  }));
}

function list(value, max, parse) {
  if (!Array.isArray(value) || value.length > max) invalid(`Допустимо до ${max} элементов в списке.`);
  return value.map(parse);
}

function unique(items, key, message) {
  if (new Set(items.map((item) => item[key])).size !== items.length) invalid(message);
  return items;
}

function links(input) {
  return list(input, 24, (item) => {
    const value = fields(item, navFields);
    if ((!value.title || !value.href) && item.visible !== false) invalid('Укажите название и адрес для видимой ссылки.');
    return { ...value, visible: item.visible !== false };
  });
}

function blocks(input) {
  return unique(list(input, 30, (item) => {
    if (!isObject(item) || !Object.hasOwn(blockTypes, item.type) || typeof item.id !== 'string' || !slugPattern.test(item.id) || item.id.length > 80) {
      invalid('Неверный тип или идентификатор блока.');
    }
    return { ...fields(item, blockTypes[item.type].fields), id: item.id, type: item.type, visible: item.visible !== false };
  }), 'id', 'На странице не могут повторяться идентификаторы блоков.');
}

export function cleanContent(input) {
  if (!isObject(input) || !isObject(input.site)) invalid('Неверный формат сайта.');
  const { site } = input;
  const siteData = fields(site, siteFields);
  if (!siteData.brand) invalid('Укажите название клиники.');
  const pages = unique(list(input.pages, 60, (item) => {
    const page = fields(item, pageFields);
    if (!page.title || (page.slug && (!slugPattern.test(page.slug) || reserved.has(page.slug))) || page.slug.length > 70) {
      invalid('Укажите название страницы и адрес из латинских букв, цифр и дефисов.');
    }
    return { ...page, visible: !page.slug || item.visible !== false, blocks: blocks(item.blocks) };
  }), 'slug', 'Адреса страниц должны быть уникальными.');
  if (!pages.some((page) => !page.slug)) invalid('Главная страница обязательна.');
  const services = unique(list(input.services, maxServices, (item) => {
    const service = fields(item, serviceFields);
    if (!service.title || !slugPattern.test(service.slug) || service.slug.length > 70) {
      invalid('Укажите название услуги и адрес из латинских букв, цифр и дефисов.');
    }
    const sourceId = item.sourceId ?? '';
    if (typeof sourceId !== 'string' || (sourceId && !/^\d{1,32}$/.test(sourceId))) invalid('Некорректный ID услуги.');
    return { ...service, sourceId, visible: item.visible !== false, blocks: blocks(item.blocks) };
  }), 'slug', 'Адреса услуг должны быть уникальными.');
  unique(services.filter((service) => service.sourceId), 'sourceId', 'ID услуг должны быть уникальными.');
  return {
    serviceCatalogVersion: input.serviceCatalogVersion === 1 ? 1 : 0,
    site: {
      ...siteData,
      nav: links(site.nav),
      footer: { ...fields(site.footer, footerFields), visible: site.footer.visible !== false, links: links(site.footer.links) },
      booking: fields(site.booking, bookingFields),
    },
    pages,
    services,
  };
}

export function withStudioServices(content) {
  if (content.serviceCatalogVersion === 1) return withClinicCopy(content);
  const slugs = new Set(content.services.map(service => service.slug));
  const ids = new Set(content.services.map(service => service.sourceId));
  const services = studioServices.filter(service => !slugs.has(service.slug) && !ids.has(service.sourceId));
  return withClinicCopy({ ...content, serviceCatalogVersion: 1, services: [...content.services, ...services] });
}

export function bookingHref(content) {
  return href(content.site.booking.url, 'external') || '/booking';
}

export function resolveHref(content, value) {
  const safe = href(value);
  if (safe === '#booking' || safe === '/#booking') return bookingHref(content);
  if (safe.startsWith('#') && content.currentPage?.blocks.some((block) => !block.visible && `#${block.id}` === safe)) return '';
  if (safe.startsWith('/') && safe !== '/') {
    const pathname = safe.split(/[?#]/, 1)[0].replace(/\/$/, '');
    const parts = pathname.split('/').slice(1);
    if (parts.length === 1 && content.pages.some((page) => page.slug === parts[0] && !page.visible)) return '';
    if (parts.length === 2 && parts[0] === 'services' && content.services.some((service) => service.slug === parts[1] && !service.visible)) return '';
  }
  return safe;
}
