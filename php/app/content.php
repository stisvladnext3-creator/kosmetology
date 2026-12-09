<?php
declare(strict_types=1);

function safeHref(mixed $value, string $mode = 'link'): string
{
    if (!is_string($value) || $value === '' || preg_match('/[\s\x00-\x1f\x7f]/u', $value) || str_contains($value, '\\')) {
        return '';
    }
    if ($mode !== 'external' && str_starts_with($value, '/') && !str_starts_with($value, '//')) {
        return $value;
    }
    if ($mode === 'link' && str_starts_with($value, '#')) {
        return $value;
    }
    $parts = parse_url($value);
    $scheme = strtolower($parts['scheme'] ?? '');
    if ($mode === 'link' && in_array($scheme, ['tel', 'mailto'], true)) {
        return $value;
    }
    if (!empty($parts['host']) && ($scheme === 'https' || ($mode === 'link' && $scheme === 'http'))) {
        return $value;
    }
    return '';
}

function cleanFields(mixed $input, array $schema): array
{
    if (!is_array($input)) {
        throw new RequestError('Неверный формат данных.');
    }
    $result = [];
    foreach ($schema as $field) {
        $key = $field['key'];
        $type = $field['type'];
        $title = $field['title'];
        $raw = $input[$key] ?? $field['defaultValue'] ?? '';
        $max = match ($type) { 'textarea' => 4000, 'text' => 250, default => 1500 };
        if (!is_string($raw) || textLength($raw) > $max) {
            throw new RequestError("Проверьте поле «$title».");
        }
        $value = trim($raw);
        if (isset($field['options']) && !array_key_exists($value, $field['options'])) {
            throw new RequestError("Проверьте поле «$title».");
        }
        if ($value !== '' && in_array($type, ['link', 'image', 'video', 'external'], true) && safeHref($value, $type) === '') {
            throw new RequestError("Проверьте адрес в поле «$title».");
        }
        $result[$key] = $value;
    }
    return $result;
}

function cleanList(mixed $items, int $max, callable $parse): array
{
    if (!is_array($items) || !array_is_list($items) || count($items) > $max) {
        throw new RequestError("Допустимо до $max элементов в списке.");
    }
    return array_map($parse, $items);
}

function uniqueItems(array $items, string $key, string $error): array
{
    if (count(array_unique(array_column($items, $key))) !== count($items)) {
        throw new RequestError($error);
    }
    return $items;
}

function visible(array $item): bool
{
    return ($item['visible'] ?? true) !== false;
}

function validSlug(string $slug): bool
{
    return preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D', $slug) === 1;
}

function cleanLinks(mixed $items, array $schema): array
{
    return cleanList($items, 24, function ($item) use ($schema) {
        $link = cleanFields($item, $schema);
        if (($link['title'] === '' || $link['href'] === '') && visible($item)) {
            throw new RequestError('Укажите название и адрес для видимой ссылки.');
        }
        return $link + ['visible' => visible($item)];
    });
}

function cleanBlocks(mixed $items, array $types): array
{
    $blocks = cleanList($items, 30, function ($item) use ($types) {
        $id = $item['id'] ?? '';
        $type = $item['type'] ?? '';
        if (!is_string($id) || !validSlug($id) || strlen($id) > 80 || !is_string($type) || !isset($types[$type])) {
            throw new RequestError('Неверный тип или идентификатор блока.');
        }
        return cleanFields($item, $types[$type]['fields']) + ['id' => $id, 'type' => $type, 'visible' => visible($item)];
    });
    return uniqueItems($blocks, 'id', 'На странице не могут повторяться идентификаторы блоков.');
}

