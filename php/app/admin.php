<?php
declare(strict_types=1);

function sessionCookie(string $path, string $token, int $expires): void
{
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    setcookie(SESSION_NAME, $token, [
        'expires' => $expires,
        'path' => $path,
        'secure' => $https || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https',
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
}

function createAdminSession(StudioDatabase $db): array
{
    $token = bin2hex(random_bytes(32));
    $csrf = bin2hex(random_bytes(32));
    $expires = time() + SESSION_AGE;
    $db->query('DELETE FROM lumea_sessions WHERE expires <= ?', [time()]);
    $db->query('INSERT INTO lumea_sessions (id, csrf, expires) VALUES (?, ?, ?)', [hash('sha256', $token), $csrf, $expires]);
    return ['token' => $token, 'csrf' => $csrf, 'expires' => $expires];
}

function requireAdmin(StudioDatabase $db): array
{
    $token = $_COOKIE[SESSION_NAME] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token)) {
        throw new RequestError('Войдите в админку.', 401);
    }
    $id = hash('sha256', $token);
    $session = $db->query('SELECT csrf FROM lumea_sessions WHERE id = ? AND expires > ?', [$id, time()])->fetch();
    if (!$session) {
        throw new RequestError('Сессия истекла. Войдите снова.', 401);
    }
    $csrf = $_SERVER['HTTP_X_STUDIO_CSRF'] ?? '';
    if (!isRead() && !hash_equals($session['csrf'], $csrf)) {
        throw new RequestError('Обновите страницу и повторите запрос.', 403);
    }
    return $session + ['id' => $id];
}

function adminLogin(StudioDatabase $db, string $path): never
{
    if (($_SERVER['HTTP_X_STUDIO_REQUEST'] ?? '') !== 'admin') {
        throw new RequestError('Обновите страницу и повторите запрос.', 403);
    }
    $key = 'login:' . hash('sha256', requestIp());
    if (!$db->limit($key, 8, 900)) {
        throw new RequestError('Слишком много попыток. Попробуйте через 15 минут.', 429);
    }
    $data = requestJson();
    $username = $data['username'] ?? null;
    $password = $data['password'] ?? null;
    if (!is_string($username) || !is_string($password) || textLength($password) > 128) {
        throw new RequestError('Введите логин и пароль.');
    }
    $admin = $db->query('SELECT username, password FROM lumea_admin WHERE id = 1')->fetch();
    if (!password_verify(passwordValue($password), $admin['password']) || !hash_equals($admin['username'], $username)) {
        throw new RequestError('Неверный логин или пароль.', 401);
    }
    $session = $db->transaction(function () use ($db, $key, $admin) {
        $db->query('UPDATE lumea_admin SET password = password WHERE id = 1');
        $stored = $db->query('SELECT password FROM lumea_admin WHERE id = 1')->fetchColumn();
        if (!hash_equals($admin['password'], $stored)) {
            throw new RequestError('Пароль был изменён. Войдите снова.', 401);
        }
        $db->query('DELETE FROM lumea_limits WHERE limit_key = ?', [$key]);
        return createAdminSession($db);
    });
    sessionCookie($path, $session['token'], $session['expires']);
    sendJson(['csrf' => $session['csrf']]);
}

function changeAdminPassword(StudioDatabase $db, array $session, string $path): never
{
    $data = requestJson();
    $current = $data['current'] ?? null;
    $password = $data['password'] ?? null;
    if (!is_string($current) || textLength($current) > 128 || !is_string($password)
        || textLength($password) < 12 || textLength($password) > 128 || $current === $password) {
        throw new RequestError('Введите новый пароль длиной от 12 до 128 символов. Он должен отличаться от текущего.');
    }
    if (!$db->limit('password:' . $session['id'], 6, 900)) {
        throw new RequestError('Слишком много попыток. Попробуйте через 15 минут.', 429);
    }
    $stored = $db->query('SELECT password FROM lumea_admin WHERE id = 1')->fetchColumn();
    if (!password_verify(passwordValue($current), $stored)) {
        throw new RequestError('Текущий пароль введён неверно.');
    }
    $hash = newPasswordHash($password);
    $new = $db->transaction(function () use ($db, $hash, $stored) {
        $changed = $db->query('UPDATE lumea_admin SET password = ? WHERE id = 1 AND password = ?', [$hash, $stored])->rowCount();
        if (!$changed) {
            throw new RequestError('Пароль уже изменён. Войдите в админку заново.');
        }
        $db->query('DELETE FROM lumea_sessions');
        return createAdminSession($db);
    });
    sessionCookie($path, $new['token'], $new['expires']);
    sendJson(['csrf' => $new['csrf']]);
}

