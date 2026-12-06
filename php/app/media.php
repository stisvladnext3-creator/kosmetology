<?php
declare(strict_types=1);

const MEDIA_TYPES = [
    'jpg' => 'image/jpeg',
    'png' => 'image/png',
    'webp' => 'image/webp',
    'mp4' => 'video/mp4',
    'webm' => 'video/webm',
];

function imageSignature(string $data, string $extension): bool
{
    return match ($extension) {
        'jpg' => str_starts_with($data, "\xff\xd8\xff"),
        'png' => str_starts_with($data, "\x89PNG\r\n\x1a\n"),
        'webp' => str_starts_with($data, 'RIFF') && substr($data, 8, 4) === 'WEBP',
        'mp4' => substr($data, 4, 4) === 'ftyp',
        'webm' => str_starts_with($data, "\x1a\x45\xdf\xa3"),
        default => false,
    };
}

function uploadMedia(string $folder): never
{
    $type = strtolower(explode(';', $_SERVER['CONTENT_TYPE'] ?? '', 2)[0]);
    $extension = array_search($type, MEDIA_TYPES, true);
    if ($extension === false) {
        throw new RequestError('Поддерживаются JPG, PNG, WebP, MP4 и WebM.');
    }
    $limit = str_starts_with($type, 'video/') ? UPLOAD_LIMIT : 8 * 1024 * 1024;
    $body = requestBody($limit);
    if (!imageSignature($body, $extension)) {
        throw new RequestError('Содержимое файла не соответствует формату.');
    }
    $filename = bin2hex(random_bytes(16)) . '.' . $extension;
    $temporary = tempnam($folder, 'upload-');
    try {
        if ($temporary === false || file_put_contents($temporary, $body) !== strlen($body)
            || !rename($temporary, $folder . '/' . $filename)) {
            throw new RuntimeException('Unable to write the uploaded file.');
        }
    } finally {
        if (is_string($temporary) && is_file($temporary)) {
            unlink($temporary);
        }
    }
    sendJson(['url' => '/uploads/' . $filename], 201);
}

function sendMedia(string $path, string $type, bool $range = false): never
{
    if (!is_file($path) || !is_readable($path)) {
        throw new RequestError('Файл не найден.', 404);
    }
    header('Content-Type: ' . $type);
    $size = filesize($path);
    $start = 0;
    $end = $size - 1;
    if ($range) {
        header('Accept-Ranges: bytes');
        $requested = $_SERVER['HTTP_RANGE'] ?? '';
        if ($requested !== '') {
            if (!preg_match('/^bytes=(\d*)-(\d*)$/D', $requested, $match) || ($match[1] === '' && $match[2] === '')) {
                header('Content-Range: bytes */' . $size);
                http_response_code(416);
                exit;
            }
            $start = $match[1] === '' ? max(0, $size - (int)$match[2]) : (int)$match[1];
            if ($match[1] !== '' && $match[2] !== '') {
                $end = min($end, (int)$match[2]);
            }
            if ($start > $end) {
                header('Content-Range: bytes */' . $size);
                http_response_code(416);
                exit;
            }
            http_response_code(206);
            header("Content-Range: bytes $start-$end/$size");
        }
    }
    $remaining = $end - $start + 1;
    header('Content-Length: ' . $remaining);
    if (requestMethod() !== 'HEAD') {
        $file = fopen($path, 'rb');
        fseek($file, $start);
        while ($remaining > 0) {
            $chunk = fread($file, min(65536, $remaining));
            if ($chunk === false || $chunk === '') {
                break;
            }
            echo $chunk;
            $remaining -= strlen($chunk);
        }
        fclose($file);
    }
    exit;
}