function cleanContent(mixed $input): array
{
    if (!is_array($input) || !is_array($input['site'] ?? null)) {
        throw new RequestError('Неверный формат сайта.');
    }
    $schema = bundledContent()['schema'];
    $site = $input['site'];
    $siteData = cleanFields($site, $schema['siteFields']);
    if ($siteData['brand'] === '') {
        throw new RequestError('Укажите название клиники.');
    }
    $pages = cleanList($input['pages'] ?? null, 60, function ($item) use ($schema) {
        $page = cleanFields($item, $schema['pageFields']);
        $slug = $page['slug'];
        $reserved = ['admin', 'api', 'booking', 'fonts', 'media', 'uploads', 's'];
        if ($page['title'] === '' || strlen($slug) > 70 || ($slug !== '' && (!validSlug($slug) || in_array($slug, $reserved, true)))) {
            throw new RequestError('Укажите название страницы и адрес из латинских букв, цифр и дефисов.');
        }
        return $page + ['visible' => $slug === '' || visible($item), 'blocks' => cleanBlocks($item['blocks'] ?? null, $schema['blockTypes'])];
    });
    $pages = uniqueItems($pages, 'slug', 'Адреса страниц должны быть уникальными.');
    if (!in_array('', array_column($pages, 'slug'), true)) {
        throw new RequestError('Главная страница обязательна.');
    }
    $services = cleanList($input['services'] ?? null, $schema['maxServices'], function ($item) use ($schema) {
        $service = cleanFields($item, $schema['serviceFields']);
        if ($service['title'] === '' || !validSlug($service['slug']) || strlen($service['slug']) > 70) {
            throw new RequestError('Укажите название услуги и адрес из латинских букв, цифр и дефисов.');
        }
        $sourceId = $item['sourceId'] ?? '';
        if (!is_string($sourceId) || ($sourceId !== '' && !preg_match('/^\d{1,32}$/D', $sourceId))) {
            throw new RequestError('Некорректный ID услуги.');
        }
        return $service + ['sourceId' => $sourceId, 'visible' => visible($item), 'blocks' => cleanBlocks($item['blocks'] ?? null, $schema['blockTypes'])];
    });
    uniqueItems(array_filter($services, fn($item) => $item['sourceId'] !== ''), 'sourceId', 'ID услуг должны быть уникальными.');
    $footer = $site['footer'] ?? null;
    return [
        'serviceCatalogVersion' => ($input['serviceCatalogVersion'] ?? 0) === 1 ? 1 : 0,
        'site' => $siteData + [
            'nav' => cleanLinks($site['nav'] ?? null, $schema['navFields']),
            'footer' => cleanFields($footer, $schema['footerFields']) + [
                'visible' => visible($footer),
                'links' => cleanLinks($footer['links'] ?? null, $schema['navFields']),
            ],
            'booking' => cleanFields($site['booking'] ?? null, $schema['bookingFields']),
        ],
        'pages' => $pages,
        'services' => uniqueItems($services, 'slug', 'Адреса услуг должны быть уникальными.'),
    ];
}

function withStudioServices(array $content): array
{
    if (($content['serviceCatalogVersion'] ?? 0) === 1) {
        return $content;
    }
    $slugs = array_fill_keys(array_column($content['services'], 'slug'), true);
    $ids = array_fill_keys(array_column($content['services'], 'sourceId'), true);
    foreach (bundledContent()['seed']['services'] as $service) {
        if ($service['sourceId'] !== '' && !isset($slugs[$service['slug']]) && !isset($ids[$service['sourceId']])) {
            $content['services'][] = $service;
        }
    }
    $content['serviceCatalogVersion'] = 1;
    return $content;
}

function clinicText(string $value): string
{
    return str_replace(
        ['СТУДИЯ КОСМЕТОЛОГИИ', 'Студия косметологии', 'студия косметологии', 'УСЛУГИ СТУДИИ', 'Услуги студии', 'услуги студии', 'О СТУДИИ', 'О Студии', 'О студии', 'о студии', 'студии Luméa', 'Администратор студии', 'администратор студии', 'из настроек студии', 'СТУДИИ', 'Студии', 'студии', 'СТУДИЮ', 'Студию', 'студию', 'СТУДИЯ', 'Студия', 'студия'],
        ['КЛИНИКА КОСМЕТОЛОГИИ', 'Клиника косметологии', 'клиника косметологии', 'УСЛУГИ КЛИНИКИ', 'Услуги клиники', 'услуги клиники', 'О КЛИНИКЕ', 'О Клинике', 'О клинике', 'о клинике', 'клиники Luméa', 'Администратор клиники', 'администратор клиники', 'из настроек клиники', 'КЛИНИКИ', 'Клиники', 'клиники', 'КЛИНИКУ', 'Клинику', 'клинику', 'КЛИНИКА', 'Клиника', 'клиника'],
        $value,
    );
}

function withClinicCopy(array $content): array
{
    array_walk_recursive($content, function (&$value): void {
        if (is_string($value)) {
            $value = clinicText($value);
        }
    });
    return $content;
}

function findItem(array $items, string $slug): ?array
{
    foreach ($items as $item) {
        if ($item['slug'] === $slug) {
            return $item;
        }
    }
    return null;
}

function bookingHref(array $content): string
{
    return safeHref($content['site']['booking']['url'] ?? '', 'external') ?: '/booking';
}

function resolveHref(array $content, ?string $value): string
{
    $link = safeHref($value);
    if ($link === '#booking' || $link === '/#booking') {
        return bookingHref($content);
    }
    if (str_starts_with($link, '#')) {
        foreach ($content['currentPage']['blocks'] ?? [] as $block) {
            if (!$block['visible'] && '#' . $block['id'] === $link) {
                return '';
            }
        }
    }
    if (str_starts_with($link, '/') && $link !== '/') {
        $path = rtrim(preg_split('/[?#]/', $link, 2)[0], '/');
        $parts = explode('/', substr($path, 1));
        $item = match (true) {
            count($parts) === 1 => findItem($content['pages'], $parts[0]),
            count($parts) === 2 && $parts[0] === 'services' => findItem($content['services'], $parts[1]),
            default => null,
        };
        if ($item !== null && !$item['visible']) {
            return '';
        }
    }
    return $link;
}
