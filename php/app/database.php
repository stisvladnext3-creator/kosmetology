<?php
declare(strict_types=1);

final class StudioDatabase
{
    public readonly PDO $pdo;

    public function __construct(array $config)
    {
        $database = $config['database'];
        if ($database['driver'] === 'mysql') {
            $dsn = "mysql:host={$database['host']};port={$database['port']};dbname={$database['name']};charset=utf8mb4";
            $this->pdo = new PDO($dsn, $database['user'], $database['password'], [PDO::ATTR_EMULATE_PREPARES => false]);
        } else {
            $path = $config['data_dir'] . '/studio.sqlite';
            $this->pdo = new PDO('sqlite:' . $path);
            $this->pdo->exec('PRAGMA busy_timeout = 5000');
            $this->pdo->exec('PRAGMA journal_mode = WAL');
        }
        $this->pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        $this->pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    }

    public function query(string $sql, array $params = []): PDOStatement
    {
        $statement = $this->pdo->prepare($sql);
        foreach (array_values($params) as $index => $value) {
            $statement->bindValue($index + 1, $value, is_int($value) ? PDO::PARAM_INT : PDO::PARAM_STR);
        }
        $statement->execute();
        return $statement;
    }

    public function transaction(callable $action): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $result = $action();
            $this->pdo->commit();
            return $result;
        } catch (Throwable $error) {
            $this->pdo->rollBack();
            throw $error;
        }
    }

    public function createSchema(): void
    {
        $mysql = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
        $text = $mysql ? 'MEDIUMTEXT' : 'TEXT';
        $sequence = $mysql ? 'BIGINT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
        $suffix = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
        $tables = [
            "lumea_content (id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, data $text NOT NULL)",
            "lumea_admin (id INTEGER PRIMARY KEY, username VARCHAR(80) NOT NULL, password VARCHAR(255) NOT NULL)",
            "lumea_sessions (id CHAR(64) PRIMARY KEY, csrf CHAR(64) NOT NULL, expires BIGINT NOT NULL)",
            "lumea_bookings (seq $sequence, id CHAR(32) NOT NULL UNIQUE, name VARCHAR(100) NOT NULL,
                phone VARCHAR(32) NOT NULL, service VARCHAR(250) NOT NULL, created BIGINT NOT NULL, done INTEGER NOT NULL DEFAULT 0)",
            "lumea_limits (limit_key VARCHAR(100) PRIMARY KEY, hits INTEGER NOT NULL, expires BIGINT NOT NULL)",
        ];
        foreach ($tables as $table) {
            $this->pdo->exec('CREATE TABLE IF NOT EXISTS ' . $table . $suffix);
        }
    }

    public function content(): array
    {
        $row = $this->query('SELECT revision, data FROM lumea_content WHERE id = 1')->fetch();
        return ['revision' => (int)$row['revision'], 'content' => withClinicCopy(withStudioServices(json_decode($row['data'], true, 64, JSON_THROW_ON_ERROR)))];
    }

    public function limit(string $key, int $maximum, int $interval): bool
    {
        return $this->transaction(function () use ($key, $maximum, $interval) {
            $now = time();
            $this->query('DELETE FROM lumea_limits WHERE expires <= ?', [$now]);
            $update = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql'
                ? 'ON DUPLICATE KEY UPDATE hits = hits + 1'
                : 'ON CONFLICT(limit_key) DO UPDATE SET hits = hits + 1';
            $this->query('INSERT INTO lumea_limits (limit_key, hits, expires) VALUES (?, 1, ?) ' . $update, [$key, $now + $interval]);
            return (int)$this->query('SELECT hits FROM lumea_limits WHERE limit_key = ?', [$key])->fetchColumn() <= $maximum;
        });
    }
}