function saveContent(StudioDatabase $db): never
{
    $data = requestJson();
    $revision = $data['revision'] ?? null;
    $content = cleanContent($data['content'] ?? null);
    if (!is_int($revision)) {
        throw new RequestError('Обновите страницу и повторите запрос.');
    }
    $changed = $db->query('UPDATE lumea_content SET data = ?, revision = revision + 1 WHERE id = 1 AND revision = ?', [encodeJson($content), $revision])->rowCount();
    if (!$changed) {
        throw new RequestError('Кто-то уже обновил сайт. Откройте админку заново, чтобы увидеть изменения.', 409);
    }
    sendJson(['content' => $content, 'revision' => $revision + 1]);
}

function bookingList(StudioDatabase $db): never
{
    $cursor = filter_var($_GET['before'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    $rows = $db->query('SELECT seq, id, name, phone, service, created, done FROM lumea_bookings WHERE seq < ? ORDER BY seq DESC LIMIT 101', [$cursor ?: PHP_INT_MAX])->fetchAll();
    $bookings = array_slice($rows, 0, 100);
    foreach ($bookings as &$booking) {
        $booking['cursor'] = (int)$booking['seq'];
        unset($booking['seq']);
        $booking['created'] = (int)$booking['created'];
        $booking['done'] = (int)$booking['done'];
    }
    sendJson(['bookings' => $bookings, 'next' => count($rows) > 100 ? $bookings[99]['cursor'] : null]);
}

function updateBooking(StudioDatabase $db, string $id): never
{
    $done = requestJson()['done'] ?? null;
    if (!is_bool($done)) {
        throw new RequestError('Укажите статус заявки.');
    }
    $changed = $db->query('UPDATE lumea_bookings SET done = ? WHERE id = ?', [(int)$done, $id])->rowCount();
    if (!$changed && !$db->query('SELECT id FROM lumea_bookings WHERE id = ?', [$id])->fetchColumn()) {
        throw new RequestError('Заявка не найдена.', 404);
    }
    http_response_code(204);
    exit;
}

function adminRequest(StudioDatabase $db, array $config, string $path): never
{
    privateHeaders();
    $adminPath = $config['admin_path'];
    $route = substr($path, strlen($adminPath));
    $method = requestMethod();
    switch ($method . ' ' . $route) {
        case 'GET ':
        case 'HEAD ':
            sendHtml(adminPage($adminPath));
        case 'POST /api/login':
            adminLogin($db, $adminPath);
    }
    if (isRead() && preg_match('~^/assets/admin\.(js|css)$~D', $route, $match)) {
        $type = $match[1] === 'js' ? 'text/javascript' : 'text/css';
        sendMedia(__DIR__ . '/admin/admin.' . $match[1], $type . '; charset=utf-8');
    }
    if (isRead() && in_array($route, ['/assets/service-import.js', '/assets/vendor/xlsx.mjs'], true)) {
        sendMedia(__DIR__ . '/admin/' . substr($route, strlen('/assets/')), 'text/javascript; charset=utf-8');
    }
    if (!str_starts_with($route, '/api/')) {
        sendHtml(infoPage('Страница не найдена'), 404);
    }
    $session = requireAdmin($db);
    switch ($method . ' ' . $route) {
        case 'GET /api/content':
            sendJson($db->content() + ['csrf' => $session['csrf']]);
        case 'PUT /api/content':
            saveContent($db);
        case 'POST /api/logout':
            $db->query('DELETE FROM lumea_sessions WHERE id = ?', [$session['id']]);
            sessionCookie($adminPath, '', 1);
            http_response_code(204);
            exit;
        case 'POST /api/password':
            changeAdminPassword($db, $session, $adminPath);
        case 'POST /api/media':
            uploadMedia($config['data_dir'] . '/uploads');
        case 'GET /api/bookings':
            bookingList($db);
    }
    if ($method === 'PATCH' && preg_match('~^/api/bookings/([a-f0-9]{32})$~D', $route, $match)) {
        updateBooking($db, $match[1]);
    }
    throw new RequestError('Адрес не найден.', 404);
}
