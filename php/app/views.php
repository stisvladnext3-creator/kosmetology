<?php
declare(strict_types=1);

const BRAND_MARK = '<span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>';

function arrow(string $direction = 'diagonal'): string
{
    return '<span class="arrow arrow--' . escape($direction) . '" aria-hidden="true"></span>';
}

function paragraphs(string $text): string
{
    return implode('', array_map(
        fn(string $part) => '<p>' . escape($part) . '</p>',
        array_filter(preg_split('/\n\s*\n/u', $text)),
    ));
}

function eyebrow(string $text): string
{
    return $text === '' ? '' : '<p class="eyebrow">' . escape($text) . '</p>';
}

function picture(string $source, string $alt, string $class = '', bool $eager = false, ?string $width = null): string
{
    $url = safeHref($source, 'image');
    return $url === '' ? '' : '<img class="' . escape($class) . '" src="' . escape($url)
        . '" alt="' . escape($alt) . '"' . ($width ? ' width="' . escape($width) . '"' : '')
        . ' loading="' . ($eager ? 'eager' : 'lazy') . '" decoding="async">';
}

function action(array $content, ?string $title, ?string $address, string $class = 'button button--outline', ?string $icon = null): string
{
    $link = resolveHref($content, $address);
    return !$title || !$link ? '' : '<a class="' . escape($class) . '" href="' . escape($link) . '">'
        . escape($title) . ($icon ?? arrow()) . '</a>';
}

function brand(array $site): string
{
    $defaults = bundledContent()['schema']['brandingDefaults'];
    $logo = picture($site['logo'] ?? '', '', 'brand-image', true, $site['logoWidth'] ?? $defaults['logoWidth']);
    $wordmark = ($site['wordmarkMode'] ?? 'text') === 'image'
        ? picture($site['wordmark'] ?? '', $site['brand'], 'brand-wordmark', true, $site['wordmarkWidth'] ?? $defaults['wordmarkWidth'])
        : '';
    ob_start(); ?>
<a class="brand" href="/" data-brand-gap="<?= escape($site['brandGap'] ?? $defaults['brandGap']) ?>" aria-label="<?= escape($site['brand']) ?>, главная">
  <?= $logo ?: BRAND_MARK ?>
  <span class="brand-copy">
    <?php if ($wordmark): ?><?= $wordmark ?><?php else: ?><span class="brand-name"><?= escape($site['brand']) ?></span><?php endif; ?>
    <?php if ($site['tagline']): ?><span class="brand-tagline"><?= escape($site['tagline']) ?></span><?php endif; ?>
  </span>
</a>
<?php return ob_get_clean();
}

function navLinks(array $content, array $items, string $path = ''): string
{
    $links = '';
    foreach ($items as $item) {
        $link = resolveHref($content, $item['href']);
        if (!$item['visible'] || !$link) {
            continue;
        }
        $active = $path === $link || ($link === '/services' && str_starts_with($path, '/services/'));
        $links .= '<a href="' . escape($link) . '"' . ($active ? ' aria-current="page"' : '') . '>' . escape($item['title']) . '</a>';
    }
    return $links;
}

function messenger(string $name, string $icon, string $address): string
{
    $link = safeHref($address, 'external');
    $glyph = '<span class="messenger-icon messenger-icon--' . $icon . '" aria-hidden="true"></span>';
    if ($link) {
        return '<a class="messenger-link" href="' . escape($link) . '" aria-label="Написать в ' . $name . '">' . $glyph . '</a>';
    }
    $description = $name . ' — ссылка пока не добавлена';
    return '<span class="messenger-link" role="img" aria-label="' . $description . '" title="' . $description . '">' . $glyph . '</span>';
}

function contactLinks(array $site, string $class = ''): string
{
    $phone = preg_replace('/[^+\d]/', '', $site['phone']);
    ob_start(); ?>
<div class="contact-links <?= escape($class) ?>">
  <?php if ($phone): ?><a class="studio-phone" href="tel:<?= escape($phone) ?>"><?= escape($site['phone']) ?></a>
  <?php else: ?><span class="studio-phone"><span aria-hidden="true">+7 (___) ___-__-__</span><span class="sr-only">Телефон клиники пока не указан</span></span><?php endif; ?>
  <span class="messenger-links">
    <?= messenger('Telegram', 'telegram', $site['telegram']) ?>
    <?= messenger('WhatsApp', 'whatsapp', $site['whatsapp']) ?>
  </span>
</div>
<?php return ob_get_clean();
}

