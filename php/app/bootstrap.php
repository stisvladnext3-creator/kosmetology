<?php
declare(strict_types=1);

const UPLOAD_LIMIT = 40 * 1024 * 1024;
const SESSION_NAME = 'studio_session';
const SESSION_AGE = 12 * 60 * 60;

class RequestError extends RuntimeException
{
    public function __construct(string $message, public readonly int $status = 400)
    {
        parent::__construct($message);
    }
}

function escape(?string $value): string
{
    return htmlspecialchars($value ?? '', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function requestPath(): string
{
    return rtrim(explode('?', $_SERVER['REQUEST_URI'] ?? '/', 2)[0], '/') ?: '/';
}

function requestMethod(): string
{
    return $_SERVER['REQUEST_METHOD'] ?? 'GET';
}

function isRead(): bool
{
    return in_array(requestMethod(), ['GET', 'HEAD'], true);
}

function baseHeaders(): void
{
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header("Content-Security-Policy: default-src 'self'; img-src 'self' https:; media-src 'self' https:; style-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'");
}

function privateHeaders(): void
{
    header('Cache-Control: no-store');
    header('X-Robots-Tag: noindex, nofollow');
    header('Referrer-Policy: no-referrer');
}

function sendHtml(string $html, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    if (requestMethod() !== 'HEAD') {
        echo $html;
    }
    exit;
}

function sendJson(array $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    if (requestMethod() !== 'HEAD') {
        echo encodeJson($data);
    }
    exit;
}

function encodeJson(array $data): string
{
    return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
}

function requestBody(int $limit): string
{
    $body = file_get_contents('php://input', false, null, 0, $limit + 1);
    if ($body === false || strlen($body) > $limit || (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > $limit) {
        throw new RequestError('Файл или данные слишком большие.', 413);
    }
    return $body;
}

function requestJson(): array
{
    try {
        $data = json_decode(requestBody(2 * 1024 * 1024), true, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException) {
        throw new RequestError('Неверный формат запроса.');
    }
    if (!is_array($data)) {
        throw new RequestError('Неверный формат запроса.');
    }
    return $data;
}

function bundledContent(): array
{
    static $data;
    return $data ??= json_decode(file_get_contents(__DIR__ . '/site-data.json'), true, 64, JSON_THROW_ON_ERROR);
}

function adminPathIsValid(string $path): bool
{
    return preg_match('~^/(?:s/|studio-)[a-z0-9][a-z0-9-]{23,63}$~D', $path) === 1;
}

function passwordValue(string $password): string
{
    return hash('sha256', $password);
}

function newPasswordHash(string $password): string
{
    return password_hash(passwordValue($password), PASSWORD_DEFAULT);
}

function textLength(string $text): int
{
    return preg_match_all('/./us', $text) ?: 0;
}

function requestIp(): string
{
    return $_SERVER['REMOTE_ADDR'] ?? '';
}
