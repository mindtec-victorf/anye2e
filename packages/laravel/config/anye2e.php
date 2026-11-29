<?php

return [
    'enabled_environments' => ['local', 'testing'],
    'token' => env('ANYE2E_TOKEN'),
    'root' => null,
    'models_namespace' => 'App\\Models\\',
    'user_model' => 'App\\Models\\User',
    'login_guard' => null,
    'seeder' => null,
];