function contactDetails(array $site): string
{
    ob_start();
    echo contactLinks($site);
    if ($site['email']): ?><a href="mailto:<?= escape($site['email']) ?>"><?= escape($site['email']) ?></a><?php endif;
    foreach (['address', 'hours'] as $field):
        if ($site[$field]): ?><p><?= escape($site[$field]) ?></p><?php endif;
    endforeach;
    return ob_get_clean();
}

function siteHeader(array $content, string $path): string
{
    $site = $content['site'];
    ob_start(); ?>
<header class="site-header">
  <div class="header-inner">
    <?= brand($site) ?>
    <nav class="header-nav" id="site-navigation" aria-label="Основное меню">
      <?= navLinks($content, $site['nav'], $path) ?>
      <?= contactLinks($site, 'menu-contacts') ?>
      <?= action($content, $site['headerButton'], $site['headerHref'], 'button button--outline menu-cta') ?>
    </nav>
    <div class="header-tools">
      <?= contactLinks($site) ?>
      <?= action($content, $site['headerButton'], $site['headerHref'], 'button button--outline header-cta') ?>
    </div>
    <button class="menu-toggle" type="button" aria-controls="site-navigation" aria-expanded="false" aria-label="Открыть меню"><span></span><span></span></button>
  </div>
</header>
<?php return ob_get_clean();
}

function siteFooter(array $content): string
{
    $site = $content['site'];
    $footer = $site['footer'];
    if (!$footer['visible']) {
        return '';
    }
    ob_start(); ?>
<footer class="site-footer">
  <div class="wrap footer-main">
    <div><?= brand($site) ?><?php if ($footer['summary']): ?><p class="footer-summary"><?= escape($footer['summary']) ?></p><?php endif; ?></div>
    <div class="footer-column">
      <?= eyebrow($footer['navTitle']) ?>
      <nav aria-label="Меню в подвале"><?= navLinks($content, $footer['links']) ?></nav>
    </div>
    <div class="footer-column">
      <?= eyebrow($footer['contactTitle']) ?>
      <?= contactDetails($site) ?>
      <?= action($content, $site['headerButton'], $site['headerHref'], 'text-link') ?>
    </div>
  </div>
  <div class="wrap footer-bottom">
    <small><?= escape($footer['copyright'] ?: ('© ' . date('Y') . ' ' . $site['brand'])) ?></small>
    <?php if ($footer['note']): ?><small><?= escape($footer['note']) ?></small><?php endif; ?>
    <?= action($content, 'Политика конфиденциальности', $site['booking']['privacyLink'], 'footer-policy', '') ?>
  </div>
</footer>
<?php return ob_get_clean();
}

function bookingDialog(array $content, ?array $service): string
{
    $data = $content['site']['booking'];
    ob_start(); ?>
<dialog id="feedback" class="booking-dialog" aria-labelledby="booking-title">
  <div class="dialog-inner">
    <button class="close-button" data-close-booking type="button" aria-label="Закрыть"><span aria-hidden="true">×</span></button>
    <h2 id="booking-title"><?= escape($data['title'] ?: 'Записаться на приём') ?></h2>
    <?= paragraphs($data['text']) ?>
    <form action="/booking" method="post" class="booking-form">
      <label>Имя<input name="name" autocomplete="given-name" required maxlength="100" minlength="2" placeholder="Как к вам обращаться"></label>
      <label>Телефон<input type="tel" name="phone" autocomplete="tel" required maxlength="32" placeholder="+7 (___) ___-__-__"></label>
      <input type="hidden" name="service" value="<?= escape($service['slug'] ?? '') ?>">
      <label class="trap" aria-hidden="true">Сайт<input name="website" tabindex="-1" autocomplete="off"></label>
      <label class="consent"><input type="checkbox" name="consent" value="yes" required><span><?= escape($data['consent'] ?: 'Я согласен(на) на обработку имени и телефона для связи по заявке.') ?></span></label>
      <?= action($content, 'Политика конфиденциальности', $data['privacyLink'], 'privacy-link', '') ?>
      <button type="submit" class="button button--primary"><?= escape($data['button'] ?: 'Отправить заявку') ?><?= arrow() ?></button>
    </form>
    <p class="booking-message" role="status" aria-live="polite" tabindex="-1"></p>
  </div>
</dialog>
<?php return ob_get_clean();
}

