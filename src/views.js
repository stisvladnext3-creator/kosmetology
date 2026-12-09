import { brandingDefaults, defaultFloatingButton, directionSlugs } from '../public/editor-schema.js';
import { href, resolveHref } from './content.js';

const e = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

const arrow = (direction = 'diagonal') => `<span class="arrow arrow--${direction}" aria-hidden="true"></span>`;
const mark = '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';
const paragraphs = (text) => (text || '').split(/\n\s*\n/).filter(Boolean).map((value) => `<p>${e(value)}</p>`).join('');
const eyebrow = (text) => text ? `<p class="eyebrow">${e(text)}</p>` : '';
const media = (url) => e(href(url, 'image'));
const picture = (source, alt, className = '', eager = false, width) => media(source)
  ? `<img class="${className}" src="${media(source)}" alt="${e(alt)}"${width ? ` width="${e(width)}"` : ''} loading="${eager ? 'eager' : 'lazy'}" decoding="async">`
  : '';

function action(content, title, url, className = 'button button--outline', icon = arrow()) {
  const link = resolveHref(content, url);
  if (!title || !link) return '';
  return `<a class="${className}" href="${e(link)}">${e(title)}${icon}</a>`;
}

function brand(site) {
  const logo = picture(site.logo, '', 'brand-image', true, site.logoWidth ?? brandingDefaults.logoWidth);
  const wordmark = site.wordmarkMode === 'image'
    ? picture(site.wordmark, site.brand, 'brand-wordmark', true, site.wordmarkWidth ?? brandingDefaults.wordmarkWidth)
    : '';
  return `<a class="brand" href="/" data-brand-gap="${e(site.brandGap ?? brandingDefaults.brandGap)}" aria-label="${e(site.brand)}, главная">
    ${logo || mark}
    <span class="brand-copy">
      ${wordmark || `<span class="brand-name">${e(site.brand)}</span>`}
      ${site.tagline ? `<span class="brand-tagline">${e(site.tagline)}</span>` : ''}
    </span>
  </a>`;
}

function navLinks(content, links, pathname = '') {
  return links.filter((item) => item.visible).map((item) => {
    const link = resolveHref(content, item.href);
    if (!link) return '';
    const path = pathname.replace(/\/$/, '') || '/';
    const active = path === link || (link === '/services' && path.startsWith('/services/'));
    return `<a href="${e(link)}"${active ? ' aria-current="page"' : ''}>${e(item.title)}</a>`;
  }).join('');
}

function header(content, pathname) {
  const { site } = content;
  const button = action(content, site.headerButton, site.headerHref, 'button button--outline header-cta');
  return `<header class="site-header">
    <div class="header-inner">
      ${brand(site)}
      <nav class="header-nav" id="site-navigation" aria-label="Основное меню">
        ${navLinks(content, site.nav, pathname)}
        ${contactLinks(site, 'menu-contacts')}
        ${action(content, site.headerButton, site.headerHref, 'button button--outline menu-cta')}
      </nav>
      <div class="header-tools">
        ${contactLinks(site)}
        ${button}
      </div>
      <button class="menu-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" aria-label="Открыть меню"><span></span><span></span></button>
    </div>
  </header>`;
}

function messengerLink(name, icon, address) {
  const link = href(address, 'external');
  const glyph = `<span class="messenger-icon messenger-icon--${icon}" aria-hidden="true"></span>`;
  if (link) {
    return `<a class="messenger-link" href="${e(link)}" aria-label="Написать в ${name}">${glyph}</a>`;
  }
  const description = `${name} — ссылка пока не добавлена`;
  return `<span class="messenger-link" role="img" aria-label="${description}" title="${description}">${glyph}</span>`;
}

function contactLinks(site, className = '') {
  const phone = site.phone.replace(/[^+\d]/g, '');
  const label = phone
    ? `<a class="studio-phone" href="tel:${e(phone)}">${e(site.phone)}</a>`
    : '<span class="studio-phone"><span aria-hidden="true">+7 (___) ___-__-__</span><span class="sr-only">Телефон клиники пока не указан</span></span>';
  return `<div class="contact-links ${className}">
    ${label}
    <span class="messenger-links">
      ${messengerLink('Telegram', 'telegram', site.telegram)}
      ${messengerLink('WhatsApp', 'whatsapp', site.whatsapp)}
    </span>
  </div>`;
}

