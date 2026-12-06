<?php
declare(strict_types=1);

require __DIR__ . '/app/bootstrap.php';
require __DIR__ . '/app/database.php';
require __DIR__ . '/app/content.php';
require __DIR__ . '/app/views.php';
require __DIR__ . '/app/media.php';
require __DIR__ . '/app/admin.php';

function bookingResponse(array $content, string $message, bool $ok, int $status = 200): never
{
    if (str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json')) {
        sendJson([$ok ? 'message' : 'error' => $message], $status);
    }
    $title = $ok ? 'Заявка отправлена' : 'Проверьте заявку';
    $page = [
        'title' => $title,
        'blocks' => [[
            'id' => 'booking-result', 'type' => 'intro', 'title' => $title, 'text' => $message,
            'button' => $ok ? 'На главную' : 'Заполнить заявку', 'href' => $ok ? '/' : '/#feedback',
        ]],
    ];
    sendHtml(renderPage($content, $page, '/booking', null, true), $status);
}

function bookingRequest(StudioDatabase $db, array $content): never
{
    $booking = $content['site']['booking'];
    if (isRead()) {
        $link = bookingHref($content);
        if ($link !== '/booking') {
            header('Location: ' . $link, true, 302);
            exit;
        }
        $title = 'Онлайн-запись пока недоступна';
        $page = ['title' => $title, 'blocks' => [[
            'id' => 'booking-info', 'type' => 'contact', 'title' => $title, 'button' => 'На главную', 'href' => '/',
        ]]];
        sendHtml(renderPage($content, $page, '/booking', null, true));
    }
    if (requestMethod() !== 'POST') {
        throw new RequestError('Адрес не найден.', 404);
    }
    if (!empty($_POST['website'])) {
        bookingResponse($content, $booking['success'], true);
    }
    $name = is_string($_POST['name'] ?? null) ? trim($_POST['name']) : '';
    $phone = is_string($_POST['phone'] ?? null) ? trim($_POST['phone']) : '';
    $length = textLength($name);
    $digits = strlen(preg_replace('/\D/', '', $phone));
    if ($length < 2 || $length > 100 || strlen($phone) > 32 || !preg_match('/^[+()\d .-]+$/D', $phone)
        || $digits < 7 || $digits > 15 || ($_POST['consent'] ?? '') !== 'yes') {
        bookingResponse($content, 'Проверьте имя, номер телефона и согласие на обработку данных.', false, 400);
    }
    if (!$db->limit('booking:' . hash('sha256', requestIp()), 8, 600)) {
        bookingResponse($content, 'Слишком много заявок. Попробуйте чуть позже.', false, 429);
    }
    $slug = $_POST['service'] ?? '';
    $service = is_string($slug) ? findItem($content['services'], $slug) : null;
    $label = $service && $service['visible'] ? $service['title'] : '';
    $db->query('INSERT INTO lumea_bookings (id, name, phone, service, created) VALUES (?, ?, ?, ?, ?)', [
        bin2hex(random_bytes(16)), $name, $phone, $label, (int)floor(microtime(true) * 1000),
    ]);
    bookingResponse($content, $booking['success'] ?: 'Заявка отправлена.', true);
}

baseHeaders();
$path = requestPath();
$configFile = __DIR__ . '/config.php';
$adminApi = false;
try {
    if (!is_file($configFile)) {
        privateHeaders();
        sendHtml(infoPage('Сайт готов к установке', 'Откройте /install.php, чтобы настроить сайт.'), 503);
    }
    $config = require $configFile;
    $adminPath = $config['admin_path'];
    if ($path === $adminPath || str_starts_with($path, $adminPath . '/')) {
        privateHeaders();
        $adminApi = str_starts_with($path, $adminPath . '/api/');
        adminRequest(new StudioDatabase($config), $config, $path);
    }
    if (isRead() && preg_match('~^/uploads/([a-f0-9]{32}\.(jpg|png|webp|mp4|webm))$~D', $path, $match)) {
        header('Cache-Control: public, max-age=31536000, immutable');
        sendMedia($config['data_dir'] . '/uploads/' . $match[1], MEDIA_TYPES[$match[2]], true);
    }
    $db = new StudioDatabase($config);
    $content = $db->content()['content'];
    if ($path === '/booking') {
        bookingRequest($db, $content);
    }
    if (isRead() && preg_match('~^/services/([a-z0-9-]+)$~D', $path, $match)) {
        $item = findItem($content['services'], $match[1]);
        if ($item && $item['visible']) {
            sendHtml(renderPage($content, $item, $path, $item));
        }
    }
    if (isRead()) {
        $slug = in_array($path, ['/', '/index.php'], true) ? '' : substr($path, 1);
        $page = findItem($content['pages'], $slug);
        if ($page && $page['visible']) {
            sendHtml(renderPage($content, $page, $slug === '' ? '/' : $path));
        }
    }
    $page = ['title' => 'Страница не найдена', 'blocks' => [[
        'id' => 'not-found', 'type' => 'intro', 'eyebrow' => '404',
        'title' => 'Страница не найдена', 'button' => 'На главную', 'href' => '/',
    ]]];
    sendHtml(renderPage($content, $page, $path, null, true), 404);
} catch (RequestError $error) {
    if ($adminApi) {
        sendJson(['error' => $error->getMessage()], $error->status);
    }
    sendHtml(infoPage($error->getMessage()), $error->status);
} catch (Throwable $error) {
    error_log('Luméa: ' . $error->getMessage());
    if ($adminApi) {
        sendJson(['error' => 'Произошла ошибка. Повторите попытку.'], 500);
    }
    sendHtml(infoPage('Произошла ошибка', 'Попробуйте обновить страницу.'), 500);
}