function hero(array $content, array $block, string $tag, ?string $nextId): string
{
    $video = safeHref($block['video'], 'video');
    $poster = safeHref($block['image'], 'image');
    ob_start(); ?>
<section class="hero" id="<?= escape($block['id']) ?>">
  <?php if ($poster): ?><img class="hero-media hero-poster" src="<?= escape($poster) ?>" alt="" fetchpriority="high"><?php endif; ?>
  <?php if ($video): ?><video class="hero-media hero-video" data-src="<?= escape($video) ?>"<?= $poster ? ' poster="' . escape($poster) . '"' : '' ?> muted loop playsinline preload="none" aria-hidden="true"></video><?php endif; ?>
  <div class="hero-shade"></div>
  <div class="wrap hero-inner">
    <div class="hero-content">
      <?= eyebrow($block['eyebrow']) ?>
      <<?= $tag ?>><?= escape($block['title']) ?><?php if ($block['accent']): ?><em><?= escape($block['accent']) ?></em><?php endif; ?></<?= $tag ?>>
      <div class="hero-description"><?= paragraphs($block['text']) ?></div>
      <div class="hero-actions">
        <?= action($content, $block['button'], $block['href'], 'button button--hero') ?>
        <?= action($content, $block['secondary'], $block['secondaryHref'], 'button button--hero-outline', arrow('right')) ?>
      </div>
    </div>
    <div class="hero-controls">
      <?php if ($block['scroll'] && $nextId): ?><a class="scroll-link" href="#<?= escape($nextId) ?>"><span class="round-icon"><?= arrow('down') ?></span><span class="scroll-label"><?= escape($block['scroll']) ?></span></a><?php endif; ?>
      <?php if ($video): ?><button class="video-toggle round-icon" type="button" aria-label="Воспроизвести видео" data-video-toggle data-playing="false"><span aria-hidden="true"></span></button><?php endif; ?>
    </div>
  </div>
</section>
<?php return ob_get_clean();
}

function serviceCard(array $item): string
{
    ob_start(); ?>
<a class="service-card" href="/services/<?= escape($item['slug']) ?>">
  <div class="service-image"><?= picture($item['image'], $item['imageAlt']) ?></div>
  <div class="service-copy">
    <div><h3><?= escape($item['title']) ?></h3><?php if ($item['description']): ?><p><?= escape($item['description']) ?></p><?php endif; ?></div>
    <span class="card-arrow round-icon"><?= arrow() ?></span>
  </div>
</a>
<?php return ob_get_clean();
}

function serviceMeta(?array $service): string
{
    $meta = '';
    foreach (['price' => 'Стоимость', 'duration' => 'Продолжительность'] as $key => $label) {
        if (!empty($service[$key])) {
            $meta .= '<div><dt>' . $label . '</dt><dd>' . escape($service[$key]) . '</dd></div>';
        }
    }
    return $meta ? '<dl class="service-meta">' . $meta . '</dl>' : '';
}