function contactDetails(site) {
  return [
    contactLinks(site),
    site.email && `<a href="mailto:${e(site.email)}">${e(site.email)}</a>`,
    site.address && `<p>${e(site.address)}</p>`,
    site.hours && `<p>${e(site.hours)}</p>`,
  ].filter(Boolean).join('');
}

function footer(content) {
  const { site } = content;
  const data = site.footer;
  if (!data.visible) return '';
  return `<footer class="site-footer">
    <div class="wrap footer-main">
      <div>${brand(site)}${data.summary ? `<p class="footer-summary">${e(data.summary)}</p>` : ''}</div>
      <div class="footer-column">
        ${eyebrow(data.navTitle)}
        <nav aria-label="Меню в подвале">${navLinks(content, data.links)}</nav>
      </div>
      <div class="footer-column">
        ${eyebrow(data.contactTitle)}
        ${contactDetails(site)}
        ${action(content, site.headerButton, site.headerHref, 'text-link')}
      </div>
    </div>
    <div class="wrap footer-bottom">
      <small>${e(data.copyright || `© ${new Date().getFullYear()} ${site.brand}`)}</small>
      ${data.note ? `<small>${e(data.note)}</small>` : ''}
      ${action(content, 'Политика конфиденциальности', site.booking.privacyLink, 'footer-policy', '')}
    </div>
  </footer>`;
}

function bookingDialog(content, service) {
  const data = content.site.booking;
  return `<dialog id="feedback" class="booking-dialog" aria-labelledby="booking-title">
    <div class="dialog-inner">
      <button class="close-button" data-close-booking type="button" aria-label="Закрыть"><span aria-hidden="true">×</span></button>
      <h2 id="booking-title">${e(data.title || 'Записаться на приём')}</h2>
      ${paragraphs(data.text)}
      <form action="/booking" method="post" class="booking-form">
        <label>Имя<input name="name" autocomplete="given-name" required maxlength="100" minlength="2" placeholder="Как к вам обращаться"></label>
        <label>Телефон<input type="tel" name="phone" autocomplete="tel" required maxlength="32" placeholder="+7 (___) ___-__-__"></label>
        <input type="hidden" name="service" value="${e(service?.slug)}">
        <label class="trap" aria-hidden="true">Сайт<input name="website" tabindex="-1" autocomplete="off"></label>
        <label class="consent"><input type="checkbox" name="consent" value="yes" required><span>${e(data.consent || 'Я согласен(на) на обработку имени и телефона для связи по заявке.')}</span></label>
        ${action(content, 'Политика конфиденциальности', data.privacyLink, 'privacy-link', '')}
        <button type="submit" class="button button--primary">${e(data.button || 'Отправить заявку')}${arrow()}</button>
      </form>
      <p class="booking-message" role="status" aria-live="polite" tabindex="-1"></p>
    </div>
  </dialog>`;
}

function sectionTitle(block, tag) {
  return block.title ? `<${tag}>${e(block.title)}</${tag}>` : '';
}

function hero(content, block, tag, nextId) {
  const video = e(href(block.video, 'video'));
  const poster = media(block.image);
  return `<section class="hero" id="${e(block.id)}">
    ${poster ? `<img class="hero-media hero-poster" src="${poster}" alt="" fetchpriority="high">` : ''}
    ${video ? `<video class="hero-media hero-video" data-src="${video}"${poster ? ` poster="${poster}"` : ''} muted loop playsinline preload="none" aria-hidden="true"></video>` : ''}
    <div class="hero-shade"></div>
    <div class="wrap hero-inner">
      <div class="hero-content">
        ${eyebrow(block.eyebrow)}
        <${tag}>${e(block.title)}${block.accent ? `<em>${e(block.accent)}</em>` : ''}</${tag}>
        <div class="hero-description">${paragraphs(block.text)}</div>
        <div class="hero-actions">
          ${action(content, block.button, block.href, 'button button--hero')}
          ${action(content, block.secondary, block.secondaryHref, 'button button--hero-outline', arrow('right'))}
        </div>
      </div>
      <div class="hero-controls">
        ${block.scroll && nextId ? `<a class="scroll-link" href="#${e(nextId)}"><span class="round-icon">${arrow('down')}</span><span class="scroll-label">${e(block.scroll)}</span></a>` : ''}
        ${video ? '<button class="video-toggle round-icon" type="button" aria-label="Воспроизвести видео" data-video-toggle data-playing="false"><span aria-hidden="true"></span></button>' : ''}
      </div>
    </div>
  </section>`;
}

