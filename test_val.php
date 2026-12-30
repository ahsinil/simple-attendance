<?php
require __DIR__.'/vendor/autoload.php';
$app = require_once __DIR__.'/bootstrap/app.php';
$kernel = $app->make(Illuminate\Contracts\Console\Kernel::class);
$kernel->bootstrap();

$validator = Illuminate\Support\Facades\Validator::make(
    ['reason' => 'abc'],
    ['reason' => 'required|string|min:10|max:500']
);

echo json_encode($validator->errors()->toArray(), JSON_PRETTY_PRINT);