function priceList(array $services, array $directions): string
{
    $groups = [];
    foreach ($services as $item) {
        $category = $item['category'] ?? '';
        if ($category === '' && in_array($item['slug'], $directions, true)) {
            continue;
        }
        $groups[$category ?: 'Другие услуги'][] = $item;
    }
    if (!$groups) {
        return '';
    }
    $categories = array_keys($groups);
    ob_start(); ?>
<div class="price-list" data-price-list>
  <div class="price-tools" hidden>
    <label>Поиск по услугам<input type="search" data-price-search placeholder="Название услуги или категории"></label>
    <label>Категория<select data-price-category aria-label="Категория"><option value="">Все категории</option>
      <?php foreach ($categories as $i => $category): ?><option value="<?= $i ?>"><?= escape((string)$category) ?></option><?php endforeach; ?>
    </select></label>
  </div>
  <?php foreach ($categories as $i => $category): ?>
    <?php $items = $groups[$category]; ?>
    <details class="price-group" data-price-group="<?= $i ?>"<?= $i === 0 ? ' open' : '' ?>>
      <summary><span class="price-category"><?= escape((string)$category) ?></span><span class="price-count" data-price-count><?= count($items) ?></span><span class="price-toggle" aria-hidden="true"></span></summary>
      <ul>
        <?php foreach ($items as $item): ?>
          <li><a href="/services/<?= escape($item['slug']) ?>">
            <span class="price-service"><strong><?= escape($item['title']) ?></strong><?php if ($item['duration']): ?><small><?= escape($item['duration']) ?></small><?php endif; ?></span>
            <span class="price-amount"><?= escape($item['price'] ?: 'По запросу') ?><?= arrow() ?></span>
          </a></li>
        <?php endforeach; ?>
      </ul>
    </details>
  <?php endforeach; ?>
  <p class="price-empty" role="status" hidden>По вашему запросу ничего не найдено.</p>
</div>
<?php return ob_get_clean();
}

function renderBlock(array $content, array $block, string $tag, ?string $nextId, ?array $service): string
{
    $type = $block['type'];
    if ($type === 'hero') {
        return hero($content, $block, $tag, $nextId);
    }
    $id = escape($block['id']);
    $title = empty($block['title']) ? '' : "<$tag>" . escape($block['title']) . "</$tag>";
    $kicker = eyebrow($block['eyebrow'] ?? '');
    $copy = paragraphs($block['text'] ?? '');
    $button = action($content, $block['button'] ?? '', $block['href'] ?? '', $type === 'catalog' ? 'text-link' : 'button button--outline');
    ob_start();
    if ($type === 'catalog'):
        $services = array_filter($content['services'], 'visible');
        $directionSlugs = bundledContent()['schema']['directionSlugs'];
        $directions = array_filter($services, fn($item) => empty($item['sourceId'])
            && (empty($item['category']) || in_array($item['slug'], $directionSlugs, true)));
        $showDirections = ($block['showDirections'] ?? 'show') !== 'hide';
        $list = ($content['currentPage']['slug'] ?? null) === '' ? '' : priceList($services, $directionSlugs); ?>
<section class="section catalog" id="<?= $id ?>">
  <div class="wrap">
    <div class="section-heading"><div><?= $kicker . $title ?><div class="section-copy"><?= $copy ?></div></div><?= $button ?></div>
        <?php if ($showDirections && $directions): ?><div class="service-grid"><?= implode('', array_map('serviceCard', $directions)) ?></div><?php endif; ?>
        <?= $list ?>
  </div>
</section>
<?php elseif ($type === 'feature'):
        $photo = picture($block['image'], $block['imageAlt'], '', $tag === 'h1'); ?>
<section id="<?= $id ?>" class="section feature">
  <div class="wrap feature-grid<?= $photo ? '' : ' feature-grid--text' ?>">
    <?php if ($photo): ?><div class="feature-image"><?= $photo ?></div><?php endif; ?>
    <div class="feature-copy"><?= $kicker . $title . $copy . serviceMeta($service) . $button ?></div>
  </div>
</section>
<?php elseif ($type === 'contact'): ?>
<section id="<?= $id ?>" class="section contact-section">
  <div class="wrap"><div class="contact-panel">
    <div><?= $kicker . $title ?><div class="section-copy"><?= $copy ?></div></div>
    <div class="contact-actions">
      <?= $tag === 'h1' || $block['id'] === 'contacts-info' ? contactDetails($content['site']) : '' ?>
      <?= $button ?>
    </div>
  </div></div>
</section>
<?php else: ?>
<section id="<?= $id ?>" class="section <?= $type === 'intro' ? 'intro-section' : 'text-section' ?>">
  <div class="wrap"><div class="reading-width"><?= $kicker . $title . $copy . serviceMeta($service) . $button ?></div></div>
</section>
<?php endif;
    return ob_get_clean();
}