function serviceCard(item) {
  return `<a class="service-card" href="/services/${e(item.slug)}">
    <div class="service-image">${picture(item.image, item.imageAlt)}</div>
    <div class="service-copy">
      <div><h3>${e(item.title)}</h3>${item.description ? `<p>${e(item.description)}</p>` : ''}</div>
      <span class="card-arrow round-icon">${arrow()}</span>
    </div>
  </a>`;
}

function serviceMeta(service) {
  if (!service) return '';
  const data = [
    service.price && `<div><dt>Стоимость</dt><dd>${e(service.price)}</dd></div>`,
    service.duration && `<div><dt>Продолжительность</dt><dd>${e(service.duration)}</dd></div>`,
  ].filter(Boolean).join('');
  return data ? `<dl class="service-meta">${data}</dl>` : '';
}

function priceList(services) {
  const groups = Map.groupBy(
    services.filter(item => item.category || !directionSlugs.includes(item.slug)),
    item => item.category || 'Другие услуги',
  );
  const entries = [...groups];
  if (!entries.length) return '';
  return `<div class="price-list" data-price-list>
    <div class="price-tools" hidden>
      <label>Поиск по услугам<input type="search" data-price-search placeholder="Название услуги или категории"></label>
      <label>Категория<select data-price-category aria-label="Категория"><option value="">Все категории</option>
        ${entries.map(([category], index) => `<option value="${index}">${e(category)}</option>`).join('')}
      </select></label>
    </div>
    ${entries.map(([category, items], index) => `<details class="price-group" data-price-group="${index}"${index === 0 ? ' open' : ''}>
      <summary><span class="price-category">${e(category)}</span><span class="price-count" data-price-count>${items.length}</span><span class="price-toggle" aria-hidden="true"></span></summary>
      <ul>${items.map(item => `<li><a href="/services/${e(item.slug)}">
        <span class="price-service"><strong>${e(item.title)}</strong>${item.duration ? `<small>${e(item.duration)}</small>` : ''}</span>
        <span class="price-amount">${e(item.price || 'По запросу')}${arrow()}</span>
      </a></li>`).join('')}</ul>
    </details>`).join('')}
    <p class="price-empty" role="status" hidden>По вашему запросу ничего не найдено.</p>
  </div>`;
}

function renderBlock(content, block, tag, nextId, service) {
  const id = e(block.id);
  if (block.type === 'hero') return hero(content, block, tag, nextId);
  const title = sectionTitle(block, tag);
  const kicker = eyebrow(block.eyebrow);
  const copy = paragraphs(block.text);
  if (block.type === 'catalog') {
    const services = content.services.filter((item) => item.visible);
    const directions = services.filter(item => !item.sourceId && (!item.category || directionSlugs.includes(item.slug)));
    const list = content.currentPage?.slug === '' ? '' : priceList(services);
    const showDirections = block.showDirections !== 'hide';
    return `<section class="section catalog" id="${id}">
      <div class="wrap">
        <div class="section-heading">
          <div>${kicker}${title}<div class="section-copy">${copy}</div></div>
          ${action(content, block.button, block.href, 'text-link')}
        </div>
        ${showDirections && directions.length ? `<div class="service-grid">${directions.map(serviceCard).join('')}</div>` : ''}
        ${list}
      </div>
    </section>`;
  }
  if (block.type === 'feature') {
    const photo = picture(block.image, block.imageAlt, '', tag === 'h1');
    return `<section id="${id}" class="section feature">
      <div class="wrap feature-grid${photo ? '' : ' feature-grid--text'}">
        ${photo ? `<div class="feature-image">${photo}</div>` : ''}
        <div class="feature-copy">${kicker}${title}${copy}${serviceMeta(service)}${action(content, block.button, block.href)}</div>
      </div>
    </section>`;
  }
  if (block.type === 'contact') {
    return `<section id="${id}" class="section contact-section">
      <div class="wrap">
        <div class="contact-panel">
          <div>${kicker}${title}<div class="section-copy">${copy}</div></div>
          <div class="contact-actions">
            ${tag === 'h1' || block.id === 'contacts-info' ? contactDetails(content.site) : ''}
            ${action(content, block.button, block.href, 'button button--outline')}
          </div>
        </div>
      </div>
    </section>`;
  }
  return `<section id="${id}" class="section ${block.type === 'intro' ? 'intro-section' : 'text-section'}">
    <div class="wrap"><div class="reading-width">${kicker}${title}${copy}${serviceMeta(service)}${action(content, block.button, block.href)}</div></div>
  </section>`;
}

