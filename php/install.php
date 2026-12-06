<?php
declare(strict_types=1);

require __DIR__ . '/app/bootstrap.php';
require __DIR__ . '/app/database.php';
require __DIR__ . '/app/views.php';

function setupField(string $name, string $title, string $value = '', string $type = 'text', bool $required = false): string
{
    return '<label>' . escape($title) . '<input name="' . escape($name) . '" type="' . $type . '" value="'
        . escape($value) . '"' . ($required ? ' required' : '') . '></label>';
}

function postedText(string $key, string $default = ''): string
{
    $value = $_POST[$key] ?? $default;
    if (!is_string($value)) {
        throw new RequestError('Проверьте поля установки.');
    }
    return $value;
}

function prepareDataFolder(string $input): string
{
    $folder = rtrim(trim($input), '/');
    if ($folder === '' || !str_starts_with($folder, '/')) {
        throw new RequestError('Укажите полный путь к папке данных.');
    }
    $root = realpath($_SERVER['DOCUMENT_ROOT'] ?: __DIR__) ?: realpath(__DIR__);
    $parent = realpath(dirname($folder));
    $resolved = realpath($folder) ?: ($parent ? $parent . '/' . basename($folder) : '');
    if ($resolved === '' || $resolved === $root || str_starts_with($resolved, $root . '/')) {
        throw new RequestError('Укажите папку данных вне корня сайта. Её родительская папка должна существовать.');
    }
    if ((!is_dir($folder) && !@mkdir($folder, 0700)) || !is_writable($folder)) {
        throw new RequestError('PHP не может записывать в папку данных. Проверьте права и настройки хостинга.');
    }
    $folder = realpath($folder);
    if ($folder === false || $folder === $root || str_starts_with($folder, $root . '/')) {
        throw new RequestError('Выберите папку данных вне корня сайта.');
    }
    if ((!is_dir($folder . '/uploads') && !@mkdir($folder . '/uploads', 0700)) || !is_writable($folder . '/uploads')) {
        throw new RequestError('Не удалось создать папку для загружаемых файлов.');
    }
    return $folder;
}

function setupConfig(array $drivers, string $defaultData): array
{
    $driver = postedText('driver');
    if (!in_array($driver, ['sqlite', 'mysql'], true) || !in_array($driver, $drivers, true)) {
        throw new RequestError('Выберите доступный драйвер базы данных.');
    }
    $path = trim(postedText('admin_path'));
    if ($path !== '' && !adminPathIsValid($path)) {
        throw new RequestError('Введите путь /s/ или /studio- с 24–64 строчными латинскими буквами, цифрами или дефисами после префикса.');
    }
    $config = [
        'admin_path' => $path ?: '/s/' . bin2hex(random_bytes(24)),
        'data_dir' => prepareDataFolder(postedText('data_dir', $defaultData)),
        'database' => ['driver' => $driver],
    ];
    if ($driver === 'mysql') {
        $host = trim(postedText('db_host', 'localhost'));
        $name = trim(postedText('db_name'));
        $user = trim(postedText('db_user'));
        $port = filter_var(postedText('db_port'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 65535]]);
        if (!preg_match('/^[a-z0-9._:-]{1,253}$/iD', $host) || !preg_match('/^[a-z0-9_-]{1,64}$/iD', $name)
            || $user === '' || strlen($user) > 100 || $port === false) {
            throw new RequestError('Проверьте адрес сервера, порт, имя базы и пользователя MySQL.');
        }
        $config['database'] += ['host' => $host, 'port' => $port, 'name' => $name, 'user' => $user, 'password' => postedText('db_password')];
    }
    return $config;
}

function saveSetup(array $config, string $username, string $password, string $file): void
{
    try {
        $db = new StudioDatabase($config);
        $db->createSchema();
    } catch (PDOException) {
        throw new RequestError('Не удалось создать таблицы. Проверьте реквизиты базы и права на запись.');
    }
    $temporary = tempnam(__DIR__, '.setup-');
    if ($temporary === false) {
        throw new RequestError('PHP не может записать config.php в папке сайта.');
    }
    $configured = false;
    try {
        $source = "<?php\nreturn " . var_export($config, true) . ";\n";
        if (file_put_contents($temporary, $source) !== strlen($source) || !chmod($temporary, 0600)) {
            throw new RequestError('PHP не может записать config.php в папке сайта.');
        }
        $hash = newPasswordHash($password);
        $db->transaction(function () use ($db, $username, $hash, $temporary, $file, &$configured) {
            if ($db->query('SELECT id FROM lumea_admin WHERE id = 1')->fetchColumn()) {
                throw new RequestError('В этой базе уже установлен сайт Luméa. Укажите новую базу или восстановите прежний config.php.', 409);
            }
            $db->query('INSERT INTO lumea_content (id, revision, data) VALUES (1, 1, ?)', [encodeJson(bundledContent()['seed'])]);
            $db->query('INSERT INTO lumea_admin (id, username, password) VALUES (1, ?, ?)', [$username, $hash]);
            if (!rename($temporary, $file)) {
                throw new RequestError('Не удалось сохранить config.php.');
            }
            $configured = true;
        });
    } catch (Throwable $error) {
        if ($configured) {
            unlink($file);
        }
        throw $error;
    } finally {
        if (is_file($temporary)) {
            unlink($temporary);
        }
    }
}