function documentPage(string $title, string $body, string $description = '', string $robots = '', string $script = '/site.js?v=2', string $style = '/site.css?v=6'): string
{
    ob_start(); ?>
<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f9f8f6">
  <title><?= escape($title) ?></title>
  <?php if ($description): ?><meta name="description" content="<?= escape($description) ?>"><?php endif; ?>
  <?php if ($robots): ?><meta name="robots" content="<?= escape($robots) ?>"><?php endif; ?>
  <link rel="icon" type="image/png" href="/media/icon.png">
  <link rel="stylesheet" href="/fonts.css">
  <link rel="stylesheet" href="<?= escape($style) ?>">
  <?php if ($script): ?><script type="module" src="<?= escape($script) ?>"></script><?php endif; ?>
</head>
<body><?= $body ?></body>
</html>
<?php return ob_get_clean();
}

function renderPage(array $content, array $page, string $path, ?array $service = null, bool $noIndex = false): string
{
    $content['currentPage'] = $page;
    $blocks = array_values(array_filter($page['blocks'], 'visible'));
    if ($service !== null && !$page['blocks']) {
        $blocks = [[
            'id' => 'service-details', 'type' => 'intro', 'title' => $page['title'],
            'eyebrow' => $page['category'] ?? '', 'text' => $page['description'],
            'button' => 'Записаться', 'href' => '#booking',
        ]];
    }
    $first = null;
    foreach ($blocks as $index => $block) {
        if (!empty($block['title']) || ($block['type'] === 'hero' && !empty($block['accent']))) {
            $first = $index;
            break;
        }
    }
    $site = $content['site'];
    $home = ($page['slug'] ?? null) === '';
    $title = $home ? $site['brand'] . ' — клиника косметологии' : $page['title'] . ' — ' . $site['brand'];
    ob_start(); ?>
<a class="skip-link" href="#main">Перейти к содержимому</a>
<?= siteHeader($content, $path) ?>
<main id="main"<?= ($blocks[0]['type'] ?? '') === 'hero' ? ' class="main-with-hero"' : '' ?>>
  <?php if ($first === null): ?><h1 class="sr-only"><?= escape($page['title']) ?></h1><?php endif; ?>
  <?php foreach ($blocks as $index => $block): ?>
    <?= renderBlock($content, $block, $index === $first ? 'h1' : 'h2', $blocks[$index + 1]['id'] ?? null, $index === $first ? $service : null) ?>
  <?php endforeach; ?>
</main>
<?= siteFooter($content) ?>
<?= $home ? action($content, $site['booking']['floatingButton'] ?? bundledContent()['schema']['defaultFloatingButton'], '#booking', 'button floating-booking') : '' ?>
<?= bookingDialog($content, $service) ?>
<?php return documentPage($title, ob_get_clean(), $page['description'] ?? '', $noIndex ? 'noindex' : '');
}

function adminPage(string $path): string
{
    ob_start(); ?>
<div class="admin-app" id="admin" data-api-path="<?= escape($path) ?>/api">
  <main class="login-shell">
    <div class="login-card">
      <a href="/" class="admin-wordmark"><?= BRAND_MARK ?><span>Клиника</span></a>
      <h1>Вход в админку</h1>
      <form id="login-form" method="post" action="<?= escape($path) ?>/api/login" hidden>
        <label>Логин<input name="username" autocomplete="username" required></label>
        <label>Пароль<input name="password" type="password" autocomplete="current-password" required maxlength="128"></label>
        <button class="admin-primary" type="submit">Войти</button>
        <p class="form-message" role="alert"></p>
      </form>
      <p id="admin-loading" role="status">Открываем админку…</p>
      <noscript>Для работы админки нужен JavaScript.</noscript>
    </div>
  </main>
</div>
<?php return documentPage('Админка клиники', ob_get_clean(), '', 'noindex, nofollow', $path . '/assets/admin.js', $path . '/assets/admin.css');
}

function infoPage(string $title, string $text = ''): string
{
    $body = '<main class="section intro-section"><div class="wrap"><h1>' . escape($title) . '</h1>'
        . ($text === '' ? '' : '<p>' . escape($text) . '</p>') . '</div></main>';
    return documentPage($title, $body, '', 'noindex, nofollow', '');
}