function document(title, description, body, extraHead = '', script = '/site.js?v=2', style = '/site.css?v=6') {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f9f8f6">
  <title>${e(title)}</title>
  ${description ? `<meta name="description" content="${e(description)}">` : ''}
  <link rel="icon" type="image/png" href="/media/icon.png">
  <link rel="stylesheet" href="/fonts.css">
  <link rel="stylesheet" href="${style}">
  ${extraHead}
  <script type="module" src="${script}"></script>
</head>
<body>${body}</body>
</html>`;
}

export function renderPage(content, page, { pathname = '', service, notFound = false } = {}) {
  content = { ...content, currentPage: page };
  const visible = service && !page.blocks.length
    ? [{ id: 'service-details', type: 'intro', title: page.title, eyebrow: page.category, text: page.description, button: 'Записаться', href: '#booking' }]
    : page.blocks.filter((block) => block.visible);
  const firstTitled = visible.findIndex((block) => block.title || (block.type === 'hero' && block.accent));
  const title = page.slug === '' ? `${content.site.brand} — клиника косметологии` : `${page.title} — ${content.site.brand}`;
  const floatingButton = page.slug === ''
    ? action(content, content.site.booking.floatingButton ?? defaultFloatingButton, '#booking', 'button floating-booking') : '';
  const body = `<a class="skip-link" href="#main">Перейти к содержимому</a>
    ${header(content, pathname)}
    <main id="main"${visible[0]?.type === 'hero' ? ' class="main-with-hero"' : ''}>
      ${firstTitled === -1 ? `<h1 class="sr-only">${e(page.title)}</h1>` : ''}
      ${visible.map((block, index) => renderBlock(content, block, index === firstTitled ? 'h1' : 'h2', visible[index + 1]?.id, index === firstTitled ? service : null)).join('')}
    </main>
    ${footer(content)}
    ${floatingButton}
    ${bookingDialog(content, service)}`;
  return document(title, page.description, body, notFound ? '<meta name="robots" content="noindex">' : '');
}

export function bookingResult(content, message, ok) {
  return renderPage(content, {
    title: ok ? 'Заявка отправлена' : 'Проверьте заявку',
    blocks: [{
      id: 'booking-result', type: 'intro', visible: true, title: ok ? 'Заявка отправлена' : 'Проверьте заявку',
      text: message, button: ok ? 'На главную' : 'Заполнить заявку', href: ok ? '/' : '/#feedback',
    }],
  }, { notFound: true });
}

export function adminPage(adminPath) {
  const body = `<div class="admin-app" id="admin" data-api-path="${e(adminPath)}/api">
    <main class="login-shell">
      <div class="login-card">
        <a href="/" class="admin-wordmark">${mark}<span>Клиника</span></a>
        <h1>Вход в админку</h1>
        <form id="login-form" method="post" action="${e(adminPath)}/api/login" hidden>
          <label>Логин<input name="username" autocomplete="username" required></label>
          <label>Пароль<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
          <button class="admin-primary" type="submit">Войти</button>
          <p class="form-message" role="alert"></p>
        </form>
        <p id="admin-loading" role="status">Открываем админку…</p>
        <noscript>Для работы админки нужен JavaScript.</noscript>
      </div>
    </main>
  </div>`;
  return document('Админка клиники', '', body, '<meta name="robots" content="noindex, nofollow">', `${adminPath}/assets/admin.js`, `${adminPath}/assets/admin.css`);
}