baseHeaders();
privateHeaders();
try {
    $file = __DIR__ . '/config.php';
    if (is_file($file)) {
        sendHtml(infoPage('Страница не найдена'), 404);
    }
    $lock = @fopen(__DIR__ . '/.install.lock', 'c');
    if (!$lock || !flock($lock, LOCK_EX)) {
        throw new RequestError('Откройте PHP права на запись в корень сайта для установки.');
    }
    if (is_file($file)) {
        sendHtml(infoPage('Страница не найдена'), 404);
    }
    if (!class_exists(PDO::class)) {
        throw new RequestError('Включите расширение PDO в настройках PHP на хостинге.');
    }
    $drivers = array_intersect(['sqlite', 'mysql'], PDO::getAvailableDrivers());
    if (!$drivers) {
        throw new RequestError('Включите pdo_sqlite или pdo_mysql в настройках PHP на хостинге.');
    }
    $keyFile = __DIR__ . '/install-key.php';
    if (!is_file($keyFile)) {
        $key = bin2hex(random_bytes(24));
        $keySource = "<?php\nreturn '$key';\n";
        if (file_put_contents($keyFile, $keySource) !== strlen($keySource)) {
            throw new RequestError('PHP не может создать install-key.php в папке сайта.');
        }
        chmod($keyFile, 0600);
    }
    $defaultData = dirname(__DIR__) . '/lumea-data-' . substr(hash('sha256', __DIR__), 0, 8);
    $failure = '';
    $status = 200;
    if (requestMethod() === 'POST') {
        try {
            $key = require $keyFile;
            if (!hash_equals($key, trim(postedText('install_key')))) {
                throw new RequestError('Проверьте код из файла install-key.php.', 403);
            }
            $username = trim(postedText('username'));
            $password = postedText('password');
            $length = textLength($password);
            if ($username === '' || textLength($username) > 80 || $length < 12 || $length > 128 || $password !== postedText('repeat')) {
                throw new RequestError('Укажите логин и повторите пароль длиной от 12 до 128 символов.');
            }
            $config = setupConfig($drivers, $defaultData);
            saveSetup($config, $username, $password, $file);
            @unlink($keyFile);
            header('Location: ' . $config['admin_path'], true, 303);
            exit;
        } catch (RequestError $error) {
            $failure = $error->getMessage();
            $status = $error->status;
        }
    }
    flock($lock, LOCK_UN);
    fclose($lock);
    ob_start(); ?>
<main class="setup-shell">
  <article class="setup-card">
    <a class="setup-brand" href="/">Luméa</a>
    <h1>Установка сайта</h1>
    <p>Настройте вход в админку и выберите, где будут храниться данные сайта.</p>
    <?php if ($failure): ?><p class="setup-error" role="alert"><?= escape($failure) ?></p><?php endif; ?>
    <form method="post" action="/install.php">
      <fieldset><legend>Подтверждение доступа</legend>
        <?= setupField('install_key', 'Код из install-key.php', '', 'text', true) ?>
        <small>Откройте этот файл в файловом менеджере хостинга и скопируйте значение после return.</small>
      </fieldset>
      <fieldset><legend>Админка</legend>
        <?= setupField('username', 'Логин', 'admin_studio', 'text', true) ?>
        <div class="setup-grid">
          <?= setupField('password', 'Пароль', '', 'password', true) ?>
          <?= setupField('repeat', 'Повторите пароль', '', 'password', true) ?>
        </div>
        <?= setupField('admin_path', 'Постоянный путь админки') ?>
        <small>Оставьте поле пустым, чтобы создать случайный адрес. Для переноса можно указать прежний путь.</small>
      </fieldset>
      <fieldset><legend>Хранение данных</legend>
        <label>База данных<select name="driver">
          <?php if (in_array('sqlite', $drivers, true)): ?><option value="sqlite">SQLite</option><?php endif; ?>
          <?php if (in_array('mysql', $drivers, true)): ?><option value="mysql">MySQL / MariaDB</option><?php endif; ?>
        </select></label>
        <?= setupField('data_dir', 'Папка данных вне корня сайта', $defaultData, 'text', true) ?>
        <?php if (in_array('mysql', $drivers, true)): ?>
          <details <?= !in_array('sqlite', $drivers, true) ? ' open' : '' ?>><summary>Реквизиты MySQL / MariaDB</summary>
            <div class="setup-grid">
              <?= setupField('db_host', 'Сервер', 'localhost') ?>
              <?= setupField('db_port', 'Порт', '3306', 'number') ?>
              <?= setupField('db_name', 'Имя базы') ?>
              <?= setupField('db_user', 'Пользователь') ?>
              <?= setupField('db_password', 'Пароль базы', '', 'password') ?>
            </div>
          </details>
        <?php endif; ?>
      </fieldset>
      <button type="submit">Установить сайт</button>
    </form>
  </article>
</main>
<?php sendHtml(documentPage('Установка Luméa', ob_get_clean(), '', 'noindex, nofollow', '', '/install.css'), $status);
} catch (RequestError $error) {
    sendHtml(infoPage('Установка сайта', $error->getMessage()), $error->status);
} catch (Throwable $error) {
    error_log('Luméa install: ' . $error->getMessage());
    sendHtml(infoPage('Установка сайта', 'Проверьте журнал PHP и права на запись в папки сайта и данных.'), 500);
}
