import {
  blockTypes, brandingDefaults, identityFields, contactFields, footerFields, onlineBookingFields, feedbackFields,
  pageFields, serviceFields, navFields, maxServices,
} from '/editor-schema.js?v=5';
import { isExistingService, newServices, readServiceFile } from './service-import.js';

const root = document.querySelector('#admin');
const apiPath = root.dataset.apiPath;
const loginShell = root.innerHTML;
const mark = '<span class="admin-mark" aria-hidden="true">✧</span>';
const tabs = {
  pages: 'Страницы', services: 'Услуги', nav: 'Навигация',
  footer: 'Футер', brand: 'Логотип и контакты', booking: 'Онлайн-запись',
  bookings: 'Заявки', password: 'Пароль',
};
const escape = (value = '') => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const createId = () => globalThis.crypto?.randomUUID?.()
  ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

let content;
let revision;
let csrf;
let view = 'pages';
let index = 0;
let dirty = false;
let uploads = 0;
let saving = false;
let serviceQuery = '';
let pendingImport = null;
let bookings = [];
let moreBookings = null;
let bookingsReady = false;
const opened = new Set();

async function api(path, { method = 'GET', data, file } = {}) {
  const headers = { 'X-Studio-Request': 'admin' };
  if (csrf) headers['X-Studio-CSRF'] = csrf;
  if (file) headers['Content-Type'] = file.type;
  if (data) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${apiPath}/${path}`, { method, headers, body: file || (data ? JSON.stringify(data) : undefined) });
  const result = res.status === 204 ? {} : await res.json();
  if (!res.ok) {
    const error = new Error(result.error || 'Произошла ошибка. Повторите попытку.');
    error.status = res.status;
    throw error;
  }
  return result;
}

function notice(message = '', error = false) {
  const element = root.querySelector('#admin-status');
  if (element) {
    element.textContent = message;
    element.classList.toggle('is-error', error);
  }
}

function updateToolbar() {
  const save = root.querySelector('[data-action="save"]');
  if (!save) return;
  save.disabled = !dirty || saving || uploads > 0;
  save.textContent = saving ? 'Сохраняем…' : 'Сохранить изменения';
  root.querySelector('.change-state').textContent = dirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены';
  root.querySelector('.change-state').classList.toggle('has-changes', dirty);
}

function changed() {
  dirty = true;
  updateToolbar();
  updateBrandPreview();
  notice();
}

function showLogin(error = '') {
  root.innerHTML = loginShell;
  const form = root.querySelector('#login-form');
  root.querySelector('#admin-loading').hidden = true;
  form.hidden = false;
  form.querySelector('.form-message').textContent = error;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    const message = form.querySelector('.form-message');
    button.disabled = true;
    message.textContent = '';
    try {
      await api('login', { method: 'POST', data: Object.fromEntries(new FormData(form)) });
      await initialize();
    } catch (failure) {
      message.textContent = failure.message;
    } finally {
      button.disabled = false;
    }
  });
}

async function initialize() {
  const result = await api('content');
  ({ content, revision, csrf } = result);
  // Open the catalogue first so imported services are immediately available
  // for editing after signing in.
  view = 'services';
  index = 0;
  dirty = false;
  bookingsReady = false;
  serviceQuery = '';
  pendingImport = null;
  opened.clear();
  render();
}

const read = (path) => path.split('.').reduce((value, item) => value?.[item], content);
function write(path, value) {
  const parts = path.split('.');
  const key = parts.pop();
  const parent = read(parts.join('.'));
  if (parent) parent[key] = value;
}

function switchField(title, path, value) {
  return `<label class="switch"><input type="checkbox" data-field="${path}"${value ? ' checked' : ''}><span class="switch-track" aria-hidden="true"></span><span>${escape(title)}</span></label>`;
}

function field(schema, path, value) {
  const { key, title, type, hint } = schema;
  const fieldPath = `${path}.${key}`;
  const id = `field-${fieldPath}`;
  if (type === 'choice') {
    return `<fieldset class="edit-choice"><legend>${escape(title)}</legend>
      <div>${Object.entries(schema.options).map(([option, caption]) =>
        `<label><input type="radio" name="${fieldPath}" data-field="${fieldPath}" value="${escape(option)}"${option === value ? ' checked' : ''}><span>${escape(caption)}</span></label>`
      ).join('')}</div>
    </fieldset>`;
  }
  const isMedia = type === 'image' || type === 'video';
  const isHome = path === 'pages.0' && key === 'slug';
  const attributes = `id="${id}" data-field="${fieldPath}"`;
  const accept = type === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm';
  const placeholder = schema.placeholder ?? (type === 'link' ? 'Например, /services или #booking' : '');
  const photoOnly = path === 'site' && ['wordmark', 'wordmarkWidth'].includes(key);
  const select = type === 'select'
    ? `<select ${attributes}>${Object.entries(schema.options).map(([option, caption]) =>
      `<option value="${escape(option)}"${option === value ? ' selected' : ''}>${escape(caption)}</option>`
    ).join('')}</select>`
    : '';
  return `<div class="edit-field${type === 'textarea' || isMedia ? ' edit-field--wide' : ''}"${photoOnly ? ' data-wordmark-photo' : ''}>
      <label for="${id}">${escape(title)}</label>
      ${select || (type === 'textarea'
        ? `<textarea ${attributes} rows="3" maxlength="4000">${escape(value)}</textarea>`
        : `<input ${attributes} type="text" value="${escape(isHome ? '/' : value)}" ${isHome ? 'disabled' : ''} placeholder="${escape(placeholder)}"${type === 'external' ? ' inputmode="url"' : ''} maxlength="${type === 'text' ? '250' : '1500'}">`)}
      ${isMedia ? `<label class="upload-field"><span>Загрузить файл</span><input type="file" aria-label="${escape(title)}. Загрузить файл" data-upload="${fieldPath}" accept="${accept}"></label>
        <small>Укажите ссылку или загрузите ${type === 'image' ? 'JPG, PNG или WebP до 8 МБ' : 'MP4 или WebM до 40 МБ'}. После загрузки сохраните изменения.</small>` : ''}
      ${hint ? `<small>${escape(hint)}</small>` : ''}
    </div>`;
}

function fields(schema, path, data) {
  return `<div class="edit-grid">${schema.map((item) => field(item, path, data[item.key] ?? item.defaultValue ?? '')).join('')}</div>`;
}

function moveButtons(path, i, length) {
  return `<div class="order-actions">
    <button type="button" data-action="move" data-path="${path}" data-index="${i}" data-direction="-1" aria-label="Переместить выше"${i === 0 ? ' disabled' : ''}>↑</button>
    <button type="button" data-action="move" data-path="${path}" data-index="${i}" data-direction="1" aria-label="Переместить ниже"${i === length - 1 ? ' disabled' : ''}>↓</button>
  </div>`;
}

function removeButton(path, i, title = 'Удалить') {
  return `<button class="admin-danger" type="button" data-action="remove" data-path="${path}" data-index="${i}">${title}</button>`;
}

function blockEditor(owner) {
  const path = `${view}.${index}.blocks`;
  return `<section class="admin-panel">
    <div class="panel-heading"><div><h2>Блоки страницы</h2><p>Меняйте содержимое, порядок и видимость блоков.</p></div></div>
    <div class="block-list">
      ${owner.blocks.map((block, i) => {
        const blockPath = `${path}.${i}`;
        return `<details class="block-item" data-block="${block.id}"${opened.has(block.id) ? ' open' : ''}>
          <summary><span class="disclosure" aria-hidden="true">›</span><span class="block-title"><strong>${escape(block.title || blockTypes[block.type].title)}</strong><small>${blockTypes[block.type].title}</small></span><span class="block-state">${block.visible ? 'Показывается' : 'Скрыт'}</span></summary>
          <div class="block-body">
            <div class="block-toolbar">${switchField('Показывать блок', `${blockPath}.visible`, block.visible)}${moveButtons(path, i, owner.blocks.length)}</div>
            ${fields(blockTypes[block.type].fields, blockPath, block)}
            <div class="block-footer"><small>Якорь блока <code>#${block.id}</code></small>${removeButton(path, i, 'Удалить блок')}</div>
          </div>
        </details>`;
      }).join('')}
    </div>
    <div class="add-block">
      <label class="sr-only" for="new-block-type">Тип нового блока</label>
      <select id="new-block-type">${Object.entries(blockTypes).map(([key, value]) => `<option value="${key}">${value.title}</option>`).join('')}</select>
      <button class="admin-secondary" type="button" data-action="add-block">+ Добавить блок</button>
    </div>
  </section>`;
}

function normalizedServiceText(value) {
  return String(value ?? '').toLocaleLowerCase('ru').replace(/ё/g, 'е');
}

function matchingServices() {
  const query = normalizedServiceText(serviceQuery);
  return content.services
    .map((item, i) => ({ item, index: i }))
    .filter(({ item }) => {
      if (!query) return true;
      const text = `${item.category || ''} ${item.title || ''} ${item.slug || ''} ${item.sourceId || ''}`;
      return normalizedServiceText(text).includes(query);
    });
}

function serviceDirectoryItems() {
  const items = matchingServices();
  if (!items.length) return '<p class="service-list-empty">По вашему запросу услуги не найдены.</p>';
  return items.map(({ item, index: itemIndex }) => `<article class="service-row${itemIndex === index ? ' is-selected' : ''}">
      <div class="service-row-copy">
        <strong>${escape(item.title || 'Без названия')}</strong>
        <small>${escape(item.category || 'Без категории')}${item.sourceId ? ` · ID ${escape(item.sourceId)}` : ''}</small>
      </div>
      <div class="service-row-meta"><span>${item.visible ? 'Показывается' : 'Скрыта'}</span><button type="button" class="admin-secondary" data-action="entry" data-index="${itemIndex}">Редактировать</button></div>
    </article>`).join('');
}

function serviceDirectory() {
  return `<section class="admin-panel service-directory">
    <div class="panel-heading"><div><h2>Каталог услуг</h2><p>Откройте любую опубликованную или импортированную услугу и измените её поля и блоки.</p></div><button class="admin-secondary" type="button" data-action="add-entry">+ Добавить услугу</button></div>
    <label class="service-directory-search">Поиск по названию, категории или ID<input type="search" data-service-query value="${escape(serviceQuery)}" placeholder="Например, контурная пластика"></label>
    <div class="service-list" data-service-list>${serviceDirectoryItems()}</div>
  </section>`;
}

function importServicesPanel() {
  const proposal = pendingImport ? newServices(pendingImport.services, content.services) : [];
  const importRows = pendingImport?.services.map((item) => {
    const isNew = !isExistingService(item, content.services);
    return `<li class="service-import-row${isNew ? '' : ' is-existing'}"><span><strong>${escape(item.title)}</strong><small>${escape(item.category)}${item.price ? ` · ${escape(item.price)}` : ''}${item.duration ? ` · ${escape(item.duration)}` : ''}</small></span><em>${isNew ? 'Будет добавлена' : 'Уже в каталоге'}</em></li>`;
  }).join('') ?? '';
  return `<section class="admin-panel">
    <div class="panel-heading"><div><h2>Импорт услуг из файла</h2><p>XLS, XLSX или CSV со столбцами «Категория» и «Название».</p></div></div>
    <label class="upload-field"><span>Выбрать файл с услугами</span><input type="file" data-import-services accept=".xls,.xlsx,.csv"></label>
    ${pendingImport ? `<div class="service-import-preview">
      <p><strong>Распознано услуг — ${pendingImport.services.length}</strong>. Новых — ${proposal.length}. Уже в каталоге — ${pendingImport.services.length - proposal.length}. Объединено строк с повторами — ${pendingImport.duplicates}.</p>
      <ul class="service-import-list">${importRows}</ul>
      <div class="service-import-actions">
        ${proposal.length ? `<button class="admin-primary" type="button" data-action="apply-service-import">Добавить в черновик</button>` : ''}
        <button class="admin-secondary" type="button" data-action="cancel-service-import">Закрыть предпросмотр</button>
      </div>
    </div>` : ''}
  </section>`;
}

function entries() {
  const list = content[view];
  const current = list[index];
  const isPage = view === 'pages';
  const path = `${view}.${index}`;
  const entity = isPage ? 'страницу' : 'услугу';
  const add = `<button class="admin-secondary" type="button" data-action="add-entry">+ Добавить ${entity}</button>`;
  if (!current) return `<section class="admin-panel"><p>Здесь пока нет записей.</p>${add}</section>`;
  const publicLink = isPage ? `/${current.slug}` : `/services/${current.slug}`;
  const isHome = isPage && index === 0;
  const navigation = isPage ? `<div class="entry-tabs" aria-label="${tabs[view]}">
      ${list.map((item, i) => `<button type="button" data-action="entry" data-index="${i}" aria-pressed="${i === index}">${escape(item.title || 'Без названия')}</button>`).join('')}
      ${add}
    </div>` : '';
  return `${navigation}
    <section class="admin-panel">
      <div class="panel-heading">
        <div><h2>${escape(current.title || 'Без названия')}</h2><p><a href="${escape(publicLink)}" target="_blank" rel="noopener">${escape(publicLink)} ↗</a></p></div>
        ${isHome ? '' : switchField(isPage ? 'Показывать страницу' : 'Показывать услугу', `${path}.visible`, current.visible)}
      </div>
      ${fields(isPage ? pageFields : serviceFields, path, current)}
      ${isHome ? '' : `<div class="block-footer">${!isPage ? moveButtons(view, index, list.length) : '<span></span>'}${removeButton(view, index, `Удалить ${entity}`)}</div>`}
    </section>
    ${blockEditor(current)}`;
}

function linksEditor(path, title, intro) {
  const links = read(path);
  return `<section class="admin-panel">
    <div class="panel-heading"><div><h2>${title}</h2><p>${intro}</p></div></div>
    <div class="link-list">${links.map((item, i) => `<div class="link-item">
      <div class="block-toolbar">${switchField('Показывать ссылку', `${path}.${i}.visible`, item.visible)}${moveButtons(path, i, links.length)}</div>
      ${fields(navFields, `${path}.${i}`, item)}
      <div class="block-footer">${removeButton(path, i, 'Удалить ссылку')}</div>
    </div>`).join('')}</div>
    <button type="button" class="admin-secondary" data-action="add-link" data-path="${path}">+ Добавить ссылку</button>
  </section>`;
}

function settings(title, schema, path, option = '') {
  return `<section class="admin-panel"><div class="panel-heading"><h2>${title}</h2>${option}</div>${fields(schema, path, read(path))}</section>`;
}

function brandSettings() {
  return `<section class="admin-panel" data-brand-settings>
    <div class="panel-heading"><div><h2>Логотип и надпись</h2><p>Показываются в шапке и футере сайта.</p></div></div>
    <div class="brand-preview">
      <p>Предпросмотр</p>
      <div class="brand-preview-lockup" data-brand-preview></div>
    </div>
    ${fields(identityFields, 'site', content.site)}
  </section>`;
}

function updateBrandPreview() {
  const panel = root.querySelector('[data-brand-settings]');
  if (!panel) return;
  const site = content.site;
  const photoMode = site.wordmarkMode === 'image';
  for (const field of panel.querySelectorAll('[data-wordmark-photo]')) field.hidden = !photoMode;
  const image = (url, kind, width) => /^(?:\/(?!\/)|https:\/\/)/i.test(url || '')
    ? `<img class="brand-preview-${kind}" src="${escape(url)}" width="${escape(width)}" alt="">`
    : '';
  const logo = image(site.logo, 'logo', site.logoWidth ?? brandingDefaults.logoWidth);
  const wordmark = photoMode ? image(site.wordmark, 'wordmark', site.wordmarkWidth ?? brandingDefaults.wordmarkWidth) : '';
  const preview = panel.querySelector('[data-brand-preview]');
  preview.dataset.brandGap = site.brandGap ?? brandingDefaults.brandGap;
  preview.innerHTML = `${logo || mark}
    <div class="brand-preview-copy">
      ${wordmark || `<span class="brand-preview-name">${escape(site.brand)}</span>`}
      ${site.tagline ? `<span class="brand-preview-tagline">${escape(site.tagline)}</span>` : ''}
    </div>`;
}

const bookingDate = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow' });

function bookingList() {
  if (!bookingsReady) return '<section class="admin-panel"><p>Загружаем заявки…</p></section>';
  if (!bookings.length) return '<section class="admin-panel"><h2>Заявок пока нет</h2><p>Заявки с сайта появятся здесь.</p></section>';
  return `<section class="admin-panel">
    <div class="panel-heading"><div><h2>Запись на приём</h2><p>Время указано по Москве.</p></div></div>
    <div class="bookings-grid">
      ${bookings.map((item) => `<article class="booking-row">
        <div><strong>${escape(item.name)}</strong><a href="tel:${escape(item.phone.replace(/[^+\d]/g, ''))}">${escape(item.phone)}</a>
        ${item.service ? `<span>${escape(item.service)}</span>` : ''}</div>
        <div class="booking-meta"><small>${bookingDate.format(item.created)}</small>
        <button type="button" class="admin-secondary" data-action="booking-status" data-id="${item.id}">${item.done ? 'Вернуть в новые' : 'Отметить обработанной'}</button></div>
      </article>`).join('')}
    </div>
    ${moreBookings ? '<button type="button" class="admin-secondary" data-action="more-bookings">Загрузить ещё</button>' : ''}
  </section>`;
}

function passwordPanel() {
  return `<section class="admin-panel">
    <div class="panel-heading"><div><h2>Смена пароля</h2><p>Новый пароль должен содержать от 12 до 128 символов.</p></div></div>
    <form class="password-form" id="password-form">
      <label>Текущий пароль<input name="current" type="password" autocomplete="current-password" required maxlength="128"></label>
      <label>Новый пароль<input name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
      <label>Повторите новый пароль<input name="repeat" type="password" autocomplete="new-password" required minlength="12" maxlength="128"></label>
      <button class="admin-primary" type="submit">Изменить пароль</button>
    </form>
  </section>`;
}

function main() {
  if (view === 'pages') return entries();
  if (view === 'services') return importServicesPanel() + serviceDirectory() + entries();
  if (view === 'nav') return linksEditor('site.nav', 'Основное меню', 'Порядок здесь совпадает с порядком ссылок на сайте.');
  if (view === 'footer') return settings('Футер сайта', footerFields, 'site.footer', switchField('Показывать футер', 'site.footer.visible', content.site.footer.visible))
    + linksEditor('site.footer.links', 'Ссылки в футере', 'Общие контакты и логотип берутся из настроек клиники.');
  if (view === 'brand') return brandSettings()
    + settings('Контакты для шапки, футера и страницы «Контакты»', contactFields, 'site');
  if (view === 'booking') return settings('Онлайн-запись через YCLIENTS', onlineBookingFields, 'site.booking')
    + settings('Форма обратной связи', feedbackFields, 'site.booking');
  if (view === 'bookings') return bookingList();
  return passwordPanel();
}

function render() {
  root.innerHTML = `<div class="admin-layout">
    <aside class="admin-sidebar">
      <a class="admin-wordmark" href="/" target="_blank" rel="noopener">${mark}<span>${escape(content.site.brand)}<small>Управление сайтом</small></span></a>
      <nav aria-label="Разделы админки">
        ${Object.entries(tabs).map(([key, title]) => `<button type="button" data-action="tab" data-view="${key}"${key === view ? ' aria-current="page"' : ''}>${title}</button>`).join('')}
      </nav>
      <button type="button" class="admin-logout" data-action="logout">Выйти</button>
    </aside>
    <main class="admin-main">
      <header class="admin-header">
        <div><h1>${tabs[view]}</h1><a href="/" target="_blank" rel="noopener">Открыть сайт ↗</a></div>
        <div class="save-controls"><span class="change-state"></span><button class="admin-primary" type="button" data-action="save">Сохранить изменения</button></div>
      </header>
      <p id="admin-status" class="form-message" role="status" aria-live="polite"></p>
      <div class="admin-editor">${main()}</div>
    </main>
  </div>`;
  updateToolbar();
  updateBrandPreview();
}

async function save() {
  if (!dirty || saving || uploads) return;
  saving = true;
  updateToolbar();
  notice();
  root.querySelector('.admin-editor').inert = true;
  try {
    await api('content', { method: 'PUT', data: { content, revision } }).then((result) => {
      ({ content, revision } = result);
    });
    dirty = false;
    render();
    notice('Изменения опубликованы.');
  } catch (error) {
    notice(error.message, true);
  } finally {
    saving = false;
    root.querySelector('.admin-editor').inert = false;
    updateToolbar();
  }
}

async function loadBookings(before) {
  try {
    const result = await api(`bookings${before ? `?before=${before}` : ''}`);
    bookings = before ? [...bookings, ...result.bookings] : result.bookings;
    moreBookings = result.next;
    bookingsReady = true;
    if (view === 'bookings') render();
  } catch (error) {
    notice(error.message, true);
  }
}

root.addEventListener('input', (event) => {
  if (event.target.matches('[data-service-query]')) {
    serviceQuery = event.target.value;
    const list = root.querySelector('[data-service-list]');
    if (list) list.innerHTML = serviceDirectoryItems();
    return;
  }
  const input = event.target.closest('[data-field]');
  if (!input || saving) return;
  const value = input.type === 'checkbox' ? input.checked : input.value;
  write(input.dataset.field, value);
  const block = input.closest('.block-item');
  if (block && input.dataset.field.endsWith('.visible')) {
    block.querySelector('.block-state').textContent = value ? 'Показывается' : 'Скрыт';
  }
  if (block && input.dataset.field.endsWith('.title')) {
    const data = read(input.dataset.field.split('.').slice(0, -1).join('.'));
    block.querySelector('.block-title strong').textContent = value || blockTypes[data.type].title;
  }
  changed();
});

root.addEventListener('toggle', (event) => {
  const id = event.target.dataset?.block;
  if (!id || !event.target.isConnected) return;
  if (event.target.open) opened.add(id);
  else opened.delete(id);
}, true);

root.addEventListener('change', async (event) => {
  const input = event.target;
  if (input.matches('[data-import-services]')) {
    const file = input.files?.[0];
    if (!file || uploads || saving) return;
    if (!/\.(xls|xlsx|csv)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      input.value = '';
      notice('Выберите файл XLS, XLSX или CSV размером до 5 МБ.', true);
      return;
    }
    input.disabled = true;
    uploads++;
    updateToolbar();
    notice('Читаем таблицу…');
    let error = '';
    try {
      pendingImport = await readServiceFile(await file.arrayBuffer(), file.name);
    } catch (failure) {
      pendingImport = null;
      error = failure.message;
    } finally {
      uploads--;
      render();
      if (error) notice(error, true);
    }
    return;
  }
  const path = input.dataset.upload;
  const file = input.files?.[0];
  if (!path || !file) return;
  const fieldElement = input.closest('.edit-field');
  const target = fieldElement.querySelector('[data-field]');
  const object = read(path.split('.').slice(0, -1).join('.'));
  const property = path.split('.').at(-1);
  if (file.size > (file.type.startsWith('video/') ? 40 : 8) * 1024 * 1024) {
    notice('Файл превышает допустимый размер.', true);
    input.value = '';
    return;
  }
  uploads += 1;
  updateToolbar();
  input.disabled = true;
  notice('Загружаем файл…');
  try {
    const result = await api('media', { method: 'POST', file });
    object[property] = result.url;
    if (target.isConnected) target.value = result.url;
    changed();
    notice('Файл загружен. Сохраните изменения, чтобы он появился на сайте.');
  } catch (error) {
    notice(error.message, true);
  } finally {
    uploads -= 1;
    input.disabled = false;
    input.value = '';
    updateToolbar();
  }
});

function structureChanged() {
  dirty = true;
  render();
}

function addEntry() {
  const isPage = view === 'pages';
  const id = createId();
  const slug = `${isPage ? 'page' : 'service'}-${id.slice(0, 8)}`;
  const title = isPage ? 'Новая страница' : 'Новая услуга';
  content[view].push({
    slug, title, description: '', visible: false,
    blocks: [{ id: `block-${id}`, type: 'intro', visible: true, title }],
  });
  index = content[view].length - 1;
  opened.add(`block-${id}`);
  structureChanged();
}

root.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || saving) return;
  const { action, path } = button.dataset;
  const itemIndex = Number(button.dataset.index);
  if (uploads && !['save'].includes(action)) {
    notice('Дождитесь завершения загрузки файла.');
    return;
  }
  try {
    if (action === 'save') return await save();
    if (action === 'cancel-service-import') {
      pendingImport = null;
      return render();
    }
    if (action === 'apply-service-import' && pendingImport) {
      const additions = newServices(pendingImport.services, content.services);
      if (content.services.length + additions.length > maxServices) {
        return notice(`Каталог вмещает до ${maxServices} услуг.`, true);
      }
      pendingImport = null;
      if (!additions.length) return render();
      index = content.services.length;
      content.services.push(...additions);
      serviceQuery = '';
      structureChanged();
      notice(`Добавлено в черновик: ${additions.length}. Нажмите «Сохранить изменения» для публикации.`);
      return;
    }
    if (action === 'logout') {
      if (dirty && !confirm('Выйти без сохранения изменений?')) return;
      await api('logout', { method: 'POST' });
      dirty = false;
      csrf = undefined;
      return showLogin();
    }
    if (action === 'tab') {
      view = button.dataset.view;
      index = 0;
      render();
      if (view === 'bookings') await loadBookings();
      return;
    }
    if (action === 'entry') {
      index = itemIndex;
      return render();
    }
    if (action === 'add-entry') return addEntry();
    if (action === 'add-block') {
      const type = root.querySelector('#new-block-type').value;
      const id = `block-${createId()}`;
      content[view][index].blocks.push({ id, type, visible: true });
      opened.add(id);
      return structureChanged();
    }
    if (action === 'add-link') {
      read(path).push({ title: '', href: '', visible: false });
      return structureChanged();
    }
    if (action === 'move') {
      const items = read(path);
      const to = itemIndex + Number(button.dataset.direction);
      [items[itemIndex], items[to]] = [items[to], items[itemIndex]];
      if (path === view) index = to;
      return structureChanged();
    }
    if (action === 'remove') {
      if (!confirm('Удалить этот элемент после сохранения изменений?')) return;
      read(path).splice(itemIndex, 1);
      if (path === view) index = Math.max(0, Math.min(itemIndex, read(path).length - 1));
      return structureChanged();
    }
    if (action === 'more-bookings') {
      button.disabled = true;
      await loadBookings(moreBookings);
      button.disabled = false;
      return;
    }
    if (action === 'booking-status') {
      const item = bookings.find((booking) => booking.id === button.dataset.id);
      button.disabled = true;
      try {
        await api(`bookings/${item.id}`, { method: 'PATCH', data: { done: !item.done } });
        item.done = Number(!item.done);
        if (view === 'bookings') render();
      } finally {
        button.disabled = false;
      }
    }
  } catch (error) {
    notice(error.message, true);
  }
});

root.addEventListener('submit', async (event) => {
  if (event.target.id !== 'password-form') return;
  event.preventDefault();
  const form = event.target;
  const { current, password, repeat } = Object.fromEntries(new FormData(form));
  if (password !== repeat) return notice('Новые пароли не совпадают.', true);
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    const result = await api('password', { method: 'POST', data: { current, password } });
    csrf = result.csrf;
    form.reset();
    notice('Пароль изменён.');
  } catch (error) {
    notice(error.message, true);
  } finally {
    button.disabled = false;
  }
});

window.addEventListener('beforeunload', (event) => {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
});

initialize().catch((error) => showLogin(error.status === 401 ? '' : error.message));
